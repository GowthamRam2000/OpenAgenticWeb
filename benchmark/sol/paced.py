"""Single-job loopback relay. Forward Responses SSE verbatim. Schedule requests under the provider rate limit, and retry only rate-limit refusals before forwarding model output."""
if __package__:
    from . import budget
else:
    import budget
import http.client, json, math, os, re, secrets, subprocess, threading, time, tomllib
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

HOST = 'aoai-orag-dev-gowtham01.openai.azure.com'


def header_int(resp, name):
    try:
        value = resp.getheader(name)
    except Exception:
        return None
    if isinstance(value, bytes):
        value = value.decode('ascii', 'replace')
    if not isinstance(value, str) or not value.strip().isdigit():
        return None
    return int(value.strip())


class Pacer:
    """Token buckets on requests and tokens per minute.

    Limits come from OAW_PACE_RPM / OAW_PACE_TPM or, once seen, the provider's
    x-ratelimit-limit-* headers. Without either, requests are not delayed.
    `window` is how many seconds of quota may be spent in one burst; providers
    that enforce per-minute limits over shorter windows refuse larger bursts.
    `margin` schedules slightly under the limit so rounding never trips it.
    """

    def __init__(self, rpm=None, tpm=None, window=10, margin=0.9, max_wait=90, clock=None, sleep=None):
        self.clock = clock or (lambda: time.monotonic())
        # Resolve time.sleep at call time so tests that patch it keep working.
        self.sleep = sleep or (lambda seconds: time.sleep(seconds))
        self.window, self.margin, self.max_wait = window, margin, max_wait
        self.lock = threading.Lock()
        self.limits = {'requests': None, 'tokens': None}
        self.level = {'requests': 0.0, 'tokens': 0.0}
        # Grows when the provider refuses: our token estimate was too low.
        self.scale = 1.0
        self.at = self.clock()
        self.set_limit('requests', rpm)
        self.set_limit('tokens', tpm)

    def capacity(self, kind):
        limit = self.limits[kind]
        return max(1.0, limit * self.margin * self.window / 60)

    def set_limit(self, kind, limit):
        if limit is None or limit <= 0 or limit == self.limits[kind]:
            return
        first = self.limits[kind] is None
        self.limits[kind] = limit
        self.level[kind] = self.capacity(kind) if first else min(self.level[kind], self.capacity(kind))

    def refill(self):
        now = self.clock()
        elapsed, self.at = max(0.0, now - self.at), now
        for kind, limit in self.limits.items():
            if limit:
                self.level[kind] = min(self.capacity(kind), self.level[kind] + elapsed * limit * self.margin / 60)

    def wait(self, tokens):
        """Debit one request of `tokens` and sleep until both buckets allow it. Returns seconds waited."""
        with self.lock:
            self.refill()
            debit = {'requests': 1.0, 'tokens': float(tokens) * self.scale}
            delay = 0.0
            for kind, limit in self.limits.items():
                if not limit:
                    continue
                # A request larger than one burst waits for a full window, then
                # the bucket goes negative and later requests absorb the rest.
                need = min(debit[kind], self.capacity(kind))
                delay = max(delay, (need - self.level[kind]) * 60 / (limit * self.margin))
                self.level[kind] -= debit[kind]
            delay = min(self.max_wait, max(0.0, delay))
        if delay:
            self.sleep(delay)
        return delay

    def observe(self, resp):
        """Learn limits from response headers and never assume more quota than the provider reports.

        Rate limiters count the estimate at admission (prompt plus output allowance),
        not billed usage, so the remaining-quota header is the correction, not usage."""
        with self.lock:
            self.refill()
            for kind in self.limits:
                self.set_limit(kind, header_int(resp, 'x-ratelimit-limit-' + kind))
            for kind in self.limits:
                remaining = header_int(resp, 'x-ratelimit-remaining-' + kind)
                if remaining is not None and self.limits[kind]:
                    self.level[kind] = min(self.level[kind], remaining * self.margin)

    def refused(self):
        """A refusal means the provider saw less quota than we did: start from empty and estimate higher."""
        with self.lock:
            self.refill()
            self.scale = min(4.0, self.scale * 1.25)
            for kind, limit in self.limits.items():
                if limit:
                    self.level[kind] = min(self.level[kind], 0.0)


