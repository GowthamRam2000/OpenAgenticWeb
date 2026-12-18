"""Open intake: take a public GitHub repository we have never seen through clone,
discover, install, launch and checks, running its code only in the sandbox
(conversion/sandbox/runner.py), and report how far it got.

CLI contract (for the integrator wiring /api/onboard/start)
------------------------------------------------------------
  python conversion/intake.py run --repo URL [--rev SHA] --job-dir DIR
                                 (--replay | --live --max-usd N --job-id UUID)
  python conversion/intake.py funnel --set conversion/intake-set.json [--mode static|replay]
                                     [--jobs-root DIR] [--controls JOBDIR ...] [--out PATH]

URL must be https://github.com/OWNER/REPO; SHA is 40 lowercase hex characters
(default: the remote HEAD, or the saved release revision in replay mode).
DIR must be new or empty; it receives events.jsonl, result.json, logs/ and the
disposable checkout. Paths are resolved from studio/.

stdout carries JSON lines only, one per attempted stage, then one "result":
  {"stage": "clone|discover|install|launch|checks|result", "ok": bool,
   "reason": str, "seconds": float, "costUsd": float, ...stage fields}
Stages after the first failure are not emitted. "result" adds furthestStage
(last stage with ok true, or null), failureReason and jobDir.
Exit status: 0 result ok, 1 a stage failed (including invalid-url/invalid-rev,
which are reported as a failed clone stage), 2 --live refused, job-dir-not-empty
or argparse usage error.

funnel stdout: one {"repo", "furthestStage", "reason"} line per repository,
then {"funnel": PATH, "reached": {stage: count}}. Full detail is in the report.
A killed driver leaves at most LIFETIME seconds of containers (in-container
timeout); runner.sweep() removes leftovers when no intake job is running.

reason vocabulary (repository output never appears in events, only in logs/):
  ok, job-dir-not-empty, invalid-url, invalid-rev, clone-failed, too-large, no-saved-recipe,
  revision-mismatch, source-mismatch, unsupported-runtime, install-failed,
  install-timeout, install-killed (in-container timeout or memory limit),
  sandbox-error (Docker itself failed, e.g. a bind mount; not the repository),
  launch-failed, checks-failed, checks-error,
  static:fit, static:unfit:<why>, not-attempted:needs-model-recipe,
  live-refused:not-enabled, live-refused:no-max-usd, live-refused:no-job-id,
  discover-failed, discover-timeout, discover-over-limit (the relay refused a
  request because the budget job's ceiling or the total cap was reached)

Spend: --replay makes zero model calls; it reuses the saved discovery output of
a reviewed release (projects/*.json -> releases/*/recipe.json, tools.js,
manifest.json, run.json) and costUsd is 0. --live refuses unless
OAW_INTAKE_LIVE=1, --max-usd > 0 and --job-id names a budget job (a UUID the
Studio opened with budget.mjs openJob, whose ceiling is the --max-usd the owner
approved). Live discovery runs discover.py in a child process with
--budget-job; its only model route is the paced.py loopback relay, which then
reserves every request against that job through budget.mjs and refuses
(fails closed) when the job is closed, over its ceiling or the ledger cannot be
reached. discover costUsd is what the relay settled. Static funnel mode clones
and reads manifest files without executing anything and without a model.
"""

from pathlib import Path
import argparse, datetime, hashlib, io, json, os, re, secrets, shutil, signal, subprocess, sys, tarfile, time, tomllib

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from sandbox import runner

URL_RE = re.compile(r"https://github\.com/(?!\.+/)[A-Za-z0-9_.-]+/(?!\.+$)[A-Za-z0-9_.-]+")
SHA_RE = re.compile(r"[0-9a-f]{40}")
UUID_RE = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
HERE = Path(__file__).resolve().parent
SOL = STUDIO.parent / "benchmark/sol"
DISCOVER_TIMEOUT = 2100
STAGES = ("clone", "discover", "install", "launch", "checks")
MAX_FILES, MAX_BYTES, MAX_FILE = 60000, 768 << 20, 128 << 20
RELEASE_FILES = ("recipe.json", "tools.js", "manifest.json", "run.json", "requirements.lock")


