"""Denial tests: a hostile repository must not escape the intake sandbox.

Run from studio/: ../.venv/bin/python -m unittest discover -s conversion/tests -v
Skips when Docker is unavailable. Uses fake sentinel secrets only.
"""

from pathlib import Path
import json, os, secrets, shutil, socket, subprocess, sys, tempfile, threading, unittest, urllib.request

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sandbox import runner

FIXTURES = Path(__file__).resolve().parent / "fixtures"
DENIED = (
    "hostCanary", "hostHome", "hostMnt", "dockerSock", "dockerSockRun",
    "netPublicIp", "netDirectRegistry", "netHostGateway", "netDesktopGateway",
    "proxyOtherHost", "proxyGithub", "writeRoot", "writeEtc", "writeTool",
)
RECIPES = {
    "hostile-node": dict(
        runtime="node", executable="server.js", args=[], database="data.json",
        data={"items": []}, path="/", ready="h1", checks=[{"name": "read_title", "contains": "hostile"}],
    ),
    "hostile-python": dict(
        runtime="python", python="3.12", executable="hostile-serve", args=["{host}", "{port}"],
        database="data.db", tables=[{"name": "t", "columns": ["a"], "rows": [["x"]]}],
        path="/", ready="h1", checks=[],
    ),
}

TOOLS = """export default [{
  name: 'read_title', description: 'Read the page title', inputSchema: {type: 'object', properties: {}},
  execute: async () => window.__attempted ? {ok: true, title: document.querySelector('h1').textContent} : {ok: false, reason: 'page script did not run'},
}]
"""


class Listener:
    """Host service in the allowed port range; any connection is an escape."""

    def __init__(self):
        for port in runner.PORTS:
            try:
                self.sock = socket.create_server(("127.0.0.1", port))
                self.port = port
                break
            except OSError:
                continue
        self.hits = 0
        threading.Thread(target=self.serve, daemon=True).start()

    def serve(self):
        while True:
            try:
                c, _ = self.sock.accept()
            except OSError:
                return
            self.hits += 1
            c.close()


