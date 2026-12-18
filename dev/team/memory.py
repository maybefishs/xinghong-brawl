#!/usr/bin/env python3
"""四方 AI 共同專案記憶：讀寫 GitHub Issues 討論入口。規則見 docs/PROJECT_MEMORY.md。

  python -X utf8 dev/team/memory.py read [遊戲] [-n 5]      看最新紀錄（不給遊戲就看全部五個）
  python -X utf8 dev/team/memory.py post 遊戲 狀態 來源 "內容" [--dep 依賴]
  python -X utf8 dev/team/memory.py selftest

遊戲：hq brawl kart pop world。內容相同（忽略空白）就不重複寫入。
"""
import argparse, datetime, hashlib, json, re, subprocess, sys

R = 'maybefishs/xinghong-brawl'
ISSUES = {'hq': 1, 'brawl': 2, 'kart': 3, 'pop': 4, 'world': 5}
STATUS = ['定案', '提案', '待討論', '已否決', '暫緩', '成果', '問題']
SOURCES = ['ChatGPT', 'Claude Code', 'Codex', 'Antigravity']
# repo 公開：擋憑證、本機路徑、Email
BAD = re.compile(r'gh[pousr]_\w{20,}|github_pat_|sk-[\w-]{20,}|AKIA[0-9A-Z]{16}|password\s*[:=]|密碼\s*[:：=]|[A-Za-z]:\\|/Users/|[\w.+-]+@[\w-]+\.[\w.]+', re.I)


def gh(*a, inp=None):
    return subprocess.run(['gh', *a], input=inp, capture_output=True, text=True, encoding='utf-8', check=True).stdout


def key(text):
    return hashlib.sha256(re.sub(r'\s+', '', text).lower().encode()).hexdigest()[:12]


def comments(n):
    out = gh('api', '--paginate', f'repos/{R}/issues/{n}/comments?per_page=100', '--jq', '.[]')
    return [json.loads(l) for l in out.splitlines() if l.strip()]


def body(status, source, text, dep, now):
    return (f'**時間**：{now:%Y-%m-%d %H:%M}（台灣）\n**來源**：{source}\n**狀態**：{status}\n'
            f'**依賴**：{dep or "無"}\n\n{text.strip()}\n\n<!-- mem:{key(text)} -->')


def post(a):
    if a.status not in STATUS: sys.exit(f'狀態只能是：{"、".join(STATUS)}')
    if a.source not in SOURCES: sys.exit(f'來源只能是：{"、".join(SOURCES)}')
    if not a.text.strip(): sys.exit('內容是空的')
    if BAD.search(a.text + (a.dep or '')): sys.exit('內容像是有憑證、本機路徑或 Email，repo 是公開的，請拿掉再送')
    n, k = ISSUES[a.game], key(a.text)
    for c in comments(n):
        if f'mem:{k}' in c['body']:
            print('已存在，不重複寫入：', c['html_url']); return
    now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8)))
    print(gh('issue', 'comment', str(n), '-R', R, '--body-file', '-', inp=body(a.status, a.source, a.text, a.dep, now)).strip())


def read(a):
    for g in ([a.game] if a.game else ISSUES):
        cs = comments(ISSUES[g])
        print(f'===== {g} #{ISSUES[g]}（共 {len(cs)} 則，顯示最新 {min(a.n, len(cs))} 則）https://github.com/{R}/issues/{ISSUES[g]}')
        for c in cs[-a.n:]:
            print(re.sub(r'\n?<!-- mem:\w+ -->', '', c['body']).strip(), f'\n— {c["html_url"]}\n')


def selftest():
    assert key('a b\nC') == key('ab c')
    assert BAD.search('token ghp_' + 'x' * 30) and BAD.search('D:\\repo') and BAD.search('me@example.com')
    assert not BAD.search('步輪車：扛著車身用雙腳跑，有體力和喘氣')
    b = body('提案', 'ChatGPT', '內容', '', datetime.datetime(2026, 12, 18, 13, 5))
    assert '2026-12-18 13:05（台灣）' in b and f'mem:{key("內容")}' in b
    print('selftest ok')


p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
s = p.add_subparsers(dest='cmd', required=True)
r = s.add_parser('read'); r.add_argument('game', nargs='?', choices=ISSUES); r.add_argument('-n', type=int, default=5)
w = s.add_parser('post'); w.add_argument('game', choices=ISSUES); w.add_argument('status'); w.add_argument('source'); w.add_argument('text'); w.add_argument('--dep')
s.add_parser('selftest')
a = p.parse_args()
{'read': read, 'post': post, 'selftest': lambda a: selftest()}[a.cmd](a)
