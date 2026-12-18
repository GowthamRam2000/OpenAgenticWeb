"""intake.live() with the clone, discovery child and sandbox stubbed. No network, Docker or model calls.

Run from studio/: ../.venv/bin/python -m unittest discover -s conversion/tests -v
"""

from pathlib import Path
import sys, tempfile, time, unittest
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import intake

JOB = "0f8fad5b-d9cb-469f-a165-70867728950e"
REV = "c" * 40
# Writes what discover.py would leave behind, or fails, per mode.
STUB = r'''
import json, sys
from pathlib import Path
out, mode, rev, source, pacing = sys.argv[1:6]
if mode == "refused":
    Path(pacing).parent.mkdir(parents=True, exist_ok=True)
    Path(pacing).write_text(json.dumps({"costUsd": 0.0123, "budgetRefused": "job"}))
    sys.exit(1)
if mode == "crash":
    sys.exit(1)
out = Path(out)
out.mkdir(parents=True)
Path(pacing).parent.mkdir(parents=True, exist_ok=True)
Path(pacing).write_text(json.dumps({"costUsd": 0.25}))
(out / "run.json").write_text(json.dumps({"revision": "0" * 40 if mode == "wrong-rev" else rev, "source": source}))
(out / "recipe.json").write_text(json.dumps({"runtime": "python", "args": ["../output/config.json"]}))
(out / "tools.js").write_text("export default []")
(out / "manifest.json").write_text("{}")
(out / "config.json").write_text("{}")
'''


class Live(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.studio, self.sol = root / "studio", root / "sol"
        self.studio.mkdir()
        self.stub = root / "stub.py"
        self.stub.write_text(STUB)
        self.sandboxed = []

    def tearDown(self):
        self.tmp.cleanup()

    def run_live(self, mode):
        def clone(job, url, rev, partial):
            job.repo = url
            (job.dir / "app").mkdir()
            (job.dir / "app/main.py").write_text("print('hi')")
            job.emit("clone", True, "ok", time.monotonic(), revision=REV)
            return REV

        def command(repo, run_id, budget_job):
            self.assertEqual(budget_job, JOB)
            pacing = self.sol / "results" / ("discover-" + run_id + ".pacing.json")
            return [sys.executable, str(self.stub), str(self.studio / "runs" / run_id), mode, REV,
                    intake.digest(Path(repo).parent / "app"), str(pacing)]

        def sandboxed(job, recipe, started, mode):
            self.sandboxed.append((job.dir, recipe, mode))
            return job.finish(started, mode=mode)

        job = intake.Job(Path(self.tmp.name) / "job", quiet=True)
        with patch.object(intake, "STUDIO", self.studio), patch.object(intake, "SOL", self.sol), \
                patch.object(intake, "clone_stage", clone), patch.object(intake, "discover_command", command), \
                patch.object(intake, "sandboxed", sandboxed):
            intake.live(job, "https://github.com/a/b", None, JOB)
        return job

    def discover_event(self, job):
        return next(e for e in job.events if e["stage"] == "discover")

    def test_success_assembles_the_release_and_runs_the_sandbox(self):
        job = self.run_live("ok")
        ev = self.discover_event(job)
        self.assertTrue(ev["ok"])
        self.assertEqual(ev["method"], "model")
        self.assertEqual(ev["costUsd"], 0.25)
        self.assertEqual(len(self.sandboxed), 1)
        self.assertEqual(self.sandboxed[0][2], "live")
        for name in ("recipe.json", "tools.js", "manifest.json", "run.json", "config.json"):
            self.assertTrue((job.dir / "release" / name).is_file(), name)
        self.assertTrue((job.dir / "install-release/recipe.json").is_file())
        self.assertEqual(job.events[-1]["costUsd"], 0.25)

    def test_failed_discovery_stops_before_the_sandbox(self):
        job = self.run_live("crash")
        self.assertEqual(self.discover_event(job)["reason"], "discover-failed")
        self.assertEqual(self.sandboxed, [])
        self.assertEqual(job.events[-1]["failureReason"], "discover-failed")

    def test_budget_refusal_has_its_own_reason_and_cost(self):
        job = self.run_live("refused")
        ev = self.discover_event(job)
        self.assertEqual(ev["reason"], "discover-over-limit")
        self.assertEqual(ev["costUsd"], 0.0123)
        self.assertEqual(self.sandboxed, [])

    def test_revision_mismatch_is_refused(self):
        job = self.run_live("wrong-rev")
        self.assertEqual(self.discover_event(job)["reason"], "revision-mismatch")
        self.assertEqual(self.sandboxed, [])


if __name__ == "__main__":
    unittest.main()
