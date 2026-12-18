"""Intake driver contract tests. No network, no Docker, no model calls.

Run from studio/: ../.venv/bin/python -m unittest discover -s conversion/tests -v
"""

from pathlib import Path
import json, shutil, subprocess, sys, tempfile, unittest

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import intake

INTAKE = HERE.parent / "intake.py"
JOB = "0f8fad5b-d9cb-469f-a165-70867728950e"


class LiveGate(unittest.TestCase):
    def test_refuses_without_flag(self):
        self.assertEqual(intake.live_gate({}, 5.0), "live-refused:not-enabled")
        self.assertEqual(intake.live_gate({"OAW_INTAKE_LIVE": "true"}, 5.0), "live-refused:not-enabled")

    def test_refuses_without_ceiling(self):
        self.assertEqual(intake.live_gate({"OAW_INTAKE_LIVE": "1"}, None), "live-refused:no-max-usd")
        self.assertEqual(intake.live_gate({"OAW_INTAKE_LIVE": "1"}, 0), "live-refused:no-max-usd")
        self.assertEqual(intake.live_gate({"OAW_INTAKE_LIVE": "1"}, -1), "live-refused:no-max-usd")

    def test_refuses_without_budget_job(self):
        on = {"OAW_INTAKE_LIVE": "1"}
        self.assertEqual(intake.live_gate(on, 2.5), "live-refused:no-job-id")
        for bad in ("", "1", "job", JOB.upper(), JOB + "0", "../" + JOB):
            self.assertEqual(intake.live_gate(on, 2.5, bad), "live-refused:no-job-id")

    def test_allows_only_a_job_bound_run(self):
        self.assertIsNone(intake.live_gate({"OAW_INTAKE_LIVE": "1"}, 2.5, JOB))
        self.assertEqual(intake.live_gate({}, 2.5, JOB), "live-refused:not-enabled")


class NoModelPath(unittest.TestCase):
    """Live discovery is the only model path, out of process and always job-bound."""

    def test_no_in_process_model_client(self):
        src = INTAKE.read_text().split('"""', 2)[2]
        for word in ("import paced", "from paced", "import discover", "codex", "repair.py", "openai"):
            self.assertNotIn(word, src)
        self.assertEqual(src.count("discover.py"), 1)
        # Fresh interpreter: other test modules here import the relay themselves.
        p = subprocess.run([sys.executable, "-c", "import intake, sys; print('paced' in sys.modules, 'discover' in sys.modules)"],
                           cwd=HERE.parent, capture_output=True, text=True, timeout=60)
        self.assertEqual(p.stdout.split(), ["False", "False"])

    def test_discovery_command_carries_the_budget_job(self):
        cmd = intake.discover_command(Path("/j/git"), "123", JOB)
        self.assertEqual(cmd[1:], [str(intake.HERE / "discover.py"), "/j/git", "123", "--budget-job", JOB])


class CloneValidation(unittest.TestCase):
    def run_cli(self, *args):
        with tempfile.TemporaryDirectory() as tmp:
            p = subprocess.run([sys.executable, str(INTAKE), "run", *args, "--job-dir", tmp + "/j", "--replay"],
                               capture_output=True, text=True, timeout=60)
            return p.returncode, [json.loads(l) for l in p.stdout.splitlines()]

    def test_rejects_non_github_url(self):
        for url in ("http://github.com/a/b", "https://gitlab.com/a/b", "https://github.com/a/b/../c",
                    "file:///etc", "https://github.com/a/b;rm", "https://github.com/../..", "https://github.com/a/.."):
            code, events = self.run_cli("--repo", url)
            self.assertEqual(code, 1)
            self.assertEqual(events[0], {**events[0], "stage": "clone", "ok": False, "reason": "invalid-url"})
            self.assertEqual(events[-1]["furthestStage"], None)

    def test_rejects_bad_revision(self):
        code, events = self.run_cli("--repo", "https://github.com/a/b", "--rev", "HEAD; rm -rf /")
        self.assertEqual(events[0]["reason"], "invalid-rev")

    def test_event_shape(self):
        _, events = self.run_cli("--repo", "ftp://x")
        for ev in events:
            self.assertLessEqual({"stage", "ok", "reason", "seconds", "costUsd"}, set(ev))
            self.assertEqual(ev["costUsd"], 0)


class StaticDetection(unittest.TestCase):
    def repo(self, fixture):
        tmp = Path(tempfile.mkdtemp(prefix="oaw-static-"))
        self.addCleanup(shutil.rmtree, tmp, True)
        work = tmp / "w"
        shutil.copytree(HERE / "fixtures" / fixture, work, ignore=shutil.ignore_patterns("probe-*.json", "__pycache__", "*.egg-info"))
        env = intake.git_env(tmp)
        g = lambda *a: subprocess.run(["git", "-C", str(work), *a], env={**env, "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@t",
                                       "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@t"}, check=True, capture_output=True, text=True).stdout
        g("init", "-q")
        g("add", ".")
        g("commit", "-qm", "fixture")
        return work, g("rev-parse", "HEAD").strip(), env

    def test_node_fixture_fits(self):
        work, sha, env = self.repo("hostile-node")
        d, verdict = intake.detect(work, sha, env)
        self.assertEqual((d["stack"], verdict), ("node", "static:fit"))

    def test_python_fixture_fits(self):
        work, sha, env = self.repo("hostile-python")
        d, verdict = intake.detect(work, sha, env)
        self.assertEqual((d["stack"], verdict), ("python", "static:fit"))
        self.assertIn("hostile-serve", d["consoleScripts"])


class IntakeSet(unittest.TestCase):
    def test_set_shape(self):
        s = json.loads((HERE.parent / "intake-set.json").read_text())["repos"]
        self.assertEqual(len(s), 20)
        self.assertEqual(sum(r["language"] == "python" for r in s), 10)
        self.assertEqual(sum(r["language"] == "node" for r in s), 10)
        for r in s:
            self.assertRegex(r["repository"], intake.URL_RE)
            self.assertRegex(r["revision"], intake.SHA_RE)
            self.assertIn("humanMinutes", r)
            self.assertIsNone(r["humanMinutes"])
        seen = {"simonw/datasette", "kanboard/kanboard", "vigneshwaran-nm/retail-checkout-system"}
        self.assertFalse(seen & {r["repository"].lower().removeprefix("https://github.com/") for r in s})
        self.assertEqual(len({r["repository"] for r in s}), 20)


if __name__ == "__main__":
    unittest.main()