def live_gate(env, max_usd, job_id=None):
    """Pure gate for --live: None when allowed, else the refusal reason.
    Never satisfied by this module itself; the owner sets OAW_INTAKE_LIVE."""
    if env.get("OAW_INTAKE_LIVE") != "1":
        return "live-refused:not-enabled"
    if max_usd is None or not max_usd > 0:
        return "live-refused:no-max-usd"
    if not isinstance(job_id, str) or not UUID_RE.fullmatch(job_id):
        return "live-refused:no-job-id"
    return None


def git_env(home):
    return {
        "PATH": os.environ.get("PATH", "/usr/bin:/bin"), "HOME": str(home), "LANG": "C",
        "GIT_TERMINAL_PROMPT": "0", "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_LFS_SKIP_SMUDGE": "1",
    }


GIT_SAFE = [
    "-c", "core.hooksPath=" + os.devnull, "-c", "protocol.allow=never",
    "-c", "protocol.https.allow=always", "-c", "credential.helper=", "-c", "core.symlinks=false",
]


def git(repo, *args, env, timeout=600, binary=False):
    return subprocess.run(
        ["git", *GIT_SAFE, "-C", str(repo), *args], env=env, timeout=timeout, check=True,
        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=not binary,
    ).stdout


def remote_head(url, env):
    out = subprocess.run(
        ["git", *GIT_SAFE, "ls-remote", url, "HEAD"], env=env, timeout=60, check=True,
        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True,
    ).stdout.split()
    return out[0] if out and SHA_RE.fullmatch(out[0]) else None


def fetch(url, sha, dest, env, partial=False):
    """Bare fetch of exactly one commit. No checkout, hooks, LFS or credentials."""
    dest.mkdir(parents=True)
    git(dest, "init", "-q", "--bare", env=env)
    git(dest, "remote", "add", "origin", url, env=env)
    if partial:
        for k, v in (("remote.origin.promisor", "true"), ("remote.origin.partialclonefilter", "blob:none"),
                     ("extensions.partialClone", "origin")):
            git(dest, "config", k, v, env=env)
    git(dest, "fetch", "-q", "--depth", "1", "--no-tags", *(["--filter=blob:none"] if partial else []),
        "origin", sha, env=env, timeout=900)
    git(dest, "update-ref", "--no-deref", "HEAD", sha, env=env)
    return git(dest, "rev-parse", "HEAD", env=env).strip() == sha


def extract(repo, sha, dest, env):
    """Regular files only, as the discovery worker extracts them, with size caps."""
    data = git(repo, "archive", sha, env=env, binary=True, timeout=900)
    dest.mkdir()
    with tarfile.open(fileobj=io.BytesIO(data)) as tar:
        members = [m for m in tar.getmembers() if m.isfile()]
        if len(members) > MAX_FILES or sum(m.size for m in members) > MAX_BYTES or any(m.size > MAX_FILE for m in members):
            raise OverflowError
        tar.extractall(dest, members=members, filter="data")


def digest(src):
    """Same source digest the discovery worker records in run.json."""
    h = hashlib.sha256()
    for f in sorted(src.rglob("*")):
        if f.is_file():
            h.update(str(f.relative_to(src)).encode() + hashlib.sha256(f.read_bytes()).digest())
    return h.hexdigest()


def saved_release(url, rev):
    for f in sorted((STUDIO / "projects").glob("*.json")):
        p = json.loads(f.read_text())
        if p.get("repository", "").removesuffix(".git") == url and p.get("release") and (rev is None or p.get("revision") == rev):
            rel = STUDIO / p["release"]
            if all((rel / n).is_file() for n in RELEASE_FILES[:4]):
                return p, rel
    return None, None


