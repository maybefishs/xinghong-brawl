# 後製（與生成器無關）：任何來源的原始圖 → 符合 spec.json 的遊戲像素圖
# 去背 → 只留主體 → 裁透明邊 → 縮到規格框 → 透明度二值化 → 減色（無抖色、像素對齊）
# 角色：切格 → 每格去背 → 腳底與中心對齊 → 全表共用色盤
import numpy as np
from PIL import Image, ImageEnhance
from scipy import ndimage


def key_bg(im, key=(255, 0, 255), tol=80):
    """去背：已經有透明就沿用；否則把「從邊緣連通、接近背景色」的像素挖空（主體裡同色的點不會被挖）。
    沒指定背景色時取四角平均（白底、淺灰底也能用）"""
    im = im.convert('RGBA'); a = np.array(im)
    if (a[..., 3] < 250).mean() > 0.05: return Image.fromarray(bleed(a))
    rgb = a[..., :3].astype(int)
    corner = np.median(np.concatenate([rgb[0, 0:4], rgb[0, -4:], rgb[-1, 0:4], rgb[-1, -4:]]), axis=0)
    if key is None or np.abs(corner - np.array(key)).sum() > tol: key = corner   # 不是洋紅底（白底、灰底）就用四角的顏色
    dist = np.abs(rgb - np.array(key)).sum(-1)
    lab, _ = ndimage.label(dist < tol)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    a[np.isin(lab, list(edge)), 3] = 0
    if tuple(int(v) for v in key) == (255, 0, 255): a[dist < tol, 3] = 0   # 洋紅底：物件不會用到洋紅，被包住的空隙（椅腳間）也挖掉
    # 去掉背景色溢到邊緣的色邊：透明區旁 1 像素內、偏背景色的也挖掉
    ring = ndimage.binary_dilation(a[..., 3] == 0) & (dist < tol * 2)
    a[ring, 3] = 0
    return Image.fromarray(bleed(a))


def bleed(a):
    """透明像素的顏色換成最近的不透明像素：縮圖時背景色才不會滲進邊緣"""
    hole = a[..., 3] < 128
    if hole.all() or not hole.any(): return a
    _, (iy, ix) = ndimage.distance_transform_edt(hole, return_indices=True)
    a[..., :3] = a[iy, ix, :3]
    return a


def pixelize(im, colors, palette=None):
    """減色＋透明度二值化：邊緣乾淨、像素對齊（不抖色）。palette：指定共用色盤（P 模式圖）"""
    im = im.convert('RGBA')
    a = im.getchannel('A').point(lambda v: 255 if v >= 128 else 0)
    rgb = im.convert('RGB')
    if palette is not None: rgb = rgb.quantize(palette=palette, dither=Image.Dither.NONE)
    elif colors: rgb = rgb.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    out = rgb.convert('RGB').convert('RGBA'); out.putalpha(a)
    return out


def biggest(im):
    """一張圖裡有好幾個小物件（AI 偶爾出成素材表）：只留面積最大的那一塊（連通區域）"""
    a = np.array(im.getchannel('A')) >= 40
    lab, n = ndimage.label(ndimage.binary_closing(a, iterations=1))
    if n <= 1: return im
    k = 1 + int(np.argmax(ndimage.sum(a, lab, range(1, n + 1))))
    out = np.array(im); out[lab != k, 3] = 0
    return Image.fromarray(out)


def grid(im, lo=2, hi=16, need=0.8):
    """像素對齊：AI「像素畫」通常是放大 N 倍畫的；找出 N 與起點（顏色變化幾乎都落在 N 的倍數上）。找不到回傳 (1, 0, 0)"""
    a = np.array(im.convert('RGBA')).astype(int)
    a = a * (a[..., 3:] >= 128)   # 透明處一律當成同一色，填色造成的假邊不算
    def axis(x):
        ch = np.nonzero((np.abs(np.diff(x, axis=1)).sum(-1) > 24).any(axis=0))[0] + 1
        if len(ch) < 8: return {}
        return {p: max(((ch % p) == o).mean() for o in range(p)) for p in range(lo, hi + 1)}
    sx, sy = axis(a), axis(a.transpose(1, 0, 2))
    ok = [p for p in range(hi, lo - 1, -1) if sx.get(p, 0) >= need and sy.get(p, 0) >= need]
    if not ok: return 1, 0, 0
    p = ok[0]
    off = lambda x: int(np.bincount((np.nonzero((np.abs(np.diff(x, axis=1)).sum(-1) > 24).any(axis=0))[0] + 1) % p).argmax())
    return p, off(a), off(a.transpose(1, 0, 2))


def snap(im):
    """依格線取每格中心點縮回原生像素（不內插、不糊）"""
    p, ox, oy = grid(im)
    if p == 1: return im
    w, h = (im.width - ox) // p, (im.height - oy) // p
    return im.resize((w, h), Image.NEAREST, box=(ox, oy, ox + w * p, oy + h * p))


