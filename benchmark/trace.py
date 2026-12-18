"""Summarize DSH tool activity without exporting prompts or model reasoning."""
from pathlib import Path
import json, subprocess
runs={}
for f in sorted(Path('.dsh/sessions').glob('*/*/*.zstd'),key=lambda p:p.stat().st_mtime):
    records=[json.loads(l) for l in subprocess.check_output(['zstd','-dc',str(f)]).splitlines()]
    site=Path(records[0]['cwd']).name
    row={'session':f.parent.name,'calls':[],'last':records[-1]['type']}
    for e in records:
        d=e.get('data',{})
        if e['type']=='tool/call':
            call={'step':d['step'],'tool':d['name']}
            if d['name']=='skill': call['skill']=d['arguments']
            row['calls'].append(call)
        if e['type']=='tool/result' and row['calls']:
            msg=d.get('message',{})
            row['calls'][-1]['error']=msg.get('isError')
    runs.setdefault(site,[]).append(row)
Path('results/trace.json').write_text(json.dumps(runs,indent=2))
for site,items in runs.items():
    r=items[-1]
    print(site,r['last'],len(r['calls']),r['calls'][-3:])
