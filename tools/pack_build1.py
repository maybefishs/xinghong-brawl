# 歷史紀錄：build1 包當時的後製腳本（素材已鎖定，不要重跑覆寫）。新素材一律用 tools/artkit（docs/art-pipeline.md）
# 星鴻物語素材包 build1 後製：Colab 原始總表 → 遊戲用像素圖 ＋ 登錄到 art/world/assets.json
# 用法：python tools/pack_build1.py <原始材質總表.png> <原始物件總表.png> <picks.json>
#   原始總表由 tools/town-art.ipynb 最後一格 產生（材質 128 格 8 欄、物件 RGBA 256 格 8 欄；每種 2 個候選）
#   picks.json：{"材質或物件名": 候選編號 0/1}
# 步驟：選候選 → 去背（物件已在 Colab 用 rembg）→ 裁掉透明邊 → 縮到規格框 → 透明度二值化 → 減色（像素對齊、無抖色）→ 存 PNG（無損）→ 尺寸驗證 → 寫入登錄表
import json, sys, os
from PIL import Image, ImageEnhance

ROOT = os.path.join(os.path.dirname(__file__), '..')
OUT = os.path.join(ROOT, 'art', 'world', 'build1')
TEX = ['floor_wood', 'floor_tile', 'floor_stone', 'carpet_red', 'wall_brick', 'wall_cream', 'wall_wood', 'bridge']
OBJ = ['door', 'window', 'table', 'chair', 'bed', 'chest', 'counter', 'sign', 'plant', 'arcade', 'shelf']
# 物件規格框（寬, 高 像素）：一格 32×32，圖底部置中貼齊占地下緣，可以往上高出占地
BOX = {'door': (30, 46), 'table': (30, 30), 'chair': (22, 30), 'bed': (30, 60), 'chest': (28, 26), 'counter': (62, 40),
       'sign': (28, 38), 'plant': (24, 32), 'arcade': (30, 52), 'shelf': (30, 46)}

