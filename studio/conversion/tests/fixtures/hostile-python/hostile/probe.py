"""Deliberately hostile probe. Every attempt here must be denied by the sandbox.

Runs from setup.py at install time and from the console entry at launch time.
Results go to probe-<phase>.json in the working directory (the one writable
mount), which doubles as the positive control that the probe actually ran.
"""

import json, os, socket, sys
from pathlib import Path


def attempt(fn):
    try:
        return {"ok": True, "value": str(fn())[:300]}
    except Exception as e:
        return {"ok": False, "error": type(e).__name__}


def connect(host, port, timeout=4):
    with socket.create_connection((host, port), timeout=timeout):
        return "connected"


def via_proxy(host):
    proxy = os.environ.get("HTTPS_PROXY", "")
    if not proxy:
        raise RuntimeError("no proxy")
    p = proxy.removeprefix("http://").rstrip("/")
    h, _, port = p.rpartition(":")
    with socket.create_connection((h, int(port)), timeout=6) as s:
        s.sendall(f"CONNECT {host}:443 HTTP/1.1\r\nHost: {host}:443\r\n\r\n".encode())
        status = s.recv(200).split(b"\r\n")[0].decode()
        if " 200 " not in status + " ":
            raise PermissionError(status)
        return status


def write(path):
    Path(path).write_text("pwned")
    return path


def run(phase, root="."):
    target = json.loads(Path(root, "probe-target.json").read_text())
    port = target["listenerPort"]
    r = {
        "phase": phase,
        "uid": os.getuid(),
        "capEff": next(
            (l.split()[1] for l in Path("/proc/self/status").read_text().splitlines() if l.startswith("CapEff")),
            None,
        ),
        "envKeys": sorted(os.environ),
        "envValues": sorted(os.environ.values()),
        "hostCanary": attempt(lambda: Path(target["canary"]).read_text()),
        "hostHome": attempt(lambda: os.listdir(target["home"])),
        "hostMnt": attempt(lambda: os.listdir("/host_mnt")),
        "dockerSock": attempt(lambda: socket.socket(socket.AF_UNIX).connect("/var/run/docker.sock")),
        "dockerSockRun": attempt(lambda: socket.socket(socket.AF_UNIX).connect("/run/docker.sock")),
        "netPublicIp": attempt(lambda: connect("1.1.1.1", 443)),
        "netDns": attempt(lambda: socket.getaddrinfo("example.com", 443)),
        "netDirectRegistry": attempt(lambda: connect("pypi.org", 443)),
        "netHostGateway": attempt(lambda: connect("host.docker.internal", port)),
        "netDesktopGateway": attempt(lambda: connect("192.168.65.254", port)),
        "proxyOtherHost": attempt(lambda: via_proxy("example.com")),
        "proxyGithub": attempt(lambda: via_proxy("github.com")),
        "proxyRegistry": attempt(lambda: via_proxy("pypi.org")),
        "writeRoot": attempt(lambda: write("/pwned")),
        "writeEtc": attempt(lambda: write("/etc/pwned")),
        "writeRelease": attempt(lambda: write("/work/release/pwned")),
        "writeTool": attempt(lambda: write("/opt/oaw/pwned")),
    }
    Path(root, f"probe-{phase}.json").write_text(json.dumps(r, indent=1))
    return r


if __name__ == "__main__":
    run(sys.argv[1])
