# 彰化地圖用的新地形格：從既有 tiles.png（Colab／Flow 同一套像素風）重新上色，保留原本的筆觸紋理，不另外畫粗糙的新圖。
# 用法：python tools/artkit/tiles2.py   → 改寫 art/town/tiles.png（前 13 格不動，後面補 13–19）
# 13 沙灘（廣場格上暖黃）、14/15 海（水面兩格加深）、16 水田（水面轉泥綠＋一排排秧苗）、17 丘陵地（草地轉橄欖色）、
# 18 岩地（人行道格＋泥土斑點）、19 河床礫石（泥土格轉灰）。順序要跟 js/town-map.js 的 T 一致。
import sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'art/town/tiles.png'
TS = 32


def cell(a, i):
    return a[:, i * TS:(i + 1) * TS].astype(np.float32)


def recolor(t, rgb, contrast=1.0):
    """保留紋理（亮度起伏）換成目標顏色：out = 目標色 ×（亮度 / 平均亮度）"""
    lum = t @ np.array([0.299, 0.587, 0.114], np.float32)
    k = 1 + (lum / lum.mean() - 1) * contrast
    return np.clip(np.array(rgb, np.float32)[None, None, :] * k[..., None], 0, 255)


def build(a):
    grass, grass2, water, water2, walk, plaza, dirt = (cell(a, i) for i in (0, 1, 8, 9, 6, 7, 10))
    sand = recolor(plaza, (226, 206, 150), 0.9)
    sea = recolor(water, (52, 112, 170), 1.1)
    sea2 = recolor(water2, (52, 112, 170), 1.1)
    paddy = recolor(water, (104, 150, 112), 0.8)
    sprout = recolor(grass2, (92, 150, 60), 1.0)
    for y in range(TS):
        for x in range(TS):
            if (y % 8 in (2, 3, 4) and x % 4 == 1) or (y % 8 == 2 and x % 4 == 2):
                paddy[y, x] = sprout[y, x]
    hill = recolor(grass, (112, 124, 64), 1.1)
    rock = recolor(walk, (138, 134, 122), 1.3)
    spots = recolor(dirt, (96, 88, 76), 1.0)
    m = (dirt @ np.array([0.299, 0.587, 0.114], np.float32)) < np.percentile(dirt.mean(axis=2), 22)
    rock[m] = spots[m]
    gravel = recolor(dirt, (172, 164, 146), 1.4)
    return [sand, sea, sea2, paddy, hill, rock, gravel]


def main():
    a = np.asarray(Image.open(SRC).convert('RGB'))
    base = a[:, :13 * TS]   # 重跑時只拿原本的 13 格
    out = np.concatenate([base.astype(np.float32), *build(base)], axis=1).round().astype(np.uint8)
    Image.fromarray(out, 'RGB').save(SRC, optimize=True)
    print('tiles.png', out.shape[1] // TS, '格', SRC.stat().st_size, 'bytes')


if __name__ == '__main__':
    sys.exit(main())
