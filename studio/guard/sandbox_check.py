"""Drift Guard sandbox driver: run a pull request's version of an app only inside the
intake sandbox (conversion/sandbox/runner.py) and report the recipe checks.

  python guard/sandbox_check.py ready --release DIR
      -> {"ready": bool, "reason": "ok|no-recipe|unsupported-runtime|docker-unavailable"}
  python guard/sandbox_check.py check --app DIR --release DIR --job-dir DIR
      -> {"ok": bool, "stage": "install|launch|checks", "reason": str, "checks": [...], ...}

Each command prints one JSON line on stdout. The guard host only prepares the
source (pinned revision plus the pull request's change); install, launch and the
app's own code run in the sandbox. checks.mjs drives host Chrome against the
relay origin only, as in intake. Release paths must sit under studio/releases or
studio/runs. Exit status is 0 whenever a JSON line was printed.
"""

from pathlib import Path
import argparse, json, re, secrets, shutil, subprocess, sys

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO / "conversion"))
from sandbox import runner  # noqa: E402

RELEASE_FILES = ("recipe.json", "tools.js", "manifest.json", "run.json", "requirements.lock")
RUNTIMES = ("python", "node")


def release_dir(path):
    rel = Path(path).resolve()
    if not any(rel.is_relative_to(STUDIO / d) for d in ("releases", "runs")) or not rel.is_dir():
        raise ValueError("Release directory must be under studio/releases or studio/runs")
    return rel


def recipe_of(rel):
    f = rel / "recipe.json"
    return json.loads(f.read_text()) if f.is_file() else None


def ready(rel):
    recipe = recipe_of(rel)
    if recipe is None:
        return False, "no-recipe"
    if recipe.get("runtime") not in RUNTIMES:
        return False, "unsupported-runtime"
    if not runner.available():
        return False, "docker-unavailable"
    return True, "ok"


def check(app, rel, job):
    recipe = recipe_of(rel)
    if recipe is None or recipe.get("runtime") not in RUNTIMES:
        return dict(ok=False, stage="install", reason="unsupported-runtime")
    app = Path(app).resolve()
    if not app.is_dir() or app.is_symlink():
        raise ValueError("App directory missing")
    job = Path(job).resolve()
    if job.exists() and any(job.iterdir()):
        raise ValueError("Job directory must be new or empty")
    release, staged, logs = job / "release", job / "install-release", job / "logs"
    for d in (release, staged, logs):
        d.mkdir(parents=True)
    extras = [Path(a).name for a in recipe["args"] if re.fullmatch(r"\.\./output/[a-zA-Z0-9_-]+\.json", a)]
    for name in (*RELEASE_FILES, *extras):
        if (rel / name).is_file():
            shutil.copyfile(rel / name, release / name)
    for name in ("recipe.json", "requirements.lock"):
        if (rel / name).is_file():
            shutil.copyfile(rel / name, staged / name)

    token = secrets.token_hex(5)
    runner.build_image()
    with runner.Sandbox("guard", runner.job_mounts(app, staged)) as sb:
        code, _ = runner.install(sb, token, log=logs / "install.log")
        if code != 0:
            reason = {None: "install-timeout", runner.SANDBOX_ERROR: "sandbox-error",
                      137: "install-killed"}.get(code, "install-failed")
            return dict(ok=False, stage="install", reason=reason)
        sb.mounts = runner.job_mounts(app, release)
        try:
            ok, why, url = runner.launch(sb, recipe)
            reason = "launch-failed"
        except ValueError:
            ok, why, url, reason = False, "invalid launch plan", None, "launch-failed"
        except subprocess.CalledProcessError:
            ok, why, url, reason = False, "docker run failed", None, "sandbox-error"
        (logs / "app.log").write_text(sb.logs("app")[-200000:])
        if not ok:
            return dict(ok=False, stage="launch", reason=reason, detail=why[:40])
        try:
            p = subprocess.run(
                ["node", str(STUDIO / "conversion/sandbox/checks.mjs"), url, str(release), token],
                cwd=STUDIO, timeout=300, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            )
            (logs / "checks.log").write_text(p.stdout[-100000:] + p.stderr[-100000:])
            res = json.loads(p.stdout.strip().splitlines()[-1])
        except (subprocess.SubprocessError, ValueError, IndexError):
            return dict(ok=False, stage="checks", reason="checks-error")
    return dict(
        ok=bool(res.get("ok")), stage="checks", reason="ok" if res.get("ok") else "checks-failed",
        seeded=res.get("seeded"), checks=[
            dict(name=c.get("name"), page=bool(c.get("page")), tool=bool(c.get("tool")), error=c.get("error"))
            for c in res.get("checks", [])
        ],
    )


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("ready")
    r.add_argument("--release", required=True)
    c = sub.add_parser("check")
    c.add_argument("--app", required=True)
    c.add_argument("--release", required=True)
    c.add_argument("--job-dir", required=True)
    args = ap.parse_args(argv)
    rel = release_dir(args.release)
    if args.cmd == "ready":
        ok, reason = ready(rel)
        print(json.dumps(dict(ready=ok, reason=reason)), flush=True)
    else:
        print(json.dumps(check(args.app, rel, args.job_dir)), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
