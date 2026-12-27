"""接手規則：python -X utf8 dev/team/test_team.py"""
import contextlib, io
import team

class T:
    def __init__(s, **k): s.d = dict(status='in_progress', owner_session='old', handoff_to='') | k; s.quiet = False
    def get(s, k): return s.d.get(k, '')
    def live(s): return True
    def idle(s): return s.quiet
    def log(s, text, **k): s.d |= k; s.text = text

def go(t, *a):
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
        try: team.acquire(t, a[0], list(a[1:])); return True
        except SystemExit: return False

team.git = lambda *a, **k: ''
assert not go(T(), 'recover', 'codex', 'unknown', 'old', '對方好像停了')                       # 沒人要求，對方還在做
assert not go(T(), 'recover', 'codex', 'unknown', 'old', 'Jeremy 應該會同意')                  # 沒有原話
assert not go(T(), 'recover', 'codex', 'unknown', 'wrong', 'Jeremy「接手」')                   # 沒看過現在是誰
t = T(); assert go(t, 'recover', 'codex', 'unknown', 'old', 'Jeremy「接手 claude 目前進度」')     # 他開口就能接
assert t.get('owner_tool') == 'codex' and t.get('owner_session') != 'old' and '接手 claude' in t.text
t = T(); t.quiet = True; assert go(t, 'recover', 'codex', 'unknown', 'old', '額度用完，閒置')    # 閒置規則照舊
q = dict(status='queued', owner_session='', handoff_to='codex')
assert not go(T(**q), 'claim', 'claude-code', 'unknown')
assert go(T(**q), 'claim', 'claude-code', 'unknown', 'Jeremy「你接手」')
print('接手規則 7 項通過')