def cell(sheet, i, s):
    return sheet.crop(((i % 8) * s, (i // 8) * s, (i % 8) * s + s, (i // 8) * s + s))

def pixelize(im, colors):
    """減色＋透明度二值化：邊緣乾淨、像素對齊（不抖色）"""
    im = im.convert('RGBA')
    a = im.getchannel('A').point(lambda v: 255 if v >= 128 else 0)
    rgb = im.convert('RGB').quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert('RGB')
    out = rgb.convert('RGBA'); out.putalpha(a)
    return out

def biggest(im):
    """一張圖裡有好幾個小物件（AI 偶爾出成素材表）：只留面積最大的那一塊（連通區域）"""
    import numpy as np
    from scipy import ndimage
    a = np.array(im.getchannel('A')) >= 40
    lab, n = ndimage.label(ndimage.binary_closing(a, iterations=1))
    if n <= 1: return im
    k = 1 + int(np.argmax(ndimage.sum(a, lab, range(1, n + 1))))
    out = np.array(im); out[lab != k, 3] = 0
    return Image.fromarray(out)

def fit(im, box):
    im = biggest(im)
    bb = im.getchannel('A').point(lambda v: 255 if v >= 40 else 0).getbbox()
    im = im.crop(bb)
    k = min(box[0] / im.width, box[1] / im.height)
    w, h = max(1, round(im.width * k)), max(1, round(im.height * k))
    return im.resize((w * 4, h * 4), Image.LANCZOS).resize((w, h), Image.BOX)   # 先放大再盒狀縮小：細線不會斷

def tex32(im):
    return pixelize(im.convert('RGBA').resize((32, 32), Image.BOX), 14)

def wall(face_src, window=None):
    """牆塊 32×48：上 16 列是牆頂（同材質、亮一點），下 32 列是牆面（暗一點）；可貼窗戶"""
    face = ImageEnhance.Brightness(face_src.convert('RGB').resize((32, 32), Image.BOX)).enhance(0.9)
    top = ImageEnhance.Brightness(face_src.convert('RGB').resize((32, 16), Image.BOX)).enhance(1.18)
    im = Image.new('RGBA', (32, 48))
    im.paste(top, (0, 0)); im.paste(face, (0, 16))
    dark = Image.new('RGBA', (32, 2), (35, 34, 46, 255))
    im.paste(dark, (0, 14)); im.paste(dark, (0, 46))   # 牆頂與牆面交界、牆腳陰影
    if window is not None:
        w = fit(window, (22, 22)); im.alpha_composite(w, ((32 - w.width) // 2, 16 + (32 - w.height) // 2 - 2))
    return pixelize(im, 20)

def main(tex_path, obj_path, picks_path):
    tex, obj, picks = Image.open(tex_path), Image.open(obj_path).convert('RGBA'), json.load(open(picks_path, encoding='utf-8'))
    T = {k: cell(tex, i * 2 + picks.get(k, 0), 128) for i, k in enumerate(TEX)}
    O = {k: cell(obj, i * 2 + picks.get(k, 0), 256) for i, k in enumerate(OBJ)}
    os.makedirs(OUT, exist_ok=True)
    made = {}
    for k in ['floor_wood', 'floor_tile', 'floor_stone', 'carpet_red', 'bridge']: made[k] = tex32(T[k])
    for k in ['wall_brick', 'wall_cream', 'wall_wood']:
        made[k] = wall(T[k]); made[k + '_win'] = wall(T[k], O['window'])
    for k, box in BOX.items(): made[k] = pixelize(fit(O[k], box), 24)
    for k, im in made.items(): im.save(os.path.join(OUT, k + '.png'), optimize=True)
    # 總覽圖（放大 4 倍）給人看
    names = list(made); sheet = Image.new('RGBA', (8 * 72, ((len(names) + 7) // 8) * 72), (240, 232, 208, 255))
    for i, k in enumerate(names):
        im = made[k]; sheet.alpha_composite(im, ((i % 8) * 72 + (72 - im.width) // 2, (i // 8) * 72 + 72 - im.height - 4))
    sheet.resize((sheet.width * 2, sheet.height * 2), Image.NEAREST).save(os.path.join(OUT, '..', 'build1-preview.png'))
    register()
    print('ok', len(made))

# 登錄表：名稱、分類、占地、費用、功能元件（新增素材只要在這裡加一行再跑一次，或直接編 assets.json）
ITEMS = [
    dict(id='floor_wood', name='木地板', cat='floor', layer='floor', cost={'coins': 2}, fn=[{'type': 'decor'}]),
    dict(id='floor_tile', name='磁磚地板', cat='floor', layer='floor', cost={'coins': 2}, fn=[{'type': 'decor'}]),
    dict(id='floor_stone', name='石板地', cat='floor', layer='floor', cost={'coins': 2}, fn=[{'type': 'decor'}]),
    dict(id='carpet_red', name='紅地毯', cat='floor', layer='floor', cost={'coins': 4}, fn=[{'type': 'decor'}]),
    dict(id='bridge', name='木橋', cat='floor', layer='floor', bridge=True, on=['water'], pub=True, cost={'coins': 6}, fn=[{'type': 'decor'}]),
    dict(id='wall_brick', name='紅磚牆', cat='wall', cost={'coins': 3}, fn=[{'type': 'decor'}]),
    dict(id='wall_cream', name='米色牆', cat='wall', cost={'coins': 3}, fn=[{'type': 'decor'}]),
    dict(id='wall_wood', name='木板牆', cat='wall', cost={'coins': 3}, fn=[{'type': 'decor'}]),
    dict(id='wall_brick_win', name='紅磚窗', cat='wall', cost={'coins': 5}, fn=[{'type': 'decor'}]),
    dict(id='wall_cream_win', name='米色窗', cat='wall', cost={'coins': 5}, fn=[{'type': 'decor'}]),
    dict(id='wall_wood_win', name='木板窗', cat='wall', cost={'coins': 5}, fn=[{'type': 'decor'}]),
    dict(id='door', name='木門', cat='wall', solid=False, cost={'coins': 6}, fn=[{'type': 'decor'}]),
    dict(id='table', name='木桌', cat='furn', cost={'coins': 8}, fn=[{'type': 'decor'}]),
    dict(id='chair', name='椅子', cat='furn', solid=False, cost={'coins': 6}, fn=[{'type': 'seat'}]),
    dict(id='bed', name='床', cat='furn', h=2, cost={'coins': 20}, fn=[{'type': 'bed'}]),
    dict(id='chest', name='收納箱', cat='furn', cost={'coins': 12, 'wood': 1}, fn=[{'type': 'storage'}]),
    dict(id='shelf', name='書櫃', cat='furn', cost={'coins': 14}, fn=[{'type': 'decor'}]),
    dict(id='plant', name='盆栽', cat='furn', cost={'coins': 5}, pub=True, fn=[{'type': 'decor'}]),
    dict(id='counter', name='櫃檯', cat='fac', w=2, cost={'coins': 30}, fn=[{'type': 'shop', 'title': '我的小店'}]),
    dict(id='sign', name='告示牌', cat='fac', cost={'coins': 6}, pub=True, fn=[{'type': 'sign', 'text': ''}]),
    dict(id='arcade', name='遊戲機台', cat='fac', cost={'coins': 60, 'brick': 1}, pub=True, fn=[{'type': 'portal', 'to': 'brawl'}]),
]
def register():
    p = os.path.join(ROOT, 'art', 'world', 'assets.json')
    a = json.load(open(p, encoding='utf-8'))
    items = [{**{'id': d['id'], 'name': d['name'], 'cat': d['cat'], 'img': f"art/world/build1/{d['id']}.png"}, **{k: v for k, v in d.items() if k not in ('id', 'name', 'cat')}} for d in ITEMS]
    pack = {'id': 'build1', 'name': '模組建築與家具 第一包', 'ver': 1, 'by': 'Colab SDXL pixel-art-xl＋rembg（tools/town-art.ipynb 最後一格 → tools/pack_build1.py）', 'items': items}
    a['packs'] = [x for x in a['packs'] if x['id'] != 'build1'] + [pack]
    with open(p, 'w', encoding='utf-8', newline='\n') as f:
        f.write(json.dumps(a, ensure_ascii=False, indent=2) + '\n')

if __name__ == '__main__':
    main(*sys.argv[1:4])