class Job:
    def __init__(self, job_dir, quiet=False):
        self.dir = Path(job_dir).resolve()
        if self.dir.exists() and any(self.dir.iterdir()):
            raise FileExistsError("Job directory must be new or empty")
        (self.dir / "logs").mkdir(parents=True)
        self.events, self.quiet, self.repo = [], quiet, None

    def emit(self, stage, ok, reason, started, cost=0.0, **extra):
        ev = dict(stage=stage, ok=ok, reason=reason, seconds=round(time.monotonic() - started, 2), costUsd=cost, **extra)
        self.events.append(ev)
        with (self.dir / "events.jsonl").open("a") as f:
            f.write(json.dumps(ev) + "\n")
        if not self.quiet:
            print(json.dumps(ev), flush=True)
        return ok

    def finish(self, started, **extra):
        passed = [e["stage"] for e in self.events if e["ok"]]
        failed = next((e for e in self.events if not e["ok"]), None)
        ok = failed is None and passed[-1:] == ["checks"]
        reason = "ok" if ok else failed["reason"] if failed else "not-attempted:needs-model-recipe"
        self.emit(
            "result", ok, reason, started, cost=round(sum(e["costUsd"] for e in self.events), 4),
            furthestStage=passed[-1] if passed else None, failureReason=None if ok else reason,
            jobDir=str(self.dir), repository=self.repo, **extra,
        )
        (self.dir / "result.json").write_text(json.dumps(dict(events=self.events, **self.events[-1]), indent=1))
        return ok


def clone_stage(job, url, rev, partial):
    t = time.monotonic()
    job.repo = url
    env = git_env(job.dir / "logs")
    if not URL_RE.fullmatch(url):
        return job.emit("clone", False, "invalid-url", t) and None
    if rev is not None and not SHA_RE.fullmatch(rev):
        return job.emit("clone", False, "invalid-rev", t) and None
    try:
        rev = rev or remote_head(url, env)
        if not rev or not fetch(url, rev, job.dir / "git", env, partial=partial):
            return job.emit("clone", False, "clone-failed", t) and None
        if not partial:
            extract(job.dir / "git", rev, job.dir / "app", env)
    except OverflowError:
        return job.emit("clone", False, "too-large", t) and None
    except (subprocess.SubprocessError, OSError, tarfile.TarError):
        return job.emit("clone", False, "clone-failed", t) and None
    job.emit("clone", True, "ok", t, revision=rev)
    return rev


def replay(job, url, rev):
    started = time.monotonic()
    profile, rel = saved_release(url, rev)
    t = time.monotonic()
    if rev is None and profile:
        rev = profile["revision"]
    rev = clone_stage(job, url, rev, partial=False)
    if not rev:
        return job.finish(started, mode="replay")

    # discover: reuse the saved model output, zero model calls.
    t = time.monotonic()
    if not profile:
        job.emit("discover", False, "no-saved-recipe", t, method="replay")
        return job.finish(started, mode="replay")
    run_meta = json.loads((rel / "run.json").read_text())
    if run_meta.get("revision") != rev or profile["revision"] != rev:
        job.emit("discover", False, "revision-mismatch", t, method="replay")
        return job.finish(started, mode="replay")
    if digest(job.dir / "app") != run_meta.get("source"):
        job.emit("discover", False, "source-mismatch", t, method="replay")
        return job.finish(started, mode="replay")
    recipe = json.loads((rel / "recipe.json").read_text())
    if recipe.get("runtime") not in ("python", "node"):
        job.emit("discover", False, "unsupported-runtime", t, method="replay")
        return job.finish(started, mode="replay")
    release, staged = job.dir / "release", job.dir / "install-release"
    release.mkdir()
    staged.mkdir()
    extras = [Path(a).name for a in recipe["args"] if re.fullmatch(r"\.\./output/[a-zA-Z0-9_-]+\.json", a)]
    for name in (*RELEASE_FILES, *extras):
        if (rel / name).is_file():
            shutil.copyfile(rel / name, release / name)
    for name in ("recipe.json", "requirements.lock"):
        if (rel / name).is_file():
            shutil.copyfile(rel / name, staged / name)
    job.emit("discover", True, "ok", t, method="replay", release=str(rel.relative_to(STUDIO)),
             savedTokens=run_meta.get("usage", {}).get("input_tokens"))
    return sandboxed(job, recipe, started, mode="replay")


