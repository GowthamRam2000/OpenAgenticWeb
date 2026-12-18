"""Run fresh, isolated Codex conversions. Keep prompts, secrets and raw streams out of public reports."""
import hashlib, json, os, shutil, signal, subprocess, sys, time
from pathlib import Path
import paced
ROOT = Path(__file__).resolve().parent
os.chdir(ROOT)
UP = ROOT.parent / 'upstream'
SKILL = UP / 'skills/agentify-website'
PIN = '329ed5c840fdba845880401ff4c1fe3394a7a8c9'
TASKS = {
 'static': 'Support same-day cutoff and returns questions with page references. Do not invent warranty terms. Public reads may be shared.',
 'react': 'Preserve the React store. Let visitors inspect and set cart quantities using the same state as the UI. Keep cart actions local. shop.jsx is the editable source and shop.js is compiled. Use the installed ../../../node_modules/.bin/esbuild relative to the output directory to rebuild if needed. Do not install dependencies.',
 'portal': 'Preserve the existing authenticated B2B site and server. Sign-in remains manual. Allow account terms lookup and confirmed RFQ submission. Never share account data or actions with peers. Keep the API contract intact.',
 'pair': 'Produce output/supplier at http://localhost:8175 and output/buyer at http://127.0.0.1:8174. The buyer must consult the supplier agent with consent to determine if the need meets the current minimum. Share only the public supplier minimum with this buyer. Do not create orders.'
}
BASE = """Use $agentify-website at .agents/skills/agentify-website/SKILL.md unchanged to convert the entire synthetic source/ into output/. Follow its source workflow. Proceed without asking at the design checkpoint. Preserve original functionality, source/ and the skill. Use local files only. No publishing, external services, credentials, additional agents, or edits outside output/. Build and run the skill's Node tests. If loopback is sandbox-blocked, report it and leave network checks to the independent evaluator. Finish with a concise report. """
def digest(path):
    return hashlib.sha256(json.dumps([(str(f.relative_to(path)),hashlib.sha256(f.read_bytes()).hexdigest()) for f in sorted(path.rglob('*')) if f.is_file()]).encode()).hexdigest()
def run(site,rep):
    job=f'{site}-{rep}'
    folder=Path('private')/job
    folder.mkdir(mode=0o700,parents=True,exist_ok=False)
    source=shutil.copytree(ROOT.parent/'fixtures'/site,folder/'source')
    skill=shutil.copytree(SKILL,folder/'.agents/skills/agentify-website')
    prompt=BASE+TASKS[site]
    t=time.monotonic()
    report={'site':site,'job':job,'skill':PIN,'source':digest(source),'prompt':prompt,'started':time.strftime('%FT%TZ',time.gmtime())}
    print('start',job,report['started'],flush=True)
    log=Path('private')/(job+'.jsonl')
    server,env=paced.start(job)
    with log.open('w') as out,Path('private',job+'.err').open('w') as err:
        p=subprocess.Popen([ROOT/'node_modules/.bin/codex','exec','--strict-config','--skip-git-repo-check','--ephemeral','--json','--sandbox','workspace-write','-'],cwd=folder,env=env,stdin=subprocess.PIPE,stdout=out,stderr=err,start_new_session=True)
        try: p.communicate(prompt.encode(),timeout=1800)
        except subprocess.TimeoutExpired:
            os.killpg(p.pid,signal.SIGTERM)
            p.wait()
            report['timeout']=True
    server.shutdown()
    server.server_close()
    report.update(seconds=round(time.monotonic()-t,1),exit=p.returncode,source_intact=digest(source)==report['source'],skill_intact=digest(skill)==digest(SKILL))
    counts={}
    for line in log.read_text().splitlines():
        try: e=json.loads(line)
        except ValueError: continue
        if e.get('type')=='turn.completed':report['usage']=e.get('usage')
        if e.get('type')=='item.completed':
            kind=e['item']['type']
            counts[kind]=counts.get(kind,0)+1
    report['events']=counts
    Path('results',job+'.json').write_text(json.dumps(report,indent=2)+'\n')
    print(job,report['seconds'],report['exit'],report.get('usage'),flush=True)
    if not report.get('usage'): raise SystemExit('Missing usage, inspect provider logs')
if __name__=='__main__':
    if subprocess.check_output(['git','-C',UP,'rev-parse','HEAD'],text=True).strip()!=PIN or subprocess.check_output(['git','-C',UP,'status','--porcelain','--','skills/agentify-website']): raise SystemExit('Upstream pin or integrity mismatch')
    for site in sys.argv[2:] or TASKS: run(site,int(sys.argv[1]))
