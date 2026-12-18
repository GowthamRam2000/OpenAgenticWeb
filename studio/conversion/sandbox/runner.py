"""Run unseen repository code only inside locked-down, disposable containers.

Isolation, per job:
- Every container: non-root host uid (10001 if the host user is root), read-only
  root filesystem, all capabilities dropped, no-new-privileges, default seccomp,
  memory/CPU/pids limits, a host-enforced wall-clock timeout, tmpfs /tmp, only
  the variables passed explicitly via `env` (never `-e NAME` or an env file), no
  Docker socket and no host path except the mounts named by the caller.
- Install phase ("registry" network): the container joins an `--internal`
  network whose only peer is an allowlisting CONNECT proxy (proxy.py) in a
  second container. Only HTTPS to the registry hosts in REGISTRIES is relayed,
  and only to globally routable addresses. Install hooks (setup.py, build
  backends, npm lifecycle scripts) do run here.
- Launch phase: a new container with `--network none`. The host reaches the app
  through `docker exec -i ... bridge.py`, a stdin/stdout pipe to the
  container's loopback port, published only on 127.0.0.1 of the host.

Limits: registry hosts are reachable by install hooks and could carry data out
through request paths or package publication with attacker credentials; the
proxy vets the CONNECT host name and resolved address, not what travels inside
TLS, so other tenants on the same CDN addresses may be reachable; external DNS
lookups failed on the internal network in both runtimes (Docker 29.10.1,
Desktop), which is measured, not guaranteed; the 1536m /tmp tmpfs counts
against the 2g memory limit; native npm addons build from source through
npm_config_* env settings that npm 11 warns it will drop; the work dir is
writable and its contents are untrusted when read back on the host; page JS of
the app runs in host Chrome during checks (origin-pinned, see checks.mjs);
containers share the Docker Desktop VM kernel, so a kernel escape is out of
scope. Each container also carries an in-container `timeout -s KILL`, so a
killed driver leaves nothing running beyond LIFETIME; networks need sweep().
"""

from pathlib import Path
import hashlib, os, re, secrets, socket, subprocess, threading, time, urllib.request

HERE = Path(__file__).resolve().parent
# Tag by content so a changed Dockerfile or helper always rebuilds.
IMAGE = "oaw-intake-sandbox:" + hashlib.sha256(
    b"".join((HERE / f).read_bytes() for f in ("Dockerfile", "bridge.py", "proxy.py"))
).hexdigest()[:12]
LABEL = "oaw.intake"
REGISTRIES = ("pypi.org", "files.pythonhosted.org", "registry.npmjs.org")
PORTS = range(5100, 5200)
SANDBOX_ERROR = 125
LIFETIME = 1800  # seconds any long-running container may live


def docker(*args, timeout=120, check=True, **kw):
    return subprocess.run(
        ["docker", *args], timeout=timeout, check=check, text=True,
        stdout=kw.pop("stdout", subprocess.PIPE), stderr=kw.pop("stderr", subprocess.STDOUT), **kw,
    )


def build_image():
    if docker("image", "inspect", IMAGE, check=False).returncode:
        docker("build", "-q", "--label", LABEL + "=image", "-t", IMAGE, str(HERE), timeout=1800)
    return IMAGE


def user():
    return "10001:10001" if os.getuid() == 0 else f"{os.getuid()}:{os.getgid()}"


