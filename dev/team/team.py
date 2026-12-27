"""One local task per seat. Task markdown is authoritative, not chat history."""
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
import json, os, re, secrets, subprocess, sys, tempfile
from layout import COMMON, ROOT, SEATS, TOOLS, branch, current, folder, git, ports

TASKS = Path(git('config','--local','--get','brawl.workflowRoot'))/'tasks'
NOW = lambda: datetime.now(timezone.utc).astimezone().replace(microsecond=0)
TTL = timedelta(hours=2)
IDLE = timedelta(minutes=20)   # 租約未到期但閒置這麼久且工作區乾淨，別的工具可直接 recover
ASKED = re.compile(r'Jeremy.*「[^」]+」', re.S)   # Jeremy 開口就能接手（2026-12-27 定案）：把他的原話抄進紀錄，不看到期、閒置、工作區

def need(ok, msg):
    if not ok: raise SystemExit(msg)

@contextmanager
def exclusive():
    # OS releases the byte lock even on process death. All linked trees share this file.
    with (COMMON/'brawl-team.lock').open('a+b') as lock:
        if lock.tell()==0: lock.write(b'0'); lock.flush()
        lock.seek(0)
        if os.name=='nt':
            import msvcrt
            msvcrt.locking(lock.fileno(),msvcrt.LK_LOCK,1)
        else:
            import fcntl
            fcntl.flock(lock,fcntl.LOCK_EX)
        yield

class Task:
    def __init__(self,seat):
        name = git('config','--local','--get','brawl.'+seat+'Task')
        need(re.fullmatch(r'BRAWL-[\w-]+\.md',name),'Invalid task binding')
        self.path = TASKS/name
        self.raw = self.path.read_text(encoding='utf-8-sig')
        intro,self.header,self.body = self.raw.split('---',2)
        self.fields = dict(re.findall(r'^([\w-]+):[ \t]*(.*)$',self.header,re.M))
        self.get = lambda k:self.fields.get(k,'').strip('" ')
        need(not intro.strip() and self.get('repo')=='xinghong-brawl' and
             self.get('branch')==branch(seat),'Wrong project/branch in task')
        self.seat=seat

    def when(self,key):
        # PowerShell may include seven fractional digits, Python 3.10 takes six.
        raw=re.sub(r'\.(\d+)',lambda m:'.'+m[1][:6].ljust(6,'0'),self.get(key))
        t=datetime.fromisoformat(raw.replace('Z','+00:00'))
        need(t.tzinfo is not None,'Lease needs a time zone')
        return t

    def live(self):
        if self.get('status')!='in_progress' or not self.get('lease_until'): return False
        return self.when('lease_until')>NOW()

    def idle(self):
        # 額度用完的工具不會自己交接：任務紀錄與本席分支都 IDLE 沒動、工作區乾淨，就當已停止
        if not self.get('updated_at'): return False
        last=max(self.when('updated_at'),datetime.fromisoformat(git('log','-1','--format=%cI',cwd=folder(self.seat))))
        return NOW()-last>=IDLE and not git('status','--porcelain','--untracked-files=all',cwd=folder(self.seat))

    def reviewed(self):
        if self.get('risk_level')=='high': return self.get('cross_review')=='done'
        return self.get('cross_review')!='required'

    def check(self):
        need(self.live(),'No live lease for '+self.seat)
        need(self.get('owner_session') and os.environ.get('BRAWL_SESSION')==self.get('owner_session'),
             'Different session. Stop writing and read status.')

    def log(self,message,**changes):
        changes['updated_at']=NOW().isoformat()
        for k,v in changes.items():
            need('\n' not in v and '\r' not in v,'Multiline field')
            line=k+': '+(v if k in ('status','owner_tool') and v else json.dumps(v,ensure_ascii=False))
            if k in self.fields:
                self.header=re.sub('^'+k+':.*$',lambda _:line,self.header,flags=re.M)
            else: self.header+=line+'\n'
        stamp = git('rev-parse','--short','HEAD')
        text='---'+self.header+'---'+self.body.rstrip()+'\n- '+changes['updated_at']+' '+stamp+' '+message.replace('\n',' ')+'\n'
        with tempfile.NamedTemporaryFile(dir=TASKS,mode='w',encoding='utf-8',delete=False) as fp:
            fp.write(text); fp.flush(); os.fsync(fp.fileno())
        need(self.path.read_text(encoding='utf-8-sig')==self.raw,'Task changed on disk; reread.')
        os.replace(fp.name,self.path)

