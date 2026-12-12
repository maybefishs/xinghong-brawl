# 像素圖無損壓縮：顏色 ≤256 的 PNG 改存成調色盤 PNG（每個像素逐一比對，完全一樣才寫回），通常小 50–70%。
# 用法：python tools/artkit/pngpal.py            → art/town、art/world 底下全部
#       python tools/artkit/pngpal.py a.png b.png → 指定檔案
# 產圖腳本（sheets.py、tiles2.py…）輸出 RGBA，產完再跑一次這支。顏色超過 256 的（角色表、小米頭像）原樣不動。
import io
import sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]


def palettize(path):
    im = Image.open(path)
    if im.mode == 'P':
        return None
    rgba = im.convert('RGBA')
    cols = rgba.getcolors(256)
    if not cols:
        return None
    pal = [c for _, c in cols]
    idx = {c: i for i, c in enumerate(pal)}
    q = Image.new('P', rgba.size)
    q.putdata([idx[p] for p in rgba.getdata()])
    q.putpalette([v for c in pal for v in c[:3]])
    alpha = bytes(c[3] for c in pal)
    buf = io.BytesIO()
    q.save(buf, 'PNG', optimize=True, **({'transparency': alpha} if min(alpha) < 255 else {}))
    back = Image.open(io.BytesIO(buf.getvalue())).convert('RGBA')
    if list(back.getdata()) != list(rgba.getdata()):   # 無損檢查
        raise SystemExit(f'{path} 轉完不一樣，停下來')
    return buf.getvalue()


def main(args):
    files = [Path(a) for a in args] or sorted([*ROOT.glob('art/town/*.png'), *ROOT.glob('art/world/*.png')])
    before = after = 0
    for f in files:
        s0 = f.stat().st_size
        data = palettize(f)
        before += s0
        if data and len(data) < s0:
            f.write_bytes(data)
            after += len(data)
            print(f'{f.relative_to(ROOT)}  {s0} → {len(data)}')
        else:
            after += s0
    print(f'合計 {before} → {after} bytes')


if __name__ == '__main__':
    main(sys.argv[1:])
