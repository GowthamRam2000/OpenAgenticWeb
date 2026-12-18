"""Check immutable candidates with the pinned upstream tools outside the generator."""
from pathlib import Path
import subprocess,sys,os,time,json,socket
from run import ROOT,UP,SKILL,digest

def verify(path,job):
    start=time.monotonic()
    summary={'job':job,'runtime_match':digest(path/'runtime')==digest(SKILL/'runtime')}
    prefix=ROOT/'results'/job
    def command(name,args,cwd=path,seconds=180):
        logfile=Path(str(prefix)+'.'+name+'.log')
        try:
            with logfile.open('w') as log:
                result=subprocess.run(['node',*args],cwd=cwd,stdout=log,stderr=subprocess.STDOUT,timeout=seconds)
            summary[name]=result.returncode==0
        except subprocess.TimeoutExpired:
            summary[name]=False
            summary[name+'_timeout']=seconds
        return logfile.read_text()
    try:
        manifest=json.loads((path/'agent-manifest.json').read_text())
        summary['actions']=manifest.get('actions',{}).get('agentTools',[])
        for hocon in path.glob('*.hocon'):
            command('build-'+hocon.stem,[SKILL/'scripts/build_network.mjs',hocon,'--manifest',path/'agent-manifest.json','--check'])
        tests=sorted(path.glob('tests/*.test.mjs'))
        if tests:command('tests',['--test',*tests])
        else:summary['tests']=False
        with socket.socket() as sock:
            sock.bind(('127.0.0.1',0))
            port=sock.getsockname()[1]
        is_portal=job.startswith('portal-')
        if is_portal:port=8173
        url=f'http://127.0.0.1:{port}/'
        args=['node','server.mjs'] if is_portal else ['node',SKILL/'scripts/serve_site.mjs',path,'--port',str(port)]
        server=subprocess.Popen(args,cwd=path,stdout=subprocess.PIPE,text=True,env={'PATH':os.environ['PATH']})
        try:
            if is_portal:
                time.sleep(0.5)
                if server.poll() is not None:raise RuntimeError('portal server did not start')
            elif 'Open ' not in server.stdout.readline():raise RuntimeError('server did not start')
            command('conformance',[UP/'conformance/check_site.mjs',url,'--local-site','--scripted-only'],seconds=1200)
        finally:
            server.terminate()
            server.wait(timeout=10)
    except (OSError,ValueError,RuntimeError) as error:
        summary['error']=str(error)
    summary['check_seconds']=round(time.monotonic()-start,1)
    print(summary,flush=True)
    Path(str(prefix)+'.checks.json').write_text(json.dumps(summary,indent=2)+'\n')
if __name__=='__main__':
    for job in sys.argv[1:]:
        path=ROOT/'private'/job/'output'
        if job.startswith('pair-'):
            for role in ('buyer','supplier'):verify(path/role,job+'-'+role)
        else:verify(path,job)