def clean(cwd=ROOT):
    need(not git('status','--porcelain','--untracked-files=all',cwd=cwd),'Uncommitted files: '+str(cwd))

def state():
    for s in SEATS:
        t=Task(s)
        print(s,branch(s),*ports(s),t.get('status'),t.get('owner_tool') or '-',
              'until',t.get('lease_until') or '-', 'next',t.get('handoff_to') or '-',
              *(['idle-recoverable'] if t.live() and t.idle() else []), t.path)
    print(git('status','--short','--branch'))

def acquire(t,cmd,args):
    need(len(args)>=2 and args[0] in TOOLS,'claim TOOL MODEL | recover TOOL MODEL PREVIOUS_SESSION REASON')
    tool,model=args[:2]
    need(re.fullmatch(r'[A-Za-z0-9_. +()/-]{1,96}',model),'Use a model name or unknown')
    asked=ASKED.search(' '.join(args[2:]))
    if cmd=='claim':
        need(t.get('status')=='queued' and not t.get('owner_session'),'Not queued; read the current task')
        need(t.get('handoff_to') in ('',tool) or asked,'Another tool was named in handoff')
    else:
        need(len(args)>=4 and t.get('status')=='in_progress' and args[2]==t.get('owner_session') and ' '.join(args[3:]).strip(),
             'Check previous owner, session and task state first')
        if t.live() and not t.idle():
            need(asked, f'原方 {IDLE.seconds//60} 分鐘內還有動作或工作區不乾淨。Jeremy 要求接手的話，把他的原話寫進原因：Jeremy「…」')
        print(git('status','--short','--branch','--untracked-files=all'),file=sys.stderr)
        print(git('ls-remote','origin','refs/heads/main'),file=sys.stderr)
    sid=secrets.token_hex(12)
    previous=t.get('owner_session')
    t.log(f'{cmd} {tool} {model} previous={previous} '+ ' '.join(args[3:]),
          status='in_progress',owner_tool=tool,owner_session=sid,actual_model=model,
          lease_until=(NOW()+TTL).isoformat(),handoff_to='',release_sha='')
    print(sid)

def change(t,cmd,args):
    t.check()
    if cmd=='check':
        print('OK',t.seat,t.get('owner_tool'),t.get('lease_until'))
        return
    need(args and ' '.join(args).strip(),'Include progress, tests, risks and next step')
    info=t.get('owner_tool')+' '+cmd+' '+' '.join(args)
    if cmd=='note':
        t.log(info,lease_until=(NOW()+TTL).isoformat())
    elif cmd=='handoff':
        need(len(args)>1 and args[0] in (*TOOLS,'open'),'handoff TOOL NOTES')
        t.log(info,status='queued',owner_tool='',owner_session='',lease_until='',handoff_to='' if args[0]=='open' else args[0],release_sha='')
    elif cmd=='submit':
        need(t.seat!='integration','Integration remains active through verification')
        clean()
        t.log(info,status='review',lease_until='',review_sha=git('rev-parse','HEAD'))
    elif cmd in ('return','accept'):
        need(t.seat=='integration' and len(args)>1 and args[0] in SEATS[1:],'return SEAT REVIEW_NOTES')
        src=Task(args[0])
        need(src.get('status')=='review','Not in review')
        if cmd=='accept':
            sha=src.get('review_sha')
            need(sha and sha==git('rev-parse',branch(src.seat)) and git('merge-base',sha,'HEAD')==sha,
                 'Accepted version must be integrated first')
            clean(); clean(folder(src.seat))
            need('- [ ]' not in src.body,'Verify and check acceptance items first')
            need(src.reviewed(),'Record independent review first')
            src.log(info,status='done',owner_session='',owner_tool='',lease_until='')
        else:
            src.log(info,status='queued',owner_session='',owner_tool='',lease_until='',review_sha='')
    elif cmd=='release-check':
        need(t.seat=='integration','Integration only')
        clean()
        need(t.reviewed(),'Record independent review first')
        head=git('rev-parse','HEAD')
        remote=git('ls-remote','origin','refs/heads/main').split()[0]
        need(git('merge-base',head,remote)==remote,'Remote main has diverged')
        git('diff','--check',remote,head)
        # Only a map change needs the offline property check. Never connect to live storage.
        if git('diff','--name-only',remote,head,'--','js/town-map.js','js/world/landmarks.js',
               'js/world/geography.js','js/world/rules.js','art/world/assets.json'):
            snapshot=os.environ.get('BRAWL_TOWN_SNAPSHOT')
            need(snapshot and Path(snapshot).is_file(),'Map update: supply a current offline Town SQLite backup in BRAWL_TOWN_SNAPSHOT')
            report=subprocess.run(['node','dev/team/landmark-check.cjs',snapshot],cwd=ROOT,
                                  capture_output=True,encoding='utf-8')
            need(report.returncode==0,'Map preflight rejected: '+report.stderr[:600])
            info+=' map-check '+report.stdout.strip()
        print(git('diff','--stat',remote,head))
        t.log(info,release_sha=head,lease_until=(NOW()+TTL).isoformat())
        print('Reviewed locally only:',head)
    else: raise SystemExit('Unknown command')

