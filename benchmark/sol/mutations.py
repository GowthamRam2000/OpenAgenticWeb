"""Independently evaluate the expected fault response on a throwaway site."""
from pathlib import Path
import shutil,tempfile,sys,subprocess
from verify import verify,ROOT

job=sys.argv[1]
with tempfile.TemporaryDirectory(dir=ROOT/'private') as tmp:
    candidate=ROOT/'private'/job/'output'
    if job.startswith('pair-'):candidate/='supplier'
    work=shutil.copytree(candidate,Path(tmp)/'site')
    if job.startswith('react-'):
        f=work/'shop.jsx'
        assert 'setQuantity' in f.read_text()
        f.write_text(f.read_text().replace('setQuantity','replaceQuantity'))
        subprocess.run([ROOT/'node_modules/.bin/esbuild','shop.jsx','--bundle','--format=esm','--minify','--outfile=shop.js'],cwd=work,check=True)
    elif job.startswith('pair-'):
        f=work/'bridge/bridge-actions.js'
        assert '127.0.0.1:8174' in f.read_text()
        f.write_text(f.read_text().replace('127.0.0.1:8174','127.0.0.1:8184'))
    else:raise ValueError(job)
    verify(work,job+'-mutant')
