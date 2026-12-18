"""Pacing tests with a fake clock and a fake provider. No real API calls; the ledger is a temp DB.

Run from benchmark/sol: python3 -m unittest test_paced -v
"""
import http.client, json, math, os, shutil, tempfile, threading, unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from unittest.mock import patch

TMP = tempfile.mkdtemp(prefix='paced-test-')
os.environ['OAW_BUDGET_DB'] = TMP + '/budget.sqlite'
os.environ['OAW_ADMIN_SETTINGS'] = TMP + '/missing-settings.json'
os.environ.pop('OAW_BUDGET_CAP_USD', None)
for name in ('OAW_PACE_RPM', 'OAW_PACE_TPM'):
    os.environ.pop(name, None)
HERE = Path(__file__).resolve().parent

import budget, paced  # noqa: E402  (env must point at temp paths first)

UPSTREAM_PORT, RELAY_PORT = 5551, 5552


class Clock:
    def __init__(self):
        self.t = 1000.0
        self.lock = threading.Lock()

    def now(self):
        with self.lock:
            return self.t

    def sleep(self, seconds):
        with self.lock:
            self.t += seconds


class Provider:
    """Per-minute limits enforced over a 10-second window, charging the admission estimate."""

    def __init__(self, clock, rpm, tpm, window=10, hint=1):
        # hint: Retry-After granularity in seconds. 1 is an exact hint; real
        # providers may round up further (an assumption, not measured here).
        self.clock, self.rpm, self.tpm, self.window, self.hint = clock, rpm, tpm, window, hint
        self.level = {'requests': rpm * window / 60, 'tokens': tpm * window / 60}
        self.at = clock.now()
        self.admitted = self.refused = 0

    def admit(self, tokens):
        now = self.clock.now()
        rates = {'requests': self.rpm / 60, 'tokens': self.tpm / 60}
        for kind, rate in rates.items():
            self.level[kind] = min(rate * self.window, self.level[kind] + (now - self.at) * rate)
        self.at = now
        headers = {'x-ratelimit-limit-requests': str(self.rpm), 'x-ratelimit-limit-tokens': str(self.tpm)}
        short = {'requests': 1 - self.level['requests'], 'tokens': tokens - self.level['tokens']}
        if max(short.values()) > 1e-9:
            self.refused += 1
            wait = max(short[k] / rates[k] for k in rates)
            headers['Retry-After'] = str(math.ceil(wait / self.hint) * self.hint)
            status = 429
        else:
            self.admitted += 1
            self.level['requests'] -= 1
            self.level['tokens'] -= tokens
            status = 200
        headers['x-ratelimit-remaining-requests'] = str(max(0, int(self.level['requests'])))
        headers['x-ratelimit-remaining-tokens'] = str(max(0, int(self.level['tokens'])))
        return status, headers


class Response:
    def __init__(self, status, headers):
        self.status, self.headers = status, headers

    def getheader(self, name, default=None):
        return self.headers.get(name, default)


def simulate(clock, provider, requests, tokens, pacer=None, charge=1.0):
    """Drive serial requests. Without a pacer this is the old retry-after-refusal loop."""
    start = clock.now()
    backoff = paced_seconds = 0
    for _ in range(requests):
        while True:
            if pacer:
                paced_seconds += pacer.wait(tokens)
            status, headers = provider.admit(tokens * charge)
            resp = Response(status, headers)
            if pacer:
                pacer.observe(resp)
            if status != 429:
                break
            if pacer:
                pacer.refused()
            delay = min(90, max(2, int(headers['Retry-After']) + 1))
            backoff += delay
            clock.sleep(delay)
    return dict(elapsed=clock.now() - start, backoff=backoff, paced=paced_seconds, refusals=provider.refused)