def inspect_source(t,s):
    t.check()
    need(t.seat=='integration' and s in SEATS[1:],'Only integration can inspect a submission')
    src=Task(s)
    clean(); clean(folder(s))
    sha=git('rev-parse',branch(s))
    need(src.get('status')=='review' and src.get('review_sha')==sha and
         git('branch','--show-current',cwd=folder(s))==branch(s),'Not the submitted version')
    ancestor=git('merge-base','HEAD',sha)
    git('diff','--check',ancestor,sha)
    print(git('log','--oneline','HEAD..'+sha))
    print(git('diff','--stat',ancestor,sha))
    overlap=set(git('diff','--name-only',ancestor,sha).splitlines()) & set(git('diff','--name-only',ancestor,'HEAD').splitlines())
    print('Review shared files/contracts:',sorted(overlap))
    print('Prospective tree:',git('merge-tree','--write-tree','HEAD',sha))
    print('Inspect behavior, API contracts and tests before merging this exact commit:',sha)

def guard(kind,args,lines):
    if kind=='reference-transaction':
        if args!=['prepared']: return
        updates=[line.split() for line in lines if line.strip()]
        for old,new,ref in updates:
            if ref not in ['refs/heads/'+branch(s) for s in SEATS]: continue
            seat=current()
            need(ref=='refs/heads/'+branch(seat),'Cannot update another team branch')
            Task(seat).check()
            if seat!='integration' and old!=new and set(new)!={'0'}:
                # A developer can refresh from integration or create single-parent commits.
                if git('merge-base',new,branch('integration'))!=new:
                    need(len(git('rev-list','--parents','-n','1',new).split())==2,
                         'Only the lead merges work')
            need(set(new)!={'0'} and git('merge-base',old,new)==old,'No destructive branch update')
    elif kind=='pre-push':
        seat=current()
        t=Task(seat)
        t.check()
        need(len(args)==2 and args[0]=='origin' and args[1]==git('remote','get-url','--push','origin'),'Only origin is configured')
        head=git('rev-parse','HEAD')
        for line in lines:
            _,sha,dest,remote=line.split()
            need(sha==head and dest in ('refs/heads/'+branch(seat),'refs/heads/main'),
                 'Only push this seat HEAD to its own branch. Main requires release approval.')
            if set(remote)!={'0'}:
                need(git('merge-base',remote,head)==remote,'No force pushes')
            if dest=='refs/heads/main':
                need(seat=='integration' and t.get('release_sha')==head and
                     os.environ.get('BRAWL_RELEASE')==head,'Main requires current lead and reviewed SHA')
                clean()
    elif kind in ('pre-commit','pre-merge-commit'):
        seat=current()
        Task(seat).check()
        if kind=='pre-merge-commit' or (Path(git('rev-parse','--absolute-git-dir'))/'MERGE_HEAD').exists():
            need(seat=='integration','Only integration merges work; use fast-forward to refresh')
    else: raise SystemExit('Unknown hook')

def main():
    cmd,*args=sys.argv[1:] or ['status']
    lines=sys.stdin.readlines() if cmd=='hook' and args[0] in ('reference-transaction','pre-push') else []
    with exclusive():
        if cmd=='hook': return guard(args[0],args[1:],lines)
        if cmd=='status': return state()
        t=Task(current())
        if cmd in ('claim','recover'): acquire(t,cmd,args)
        elif cmd=='inspect' and len(args)==1: inspect_source(t,args[0])
        else: change(t,cmd,args)

if __name__=='__main__':
    main()