def fit(im, box):
    im = biggest(im)
    bb = im.getchannel('A').point(lambda v: 255 if v >= 40 else 0).getbbox()
    im = snap(im.crop(bb))
    if im.width <= box[0] and im.height <= box[1]: return im   # 原生像素就放得進規格框：不再縮放（太小交給驗證警告）
    k = min(box[0] / im.width, box[1] / im.height)
    w, h = max(1, round(im.width * k)), max(1, round(im.height * k))
    return im.resize((w * 4, h * 4), Image.LANCZOS).resize((w, h), Image.BOX)   # 先放大再盒狀縮小：細線不會斷


def period(a):
    """一維訊號的重複週期（自相關第一個強峰）；找不到回 None"""
    a = a - a.mean(); n = len(a)
    f = np.fft.rfft(a, 2 * n); r = np.fft.irfft(f * np.conj(f))[:n]
    if r[0] <= 0: return None
    r = r / r[0]; lo = max(8, n // 64)
    for i in range(lo, n // 2):
        if r[i] > 0.5 and r[i] >= r[i - 1] and r[i] >= r[i + 1]: return i
    return None


def tex32(im, colors=14):
    """地板：原始圖常是好幾個重複花樣，整張縮成 32 會糊掉 → 先切出一個重複單位（找不到就取中央正方形）再縮"""
    g = np.asarray(im.convert('L'), dtype=float); h, w = g.shape
    px, py = period(g.mean(0)), period(g.mean(1))
    if px and py: im = im.crop((0, 0, px, py))
    else: s = min(w, h); im = im.crop(((w - s) // 2, (h - s) // 2, (w + s) // 2, (h + s) // 2))
    return pixelize(im.convert('RGBA').resize((32, 32), Image.BOX), colors)


def wall(face_src, window=None, colors=20):
    """牆塊 32×48：上 16 列是牆頂（同材質、亮一點），下 32 列是牆面（暗一點）；可貼窗戶"""
    face = ImageEnhance.Brightness(face_src.convert('RGB').resize((32, 32), Image.BOX)).enhance(0.9)
    top = ImageEnhance.Brightness(face_src.convert('RGB').resize((32, 16), Image.BOX)).enhance(1.18)
    im = Image.new('RGBA', (32, 48))
    im.paste(top, (0, 0)); im.paste(face, (0, 16))
    dark = Image.new('RGBA', (32, 2), (35, 34, 46, 255))
    im.paste(dark, (0, 14)); im.paste(dark, (0, 46))   # 牆頂與牆面交界、牆腳陰影
    if window is not None:
        w = fit(window, (22, 22)); im.alpha_composite(w, ((32 - w.width) // 2, 16 + (32 - w.height) // 2 - 2))
    return pixelize(im, colors)


def object_box(spec, kind, w, h):
    """物件規格框（像素）：寬＝占地寬、高＝占地高＋可高出量"""
    t = spec['tile']; k = spec['kinds'][kind]
    return (w * t - 2, h * t + k.get('max_over', 0) - 2)


def make(spec, item, raw):
    """單張原始圖 → 遊戲圖（依 kind）"""
    kind, k = item['kind'], spec['kinds'][item['kind']]
    if kind == 'floor': return tex32(raw, k['colors'])
    if kind == 'wall': return wall(raw, None, k['colors'])
    if kind == 'character': return sheet(spec, raw)
    im = key_bg(raw, tuple(spec['bg_key']))
    return pixelize(fit(im, object_box(spec, kind, item.get('w', 1), item.get('h', 1))), k['colors'])


def sheet(spec, raw, cols=None, rows=None):
    """角色走路表：原始圖切成 dirs×frames 格 → 每格去背、只留主體 → 同一比例縮放 → 腳底貼齊 foot、水平置中 → 全表共用色盤"""
    k = spec['kinds']['character']; C = k['cell']; n = k['dirs'] * k['frames']
    raw = key_bg(raw, tuple(spec['bg_key']))
    p, ox, oy = grid(raw)
    if p > 1: raw = raw.resize(((raw.width - ox) // p, (raw.height - oy) // p), Image.NEAREST, box=(ox, oy, ox + (raw.width - ox) // p * p, oy + (raw.height - oy) // p * p))
    cols = cols or n; rows = rows or 1
    cw, ch = raw.width / cols, raw.height / rows
    cells = [biggest(raw.crop((round(i % cols * cw), round(i // cols * ch), round((i % cols + 1) * cw), round((i // cols + 1) * ch))))
             for i in range(n)]
    boxes = [c.getchannel('A').point(lambda v: 255 if v >= 128 else 0).getbbox() for c in cells]
    hs = sorted(b[3] - b[1] for b in boxes if b); s = k['body_h'] / hs[len(hs) // 2]   # 全部格子同一縮放，身高對齊既有角色
    if abs(s - 1) < 0.12: s = 1   # 已經是原生尺寸：不縮放，像素不糊
    out = Image.new('RGBA', (C * n, C))
    for i, (c, b) in enumerate(zip(cells, boxes)):
        if not b: continue
        c = c.crop(b); w, h = max(1, round(c.width * s)), max(1, round(c.height * s))
        if s != 1: c = c.resize((w * 4, h * 4), Image.LANCZOS).resize((w, h), Image.BOX)
        out.alpha_composite(c, (i * C + (C - w) // 2, k['foot'] - h))
    pal = out.convert('RGB').quantize(colors=k['colors'] or 64, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    return pixelize(out, 0, palette=pal)