LEDGER = Path(__file__).resolve().parents[2] / 'studio/server/budget.mjs'
UUID_RE = re.compile(r'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}')
# budget.py has no job ceilings, so job-bound requests go through the Studio
# ledger itself (budget.mjs) rather than a second copy of its accounting.
JOB_LEDGER_JS = """
const [url, op, args] = process.argv.slice(1)
const b = await import(url)
const a = JSON.parse(args)
try {
  const value = op === 'reserve' ? b.reserve(a)
    : op === 'settle' ? b.settle(a.id, a.counts)
    : op === 'release' ? b.release(a.id, a.reason)
    : (() => { throw Error('Unknown operation') })()
  process.stdout.write(JSON.stringify({ value }))
} catch (e) {
  process.stdout.write(JSON.stringify({ error: e.code === 'BUDGET_EXCEEDED' ? 'budget' : 'ledger', scope: e.scope }))
}
"""


class JobLedger:
    """budget-module interface whose reservations all count against one open job.

    Fails closed: any ledger error raises, and the relay then refuses the request."""

    def __init__(self, job_id):
        if not isinstance(job_id, str) or not UUID_RE.fullmatch(job_id):
            raise ValueError('Invalid budget job')
        self.job_id = job_id

    def call(self, op, args):
        out = subprocess.run(
            ['node', '--no-warnings', '--input-type=module', '-e', JOB_LEDGER_JS,
             LEDGER.as_uri(), op, json.dumps(args)],
            cwd=LEDGER.parents[1], capture_output=True, text=True, timeout=30,
        )
        try:
            result = json.loads(out.stdout)
        except ValueError:
            raise RuntimeError('Job ledger unavailable') from None
        if result.get('error') == 'budget':
            scope = 'job' if result.get('scope') == 'job' else 'total'
            raise budget.BudgetExceededError(scope)
        if 'error' in result or out.returncode:
            raise RuntimeError('Job ledger refused the request')
        return result.get('value')

    def reserve(self, source, deployment, estimatedInputTokens, maxOutputTokens, meta=None):
        return self.call('reserve', dict(source=source, deployment=deployment, estimatedInputTokens=estimatedInputTokens,
                                         maxOutputTokens=maxOutputTokens, meta=meta, jobId=self.job_id))

    def settle(self, reservationId, inputTokens, outputTokens, cachedInputTokens=0, status='completed', meta=None):
        return self.call('settle', dict(id=reservationId, counts=dict(
            inputTokens=inputTokens, outputTokens=outputTokens, cachedInputTokens=cachedInputTokens, status=status)))

    def release(self, reservationId, reason='failed'):
        return self.call('release', dict(id=reservationId, reason=reason))


def env_limit(name):
    value = os.getenv(name)
    if value is None:
        return None
    if not value.isdigit() or int(value) <= 0:
        raise ValueError('Invalid ' + name)
    return int(value)


