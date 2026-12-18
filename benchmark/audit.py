"""Inspect generated files without trusting model self-reports or executing generated code."""
from pathlib import Path
import json,hashlib
def hashes(root):
    return {str(p.relative_to(root)):hashlib.sha256(p.read_bytes()).hexdigest() for p in root.rglob('*') if p.is_file() and not p.is_symlink()}
def inspect(out):
    missing=[f for f in ('index.html','agent-manifest.json','links.json') if not (out/f).is_file()]
    data={'missing':missing,'runtime_exact':hashes(out/'runtime')==hashes(Path('upstream/skills/agentify-website/runtime')),'tests':len(list((out/'tests').glob('*.test.mjs')))}
    try:
        manifest=json.loads((out/'agent-manifest.json').read_text())
        data['actions']=manifest.get('actions',{}).get('agentTools',[])
        for entry in manifest['networks']:
            graph=(out/entry['hocon']).resolve()
            if not graph.is_relative_to(out.resolve()): raise ValueError('external graph')
            json.loads(graph.read_text())
        data['graphs']=len(manifest['networks'])
    except (KeyError,TypeError,ValueError,OSError) as exc:
        data['graph_error']=str(exc)
    return data
result={}
for name in ['static','react','portal','pair']:
    root=Path('work')/name
    if not root.exists(): continue
    data={'unchanged':hashes(root/'source')==hashes(Path('fixtures')/name)}
    for part in (['buyer','supplier'] if name=='pair' else ['.']):
        data[part]=inspect(root/'output'/part)
    result[name]=data
Path('results/audit.json').write_text(json.dumps(result,indent=2))
print(json.dumps(result))
