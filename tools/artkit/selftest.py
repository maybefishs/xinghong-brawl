# 工作流自我測試（不花錢、不連網）：python tools/artkit/selftest.py
# 用已合格素材做「假的 AI 原始圖」跑完整流程，並確認壞圖一定被擋下、付費生成器沒金鑰／沒預算一定停
import io, json, os, sys, tempfile, urllib.error
from pathlib import Path
from PIL import Image

H = Path(__file__).parent; sys.path.insert(0, str(H))
tmp = Path(tempfile.mkdtemp(prefix='artkit-')); os.environ['ARTKIT_HOME'] = str(tmp)
import check as C, post as P, providers as V
ROOT = H.parents[1]; SPEC = json.loads((H / 'spec.json').read_text(encoding='utf-8'))
MAG = (255, 0, 255, 255)
fails = lambda r: [m for l, m in r if l == 'fail']


def on_magenta(im, size=1024, scale=8):
    """模擬 AI 輸出：放大、貼在洋紅底、不透明"""
    im = im.convert('RGBA').resize((im.width * scale, im.height * scale), Image.NEAREST)
    bg = Image.new('RGBA', (size, size), MAG); bg.alpha_composite(im, ((size - im.width) // 2, (size - im.height) // 2))
    return bg.convert('RGB')


# 1. 物件：洋紅底原始圖 → 後製 → 合格、尺寸在占地內、貼底
chair = {'id': 'kit_chair', 'kind': 'object', 'w': 1, 'h': 1, 'solid': False}
out = P.make(SPEC, chair, on_magenta(Image.open(ROOT / 'art/world/build1/chair.png')))
assert not fails(C.check(SPEC, chair, out)), C.check(SPEC, chair, out)
assert out.width <= 32 and out.getbbox()[3] == out.height
import numpy as np; ref = Image.open(ROOT / 'art/world/build1/chair.png').convert('RGBA')
A, B = np.array(out), np.array(ref); vis = B[..., 3] >= 128
assert out.size == ref.size and ((A[..., 3] >= 128) == vis).all() and (A[vis, :3] == B[vis, :3]).all(), '像素對齊：8 倍放大＋偏移的假 AI 圖要還原成一模一樣'

# 2. 角色：既有角色表第一列放大貼洋紅底（4:1）→ 切格對齊 → 合格
row = Image.open(ROOT / 'art/town/chars.png').crop((0, 0, 768, 64))
raw = Image.new('RGBA', (3072, 768), MAG); raw.alpha_composite(row.convert('RGBA').resize((3072, 256), Image.NEAREST), (0, 256))
sh = P.sheet(SPEC, raw.convert('RGB'))
o, s_ = np.array(row.convert('RGBA')), np.array(sh)
assert ((o[..., 3] >= 128) == (s_[..., 3] >= 128)).all() and np.abs(o[..., :3].astype(int) - s_[..., :3])[o[..., 3] >= 128].max(-1).mean() < 2, '角色表還原：輪廓一致、顏色幾乎一致'
assert sh.size == (768, 64) and not fails(C.check(SPEC, {'kind': 'character'}, sh)), C.check(SPEC, {'kind': 'character'}, sh)

# 3. 壞圖一定擋下
bad = on_magenta(Image.open(ROOT / 'art/world/build1/table.png'), 32, 1).convert('RGBA')            # 背景沒去
assert fails(C.check(SPEC, {'kind': 'object', 'w': 1, 'h': 1}, bad))
fl = Image.new('RGBA', (30, 40)); fl.alpha_composite(Image.open(ROOT / 'art/world/build1/table.png').convert('RGBA'), (0, 0))   # 底部空白＝浮空
assert any('浮在空中' in m for m in fails(C.check(SPEC, {'kind': 'object', 'w': 1, 'h': 1}, fl)))
jit = Image.open(ROOT / 'art/town/chars.png').convert('RGBA').crop((0, 0, 768, 64)); f1 = jit.crop((64, 0, 128, 64))
jit.paste(Image.new('RGBA', (64, 64)), (64, 0)); jit.alpha_composite(f1, (64, -4))                   # 第 2 格往上跳 4px
assert any('腳底' in m for m in fails(C.check(SPEC, {'kind': 'character'}, jit)))
hole = Image.open(ROOT / 'art/world/build1/floor_wood.png').convert('RGBA'); hole.putpixel((5, 5), (0, 0, 0, 0))
assert fails(C.check(SPEC, {'kind': 'floor'}, hole))
# 地板原始圖是好幾個重複花樣的長方形 → 要切出單一重複再縮，花樣不能糊掉
fw = Image.open(ROOT / 'art/world/build1/floor_wood.png').convert('RGB').resize((256, 256), Image.NEAREST)
rep = Image.new('RGB', (256 * 5, 256 * 3))
for i in range(5):
    for j in range(3): rep.paste(fw, (i * 256, j * 256))
d = np.abs(np.asarray(P.tex32(rep), dtype=int)[..., :3] - np.asarray(fw.resize((32, 32), Image.BOX), dtype=int)).mean()
assert d < 2, d   # 舊做法（整張縮）約 4.5
assert fails(C.check(SPEC, {'kind': 'object', 'w': 1, 'h': 1}, Image.open(ROOT / 'art/town/tpl_house.png' if (ROOT / 'art/town/tpl_house.png').exists() else ROOT / 'art/town/house.png')))   # 3 格寬房子塞 1 格

# 4. 生成器：inbox 收圖、Gemini 沒金鑰／沒預算會停、429 會重試、花費有記錄、兩種回應格式都認得
inbox, rawd = tmp / 'inbox', tmp / 'raw'; inbox.mkdir(); rawd.mkdir(); led = V.Ledger(tmp / 'ledger.jsonl')
on_magenta(Image.open(ROOT / 'art/world/build1/chair.png')).save(inbox / 'kit_chair_flow1.png')
assert len(V.get('flow', inbox).generate(chair, '', [], 1, rawd, led)) == 1
assert len(V.get('flow', inbox).generate(chair, '', [], 1, rawd, led)) == 0, '同一張不重複收'
assert len(V.get('colab', inbox).generate(chair, 'p', [], 1, rawd, led)) == 0, '換生成器名稱也不重複收'
assert json.loads((inbox / 'colab_job.json').read_text(encoding='utf-8'))[0]['id'] == 'kit_chair', 'Colab 工作單'
g = V.Gemini(); os.environ.pop('GEMINI_API_KEY', None)
try: g.generate(chair, 'p', [], 1, rawd, led, budget=1); raise AssertionError('沒金鑰應該停')
except SystemExit as e: assert 'GEMINI_API_KEY' in str(e)
os.environ['GEMINI_API_KEY'] = 'fake'
try: g.generate(chair, 'p', [], 1, rawd, led, budget=0); raise AssertionError('沒預算應該停')
except SystemExit as e: assert '預算' in str(e)
png = io.BytesIO(); Image.new('RGB', (8, 8), MAG[:3]).save(png, 'PNG'); import base64; b = base64.b64encode(png.getvalue()).decode()
assert V.Gemini._images({'steps': [{'type': 'model_output', 'content': [{'type': 'image', 'data': b}]}]}) == [b]
assert V.Gemini._images({'candidates': [{'content': {'parts': [{'inlineData': {'data': b}}]}}]}) == [b]
calls = []
def fake(body, key):
    calls.append(body)
    if len(calls) == 1: raise urllib.error.HTTPError('u', 429, 'quota', {}, None)
    return {'steps': [{'type': 'model_output', 'content': [{'type': 'image', 'data': b}]}]}
g._call = fake; V.time.sleep = lambda s: None
got = g.generate(chair, 'p', [ROOT / 'art/world/build1/table.png'], 1, rawd, led, budget=1)
assert len(got) == 1 and len(calls) == 2 and calls[0]['input'][1]['type'] == 'image', '429 後重試成功、參考圖有送出'
rows = [json.loads(l) for l in (tmp / 'ledger.jsonl').read_text(encoding='utf-8').splitlines()]
assert any(r.get('err') == 'HTTP 429' and r['retry'] for r in rows) and abs(led.spent('gemini') - g.estimate(1)) < 1e-9

C.render([(chair, out), ({'id': 'kit_hero', 'kind': 'object', 'w': 2, 'h': 1, 'solid': False}, sh.crop((0, 0, 64, 64)))], tmp / 'render.png')
print('artkit selftest ok', tmp)
