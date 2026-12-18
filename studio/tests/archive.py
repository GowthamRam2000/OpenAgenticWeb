"""Bundle reviewed project source only. Explicit paths exclude credentials and runtime data."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[2]
paths = [
    'README.md','requirements.txt','pyproject.toml','uv.lock','.python-version',
    'src/openagenticweb','docs','studio/README.md','studio/OVERNIGHT.md',
    'studio/package.json','studio/package-lock.json','studio/index.html',
    'studio/challenge','studio/public','studio/src','studio/conversion','studio/server','studio/tests','studio/projects',
    'benchmark/sol/README.md','benchmark/sol/requirements.txt','benchmark/sol/package-lock.json',
    'benchmark/sol/package.json','benchmark/sol/azure.toml','benchmark/sol/paced.py',
]
destination=root/'studio/reports/studio-source.zip'
with ZipFile(destination,'w',ZIP_DEFLATED) as archive:
    for name in paths:
        path = root/name
        for f in sorted(path.rglob('*')) if path.is_dir() else [path]:
            if not f.is_file() or f.is_symlink() or '__pycache__' in f.parts:
                continue
            archive.write(f,f.relative_to(root))
    for f in sorted((root/'studio/releases').glob('*/*')):
        if f.is_file() and not f.is_symlink() and f.suffix in ('.json','.patch','.js','.lock'):
            archive.write(f,f.relative_to(root))
with ZipFile(destination) as archive:
    assert archive.testzip() is None
    print(destination,len(archive.namelist()),'files')
