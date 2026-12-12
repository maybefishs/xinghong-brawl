"""Flow 素材表 → 遊戲圖集（道具圖示、採集點、怪物）。切圖沿用 chibi.sprites（連通區塊，不靠固定格線）。

- items：4×5 圖示 → art/world/items.png，每格 32×32、圖示最長邊 26px 置中；順序＝js/world/items.js 的 ICON
- nodes：2×4 採集物 → art/world/nodes.png，每格 64×64、底部置中貼齊；全部同一縮放（以大石頭寬 30px 為準）
- mobs：3×4 怪物（面向左、4 格移動）→ art/world/mobs.png，每格 48×40、腳底在第 39 列；每列第 5 格＝受擊；右向由遊戲鏡像
用法：python tools/artkit/sheets.py <收件夾>（讀 icons1.png、nodes1.png、mobs2.png）
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
import chibi as K  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
MOB_H = [17, 24, 29]   # 黏黏、山豬、石頭怪的身高（玩家約 28）


def shrink_to(c, s):
    return K.shrink(c, s)


def items(im):
    cells = [c for row in K.sprites(im, 4, 5) for c in row]
    out = Image.new('RGBA', (32 * 5, 32 * 4))
    for i, c in enumerate(cells):
        c = shrink_to(c, 26 / max(c.size))
        out.alpha_composite(c, (i % 5 * 32 + (32 - c.width) // 2, i // 5 * 32 + (32 - c.height) // 2))
    return K.quant(out)


def nodes(im):
    cells = [c for row in K.sprites(im, 2, 4) for c in row]
    s = 30 / cells[2].width   # 第 3 個＝大石頭
    out = Image.new('RGBA', (64 * len(cells), 64))
    for i, c in enumerate(cells):
        c = shrink_to(c, s)
        if c.width > 64 or c.height > 64: c = shrink_to(c, min(64 / c.width, 64 / c.height))
        out.alpha_composite(c, (i * 64 + (64 - c.width) // 2, 64 - c.height))
    return K.quant(out)


def mobs(im):
    rows = K.sprites(im, 3, 4)
    out = Image.new('RGBA', (48 * 5, 40 * 3))
    for r, row in enumerate(rows):
        hs = sorted(c.height for c in row); s = MOB_H[r] / hs[len(hs) // 2]
        cells = []
        for c in row:
            c = shrink_to(c, s); cell = Image.new('RGBA', (48, 40))
            cell.alpha_composite(c, ((48 - c.width) // 2, 39 - c.height)); cells.append(cell)
        cells.append(K.hurt(cells[0]))
        strip = Image.new('RGBA', (48 * 5, 40))
        for i, c in enumerate(cells): strip.alpha_composite(c, (i * 48, 0))
        out.alpha_composite(K.quant(strip), (0, r * 40))   # 一隻怪一個色盤（共用會讓灰石頭被綠苔染色）
    return out


def check(im, cw, ch):
    """每格都要有東西、不能碰到格子左右邊（被裁到）"""
    a = np.asarray(im)[..., 3] > 0; bad = []
    for y in range(0, im.height, ch):
        for x in range(0, im.width, cw):
            c = a[y:y + ch, x:x + cw]
            if not c.any(): bad.append(f'({x},{y}) 空的')
            elif c[:, 0].any() or c[:, -1].any(): bad.append(f'({x},{y}) 碰到邊')
    return bad


if __name__ == '__main__':
    src = Path(sys.argv[1]); dst = ROOT / 'art/world'
    for name, f, fn, cw, ch in [('items', 'icons1.png', items, 32, 32), ('nodes', 'nodes1.png', nodes, 64, 64), ('mobs', 'mobs2.png', mobs, 48, 40)]:
        im = fn(Image.open(src / f)); bad = check(im, cw, ch)
        im.save(dst / f'{name}.png', optimize=True); print(name, im.size, 'OK' if not bad else bad)
