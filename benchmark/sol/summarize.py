"""Collect measured data only. Deliberately avoid assigning a single quality score."""
import json, re, sys
from pathlib import Path
from run import ROOT

results=ROOT/'results'
def load(name):
    return json.loads((results/name).read_text())
def summarize(site,n):
    job=site+'-'+n
    info=load(job+'.json')
    assert info['source_intact'] and info['skill_intact']
    stats=load(job+'.pacing.json')
    usage=info.get('usage',{})
    sites=[job] if site!='pair' else [job+'-buyer',job+'-supplier']
    out=dict(site=site,seconds=info['seconds'],backoff_seconds=stats['backoff_seconds'],
             input_tokens=usage.get('input_tokens'),cached_input_tokens=usage.get('cached_input_tokens'),
             output_tokens=usage.get('output_tokens'),exit=info['exit'],throttles=stats['throttles'])
    if usage:
        assert usage['input_tokens']+usage['output_tokens']==stats['total_tokens']
    out['sites']=[]
    for leaf in sites:
        checks=load(leaf+'.checks.json')
        log=results/(leaf+'.tests.log')
        checks['test_counts']={k:int(v) for k,v in re.findall(r'(?:ℹ|#) (tests|pass|fail|skipped|cancelled) (\d+)',log.read_text())} if log.exists() else {}
        out['sites'].append(checks)
    for kind in ('browser','live'):
        f=job+'.'+kind+'.json'
        if (results/f).exists():
            data=load(f)
            out[kind]={r['id']:r['pass'] for r in data['records']}
            out[kind+'_seconds']=data['seconds']
    return out

if __name__=='__main__':
    rows=[summarize(site,sys.argv[1]) for site in (sys.argv[2:] or ('static','react','portal','pair'))]
    (results/('summary-'+sys.argv[1]+'.json')).write_text(json.dumps(rows,indent=2)+'\n')
    for r in rows:
        print(r['site'],r['seconds'],r['backoff_seconds'],[(s['conformance'],s['test_counts']) for s in r['sites']],r.get('live'))
