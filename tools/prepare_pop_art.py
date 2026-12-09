"""Convert original ImageGen PNGs into anchored, lossless runtime WebP assets."""

import argparse
from collections.abc import Sequence
import json
from pathlib import Path
from typing import Final, TypedDict

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

Rect = tuple[int, int, int, int]
Point = tuple[int, int]
FRAME: Final[Point] = (128, 144)
ANCHOR: Final[Point] = (64, 136)
DIRECTIONS: Final = ("down", "up", "left", "right")
TILES: Final = ("floor", "wall", "cabinet", "desk", "box", "debris", "exit", "printer")
ITEMS: Final = ("capacity", "power", "speed", "shield", "remote", "kick")
# 行走方向依畫格方向，檔案 ID 對應 data.js 的既有九位角色。
CHARACTERS: Final = ("xin", "niu", "geng", "jing", "ami", "xian", "wen", "qi", "kai")
NEAR_WHITE: Final = 223


class Asset(TypedDict):
    file: str
    anchor: Point


class CharacterAsset(Asset):
    order: tuple[str, ...]
    directions: dict[str, list[Rect]]


class EnemyAsset(Asset):
    move: list[Rect]
    hit: list[Rect]


class Manifest(TypedDict):
    version: int
    characters: dict[str, CharacterAsset]
    tiles: dict[str, Asset]
    balloons: dict[str, Asset]
    items: dict[str, Asset]
    enemies: dict[str, EnemyAsset]
    cover: str | None


