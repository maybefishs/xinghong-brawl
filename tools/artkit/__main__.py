# 星鴻物語素材工作流：需求單 → 生成（可換生成器）→ 後製 → 驗證＋渲染預覽 → 人挑 → 登錄 assets.json
#   python tools/artkit plan     <需求單>                      列出要做什麼、哪些已鎖定、各生成器預估花費
#   python tools/artkit gen      <需求單> [--provider gemini|colab|inbox] [--budget 美元] [--dry]
#   python tools/artkit post     <需求單>                      原始圖 → 遊戲像素圖候選
#   python tools/artkit check    <需求單>                      驗證全部候選＋產出渲染預覽圖
#   python tools/artkit register <需求單> id=候選編號 ...       把挑中的候選寫進 art/world/<包>/ 與 assets.json
#   python tools/artkit audit                                  用同一套規則檢查所有已登錄素材（校準規則用）
# 原始圖、候選、花費紀錄放在 ARTKIT_HOME（預設：repo 旁的 Colab美術/artkit），不進公開 repo
import fnmatch, json, os, shutil, sys
from pathlib import Path
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
import check as C, post as P, providers as V

ROOT = Path(__file__).resolve().parents[2]
SPEC = json.loads((Path(__file__).parent / 'spec.json').read_text(encoding='utf-8'))
HOME = Path(os.environ.get('ARTKIT_HOME', ROOT.parent / 'Colab美術' / 'artkit'))
ASSETS = ROOT / 'art' / 'world' / 'assets.json'


def load(job):
    p = Path(job) if Path(job).exists() else Path(__file__).parent / 'jobs' / f'{job}.json'
    j = json.loads(p.read_text(encoding='utf-8'))
    for it in j['items']: it.setdefault('w', 1); it.setdefault('h', 1); it.setdefault('n', 2)
    return j


def dirs(j):
    d = {k: HOME / k / j['pack'] for k in ('raw', 'inbox', 'cand')}
    for v in d.values(): v.mkdir(parents=True, exist_ok=True)
    return d


def target(j, it): return ROOT / 'art' / 'world' / j['pack'] / f"{it['id']}.png"


def locked(path):
    rel = path.relative_to(ROOT).as_posix()
    return any(fnmatch.fnmatch(rel, g) for g in SPEC['locked']['globs'])


def registered_ids():
    a = json.loads(ASSETS.read_text(encoding='utf-8'))
    return {i['id']: p['id'] for p in a['packs'] for i in p['items']}


def todo(j):
    """要做的素材：已經登錄過（合格素材）或檔案在鎖定範圍內的跳過，除非需求單寫 redo"""
    reg = registered_ids(); out = []
    for it in j['items']:
        if it.get('redo'): out.append(it); continue
        if it['id'] in reg and reg[it['id']] != j['pack']: print(f"  略過 {it['id']}：已在 {reg[it['id']]} 包登錄（合格素材不重做）"); continue
        if target(j, it).exists() and locked(target(j, it)): print(f"  略過 {it['id']}：已鎖定"); continue
        out.append(it)
    return out


def prompt(it):
    k = SPEC['kinds'][it['kind']]
    return f"{SPEC['style']}, {k['prompt'].format(desc=it['desc'])}", SPEC['negative']


def refs(it):
    """參考圖：需求單指定（路徑或 spec.refs 的群組名）；預設用同類合格素材當畫風參考"""
    r = it.get('refs', 'style_' + it['kind'])
    r = r if isinstance(r, list) else SPEC['refs'].get(r, [])
    return [ROOT / x for x in r if (ROOT / x).exists()]


def cmd_plan(j, a):
    items = todo(j)
    for it in items: print(f"  {it['id']:<16}{it['kind']:<10}{it['w']}×{it['h']}  ×{it['n']}  參考圖 {len(refs(it))} 張  {it['desc']}")
    n = sum(it['n'] for it in items); g = V.Gemini()
    print(f"共 {len(items)} 項 {n} 張候選。gemini（{g.model} {g.size}）約 ${g.estimate(n):.2f}；colab／inbox 不花錢")


