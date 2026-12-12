"""一格角色（chibi）後製：Flow 產的走路表、跑步表（各 3 列×4 欄：正面、左側、背面）→ 遊戲用的一列 44 格。

格子 32×32、腳底 bbox 下緣在第 31 列、身高約 BODY_H px。每方向 11 格：idle0 idle1 walk0-3 run0-3 hit；方向順序 0下 1左 2右 3上。
- 右側＝左側鏡像（Flow 只畫左側，左右才會是同一個人）
- idle0＝走路第 1 格；idle1＝上半身往下 1px（呼吸）；hit＝idle0 往後仰 1px、整體提亮偏紅（受擊閃光）
- 全部格子用同一縮放比例（以正面走路的身高中位數決定）、水平以「上半身」中心對齊（腿張開不會左右晃）
- 一個角色一個色盤（48 色），走路、跑步同一份色盤
用法：python tools/artkit/chibi.py <收件夾> <輸出 chars1.png> id1 id2 …（檔名 <id>_walk*.png、<id>_run*.png，取挑選表指定的那張）
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

C, FOOT, BODY_H, COLORS = 32, 31, 28, 48
FRAMES = ['idle0', 'idle1', 'walk0', 'walk1', 'walk2', 'walk3', 'run0', 'run1', 'run2', 'run3', 'hit']
N = len(FRAMES)


def sprites(im, rows=3, cols=4):
    """透明底的表 → rows×cols 個角色（各自裁好、RGBA），用連通區塊找，不靠固定格線"""
    im = im.convert('RGBA'); a = np.asarray(im)[..., 3] >= 128
    lab, n = ndimage.label(ndimage.binary_dilation(a, iterations=max(2, im.width // 300)))
    sizes = ndimage.sum(a, lab, range(1, n + 1))
    keep = [i + 1 for i in np.argsort(sizes)[::-1][:rows * cols]]
    if len(keep) < rows * cols: raise ValueError(f'只找到 {len(keep)} 個角色，要 {rows * cols} 個')
    boxes = []
    for k in keep:
        ys, xs = np.where((lab == k) & a)
        boxes.append((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    boxes.sort(key=lambda b: (b[1] + b[3]) / 2)
    grid = [sorted(boxes[r * cols:(r + 1) * cols], key=lambda b: b[0]) for r in range(rows)]
    out = []
    for row in grid:
        for b in row:
            c = im.crop(b); m = Image.new('RGBA', c.size)
            lab2 = (lab[b[1]:b[3], b[0]:b[2]] > 0) & a[b[1]:b[3], b[0]:b[2]]
            m.paste(c, mask=Image.fromarray((lab2 * 255).astype(np.uint8)))
            out.append(m)
    return [out[r * cols:(r + 1) * cols] for r in range(rows)]


def shrink(c, s):
    w, h = max(1, round(c.width * s)), max(1, round(c.height * s))
    a = c.resize((w * 4, h * 4), Image.LANCZOS).resize((w, h), Image.BOX)
    arr = np.asarray(a).copy(); arr[..., 3] = np.where(arr[..., 3] >= 110, 255, 0)
    return Image.fromarray(arr)


def place(c):
    """縮好的角色貼進 32×32：腳底貼齊 FOOT，水平以上半身中心置中"""
    cell = Image.new('RGBA', (C, C)); a = np.asarray(c)[..., 3] > 0
    top = a[: max(1, int(c.height * 0.6))]; xs = np.where(top.any(0))[0]
    cx = (xs.min() + xs.max() + 1) / 2 if len(xs) else c.width / 2
    x = round(C / 2 - cx); y = FOOT - c.height
    cell.paste(c, (x, y), c)   # 超出格子的部分會被裁掉（check_row 會報「碰到邊」）
    return cell


def breathe(cell):
    """idle1：腰以上往下 1px"""
    a = np.asarray(cell).copy(); ys = np.where(a[..., 3].any(1))[0]
    if not len(ys): return cell
    waist = ys.min() + int((ys.max() - ys.min()) * 0.55)
    up = a[:waist].copy(); a[1:waist + 1] = np.where(up[..., 3:4] > 0, up, a[1:waist + 1]); a[ys.min()] = 0
    return Image.fromarray(a)


def hurt(cell):
    a = np.asarray(cell).astype(int).copy(); m = a[..., 3] > 0
    a[..., 0][m] = np.minimum(255, a[..., 0][m] * 0.75 + 70); a[..., 1][m] = a[..., 1][m] * 0.8 + 20; a[..., 2][m] = a[..., 2][m] * 0.8 + 20
    out = Image.new('RGBA', cell.size); out.paste(Image.fromarray(a.astype(np.uint8)), (0, -1))
    return out


def row_of(walk, run):
    """一個角色：走路表＋跑步表 → 一列 44 格（RGBA，量化前）"""
    W, R = sprites(walk), sprites(run)
    hs = sorted(c.height for c in W[0]); s = BODY_H / hs[len(hs) // 2]
    sh = lambda c: place(shrink(c, s))
    dirs = {0: (W[0], R[0]), 1: (W[1], R[1]), 3: (W[2], R[2])}
    cells = {}
    for d, (w, r) in dirs.items():
        w = [sh(c) for c in w]; r = [sh(c) for c in r]
        idle = w[0]
        cells[d] = [idle, breathe(idle), *w, *r, hurt(idle)]
    cells[2] = [c.transpose(Image.FLIP_LEFT_RIGHT) for c in cells[1]]
    out = Image.new('RGBA', (C * N * 4, C))
    for d in range(4):
        for i, c in enumerate(cells[d]): out.paste(c, ((d * N + i) * C, 0))
    return out


def quant(row):
    pal = row.convert('RGB').quantize(colors=COLORS, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    rgb = row.convert('RGB').quantize(palette=pal, dither=Image.Dither.NONE).convert('RGB')
    out = rgb.convert('RGBA'); out.putalpha(row.getchannel('A')); return out


def check_row(row):
    """腳底要貼齊、四方向身高差不大；回傳問題清單"""
    bad = []; a = np.asarray(row)[..., 3]
    hs = {}
    for f in range(N * 4):
        cell = a[:, f * C:(f + 1) * C]; ys = np.where(cell.any(1))[0]
        if not len(ys): bad.append(f'第 {f} 格是空的'); continue
        if FRAMES[f % N] != 'hit' and ys.max() + 1 != FOOT: bad.append(f'第 {f} 格腳底在 {ys.max() + 1}')
        hs.setdefault(f // N, []).append(ys.max() + 1 - ys.min())
        if ys.min() < 0 or (cell.any(0)[0] or cell.any(0)[-1]): bad.append(f'第 {f} 格碰到邊')
    med = [sorted(v)[len(v) // 2] for v in hs.values()]
    if med and max(med) - min(med) > 4: bad.append(f'四方向身高差 {max(med) - min(med)}px')
    return bad


if __name__ == '__main__':
    src, dst, ids = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3:]
    rows = []
    for spec in ids:   # id 或 id:walk檔:run檔
        p = spec.split(':'); cid = p[0]
        wf = src / (p[1] if len(p) > 1 else f'{cid}_walk1.png'); rf = src / (p[2] if len(p) > 2 else f'{cid}_run1.png')
        r = quant(row_of(Image.open(wf), Image.open(rf)))
        bad = check_row(r); print(cid, 'OK' if not bad else bad)
        rows.append(r)
    sheet = Image.new('RGBA', (C * N * 4, C * len(rows)))
    for i, r in enumerate(rows): sheet.paste(r, (0, i * C))
    sheet.save(dst); print('寫出', dst, sheet.size)
