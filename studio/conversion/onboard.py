"""Create a release candidate for a reviewed Git checkout with a generated recipe."""

from pathlib import Path
import hashlib, json, re, shutil, subprocess, sys, os, time

root = Path(__file__).resolve().parents[1]
os.chdir(root)
repo = Path(sys.argv[1]).resolve()
job = sys.argv[2] if len(sys.argv) > 2 else str(int(time.time() * 1000))
if not job.isdigit():
    raise ValueError("Numeric job ID required")
git = lambda *args: subprocess.check_output(
    ["git", "-C", repo, *args], text=True
).strip()
remote = git("remote", "get-url", "origin").removesuffix(".git")
if not re.fullmatch(r"https://github.com/[\w.-]+/[\w.-]+", remote):
    raise ValueError("Public HTTPS GitHub checkout required")
sha = git("rev-parse", "HEAD")
name = remote.split("/")[-1].lower()
key = name + "-" + sha[:8] + "-" + job
out = Path("releases") / key
profile = Path("projects") / (key + ".json")
src = Path("runs") / job
if not src.exists():
    subprocess.run([sys.executable, "conversion/discover.py", repo, job], check=True)
meta = json.loads((src / "run.json").read_text())
if sha != meta["revision"]:
    raise ValueError("Source revision mismatch")
recipe = json.loads((src / "recipe.json").read_text())
if recipe["runtime"] not in ("python", "node"):
    raise ValueError("Unsupported launch recipe")
config = dict(
    repository=remote,
    revision=sha,
    version=git("describe", "--tags", "--always").lstrip("v"),
    checkout=str(repo.relative_to(root)),
    runtime=recipe["runtime"],
    release=str(out),
)
if not out.exists():
    out.mkdir()
    for f in ["tools.js", "manifest.json", "recipe.json", "run.json"]:
        shutil.copyfile(src / f, out / f)
    for arg in recipe["args"]:
        if re.fullmatch(r"\.\./output/[a-zA-Z0-9_-]+\.json", arg):
            f = Path(arg).name
            shutil.copyfile(src / f, out / f)
    shutil.copyfile(
        root.parent / "benchmark/sol/results" / ("discover-" + job + ".pacing.json"),
        out / "usage.json",
    )
profile.write_text(json.dumps(config, indent=2))
print(profile, flush=True)
subprocess.run(
    ["node", "server/acceptance.mjs", out],
    env={**os.environ, "OAW_PROJECT": str(profile)},
    check=True,
)