def cut_grid(image: Image.Image, cols: int, rows: int) -> list[Image.Image]:
    """Split a source atlas without interpolation at the boundaries."""
    w, h = image.size
    return [
        image.crop((i * w // cols, j * h // rows, (i + 1) * w // cols, (j + 1) * h // rows))
        for j in range(rows) for i in range(cols)
    ]


def remove_white(image: Image.Image) -> Image.Image:
    """Clear only white connected to the border, preserving white clothing inside."""
    rgb = np.asarray(image.convert("RGB"), dtype=np.int16)
    pale = (rgb.min(axis=2) >= NEAR_WHITE) & (np.ptp(rgb, axis=2) <= 22)
    mask = Image.fromarray(np.where(pale, 255, 0).astype(np.uint8))
    w, h = mask.size
    padded = Image.new("L", (w + 2, h + 2), 255)
    padded.paste(mask, (1, 1))
    ImageDraw.floodfill(padded, (0, 0), 128)
    inner = padded.crop((1, 1, w + 1, h + 1))
    return inner.point(lambda value: 0 if value == 128 else 255)


def keep_subject(alpha: Image.Image) -> Image.Image:
    """Keep the largest connected body and a narrow margin for antialiased edges."""
    small = alpha.copy()
    small.thumbnail((184, 184), Image.Resampling.BILINEAR)
    labels = small.point(lambda value: 255 if value >= 112 else 0)
    best = (0, 0)
    count = 0
    for y in range(labels.height):
        for x in range(labels.width):
            if labels.getpixel((x, y)) != 255:
                continue
            ImageDraw.floodfill(labels, (x, y), 129)
            size = labels.histogram()[129]
            if size > count:
                best, count = (x, y), size
            labels.paste(64, mask=labels.point(lambda value: 255 if value == 129 else 0))
    if not count:
        return alpha
    source = small.point(lambda value: 255 if value >= 112 else 0)
    ImageDraw.floodfill(source, best, 129)
    near = source.point(lambda value: 255 if value == 129 else 0).filter(ImageFilter.MaxFilter(5))
    rgba = np.asarray(alpha)
    mask = np.asarray(near.resize(alpha.size, Image.Resampling.NEAREST))
    return Image.fromarray(np.where(mask > 0, rgba, 0).astype(np.uint8))


def isolate(image: Image.Image) -> Image.Image:
    """Remove excess generated matte, then crop to the subject."""
    rgba = image.convert("RGBA")
    alpha = rgba.getchannel("A")
    hist = alpha.histogram()
    if sum(hist[:240]) < rgba.width * rgba.height * .005:
        alpha = remove_white(rgba)
    elif sum(hist[:32]) < rgba.width * rgba.height * .25:
        # Some sources return a translucent studio matte over nearly the whole sheet.
        alpha = alpha.point(lambda a: max(0, min(255, (a - 230) * 13)))
    else:
        alpha = alpha.point(lambda a: 0 if a < 18 else min(255, (a - 18) * 255 // 229))
    rgba.putalpha(keep_subject(alpha))
    box = rgba.getchannel("A").getbbox()
    if box is None:
        msg = "No opaque subject found"
        raise RuntimeError(msg)
    return rgba.crop(box)


def read(path: Path) -> Image.Image:
    """Load a copy of a source PNG before closing the file."""
    with Image.open(path) as image:
        return image.convert("RGBA")


def fitted(image: Image.Image, size: Point) -> Image.Image:
    """Fit inside the shared footprint without altering aspect ratio."""
    scale = min(size[0] / image.width, size[1] / image.height)
    return image.resize((round(image.width * scale), round(image.height * scale)), Image.Resampling.LANCZOS)


def write(image: Image.Image, path: Path) -> None:
    """Save lossless WebP while keeping alpha clean."""
    image.save(path, "WEBP", lossless=True, method=5)


def pack_sheet(path: Path, out: Path, cols: int, rows: int) -> list[Rect]:
    """Normalize each trimmed character and align feet on the shared anchor."""
    sheet = Image.new("RGBA", (cols * FRAME[0], rows * FRAME[1]))
    rects = []
    for i, cell in enumerate(cut_grid(read(path), cols, rows)):
        figure = fitted(isolate(cell), (112, 128))
        x, y = i % cols * FRAME[0], i // cols * FRAME[1]
        sheet.alpha_composite(figure, (x + ANCHOR[0] - figure.width // 2, y + ANCHOR[1] - figure.height))
        rects.append((x, y, *FRAME))
    write(sheet, out)
    return rects


def sprite(image: Image.Image, out: Path) -> Asset:
    """Store a prop and mark its ground anchor."""
    prop = fitted(isolate(image), (192, 192))
    write(prop, out)
    return {"file": out.name, "anchor": (prop.width // 2, prop.height)}


def build(raw: Path, out: Path) -> Manifest:
    """Build the playtest sample or all present assets from one raw directory."""
    out.mkdir(parents=True, exist_ok=True)
    data: Manifest = {"version": 1, "characters": {}, "tiles": {}, "balloons": {},
                      "items": {}, "enemies": {}, "cover": None}
    for name in CHARACTERS:
        path = raw / f"walk-{name}.png"
        if path.exists():
            target = out / f"walk-{name}.webp"
            rects = pack_sheet(path, target, 3, 4)
            data["characters"][name] = {"file": target.name, "anchor": ANCHOR, "order": DIRECTIONS,
                                        "directions": {d: rects[i * 3:i * 3 + 3] for i, d in enumerate(DIRECTIONS)}}
    for atlas, cols, rows, names, target_map in (
        ("office", 4, 2, TILES, data["tiles"]),
        ("items", 3, 2, ITEMS, data["items"]),
        ("balloons", 3, 3, CHARACTERS, data["balloons"]),
    ):
        path = raw / f"{atlas}.png"
        if not path.exists():
            continue
        cells = cut_grid(read(path), cols, rows)
        for key, cell in zip(names, cells, strict=True):
            target_map[key] = sprite(cell, out / f"{atlas}-{key}.webp")
    example = raw / "balloon-xin.png"
    if example.exists():
        data["balloons"]["xin"] = sprite(read(example), out / "balloon-xin.webp")
    special = raw / "bomb-xin.png"
    if special.exists():
        data["items"]["capacity"] = sprite(read(special), out / "items-capacity.webp")
    for i in range(3):
        path = raw / f"enemy-{i}.png"
        if path.exists():
            target = out / f"enemy-{i}.webp"
            rects = pack_sheet(path, target, 3, 1)
            data["enemies"][str(i)] = {"file": target.name, "anchor": ANCHOR, "move": rects[:2], "hit": rects[2:]}
    cover = raw / "cover.png"
    if cover.exists():
        image = read(cover).convert("RGB")
        image.thumbnail((1024, 640), Image.Resampling.LANCZOS)
        write(image, out / "cover.webp")
        data["cover"] = "cover.webp"
    (out / "manifest.json").write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    return data


def main(argv: Sequence[str] | None = None) -> None:
    """Build assets from files with the documented names."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args(argv)
    result = build(args.source, args.output)
    print(" · ".join(f"{len(result[k])} {k}" for k in ("characters", "tiles", "balloons", "items", "enemies")))


if __name__ == "__main__":
    main()