def discovery_spend(name):
    """(costUsd, refused) from the relay's record: what it settled against the
    budget job, and whether it refused a request for lack of budget."""
    try:
        stats = json.loads((SOL / "results" / (name + ".pacing.json")).read_text())
        return round(float(stats.get("costUsd", 0)), 4), bool(stats.get("budgetRefused"))
    except (OSError, ValueError, TypeError, AttributeError):
        return 0.0, False


def discover_command(repo, run_id, budget_job):
    # Out of process on purpose: this module never imports the relay or a model client.
    return [sys.executable, str(HERE / "discover.py"), str(repo), run_id, "--budget-job", budget_job]


def live(job, url, rev, budget_job):
    started = time.monotonic()
    rev = clone_stage(job, url, rev, partial=False)
    if not rev:
        return job.finish(started, mode="live")
    t = time.monotonic()
    run_id = str(time.time_ns() // 1000)
    while (STUDIO / "runs" / run_id).exists() or (SOL / "private" / ("discover-" + run_id)).exists():
        run_id = str(int(run_id) + 1)
    with (job.dir / "logs/discover.log").open("w") as log:
        p = subprocess.Popen(discover_command(job.dir / "git", run_id, budget_job), cwd=STUDIO,
                             stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT)
        try:
            code = p.wait(timeout=DISCOVER_TIMEOUT)
        except BaseException as e:
            # Timeout or SIGTERM: discovery stops its model process and relay on SIGTERM.
            p.terminate()
            try:
                p.wait(timeout=30)
            except subprocess.TimeoutExpired:
                p.kill()
                p.wait()
            if not isinstance(e, subprocess.TimeoutExpired):
                raise
            code = None
    cost, refused = discovery_spend("discover-" + run_id)
    out = STUDIO / "runs" / run_id
    if code != 0:
        reason = "discover-timeout" if code is None else "discover-over-limit" if refused else "discover-failed"
        job.emit("discover", False, reason, t, cost=cost, method="model")
        return job.finish(started, mode="live")
    try:
        run_meta = json.loads((out / "run.json").read_text())
        recipe = json.loads((out / "recipe.json").read_text())
    except (OSError, ValueError):
        job.emit("discover", False, "discover-failed", t, cost=cost, method="model")
        return job.finish(started, mode="live")
    if run_meta.get("revision") != rev:
        job.emit("discover", False, "revision-mismatch", t, cost=cost, method="model")
        return job.finish(started, mode="live")
    if digest(job.dir / "app") != run_meta.get("source"):
        job.emit("discover", False, "source-mismatch", t, cost=cost, method="model")
        return job.finish(started, mode="live")
    if recipe.get("runtime") not in ("python", "node") or not isinstance(recipe.get("args", []), list):
        job.emit("discover", False, "unsupported-runtime", t, cost=cost, method="model")
        return job.finish(started, mode="live")
    release, staged = job.dir / "release", job.dir / "install-release"
    release.mkdir()
    staged.mkdir()
    extras = [Path(a).name for a in recipe.get("args", []) if isinstance(a, str) and re.fullmatch(r"\.\./output/[a-zA-Z0-9_-]+\.json", a)]
    for name in (*RELEASE_FILES, *extras):
        f = out / name
        if f.is_file() and not f.is_symlink():
            shutil.copyfile(f, release / name)
    for name in ("recipe.json", "requirements.lock"):
        if (release / name).is_file():
            shutil.copyfile(release / name, staged / name)
    job.emit("discover", True, "ok", t, cost=cost, method="model", discovery=run_id)
    return sandboxed(job, recipe, started, mode="live")


def sandboxed(job, recipe, started, mode):
    token = secrets.token_hex(5)
    label = re.sub(r"[^a-z0-9-]", "-", job.dir.name.lower())[:30].strip("-") or "job"
    release, staged = job.dir / "release", job.dir / "install-release"
    runner.build_image()
    with runner.Sandbox(label, runner.job_mounts(job.dir / "app", staged)) as sb:
        t = time.monotonic()
        code, _ = runner.install(sb, token, log=job.dir / "logs/install.log")
        (job.dir / "logs/proxy.log").write_text(getattr(sb, "proxy_log", ""))
        if code != 0:
            reason = {None: "install-timeout", runner.SANDBOX_ERROR: "sandbox-error",
                      137: "install-killed"}.get(code, "install-failed")
            job.emit("install", False, reason, t)
            return job.finish(started, mode=mode)
        lock = staged / "requirements.lock"
        if not (release / "requirements.lock").exists() and lock.is_file() and not lock.is_symlink() and lock.stat().st_size < 1 << 20:
            text = lock.read_text()
            if all(re.fullmatch(r"[a-zA-Z0-9_.-]+==[a-zA-Z0-9.+_-]+", l) for l in text.splitlines()):
                (release / "requirements.lock").write_text(text)
        job.emit("install", True, "ok", t, network="registry-proxy")

        t = time.monotonic()
        sb.mounts = runner.job_mounts(job.dir / "app", release)
        reason = "launch-failed"
        try:
            ok, why, url = runner.launch(sb, recipe)
        except ValueError:
            ok, why, url = False, "invalid launch plan", None
        except subprocess.CalledProcessError:
            ok, why, url, reason = False, "docker run failed", None, "sandbox-error"
        (job.dir / "logs/app.log").write_text(sb.logs("app")[-200000:])
        if not ok:
            job.emit("launch", False, reason, t, network="none", detail=why[:40])
            return job.finish(started, mode=mode)
        job.emit("launch", True, "ok", t, network="none")

        t = time.monotonic()
        try:
            p = subprocess.run(
                ["node", str(Path(__file__).resolve().parent / "sandbox/checks.mjs"), url, str(release), token],
                cwd=STUDIO, timeout=300, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            )
            (job.dir / "logs/checks.log").write_text(p.stdout[-100000:] + p.stderr[-100000:])
            res = json.loads(p.stdout.strip().splitlines()[-1])
        except (subprocess.SubprocessError, ValueError, IndexError):
            job.emit("checks", False, "checks-error", t)
            return job.finish(started, mode=mode)
        (job.dir / "logs/checks.json").write_text(json.dumps(res, indent=1))
        job.emit("checks", bool(res.get("ok")), "ok" if res.get("ok") else "checks-failed", t,
                 tier=res.get("tier"), passed=res.get("passed"), total=len(res.get("checks", [])),
                 seeded=res.get("seeded"), blockedRequests=res.get("blocked"))
    return job.finish(started, mode=mode)


# ---- static stack detection (no model, no install, no execution) ----

NATIVE = {"sqlite3", "better-sqlite3", "bcrypt", "sharp", "canvas", "node-sass", "argon2", "leveldown", "re2"}
FRONTEND = {"react", "vue", "@angular/core", "svelte", "next", "nuxt", "vite", "webpack", "@sveltejs/kit"}


def read_blob(repo, sha, path, env, limit=256 << 10):
    data = git(repo, "cat-file", "blob", f"{sha}:{path}", env=env, binary=True, timeout=120)
    return data[:limit].decode("utf8", "replace")


def detect(repo, sha, env):
    files = git(repo, "ls-tree", "-r", "--name-only", "-z", sha, env=env, timeout=300).split("\0")
    top = {f for f in files if f and "/" not in f}
    d = {"files": len([f for f in files if f])}
    other = [k for k, n in (("php", "composer.json"), ("go", "go.mod"), ("ruby", "Gemfile"),
                            ("rust", "Cargo.toml"), ("java", "pom.xml")) if n in top]
    d["dockerfile"] = "Dockerfile" in top or any(f.endswith("docker-compose.yml") for f in top)
    if top & {"pyproject.toml", "setup.py", "setup.cfg"}:
        d["stack"] = "python"
        scripts, installable, requires = [], False, None
        if "pyproject.toml" in top:
            try:
                py = tomllib.loads(read_blob(repo, sha, "pyproject.toml", env))
            except tomllib.TOMLDecodeError:
                py = {}
            proj = py.get("project", {})
            installable |= bool(proj) or "build-system" in py
            scripts += list(proj.get("scripts", {}))
            scripts += list(py.get("tool", {}).get("poetry", {}).get("scripts", {}))
            requires = proj.get("requires-python")
        for n in ("setup.py", "setup.cfg"):
            if n in top:
                installable = True
                if "console_scripts" in read_blob(repo, sha, n, env):
                    scripts.append("(console_scripts in " + n + ")")
        d.update(installable=installable, consoleScripts=scripts[:10], requiresPython=requires,
                 django="manage.py" in top)
        if not installable:
            return d, "static:unfit:not-installable"
        if not scripts:
            return d, "static:unfit:no-console-entry"
        return d, "static:fit"
    if "package.json" in top:
        d["stack"] = "node"
        try:
            pkg = json.loads(read_blob(repo, sha, "package.json", env))
        except ValueError:
            return d, "static:unfit:invalid-package-json"
        deps = {**pkg.get("dependencies", {}), **pkg.get("devDependencies", {})}
        scripts = pkg.get("scripts", {})
        start = scripts.get("start", "")
        # Follow one level of `npm run X` / `node --run X` indirection.
        hop = re.search(r"(?:npm run|node --run|pnpm|yarn)\s+([\w:-]+)", start)
        command = scripts.get(hop.group(1), start) if hop else start
        tokens = [t for t in command.split() if re.fullmatch(r"[\w./-]+", t) and not t.startswith("-")]
        tracked = set(files)

        def js(t):
            t = t.removeprefix("./")
            return t if t in tracked and re.search(r"\.[cm]?js$", t) else t + ".js" if t + ".js" in tracked else None

        entry = next((js(t) for t in tokens[1:] if tokens[:1] == ["node"] and js(t)), None)
        if not entry and pkg.get("main"):
            entry = js(pkg["main"])
        d.update(
            workspaces=bool(pkg.get("workspaces")) or "pnpm-workspace.yaml" in top or "lerna.json" in top,
            start=start[:80], entry=entry, engines=pkg.get("engines", {}).get("node"),
            lockfile=next((n for n in ("package-lock.json", "yarn.lock", "pnpm-lock.yaml") if n in top), None),
            native=sorted(NATIVE & set(pkg.get("dependencies", {}))),
            frontend=sorted(FRONTEND & set(deps)), build="build" in pkg.get("scripts", {}),
            typescript="tsconfig.json" in top,
        )
        if d["workspaces"]:
            return d, "static:unfit:monorepo"
        if d["build"] and (d["frontend"] or d["typescript"]):
            return d, "static:unfit:needs-build-step"
        if not entry:
            return d, "static:unfit:no-tracked-js-entry"
        return d, "static:fit"
    d["stack"] = other[0] if other else "unknown"
    return d, "static:unfit:unsupported-stack"


def static(job, url, rev):
    started = time.monotonic()
    rev = clone_stage(job, url, rev, partial=True)
    if not rev:
        return job.finish(started, mode="static")
    t = time.monotonic()
    try:
        d, verdict = detect(job.dir / "git", rev, git_env(job.dir / "logs"))
    except (subprocess.SubprocessError, OSError):
        job.emit("discover", False, "clone-failed", t, method="static-heuristic")
        return job.finish(started, mode="static")
    job.emit("discover", verdict == "static:fit", verdict, t, method="static-heuristic", detected=d)
    return job.finish(started, mode="static")


def funnel(args):
    entries = json.loads(Path(args.set).read_text())
    root = Path(args.jobs_root or STUDIO / "runs/intake" / ("funnel-" + datetime.datetime.now().strftime("%Y%m%d-%H%M%S")))
    rows = []
    for e in entries["repos"]:
        job = Job(root / re.sub(r"[^A-Za-z0-9_.-]", "-", e["name"]), quiet=True)
        if args.mode == "static":
            static(job, e["repository"], e["revision"])
        else:
            replay(job, e["repository"], e["revision"])
        r = job.events[-1]
        disc = next((x for x in job.events if x["stage"] == "discover"), {})
        rows.append(dict(
            name=e["name"], language=e["language"], repository=e["repository"], revision=e["revision"],
            furthestStage=r["furthestStage"], failureReason=r["failureReason"], costUsd=r["costUsd"],
            humanMinutes=e.get("humanMinutes"), seconds=round(sum(x["seconds"] for x in job.events[:-1]), 2),
            detected=disc.get("detected"), stages=job.events[:-1],
        ))
        print(json.dumps({"repo": e["name"], "furthestStage": r["furthestStage"], "reason": r["failureReason"]}), flush=True)
    controls = []
    for c in args.controls or []:
        res = json.loads((Path(c) / "result.json").read_text())
        controls.append(dict(
            repository=res.get("repository"), seen=True, mode=res.get("mode"), furthestStage=res["furthestStage"],
            failureReason=res["failureReason"], costUsd=res["costUsd"],
            stages=[{k: v for k, v in ev.items() if k != "jobDir"} for ev in res["events"][:-1]],
        ))
    reached = {s: sum(1 for r in rows if r["furthestStage"] and STAGES.index(r["furthestStage"]) >= i)
               for i, s in enumerate(STAGES)}
    report = dict(
        generated=datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        mode=args.mode, set=str(Path(args.set).resolve().relative_to(STUDIO)),
        note=("static mode: clone plus static stack detection from manifest files only; no model call, no install, "
              "no execution. 'discover' here is a heuristic recipe-fit verdict, not model discovery. Install, launch "
              "and checks are not attempted (reason not-attempted:needs-model-recipe) because a recipe needs model "
              "discovery and no spend is authorised." if args.mode == "static" else "replay mode: saved recipes only."),
        spendUsd=round(sum(r["costUsd"] for r in rows), 4),
        summary=dict(
            repos=len(rows), reached=reached, discoverMethod="static-heuristic" if args.mode == "static" else "replay",
            byLanguage={lang: dict(repos=sum(r["language"] == lang for r in rows),
                                   discoverFit=sum(r["language"] == lang and r["furthestStage"] == "discover" for r in rows))
                        for lang in sorted({r["language"] for r in rows})},
            failureReasons={k: sum(r["failureReason"] == k for r in rows) for k in sorted({r["failureReason"] or "ok" for r in rows})},
            humanMinutesRecorded=sum(r["humanMinutes"] is not None for r in rows),
        ),
        repos=rows, controls=controls,
    )
    out = Path(args.out or STUDIO / "reports/intake-funnel.json")
    out.write_text(json.dumps(report, indent=1) + "\n")
    print(json.dumps({"funnel": str(out), "reached": reached}), flush=True)
    return 0


def on_term(signum, frame):
    # Turn SIGTERM into SystemExit so the Sandbox context manager removes containers.
    raise SystemExit(143)


def main(argv=None):
    signal.signal(signal.SIGTERM, on_term)
    ap = argparse.ArgumentParser(description="Open intake for unseen repositories")
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("--repo", required=True)
    r.add_argument("--rev")
    r.add_argument("--job-dir", required=True)
    m = r.add_mutually_exclusive_group(required=True)
    m.add_argument("--replay", action="store_true")
    m.add_argument("--live", action="store_true")
    r.add_argument("--max-usd", type=float)
    r.add_argument("--job-id", help="open Studio budget job every live model request reserves against")
    f = sub.add_parser("funnel")
    f.add_argument("--set", required=True)
    f.add_argument("--mode", choices=("static", "replay"), default="static")
    f.add_argument("--jobs-root")
    f.add_argument("--controls", nargs="*")
    f.add_argument("--out")
    args = ap.parse_args(argv)
    os.chdir(STUDIO)
    if args.cmd == "funnel":
        return funnel(args)
    repo = args.repo.removesuffix(".git")
    if args.live:
        reason = live_gate(os.environ, args.max_usd, args.job_id)
        if reason:
            print(json.dumps(dict(stage="result", ok=False, reason=reason, seconds=0, costUsd=0,
                                  furthestStage=None, failureReason=reason)), flush=True)
            return 2
    try:
        job = Job(args.job_dir)
    except FileExistsError:
        print(json.dumps(dict(stage="result", ok=False, reason="job-dir-not-empty", seconds=0, costUsd=0,
                              furthestStage=None, failureReason="job-dir-not-empty")), flush=True)
        return 2
    if args.live:
        return 0 if live(job, repo, args.rev, args.job_id) else 1
    return 0 if replay(job, repo, args.rev) else 1


if __name__ == "__main__":
    sys.exit(main())
