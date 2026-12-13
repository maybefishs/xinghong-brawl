"""Install or park this repo's hooks, leaving any other hooks alone."""
from pathlib import Path
import subprocess, sys
from layout import COMMON, current
from team import SEATS, Task, exclusive, need

def install():
    need(current()=='integration','Run from integration')
    need(subprocess.run(['git','config','--get','core.hooksPath']).returncode==1,
         'Existing hooksPath needs manual integration')
    need(sys.argv[1:] in ([],['park']),'install.py [park]')
    park=bool(sys.argv[1:])
    hooks=COMMON/'hooks'
    hooks.mkdir(exist_ok=True)
    plans=[]
    with exclusive():
        for seat in SEATS:
            need(Task(seat).get('status')!='in_progress','Stop and hand off all active leases first')
        for name in ('pre-commit','pre-merge-commit','pre-push','reference-transaction'):
            script='#!/bin/sh\n# brawl-team-v1\n'
            if name=='reference-transaction':
                script+='[ "$1" = prepared ] || exit 0\n'
            script+='common=$(git rev-parse --path-format=absolute --git-common-dir) || exit 1\n'
            script+='exec python -X utf8 "$common/../dev/team/team.py" hook '+name+' "$@"\n'
            path=hooks/name
            other=hooks/(name+'.brawl-disabled')
            for f in (path,other):
                need(not f.is_symlink() and (not f.exists() or f.read_bytes()==script.encode()),
                     'Unrecognized hook: '+str(f))
            need(not (path.exists() and other.exists()),'Duplicate hook '+name)
            plans.append((path,other,script))
        for path,other,script in plans:
            if park:
                if path.exists(): path.rename(other)
            elif not path.exists():
                if other.exists(): other.rename(path)
                else:
                    with path.open('xb') as f: f.write(script.encode())
                path.chmod(0o755)
            print(path.name,'active' if path.exists() else 'inactive')

if __name__=='__main__': install()