class Sandbox:
    def __init__(self, job, mounts=(), memory="2g", cpus="2"):
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,40}", job):
            raise ValueError("Invalid job label")
        self.job = job + "-" + secrets.token_hex(3)
        self.mounts = list(mounts)
        self.limits = ["--memory", memory, "--memory-swap", memory, "--cpus", cpus]
        self.relays = []

    def name(self, part):
        return f"oaw-intake-{self.job}-{part}"

    def base(self, part, network, env, writable_ro=False):
        args = [
            "run", "--name", self.name(part), "--label", f"{LABEL}={self.job}",
            "--network", network, "--read-only", "--cap-drop", "ALL",
            "--security-opt", "no-new-privileges", "--pids-limit", "512",
            *self.limits, "--user", user(), "--init",
            "--tmpfs", "/tmp:rw,exec,nosuid,nodev,size=1536m,mode=1777",
        ]
        for host, inside, ro in self.mounts:
            if not Path(host).exists() or Path(host).is_symlink():
                raise ValueError("Mount source missing or a link")
            ro = ro or writable_ro
            args += ["--mount", f"type=bind,src={Path(host).resolve()},dst={inside}" + (",readonly" if ro else "")]
        for k, v in (env or {}).items():
            if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", k) or "\n" in v:
                raise ValueError("Invalid environment entry")
            args += ["--env", f"{k}={v}"]
        return args

    def run(self, part, argv, network="none", env=None, timeout=600, log=None):
        """Run one phase to completion; returns (exit code or None on timeout, output)."""
        proxy_env = {}
        if network == "registry":
            network = self.open_registry()
            proxy = f"http://{self.name('proxy')}:3128"
            proxy_env = {k: proxy for k in ("HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "npm_config_https_proxy", "npm_config_proxy")}
        elif network != "none":
            raise ValueError("Unknown network mode")
        try:
            # The in-container timeout holds even if this driver dies; the host one is a backstop.
            cmd = ["docker", *self.base(part, network, {**(env or {}), **proxy_env}), IMAGE,
                   "timeout", "-s", "KILL", str(timeout), *argv]
            for attempt in range(2):
                try:
                    p = subprocess.run(cmd, timeout=timeout + 30, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, errors="replace")
                    code, out = p.returncode, p.stdout
                except subprocess.TimeoutExpired as e:
                    code, out = None, (e.stdout or b"").decode("utf8", "replace") if isinstance(e.stdout, bytes) else (e.stdout or "")
                docker("rm", "-f", self.name(part), check=False)
                # 125 is Docker itself (daemon, mount), not the repository; Docker Desktop can
                # briefly reject a bind path that was deleted and recreated.
                if code != SANDBOX_ERROR or attempt:
                    break
                time.sleep(3)
            if log:
                Path(log).write_text(out[-200000:])
            return code, out
        finally:
            if proxy_env:
                self.close_registry()

    def open_registry(self):
        internal, egress = self.name("int"), self.name("ext")
        docker("network", "create", "--internal", "--label", f"{LABEL}={self.job}", internal)
        docker("network", "create", "--label", f"{LABEL}={self.job}", egress)
        saved, self.mounts = self.mounts, []
        try:
            docker(*self.base("proxy", egress, {}), "-d", IMAGE, "timeout", "-s", "KILL", str(LIFETIME),
                   "python3", "/opt/oaw/proxy.py", ",".join(REGISTRIES))
        finally:
            self.mounts = saved
        docker("network", "connect", internal, self.name("proxy"))
        for _ in range(100):
            if "ready" in docker("logs", self.name("proxy"), check=False).stdout:
                return internal
            time.sleep(0.1)
        raise RuntimeError("Registry proxy did not start")

    def close_registry(self):
        self.proxy_log = docker("logs", self.name("proxy"), check=False).stdout
        docker("rm", "-f", self.name("proxy"), check=False)
        for n in ("int", "ext"):
            docker("network", "rm", self.name(n), check=False)

    def start(self, part, argv, env=None):
        """Start a long-running, network-less container."""
        args = self.base(part, "none", env)
        args.insert(1, "-d")
        docker(*args, IMAGE, "timeout", "-s", "KILL", str(LIFETIME), *argv)
        return self.name(part)

    def running(self, part):
        r = docker("inspect", "-f", "{{.State.Running}}", self.name(part), check=False)
        return r.stdout.strip() == "true"

    def logs(self, part):
        return docker("logs", self.name(part), check=False).stdout

    def relay(self, part, port):
        """Publish the container's loopback port on 127.0.0.1:51xx of the host."""
        srv = None
        for host_port in PORTS:
            try:
                srv = socket.create_server(("127.0.0.1", host_port))
                break
            except OSError:
                continue
        if not srv:
            raise RuntimeError("No free port in 5100-5199")
        container = self.name(part)

        def serve(client):
            p = subprocess.Popen(
                ["docker", "exec", "-i", container, "python3", "/opt/oaw/bridge.py", str(port)],
                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, bufsize=0,
            )

            def up():
                try:
                    while data := client.recv(65536):
                        p.stdin.write(data)
                except OSError:
                    pass
                finally:
                    try:
                        p.stdin.close()
                    except OSError:
                        pass

            threading.Thread(target=up, daemon=True).start()
            try:
                while data := p.stdout.read(65536):
                    client.sendall(data)
            except OSError:
                pass
            finally:
                client.close()
                p.kill()
                p.wait()
                p.stdout.close()

        def accept():
            while True:
                try:
                    c, _ = srv.accept()
                except OSError:
                    return
                threading.Thread(target=serve, args=(c,), daemon=True).start()

        threading.Thread(target=accept, daemon=True).start()
        self.relays.append(srv)
        return host_port

    def wait_http(self, part, url, seconds=90):
        end = time.monotonic() + seconds
        last = "no response"
        while time.monotonic() < end:
            if not self.running(part):
                return False, "exited"
            try:
                with urllib.request.build_opener(NoRedirect).open(url, timeout=5) as r:
                    r.read()
                    return True, "HTTP " + str(r.status)
            except urllib.error.HTTPError as e:
                if e.code >= 400:
                    return False, "HTTP " + str(e.code)
                last = "HTTP " + str(e.code)
            except OSError as e:
                last = type(e).__name__
            time.sleep(0.5)
        return False, "timeout " + last

    def cleanup(self):
        for s in self.relays:
            s.close()
        ids = docker("ps", "-aq", "--filter", f"label={LABEL}={self.job}", check=False).stdout.split()
        if ids:
            docker("rm", "-f", *ids, check=False)
        nets = docker("network", "ls", "-q", "--filter", f"label={LABEL}={self.job}", check=False).stdout.split()
        if nets:
            docker("network", "rm", *nets, check=False)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.cleanup()


STUDIO = HERE.parents[1]
APP_PORT = 8080


def job_mounts(app, release):
    """Work dir read-write; the release copy is writable only in its install form."""
    return [
        (app, "/work/app", False),
        (release, "/work/release", False),
        (STUDIO / "conversion/recipe.py", "/opt/oaw/recipe.py", True),
        (STUDIO / "server/loopback.cjs", "/opt/oaw/loopback.cjs", True),
    ]


def install(sb, token, timeout=900, log=None):
    """Seed and install through the unchanged recipe executor, registry egress only."""
    return sb.run(
        "install", ["python3", "/opt/oaw/recipe.py", "/work/app", "/work/release", token],
        network="registry", timeout=timeout, log=log,
    )


def launch_argv(recipe):
    exe, args, path = recipe["executable"], recipe["args"], recipe["path"]
    node = recipe["runtime"] == "node"
    # Same launch-plan validation as server/runtime.mjs.
    if (
        not re.fullmatch(r"(?:[\w-]+/)*[\w-]+\.[cm]?js", exe)
        if node
        else not re.fullmatch(r"[a-zA-Z][\w-]*", exe) or "{host}" not in args or "{port}" not in args
    ):
        raise ValueError("Invalid entry point")
    if any(
        not re.fullmatch(r"\.\./output/[a-zA-Z0-9_-]+\.json", a) and not re.fullmatch(r"[-a-zA-Z0-9_{}.=]+", a)
        for a in args
    ) or not re.fullmatch(r"/[a-zA-Z0-9_./%-]*", path) or path.startswith("//"):
        raise ValueError("Review the launch plan")
    mapped = [
        "/work/release/" + a[10:] if a.startswith("../output/")
        else "127.0.0.1" if a == "{host}" else str(APP_PORT) if a == "{port}" else a
        for a in args
    ]
    if node:
        return ["node", "--require", "/opt/oaw/loopback.cjs", "/work/app/" + exe, *mapped]
    return ["/work/app/.venv/bin/" + exe, *mapped]


def launch(sb, recipe, seconds=90):
    """Start the app network-less, relay it to 127.0.0.1:51xx, wait for the first screen."""
    sb.mounts = [(h, i, ro or i == "/work/release") for h, i, ro in sb.mounts]
    sb.start("app", launch_argv(recipe), env={
        "HOST": "127.0.0.1", "PORT": str(APP_PORT), "LANG": "C.UTF-8", "HOME": "/tmp/home",
        "PATH": "/work/app/.venv/bin:/usr/local/bin:/usr/bin:/bin",
    })
    port = sb.relay("app", APP_PORT)
    url = f"http://127.0.0.1:{port}"
    ok, why = sb.wait_http("app", url + recipe["path"], seconds)
    return ok, why, url


def sweep():
    """Remove every intake container and network. Only safe when no intake job is running."""
    ids = docker("ps", "-aq", "--filter", "label=" + LABEL, check=False).stdout.split()
    ids = [i for i in ids if docker("inspect", "-f", "{{index .Config.Labels \"%s\"}}" % LABEL, i, check=False).stdout.strip() != "image"]
    if ids:
        docker("rm", "-f", *ids, check=False)
    nets = docker("network", "ls", "-q", "--filter", "label=" + LABEL, check=False).stdout.split()
    if nets:
        docker("network", "rm", *nets, check=False)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kw):
        return None


def available():
    try:
        return docker("info", "--format", "{{.ServerVersion}}", timeout=20, check=False).returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False
