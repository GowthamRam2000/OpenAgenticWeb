"""Isolate a provider-policy mismatch using scripted responses only. No publishing."""
from verify import ROOT,verify
import tempfile, shutil
from pathlib import Path
with tempfile.TemporaryDirectory(dir=ROOT/'private') as tmp:
    work=shutil.copytree(ROOT/'private/portal-3/output',Path(tmp)/'portal')
    # Change only the test copy. Permit the official checker's first simulated provider.
    p=work/'server.mjs'
    text=p.read_text()
    assert "connect-src 'self' http://127.0.0.1:11434;" in text
    p.write_text(text.replace("connect-src 'self' http://127.0.0.1:11434;", "connect-src 'self' http://127.0.0.1:11434 https://api.otari.ai;"))
    verify(work,'portal-3-csp-control')
