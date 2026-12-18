"""Single-job loopback relay. Forward Responses SSE verbatim. Retry only rate-limit refusals before forwarding model output."""
if __package__:
    from . import budget
else:
    import budget
import http.client, json, os, secrets, subprocess, threading, time, tomllib
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

def start(job):
    auth = 'Bearer ' + secrets.token_urlsafe(32)
    config = Path('azure.toml').read_text()
    provider = tomllib.loads(config)['model_providers']['azure']
    endpoint = provider['base_url']
    if endpoint != 'https://aoai-orag-dev-gowtham01.openai.azure.com/openai/v1':
        raise RuntimeError('Check allowed endpoint')
    token = subprocess.check_output(['az','account','get-access-token','--resource','https://cognitiveservices.azure.com/','--only-show-errors','--query','accessToken','-o','tsv'],text=True).strip()
    stats={'requests':0,'throttles':0,'backoff_seconds':0}
    def record():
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
            if stats['requests']>=90:return self.send_error(403)
            for attempt in range(6):
                try:
                    rid=budget.reserve('paced', 'oaw-sol', estimate, maximum, meta={'job':job})
                except budget.BudgetExceededError:
                    return self.send_error(402, 'BUDGET_EXCEEDED')
                conn=http.client.HTTPSConnection('aoai-orag-dev-gowtham01.openai.azure.com',timeout=180)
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
                        budget.release(rid, 'rejected')
                    else:
                        usage=(completed or {}).get('usage') or {}
                        budget.settle(rid, inputTokens=usage.get('input_tokens',estimate),
                                      cachedInputTokens=(usage.get('input_tokens_details') or {}).get('cached_tokens',0),
                                      outputTokens=usage.get('output_tokens',maximum),
                                      status='completed' if usage else 'estimated')
                    rid=None
                    if (resp.status==429 or rejected) and attempt<5:
                        delay=min(90,max(2,int(resp.getheader('Retry-After') or 40)+1))
                        stats['throttles']+=1
                        stats['backoff_seconds']+=delay
                        record()
                        time.sleep(delay)
                        continue
                    stats['requests']+=1
                    for e in events:
                        if e.get('type')=='response.completed':
                            usage=e['response'].get('usage') or {}
                            stats['total_tokens']=stats.get('total_tokens',0)+usage.get('total_tokens',0)
                    stats['last_status']=resp.status
                    record()
                    self.send_response(resp.status)
                    self.send_header('Content-Type',resp.getheader('Content-Type','text/event-stream'))
                    self.end_headers()
                    self.wfile.write(data)
                    return
                finally:
                    conn.close()
                    if rid: budget.release(rid, 'aborted')
    server=HTTPServer(('127.0.0.1',0),Handler)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    home=Path('private','home-'+job).resolve()
    home.mkdir(mode=0o700)
    (home/'config.toml').write_text(config.replace(endpoint,f'http://127.0.0.1:{server.server_port}/v1').replace('OAW_ENTRA_TOKEN','OAW_LOCAL_KEY'))
    env={k:os.environ[k] for k in ['HOME','PATH','USER','LANG','TMPDIR'] if k in os.environ}
    env.update(CODEX_HOME=str(home),OAW_LOCAL_KEY=auth[7:])
    return server,env