class PacerTest(unittest.TestCase):
    def test_buckets_space_requests_at_the_configured_rate(self):
        clock = Clock()
        pacer = paced.Pacer(rpm=60, window=10, margin=1, clock=clock.now, sleep=clock.sleep)
        waits = [pacer.wait(0) for _ in range(12)]
        # Ten seconds of burst at one request per second, then one per second.
        self.assertEqual(waits[:10], [0] * 10)
        self.assertEqual([round(w, 6) for w in waits[10:]], [1.0, 1.0])

    def test_token_bucket_binds_and_oversized_requests_do_not_deadlock(self):
        clock = Clock()
        pacer = paced.Pacer(tpm=6000, window=10, margin=1, clock=clock.now, sleep=clock.sleep)
        self.assertEqual(pacer.wait(1000), 0)  # bucket holds 1000
        self.assertEqual(round(pacer.wait(3000), 6), 10.0)  # capped to one window
        # 2000 tokens of debt remain; the next small request waits for them.
        self.assertEqual(round(pacer.wait(100), 6), 21.0)

    def test_headers_teach_limits_and_unparseable_values_are_ignored(self):
        clock = Clock()
        pacer = paced.Pacer(clock=clock.now, sleep=clock.sleep)
        self.assertEqual(pacer.wait(10**6), 0)  # nothing known yet: no delay
        pacer.observe(Response(200, {'x-ratelimit-limit-requests': 'text/event-stream',
                                     'x-ratelimit-limit-tokens': '-5'}))
        self.assertEqual(pacer.limits, {'requests': None, 'tokens': None})
        pacer.observe(Response(200, {'x-ratelimit-limit-requests': '120', 'x-ratelimit-limit-tokens': '60000',
                                     'x-ratelimit-remaining-requests': '0'}))
        self.assertEqual(pacer.limits, {'requests': 120, 'tokens': 60000})
        self.assertGreater(pacer.wait(10), 0)  # remaining=0 lowered the bucket

    def test_max_wait_bounds_a_single_sleep(self):
        clock = Clock()
        pacer = paced.Pacer(rpm=1, tpm=1, max_wait=30, clock=clock.now, sleep=clock.sleep)
        pacer.refused()
        self.assertEqual(pacer.wait(10**9), 30)

    def test_estimate_mismatch_in_both_directions(self):
        results = {}
        for charge in (0.5, 1.5):
            clock = Clock()
            provider = Provider(clock, rpm=60, tpm=120000)
            pacer = paced.Pacer(clock=clock.now, sleep=clock.sleep)
            # 12000 x 1.5 still fits the provider's 20000-token window.
            results[charge] = simulate(clock, provider, 30, 12000, pacer, charge)
        print('\nprovider charges 0.5x / 1.5x the pacer estimate:', json.dumps(results))
        under, over = results[0.5], results[1.5]
        # Over-estimating never refuses, but is slower than the quota allows.
        self.assertEqual(under['refusals'], 0)
        # Under-estimating costs a few refusals while the token scale grows.
        self.assertLessEqual(over['refusals'], 3)

    def run_both(self, hint):
        # Shape of the benchmark: large requests against a tight token limit.
        results = {}
        for name in ('retry', 'paced'):
            clock = Clock()
            provider = Provider(clock, rpm=60, tpm=120000, hint=hint)
            pacer = paced.Pacer(clock=clock.now, sleep=clock.sleep) if name == 'paced' else None
            results[name] = simulate(clock, provider, requests=30, tokens=18000, pacer=pacer)
        print(f'\nsimulated 30 requests, Retry-After granularity {hint}s:', json.dumps(results))
        return results['retry'], results['paced']

    def test_pacing_removes_refusals_and_stays_within_the_quota_bound(self):
        retry, pace = self.run_both(hint=1)
        self.assertGreater(retry['refusals'], 10)
        self.assertGreater(retry['backoff'], 0)
        self.assertEqual(pace['refusals'], 0)
        self.assertEqual(pace['backoff'], 0)
        # Scheduled at 90% of 2000 tokens/s after a 90% burst of 20000 tokens:
        # the safety margin costs about 10% against a perfectly exact retry hint.
        bound = (30 * 18000 - 0.9 * 20000) / (0.9 * 2000)
        self.assertLessEqual(pace['elapsed'], bound + 1e-6)

    def test_pacing_is_faster_when_retry_hints_overshoot(self):
        retry, pace = self.run_both(hint=10)
        self.assertEqual(pace['refusals'], 0)
        self.assertLess(pace['elapsed'], retry['elapsed'])


