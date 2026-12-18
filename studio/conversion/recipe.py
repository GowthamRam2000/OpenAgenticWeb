"""Install a reviewed public checkout into a private environment from declarative data."""

import json, os, re, sqlite3, subprocess, sys
from pathlib import Path

folder, release = map(Path, sys.argv[1:3])
token = sys.argv[3]
plan = json.loads((release / "recipe.json").read_text())
node = plan["runtime"] == "node"
if not node and (
    plan["runtime"] != "python" or not re.fullmatch(r"3\.1[0-4]", plan["python"])
):
    raise ValueError("Unsupported runtime")


def ident(s):
    if not re.fullmatch("[A-Za-z][A-Za-z0-9_]{0,62}", s):
        raise ValueError("Invalid identifier")
    return '"' + s + '"'


if not re.fullmatch(
    r"(?:[\w-]+/)*[a-zA-Z][a-zA-Z0-9_-]*\.(db|sqlite|sqlite3|json)", plan["database"]
):
    raise ValueError("Invalid database name")
db = folder / plan["database"]
if not db.resolve().is_relative_to(folder.resolve()) or db.is_symlink():
    raise ValueError("Unsafe seed")
db.parent.mkdir(exist_ok=True, parents=True)
if db.exists():
    if not node or db.suffix == ".json":
        raise ValueError("Seed requires a fresh database")
    db.unlink()
if node and db.suffix == ".json":
    db.write_text(json.dumps(plan["data"]).replace("{token}", token))
else:
    with sqlite3.connect(db) as conn:
        for table in plan["tables"]:
            cols = table["columns"]
            rows = table["rows"]
            if not rows or len(rows) > 200 or not cols or len(cols) > 50:
                raise ValueError("Invalid fixture")
            types = [
                "INTEGER" if all(isinstance(row[i], int) for row in rows) else "TEXT"
                for i in range(len(cols))
            ]
            name = ident(table["name"])
            conn.execute(
                "CREATE TABLE "
                + name
                + " ("
                + ", ".join(ident(c) + " " + t for c, t in zip(cols, types))
                + ")"
            )
            conn.executemany(
                "INSERT INTO " + name + " VALUES (" + ",".join("?" for c in cols) + ")",
                [
                    [
                        v.replace("{token}", token) if isinstance(v, str) else v
                        for v in row
                    ]
                    for row in rows
                ],
            )
env = {k: os.environ[k] for k in ("PATH", "LANG", "HOME", "TMPDIR") if k in os.environ}
if os.environ.get("OAW_SANDBOX") == "1":
    # Inside the intake container: keep the registry proxy and the baked toolchain settings.
    env.update(
        (k, v)
        for k, v in os.environ.items()
        if k.lower() in ("https_proxy", "http_proxy")
        or k.startswith(("npm_config_", "UV_"))
    )
if node:
    deps = plan.get("dependencies", [])
    if any(not re.fullmatch(r"[a-z0-9_-]+@[0-9]+[.][0-9]+[.][0-9]+", v) for v in deps):
        raise ValueError("Unpinned package")
    if deps or (folder / "package.json").exists():
        if not (folder / "package.json").exists():
            (folder / "package.json").write_text('{"private":true}')
        install = (
            "ci" if (folder / "package-lock.json").exists() and not deps else "install"
        )
        subprocess.run(
            ["npm", install, "--omit=dev", "--no-audit", "--no-fund", *deps],
            cwd=folder,
            env=env,
            timeout=240,
            check=True,
        )
    sys.exit()
env.setdefault("UV_CACHE_DIR", str(Path("runs/uv-cache").resolve()))


def uv(*args):
    return subprocess.run(
        ["uv", *args],
        cwd=folder,
        env=env,
        timeout=200,
        check=True,
        stdout=subprocess.PIPE,
        text=True,
    ).stdout


uv("venv", "--python", plan["python"], ".venv")
lock = (release / "requirements.lock").resolve()
if lock.is_file():
    uv("pip", "install", "--python", ".venv/bin/python", "-r", str(lock))
uv(
    "pip",
    "install",
    "--python",
    ".venv/bin/python",
    "--editable",
    ".",
    *(["--no-deps"] if lock.is_file() else []),
)
uv("pip", "check", "--python", ".venv/bin/python")
if not lock.exists():
    packages = uv("pip", "freeze", "--python", ".venv/bin/python", "--exclude-editable")
    if any(
        not re.fullmatch(r"[a-zA-Z0-9_.-]+==[a-zA-Z0-9.+_-]+", line)
        for line in packages.splitlines()
    ):
        raise ValueError("Non-registry dependency")
    lock.write_text(packages)