def start(job, connect=None, pacer=None, port=0, budget_job=None, ledger=None):
    """budget_job: an open Studio budget job id. When given, every request reserves against it."""
    ledger = ledger or (JobLedger(budget_job) if budget_job is not None else budget)
    auth = 'Bearer ' + secrets.token_urlsafe(32)
    config = Path('azure.toml').read_text()
    provider = tomllib.loads(config)['model_providers']['azure']
    endpoint = provider['base_url']
    if endpoint != 'https://aoai-orag-dev-gowtham01.openai.azure.com/openai/v1':
        raise RuntimeError('Check allowed endpoint')
    token = subprocess.check_output(['az','account','get-access-token','--resource','https://cognitiveservices.azure.com/','--only-show-errors','--query','accessToken','-o','tsv'],text=True).strip()
    connect = connect or (lambda: http.client.HTTPSConnection(HOST, timeout=180))
    pacer = pacer or Pacer(env_limit('OAW_PACE_RPM'), env_limit('OAW_PACE_TPM'))
    # backoff_seconds counts waits after refusals; paced_seconds counts waits scheduled before sending.
    stats={'requests':0,'throttles':0,'backoff_seconds':0,'paced_seconds':0.0,'costUsd':0.0}
    if budget_job is not None: stats['budgetJob']=budget_job
    def record():
        stats['limits']=dict(pacer.limits)
        stats['token_scale']=round(pacer.scale,3)
        Path('results',job+'.pacing.json').write_text(json.dumps(stats))
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args): pass
        def do_POST(self):
            if self.path!='/v1/responses' or self.headers.get('Authorization')!=auth:
                return self.send_error(403)
            length=int(self.headers.get('Content-Length',0))
            if not 0<length<8_000_000: return self.send_error(413)
            body=self.rfile.read(length)
            request=json.loads(body)
            if request['model']!='oaw-sol':return self.send_error(400)
            maximum=request.setdefault('max_output_tokens',16384)
            if type(maximum) is not int or maximum<=0:return self.send_error(400)
            body=json.dumps(request).encode()
            estimate=len(body)+1024
            # Providers count about four characters per token plus the output allowance.
            cost=math.ceil(len(body)/4)+maximum
            if stats['requests']>=90:return self.send_error(403)
            for attempt in range(6):
                waited=pacer.wait(cost)
                stats['paced_seconds']=round(stats['paced_seconds']+waited,3)
                try:
                    rid=ledger.reserve('paced', 'oaw-sol', estimate, maximum, meta={'job':job})
                except budget.BudgetExceededError as e:
                    stats['budgetRefused']=getattr(e,'scope','total')
                    record()
                    return self.send_error(402, 'BUDGET_EXCEEDED')
                except Exception:
                    return self.send_error(503, 'LEDGER_UNAVAILABLE')
                conn=connect()
                try:
                    conn.request('POST','/openai/v1/responses',body,{'Authorization':'Bearer '+token,'Content-Type':'application/json','Accept':'text/event-stream'})
                    resp=conn.getresponse()
                    data=resp.read()
                    # Azure can return a rate-limit failure as an SSE event with HTTP 200.
                    events=[json.loads(line[5:]) for line in data.splitlines()
                            if line.startswith(b'data:') and line[5:].lstrip().startswith(b'{')]
                    rejected=any(e.get('type') in ('error','response.failed') and
                        any(t in str(e).lower() for t in ('rate limit','rate_limit','ratelimit','too many requests'))
                        for e in events)
                    completed=next((e['response'] for e in events if e.get('type') in ('response.completed','response.incomplete')), None)
                    if resp.status>=400 or rejected or any(e.get('type') in ('error','response.failed') for e in events):
                        ledger.release(rid, 'rejected')
                    else:
                        usage=(completed or {}).get('usage') or {}
                        stats['costUsd']=round(stats['costUsd']+ledger.settle(rid, inputTokens=usage.get('input_tokens',estimate),
                                      cachedInputTokens=(usage.get('input_tokens_details') or {}).get('cached_tokens',0),
                                      outputTokens=usage.get('output_tokens',maximum),
                                      status='completed' if usage else 'estimated'),8)
                    rid=None
                    pacer.observe(resp)
                    if (resp.status==429 or rejected) and attempt<5:
                        pacer.refused()
                        hint=header_int(resp,'Retry-After')
                        delay=min(90,max(2,(40 if hint is None else hint)+1))
                        stats['throttles']+=1
                        stats['backoff_seconds']+=delay
                        record()
                        pacer.sleep(delay)
                        continue
                    stats['requests']+=1
                    for e in events:
                        if e.get('type')=='response.completed':
                            total=(e['response'].get('usage') or {}).get('total_tokens',0)
                            stats['total_tokens']=stats.get('total_tokens',0)+total
                    stats['last_status']=resp.status
                    record()
                    self.send_response(resp.status)
                    self.send_header('Content-Type',resp.getheader('Content-Type','text/event-stream'))
                    self.end_headers()
                    self.wfile.write(data)
                    return
                finally:
                    conn.close()
                    if rid: ledger.release(rid, 'aborted')
    server=HTTPServer(('127.0.0.1',port),Handler)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    home=Path('private','home-'+job).resolve()
    home.mkdir(mode=0o700)
    (home/'config.toml').write_text(config.replace(endpoint,f'http://127.0.0.1:{server.server_port}/v1').replace('OAW_ENTRA_TOKEN','OAW_LOCAL_KEY'))
    env={k:os.environ[k] for k in ['HOME','PATH','USER','LANG','TMPDIR'] if k in os.environ}
    env.update(CODEX_HOME=str(home),OAW_LOCAL_KEY=auth[7:])
    return server,env