class RelayTest(unittest.TestCase):
    def setUp(self):
        self.cwd = os.getcwd()
        self.dir = tempfile.mkdtemp(dir=TMP)
        os.environ['OAW_BUDGET_DB'] = self.dir + '/budget.sqlite'
        for name in ('azure.toml',):
            shutil.copy(HERE / name, Path(self.dir) / name)
        os.chdir(self.dir)
        Path('results').mkdir()
        Path('private').mkdir()

    def tearDown(self):
        os.chdir(self.cwd)

    def test_relay_schedules_under_learned_limits_without_refusals(self):
        clock = Clock()
        provider = Provider(clock, rpm=12, tpm=1_000_000)
        lock = threading.Lock()

        class Upstream(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_POST(self):
                body = self.rfile.read(int(self.headers['Content-Length']))
                request = json.loads(body)
                with lock:
                    status, headers = provider.admit(math.ceil(len(body) / 4) + request['max_output_tokens'])
                usage = {'input_tokens': 1000, 'input_tokens_details': {'cached_tokens': 400},
                         'output_tokens': 100, 'total_tokens': 1100}
                data = b'' if status == 429 else (
                    b'data: ' + json.dumps({'type': 'response.completed', 'response': {'usage': usage}}).encode() + b'\n\n')
                self.send_response(status)
                for k, v in headers.items():
                    self.send_header(k, v)
                self.send_header('Content-Type', 'text/event-stream')
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)

        upstream = HTTPServer(('127.0.0.1', UPSTREAM_PORT), Upstream)
        threading.Thread(target=upstream.serve_forever, daemon=True).start()
        pacer = paced.Pacer(clock=clock.now, sleep=clock.sleep)
        with patch('paced.subprocess.check_output', return_value='fake'), \
                patch('paced.http.client.HTTPSConnection', side_effect=AssertionError('real provider')):
            server, env = paced.start('fake', connect=lambda: http.client.HTTPConnection('127.0.0.1', UPSTREAM_PORT, timeout=5),
                                      pacer=pacer, port=RELAY_PORT)
        try:
            for _ in range(8):
                conn = http.client.HTTPConnection('127.0.0.1', RELAY_PORT, timeout=5)
                conn.request('POST', '/v1/responses', b'{"model":"oaw-sol","max_output_tokens":100}',
                             {'Authorization': 'Bearer ' + env['OAW_LOCAL_KEY']})
                result = conn.getresponse()
                result.read()
                conn.close()
                self.assertEqual(result.status, 200)
        finally:
            server.shutdown()
            server.server_close()
            upstream.shutdown()
            upstream.server_close()
        stats = json.loads(Path('results/fake.pacing.json').read_text())
        print('\nrelay pacing.json:', json.dumps(stats))
        self.assertEqual(stats['requests'], 8)
        self.assertEqual(stats['throttles'], 0)
        self.assertEqual(stats['backoff_seconds'], 0)
        self.assertGreater(stats['paced_seconds'], 0)
        self.assertEqual(stats['limits'], {'requests': 12, 'tokens': 1_000_000})
        self.assertEqual(stats['total_tokens'], 8 * 1100)
        self.assertEqual(provider.refused, 0)
        summary = budget.getSummary()
        self.assertEqual(summary['totalRequests'], 8)
        self.assertEqual(summary['reservedUsd'], 0)


def tearDownModule():
    shutil.rmtree(TMP, ignore_errors=True)


if __name__ == '__main__':
    unittest.main()
