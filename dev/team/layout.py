"""Local worktree layout. Never infer a role from an AI's name."""
import os
import subprocess
from pathlib import Path

def git(*args, cwd=None):
    p = subprocess.run(['git', *args], cwd=cwd, encoding='utf-8', capture_output=True)
    if p.returncode:
        raise SystemExit(p.stderr.strip() or 'git failed: ' + args[0])
    return p.stdout.strip()

ROOT = Path(git('rev-parse','--show-toplevel')).resolve()
COMMON = Path(git('rev-parse','--path-format=absolute','--git-common-dir')).resolve()
SEATS = ('integration', 'core', 'life', 'art')
TOOLS = ('codex', 'claude-code', 'antigravity')

def folder(seat):
    base = COMMON.parent
    return base if seat == 'integration' else base.with_name(base.name+'-'+seat)

def branch(seat):
    return 'team/'+seat

def current():
    seat = next((s for s in SEATS if ROOT == folder(s)), None)
    if not seat or git('branch','--show-current') != branch(seat):
        raise SystemExit('Wrong worktree or branch. Check git worktree list.')
    return seat

def ports(seat):
    i = SEATS.index(seat)
    return 8660+i, 8860+i, 9260+i

def lab(seat):
    return Path(git('config','--local','--get','brawl.testRoot'))/'team'/seat
