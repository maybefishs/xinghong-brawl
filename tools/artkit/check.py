# 驗證（與生成器無關）：AI 圖不能直接當遊戲素材，要過這關才准登錄
# 結果分 fail（不准登錄）與 warn（要人看一眼）；render() 產出實際貼在遊戲地面上的預覽圖
import numpy as np
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]


def _bbox(im):
    return im.getchannel('A').point(lambda v: 255 if v >= 128 else 0).getbbox()


def _colors(im):
    a = np.array(im.convert('RGBA')).reshape(-1, 4)
    return len(np.unique(a[a[:, 3] > 0][:, :3], axis=0))


def check(spec, item, im):
    """item：{kind, w, h, solid, layer}；回傳 [(level, 訊息)]，沒有 fail 才算合格"""
    im = im.convert('RGBA'); T = spec['tile']; kind = item['kind']; k = spec['kinds'][kind]
    a = np.array(im)[..., 3]; out = []
    fail = lambda m: out.append(('fail', m)); warn = lambda m: out.append(('warn', m))
    semi = ((a > 0) & (a < 255)).mean()
    if semi > 0.002: warn(f'半透明像素 {semi:.1%}（邊緣會糊，後製應二值化）')
    if k.get('colors') and _colors(im) > k['colors']: fail(f"顏色 {_colors(im)} 色，超過規格 {k['colors']} 色")

    if kind == 'floor':
        if im.size != (T, T): fail(f'尺寸 {im.size}，地板要剛好 {T}×{T}')
        if (a < 255).any(): fail('地板不能有透明')
        g = np.array(im.convert('L'), dtype=float)
        seam = (np.abs(g[:, 0] - g[:, -1]).mean() + np.abs(g[0] - g[-1]).mean()) / 2
        inner = (np.abs(np.diff(g, axis=1)).mean() + np.abs(np.diff(g, axis=0)).mean()) / 2
        if seam > inner * 2.5 + 4: warn(f'接縫明顯（邊緣差 {seam:.0f}，內部平均 {inner:.0f}）')
        return out
    if kind == 'wall':
        if im.size != (T, T * 3 // 2): fail(f'尺寸 {im.size}，牆塊要 {T}×{T * 3 // 2}')
        if (a < 255).any(): fail('牆塊不能有透明')
        return out
    if kind == 'character': return out + check_sheet(spec, im)

    # 物件／建築：占地、貼地、去背、碰撞
    w, h = item.get('w', 1), item.get('h', 1); bb = _bbox(im)
    if not bb: fail('整張透明'); return out
    side = k.get('max_side', 0)
    if im.width > w * T + 2 * side: fail(f'寬 {im.width}px 超過占地 {w} 格＋左右凸出（{w * T + 2 * side}px）')
    if im.height > h * T + k.get('max_over', 0): fail(f"高 {im.height}px 超過上限 {h * T + k.get('max_over', 0)}px")
    if bb[3] != im.height: fail('底部有空白列：圖要貼齊占地下緣，不然會浮在空中')
    if im.width < w * T * 0.45: warn(f'寬 {im.width}px 不到占地一半，看起來會太小')
    # 背景沒去乾淨：四角都不透明且是同一個「背景色」（洋紅、白、淺灰），或殘留大量洋紅
    rgb = np.array(im)[..., :3].astype(int); key = np.array(spec['bg_key'])
    cs = [rgb[0, 0], rgb[0, -1], rgb[-1, 0], rgb[-1, -1]]
    bgish = lambda c: np.abs(c - key).sum() < 90 or (c.min() > 200 and c.max() - c.min() < 20)
    if all(a[y, x] >= 128 for y, x in ((0, 0), (0, -1), (-1, 0), (-1, -1))) and all(np.abs(c - cs[0]).sum() < 30 for c in cs) and bgish(cs[0]):
        fail('背景沒去掉（四角都是背景色）')
    mag = ((np.abs(rgb - key).sum(-1) < 90) & (a >= 128)).mean()
    if mag > 0.005: fail(f'殘留洋紅背景色 {mag:.1%}')
    if item.get('solid', True) and item.get('layer', 'main') == 'main':
        foot = a[-h * T:] >= 128   # 碰撞範圍＝占地；占地那幾列要看得到東西，不然玩家會撞上空氣
        cover = foot.any(axis=0).mean() * im.width / (w * T)
        if cover < 0.4: warn(f'占地範圍內只有 {cover:.0%} 寬看得到東西，碰撞會像撞到空氣')
    return out


def check_sheet(spec, im):
    """角色表：格子尺寸、腳底同一線、水平置中、同方向的 3 格大小與顏色一致（動畫不跳）"""
    k = spec['kinds']['character']; C = k['cell']; n = k['dirs'] * k['frames']; out = []
    if im.width % (C * n) or im.height % C: return [('fail', f'尺寸 {im.size}：要是 {C * n}×{C} 的整數倍（每列 {n} 格）')]
    for r in range(im.height // C):
        boxes, avg = [], []
        for i in range(n):
            c = im.crop((i * C, r * C, i * C + C, r * C + C)); b = _bbox(c)
            if not b: out.append(('fail', f'第 {r + 1} 列第 {i + 1} 格是空的')); boxes.append(None); avg.append(None); continue
            boxes.append(b); px = np.array(c)[..., :3][np.array(c)[..., 3] >= 128]; avg.append(px.mean(0))
            if abs(b[3] - k['foot']) > 1: out.append(('fail', f'第 {r + 1} 列第 {i + 1} 格腳底在 {b[3]}，規格 {k["foot"]}（走路會上下跳）'))
            if abs((b[0] + b[2]) / 2 - C / 2) > 5: out.append(('warn', f'第 {r + 1} 列第 {i + 1} 格沒置中（中心 {(b[0] + b[2]) / 2:.0f}）'))
        for d in range(k['dirs']):
            fs = [j for j in range(d * k['frames'], (d + 1) * k['frames']) if boxes[j]]
            hs = [boxes[j][3] - boxes[j][1] for j in fs]
            if hs and max(hs) - min(hs) > 4: out.append(('fail', f'第 {r + 1} 列方向 {d + 1}：3 格身高差 {max(hs) - min(hs)}px（動畫會抖）'))
            cs = [avg[j] for j in fs]
            if len(cs) > 1 and max(np.abs(x - cs[0]).max() for x in cs) > 18: out.append(('fail', f'第 {r + 1} 列方向 {d + 1}：3 格顏色差太多（不像同一人）'))
        hs = [b[3] - b[1] for b in boxes if b]
        if hs and max(hs) - min(hs) > 8: out.append(('warn', f'第 {r + 1} 列四個方向身高差 {max(hs) - min(hs)}px'))
    return out


def render(items, path):
    """實際渲染檢查：每張素材依占地貼在遊戲草地圖塊上（放大 3 倍、最近鄰），旁邊放一個角色比例尺，紅框＝碰撞占地"""
    T = 32; tiles = Image.open(ROOT / 'art/town/tiles.png').convert('RGBA'); grass = tiles.crop((0, 0, T, T))
    who = Image.open(ROOT / 'art/town/chars.png').convert('RGBA').crop((0, 0, 64, 64))
    cellw = max(max(it['w'] for it, _ in items) * T + 80, 160); cellh = max(max(im.height for _, im in items) + 40, 140)
    cols = min(6, len(items)); rows = (len(items) + cols - 1) // cols
    sheet = Image.new('RGBA', (cols * cellw, rows * cellh))
    for y in range(0, sheet.height, T):
        for x in range(0, sheet.width, T): sheet.paste(grass, (x, y))
    from PIL import ImageDraw
    d = ImageDraw.Draw(sheet)
    for n, (it, im) in enumerate(items):
        ox, oy = (n % cols) * cellw + 8, (n // cols) * cellh + cellh - 8
        fx = ox + 4; fy = oy - it['h'] * T
        if it['kind'] in ('floor', 'wall'):
            for j in range(2):
                for i in range(2): sheet.alpha_composite(im, (fx + i * T, oy - (j + 1) * im.height))
        else:
            sheet.alpha_composite(im, (fx + (it['w'] * T - im.width) // 2, oy - im.height))
            if it.get('solid', True): d.rectangle((fx, fy, fx + it['w'] * T - 1, oy - 1), outline=(230, 40, 40, 255))
        sheet.alpha_composite(who, (ox + it['w'] * T + 12, oy - 61))
        top = oy - (2 * im.height if it['kind'] in ('floor', 'wall') else im.height)
        d.text((ox, top - 14), it['id'], fill=(255, 255, 255, 255), stroke_width=1, stroke_fill=(0, 0, 0, 255))
    sheet.resize((sheet.width * 3, sheet.height * 3), Image.NEAREST).save(path)
    return path
