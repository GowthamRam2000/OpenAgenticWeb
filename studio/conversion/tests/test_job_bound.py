"""Live discovery spends only against an open budget job. Fake provider, temp ledger, no model calls.

Run from studio/: ../.venv/bin/python -m unittest discover -s conversion/tests -v
"""

from pathlib import Path
import http.client, json, os, shutil, sqlite3, subprocess, sys, tempfile, threading, unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest.mock import patch

TMP = tempfile.mkdtemp(prefix="job-bound-test-")
os.environ["OAW_BUDGET_DB"] = TMP + "/budget.sqlite"
os.environ["OAW_ADMIN_SETTINGS"] = TMP + "/missing-settings.json"
os.environ.pop("OAW_BUDGET_CAP_USD", None)
for name in ("OAW_PACE_RPM", "OAW_PACE_TPM", "OAW_INTAKE_LIVE"):
    os.environ.pop(name, None)

STUDIO = Path(__file__).resolve().parents[2]
SOL = STUDIO.parent / "benchmark/sol"
sys.path.insert(0, str(SOL))
sys.path.insert(0, str(STUDIO / "conversion"))
import budget, paced  # noqa: E402  (env must point at temp paths first)
import discover  # noqa: E402

LEDGER = (STUDIO / "server/budget.mjs").as_uri()


def node(code):
    out = subprocess.run(["node", "--no-warnings", "--input-type=module", "-e",
                          f"const b = await import({json.dumps(LEDGER)}); {code}"],
                         cwd=STUDIO, capture_output=True, text=True, timeout=30, check=True)
    return json.loads(out.stdout) if out.stdout else None


def open_job(max_usd):
    return node(f"process.stdout.write(JSON.stringify(b.openJob({{source:'onboard',maxUsd:{max_usd}}})))")


def jobs():
    return {j["id"]: j for j in node("process.stdout.write(JSON.stringify(b.getJobs({limit:500})))")}


def links():
    with sqlite3.connect(os.environ["OAW_BUDGET_DB"]) as db:
        return db.execute("SELECT count(*) FROM job_reservations").fetchone()[0]


class JobLedgerTests(unittest.TestCase):
    def test_rejects_malformed_job_ids(self):
        for bad in (None, "", "1", "x" * 36, "../budget"):
            with self.assertRaises(ValueError):
                paced.JobLedger(bad)

    def test_reservations_link_to_the_job_and_stop_at_its_ceiling(self):
        job = open_job(0.01)
        ledger = paced.JobLedger(job)
        before = links()
        rid = ledger.reserve("paced", "oaw-sol", 100, 100, meta={"job": "t"})
        self.assertEqual(links(), before + 1)
        self.assertGreater(ledger.settle(rid, inputTokens=100, outputTokens=100), 0)
        with self.assertRaises(budget.BudgetExceededError):
            ledger.reserve("paced", "oaw-sol", 10000, 10000)
        self.assertEqual(ledger.release(ledger.reserve("paced", "oaw-sol", 100, 100)), 1)

    def test_closed_or_unknown_job_fails_closed(self):
        job = open_job(0.01)
        node(f"b.closeJob({json.dumps(job)}, 'completed')")
        for jid in (job, "0f8fad5b-d9cb-469f-a165-70867728950e"):
            with self.assertRaises(RuntimeError):
                paced.JobLedger(jid).reserve("paced", "oaw-sol", 100, 100)


class RelayTests(unittest.TestCase):
    def test_relay_reserves_every_request_against_the_job(self):
        job = open_job(0.01)
        usage = {"input_tokens": 1000, "input_tokens_details": {"cached_tokens": 400}, "output_tokens": 100}
        sent = []

        class Upstream(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_POST(self):
                sent.append(self.rfile.read(int(self.headers["Content-Length"])))
                data = b"data: " + json.dumps({"type": "response.completed", "response": {"usage": usage}}).encode() + b"\n\n"
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

        upstream = HTTPServer(("127.0.0.1", 0), Upstream)
        threading.Thread(target=upstream.serve_forever, daemon=True).start()
        name = "jobbound-" + job[:8]
        cwd = os.getcwd()
        os.chdir(SOL)
        try:
            with patch("paced.subprocess.check_output", return_value="fake"), \
                    patch("paced.http.client.HTTPSConnection", side_effect=AssertionError("real provider")):
                server, env = paced.start(name, budget_job=job, pacer=paced.Pacer(sleep=lambda s: None),
                                          connect=lambda: http.client.HTTPConnection("127.0.0.1", upstream.server_port, timeout=5))
            statuses = []
            try:
                for _ in range(3):
                    conn = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=30)
                    conn.request("POST", "/v1/responses", b'{"model":"oaw-sol","max_output_tokens":100}',
                                 {"Authorization": "Bearer " + env["OAW_LOCAL_KEY"]})
                    r = conn.getresponse()
                    r.read()
                    conn.close()
                    statuses.append(r.status)
            finally:
                server.shutdown()
                server.server_close()
                upstream.shutdown()
                upstream.server_close()
            stats = json.loads((SOL / "results" / (name + ".pacing.json")).read_text())
        finally:
            os.chdir(cwd)
            shutil.rmtree(SOL / "private" / ("home-" + name), ignore_errors=True)
            (SOL / "results" / (name + ".pacing.json")).unlink(missing_ok=True)
        # $0.0036 settled per request; the third would need $0.0047 more than a $0.01 ceiling holds.
        self.assertEqual(statuses, [200, 200, 402])
        self.assertEqual(len(sent), 2)
        self.assertEqual(stats["budgetJob"], job)
        self.assertEqual(stats["budgetRefused"], "job")
        self.assertAlmostEqual(stats["costUsd"], 0.0072)
        self.assertAlmostEqual(jobs()[job]["usedUsd"], 0.0072)
        self.assertEqual(budget.getSummary()["reservedUsd"], 0)


class DiscoverArgs(unittest.TestCase):
    def test_budget_job_argument(self):
        job = "0f8fad5b-d9cb-469f-a165-70867728950e"
        self.assertIsNone(discover.budget_job(["discover.py", "repo", "1"]))
        self.assertEqual(discover.budget_job(["discover.py", "repo", "1", "--budget-job", job]), job)
        for bad in (["--budget-job"], ["--budget-job", "x"], ["--budget-job", "--legacy"]):
            with self.assertRaises(ValueError):
                discover.budget_job(["discover.py", "repo", "1", *bad])


def tearDownModule():
    shutil.rmtree(TMP, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
