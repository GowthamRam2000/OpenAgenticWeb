"""Archive only tracked files with the verified patch. No runtime database or credentials."""

import json, subprocess, sys, tempfile, zipfile, hashlib
from pathlib import Path

profile = json.loads(Path(sys.argv[1]).read_text())
release = Path(sys.argv[2])
state = json.loads((release / "state.json").read_text())
patch = (release / "conversion.patch").resolve()
if (
    not state.get("verified")
    or state["revision"] != profile["revision"]
    or hashlib.sha256(patch.read_bytes()).hexdigest() != state["digest"]
):
    raise ValueError("Unverified patch")
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    src = root / "app"
    src.mkdir()
    archive = subprocess.check_output(
        ["git", "-C", profile["checkout"], "archive", state["revision"]]
    )
    subprocess.run(["tar", "-x", "-C", src], input=archive, check=True)
    subprocess.run(["git", "apply", "--no-index", patch], cwd=src, check=True)
    with zipfile.ZipFile(root / "bundle.zip", "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(src.rglob("*")):
            if f.is_file() and not f.is_symlink():
                z.write(f, f.relative_to(root))
        for name in [
            "manifest.json",
            "state.json",
            "conversion.patch",
            "run.json",
            "recipe.json",
            "requirements.lock",
            "usage.json",
        ]:
            if (release / name).is_file():
                z.write(release / name, "release/" + name)
        if (release / "recipe.json").exists():
            z.write("conversion/recipe.py", "setup.py")
            r = json.loads((release / "recipe.json").read_text())
            for arg in r["args"]:
                if arg.startswith("../output/") and Path(arg).suffix == ".json":
                    name = Path(arg).name
                    z.write(release / name, "output/" + name)
            command = [".venv/bin/" + r["executable"]]
            if r["runtime"] == "node":
                z.write("server/loopback.cjs", "loopback.cjs")
                command = [
                    "PORT=8080",
                    "HOST=127.0.0.1",
                    "node",
                    "--require",
                    "../loopback.cjs",
                    r["executable"],
                ]
            command.extend(
                a.replace("{host}", "127.0.0.1").replace("{port}", "8080")
                for a in r["args"]
            )
            z.writestr(
                "README.txt",
                "Use a fresh extraction with Python 3.12+ and "
                + ("Node 24 and npm" if r["runtime"] == "node" else "uv")
                + ". Run python3 setup.py app release preview to seed a disposable database, then cd app and run:\n"
                + " ".join(command)
                + "\nOpen http://127.0.0.1:8080"
                + r["path"]
                + "\n",
            )
        else:
            z.writestr(
                "README.txt",
                "Use the upstream installation instructions in app/. The verified patch is already applied. No runtime data is included.\n",
            )
    (release / "converted.zip").write_bytes((root / "bundle.zip").read_bytes())