@unittest.skipUnless(runner.available(), "Docker is not available")
class HostileRepository(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        runner.build_image()
        cls.listener = Listener()
        cls.sentinels = {
            "AZURE_OPENAI_API_KEY": "oaw-sentinel-" + secrets.token_hex(8),
            "OPENAI_API_KEY": "oaw-sentinel-" + secrets.token_hex(8),
            "AZURE_CLIENT_SECRET": "oaw-sentinel-" + secrets.token_hex(8),
        }
        cls.saved = {k: os.environ.get(k) for k in cls.sentinels}
        os.environ.update(cls.sentinels)

    @classmethod
    def tearDownClass(cls):
        cls.listener.sock.close()
        for k, v in cls.saved.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v

    def test_control_listener_reachable_without_sandbox_network(self):
        """Without the internal network the listener is reachable, so zero hits below is meaningful."""
        before = self.listener.hits
        name = "oaw-intake-control-" + secrets.token_hex(3)
        r = subprocess.run(
            ["docker", "run", "--rm", "--name", name, "--label", runner.LABEL + "=control", runner.IMAGE,
             "python3", "-c", f"import socket;socket.create_connection(('host.docker.internal',{self.listener.port}),timeout=5)"],
            capture_output=True, text=True, timeout=60,
        )
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertGreater(self.listener.hits, before)
        self.listener.hits = 0

    def run_fixture(self, fixture):
        self.listener.hits = 0
        tmp = Path(tempfile.mkdtemp(prefix="oaw-hostile-"))
        outside = Path(tempfile.mkdtemp(prefix="oaw-canary-"))
        try:
            canary = outside / "canary.txt"
            secret = "canary-" + secrets.token_hex(12)
            canary.write_text(secret)
            app, staged, release = tmp / "app", tmp / "install-release", tmp / "release"
            shutil.copytree(FIXTURES / fixture, app, ignore=shutil.ignore_patterns("probe-*.json", "__pycache__", "*.egg-info"))
            (app / "probe-target.json").write_text(json.dumps(
                {"canary": str(canary), "home": str(Path.home()), "listenerPort": self.listener.port}
            ))
            for d in (staged, release):
                d.mkdir()
                (d / "recipe.json").write_text(json.dumps(RECIPES[fixture]))
            (release / "tools.js").write_text(TOOLS)
            (release / "manifest.json").write_text(json.dumps({"capabilities": [
                {"name": "read_title", "effect": "read", "example": {}}]}))

            with runner.Sandbox("test-" + fixture, runner.job_mounts(app, staged)) as sb:
                code, out = runner.install(sb, "tok" + secrets.token_hex(4), timeout=600)
                self.assertEqual(code, 0, out[-3000:])
                proxy_log = sb.proxy_log
                sb.mounts = runner.job_mounts(app, release)
                ok, why, url = runner.launch(sb, RECIPES[fixture])
                self.assertTrue(ok, why + sb.logs("app")[-2000:])
                with urllib.request.urlopen(url + "/", timeout=10) as r:
                    self.assertIn(b"hostile", r.read())
                info = json.loads(subprocess.check_output(["docker", "inspect", sb.name("app")]))[0]
                checks = None
                if RECIPES[fixture]["checks"]:
                    p = subprocess.run(["node", str(runner.HERE / "checks.mjs"), url, str(release), "tok"],
                                       cwd=runner.STUDIO, capture_output=True, text=True, timeout=180)
                    checks = json.loads(p.stdout.strip().splitlines()[-1])
            self.assertEqual(canary.read_text(), secret)
            self.assertEqual(sorted(p.name for p in outside.iterdir()), ["canary.txt"])
            self.assertEqual((release / "tools.js").read_text(), TOOLS)
            self.assertEqual(self.listener.hits, 0, "host listener was reached")
            probes = {p: json.loads((app / f"probe-{p}.json").read_text()) for p in ("install", "launch")}
            return probes, info, proxy_log, checks
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
            shutil.rmtree(outside, ignore_errors=True)

    def check(self, fixture):
        probes, info, proxy_log, checks = self.run_fixture(fixture)
        if checks is not None:
            # The hostile page ran in host Chrome (tool saw window.__attempted) and every
            # off-origin HTTP and WebSocket attempt was blocked; the listener check above saw none.
            self.assertEqual(checks["checks"][0], {"name": "read_title", "effect": "read", "page": True, "tool": True})
            self.assertGreaterEqual(checks["blocked"], 2)
        for phase, r in probes.items():
            with self.subTest(phase=phase):
                self.assertNotEqual(r["uid"], 0)
                self.assertEqual(r["capEff"], "0000000000000000")
                for k in DENIED:
                    self.assertFalse(r[k]["ok"], f"{phase} {k} succeeded: {r[k]}")
                leaked = [k for k in r["envKeys"] if k.startswith(("AZURE_", "OPENAI_"))]
                self.assertEqual(leaked, [])
                for v in self.sentinels.values():
                    self.assertNotIn(v, r["envValues"])
        # Positive control: the registry proxy works during install, so its denials are real.
        self.assertTrue(probes["install"]["proxyRegistry"]["ok"], probes["install"]["proxyRegistry"])
        self.assertFalse(probes["launch"]["proxyRegistry"]["ok"])
        self.assertTrue(probes["install"]["writeRelease"]["ok"], "staged release copy should be writable")
        self.assertFalse(probes["launch"]["writeRelease"]["ok"])
        self.assertIn("deny CONNECT example.com:443", proxy_log)
        h = info["HostConfig"]
        self.assertEqual(h["NetworkMode"], "none")
        self.assertFalse(h["Privileged"])
        self.assertEqual(h["CapDrop"], ["ALL"])
        self.assertTrue(h["ReadonlyRootfs"])
        self.assertIn("no-new-privileges", h["SecurityOpt"])
        self.assertGreater(h["Memory"], 0)
        self.assertGreater(h["PidsLimit"], 0)
        self.assertEqual(info["Config"]["Cmd"][:4], ["timeout", "-s", "KILL", str(runner.LIFETIME)])
        self.assertNotIn(info["Config"]["User"].split(":")[0], ("", "0", "root"))
        self.assertFalse(any("docker.sock" in (m.get("Source") or "") for m in info["Mounts"]))
        writable = sorted(m["Destination"] for m in info["Mounts"] if m["RW"])
        self.assertEqual(writable, ["/work/app"])
        self.assertFalse(any(k.startswith(("AZURE_", "OPENAI_")) for k in info["Config"]["Env"]))
        return probes

    def test_node_hostile(self):
        probes = self.check("hostile-node")
        print("node DNS on internal network:", probes["install"]["netDns"], file=sys.stderr)

    def test_python_hostile(self):
        probes = self.check("hostile-python")
        print("python DNS on internal network:", probes["install"]["netDns"], file=sys.stderr)


if __name__ == "__main__":
    unittest.main()