def cmd_gen(j, a):
    d = dirs(j); led = V.Ledger(HOME / 'ledger.jsonl')
    drive = Path(os.environ.get('ARTKIT_DRIVE', r'G:\我的雲端硬碟')) / 'xinghong-art' / 'artkit' / j['pack']
    prov = V.get(a.get('provider', j.get('provider', 'inbox')), d['inbox'], drive if drive.parents[2].exists() else None)
    budget = float(a.get('budget', os.environ.get('ARTKIT_BUDGET_USD', 0)))
    for it in todo(j):
        have = sorted(d['raw'].glob(f"{it['id']}_*.png"))
        if len(have) >= it['n'] and not a.get('more'): print(f"  {it['id']}：已有 {len(have)} 張原始圖"); continue
        p, neg = prompt(it)
        kw = dict(budget=budget, dry='dry' in a) if prov.paid else dict(negative=neg)
        if 'dry' in a: print(f"  [dry] {prov.name} {it['id']}\n    {p}\n    參考圖：{[x.name for x in refs(it)]}"); continue
        got = prov.generate(it, p if prov.name != 'gemini' else p + f'. Avoid: {neg}', refs(it), it['n'] - len(have), d['raw'], led, **kw)
        print(f"  {it['id']}：+{len(got)} 張")
    if prov.name == 'colab': print(f"Colab 工作單：{prov.dirs[-1] / 'colab_job.json'}（Colab 跑 tools/town-art.ipynb「artkit 工作單」那格；圖寫回同一個 Drive 資料夾，同步後再跑一次 gen 收進來）")
    if prov.paid: print(f"{prov.name} 累計花費 ${led.spent(prov.name):.3f}")


def cmd_post(j, a):
    d = dirs(j)
    for it in todo(j):
        raws = sorted(d['raw'].glob(f"{it['id']}_*.png"))
        for i, src in enumerate(raws):
            P.make(SPEC, it, Image.open(src)).save(d['cand'] / f"{it['id']}__{i}.png", optimize=True)
        print(f"  {it['id']}：{len(raws)} 個候選")


def cmd_check(j, a):
    d = dirs(j); show, bad = [], 0; rep = {}
    for it in todo(j):
        for f in sorted(d['cand'].glob(f"{it['id']}__*.png")):
            im = Image.open(f); r = C.check(SPEC, it, im); rep[f.name] = r
            ok = not any(l == 'fail' for l, _ in r); bad += not ok
            print(f"  {'OK ' if ok else 'NG '} {f.name:<24}" + '；'.join(f'{l}:{m}' for l, m in r))
            show.append(({**it, 'id': f.stem.replace('__', '#')}, im.convert('RGBA')))
    if show:
        C.render(show, HOME / f"{j['pack']}-render.png"); (HOME / f"{j['pack']}-check.json").write_text(json.dumps(rep, ensure_ascii=False, indent=1), encoding='utf-8')
        print(f"渲染預覽：{HOME / (j['pack'] + '-render.png')}")
    print(f"不合格 {bad} 張"); return bad


def cmd_register(j, a):
    d = dirs(j); a_ = json.loads(ASSETS.read_text(encoding='utf-8'))
    pack = next((p for p in a_['packs'] if p['id'] == j['pack']), None) or {'id': j['pack'], 'name': j['name'], 'ver': 1, 'by': '', 'items': []}
    picks = {k: v for k, v in a.items() if k not in ('provider', 'budget')}
    for it in j['items']:
        if it['id'] not in picks: continue
        src = d['cand'] / f"{it['id']}__{picks[it['id']]}.png"; dst = target(j, it)
        r = C.check(SPEC, it, Image.open(src))
        if any(l == 'fail' for l, _ in r): raise SystemExit(f"{src.name} 驗證不合格，不登錄：{r}")
        if dst.exists() and locked(dst) and not it.get('redo'): raise SystemExit(f'{dst} 已鎖定，不覆寫')
        dst.parent.mkdir(parents=True, exist_ok=True); shutil.copy(src, dst)
        reg = {'id': it['id'], **it['reg'], 'img': dst.relative_to(ROOT).as_posix()}
        if it['w'] != 1: reg['w'] = it['w']
        if it['h'] != 1: reg['h'] = it['h']
        if it['kind'] == 'floor': reg['layer'] = 'floor'
        pack['items'] = [x for x in pack['items'] if x['id'] != it['id']] + [reg]; print(f"  登錄 {it['id']} ← {src.name}")
    pack['by'] = j.get('by', pack['by']); pack['ver'] = pack.get('ver', 1)
    a_['packs'] = [p for p in a_['packs'] if p['id'] != j['pack']] + [pack]
    ASSETS.write_text(json.dumps(a_, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
    print('下一步：node --test test/town.test.js，再到遊戲裡實際放一次（見 docs/art-pipeline.md）')


def kind_of(it):
    if it.get('layer') == 'floor': return 'floor'
    if it['id'].startswith('wall_'): return 'wall'
    return 'building' if it.get('cat') == 'tpl' else 'object'


def cmd_audit(j, a):
    a_ = json.loads(ASSETS.read_text(encoding='utf-8')); bad = 0; show = []
    for p in a_['packs']:
        for it in p['items']:
            it = {**it, 'kind': kind_of(it), 'w': it.get('w', 1), 'h': it.get('h', 1)}
            im = Image.open(ROOT / it['img']); r = C.check(SPEC, it, im); bad += any(l == 'fail' for l, _ in r)
            if r: print(f"  {p['id']}/{it['id']:<16}" + '；'.join(f'{l}:{m}' for l, m in r))
            show.append((it, im.convert('RGBA')))
    r = C.check(SPEC, {'kind': 'character'}, Image.open(ROOT / 'art/town/chars.png')); bad += any(l == 'fail' for l, _ in r)
    print('  town/chars.png ' + ('；'.join(f'{l}:{m}' for l, m in r) or 'OK'))
    # 一格角色表（遊戲用）：每列 44 格、腳底對齊、四方向身高一致；道具／採集點／怪物圖集：每格有東西、沒被裁到
    import chibi as K, sheets as SH  # noqa: E402（只有 audit 用到）
    ch = Image.open(ROOT / 'art/town/chars1.png').convert('RGBA'); errs = []
    if ch.size != (K.C * K.N * 4, K.C * 10): errs.append(f'尺寸 {ch.size}')
    for r_ in range(ch.height // K.C): errs += [f'第{r_ + 1}列 {e}' for e in K.check_row(ch.crop((0, r_ * K.C, ch.width, (r_ + 1) * K.C)))]
    for name, cw, chh in [('items', 32, 32), ('nodes', 64, 64), ('mobs', 48, 40)]: errs += [f'{name} {e}' for e in SH.check(Image.open(ROOT / f'art/world/{name}.png').convert('RGBA'), cw, chh)]
    bad += bool(errs); print('  town/chars1.png＋world/items,nodes,mobs ' + ('fail:' + '；'.join(errs[:6]) if errs else 'OK'))
    HOME.mkdir(parents=True, exist_ok=True); C.render(show, HOME / 'audit-render.png')
    print(f"已登錄素材 {len(show)} 項＋角色表，不合格 {bad}；渲染預覽：{HOME / 'audit-render.png'}"); return bad


if __name__ == '__main__':
    cmd, rest = sys.argv[1], sys.argv[2:]
    if cmd == 'audit': sys.exit(1 if cmd_audit(None, {}) else 0)
    job, opts = load(rest[0]), {}
    it = iter(rest[1:])
    for x in it:
        if x.startswith('--'):
            k = x[2:]; opts[k] = True if k in ('dry', 'more') else next(it)
        elif '=' in x: k, v = x.split('=', 1); opts[k] = v
    sys.exit(1 if {'plan': cmd_plan, 'gen': cmd_gen, 'post': cmd_post, 'check': cmd_check, 'register': cmd_register}[cmd](job, opts) else 0)
