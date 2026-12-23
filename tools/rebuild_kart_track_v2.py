#!/usr/bin/env python3
"""Rebuild art/kart/scene/changhua.bin deterministically for the extended ~1,530m track (BRAWL-20261222-094).

Usage:
  python -X utf8 tools/rebuild_kart_track_v2.py          # rebuild changhua.bin + docs/kart-route.png
  python -X utf8 tools/rebuild_kart_track_v2.py --check  # verify size, header, and mesh counts
"""
from __future__ import annotations

import json
import math
import re
import struct
import subprocess
import sys
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
BIN_PATH = ROOT / "art/kart/scene/changhua.bin"
ROUTE_PNG = ROOT / "docs/kart-route.png"
DATA_JS = ROOT / "js/data.js"
BASE_REV = "a9d1ba7"
MAX_BYTES = int(9.5 * 1024 * 1024)


def load_data_track():
    txt = DATA_JS.read_text(encoding="utf-8")
    def grab_list(name: str):
        m = re.search(rf"{name}:\s*(\[\[.*?\]\])", txt)
        if not m:
            raise RuntimeError(f"找不到 Q.TRACK.{name}")
        s = re.sub(r"(?<=[\[, -])\.(?=\d)", "0.", m.group(1))
        return json.loads(s)
    shared = grab_list("shared")
    loop = grab_list("loop")
    office = grab_list("office")
    scale_m = re.search(r"scale:\s*([0-9.]+)", txt)
    scale = float(scale_m.group(1)) if scale_m else 2.1
    return shared, loop, office, scale


def load_orig_track():
    out = subprocess.check_output(
        ["git", "show", f"{BASE_REV}:js/data.js"], cwd=ROOT
    ).decode("utf-8")
    def grab_list(name: str):
        m = re.search(rf"{name}:\s*(\[\[.*?\]\])", out)
        s = re.sub(r"(?<=[\[, -])\.(?=\d)", "0.", m.group(1))
        return json.loads(s)
    return grab_list("shared"), grab_list("loop")


def sample_cr_blender(controls, sub=8):
    """Catmull-Rom in Blender coords [x, y, z] -> Three.js coords [x, z, -y] (unscaled Blender units)."""
    pts = np.array([[p[0], p[2], -p[1]] for p in controls], dtype=np.float64)
    out = []
    n = len(pts)
    for i in range(n - 1):
        a = pts[max(0, i - 1)]
        b = pts[i]
        c = pts[i + 1]
        d = pts[min(n - 1, i + 2)]
        for k in range(sub):
            t = k / sub
            p = 0.5 * (
                2 * b
                + (c - a) * t
                + (2 * a - 5 * b + 4 * c - d) * (t * t)
                + (3 * b - a - 3 * c + d) * (t * t * t)
            )
            out.append(p)
    out.append(pts[-1])
    return np.array(out, dtype=np.float64)


def unpack_xkm1(raw: bytes):
    assert raw[:4] == b"XKM1", "不是合法的 XKM1 格式"
    meta_len = struct.unpack_from("<I", raw, 4)[0]
    info = json.loads(raw[8 : 8 + meta_len].decode("utf-8"))
    off = (8 + meta_len + 3) & ~3
    meshes = []
    for m in info:
        cnt = m["n"] * 3
        pos = np.frombuffer(raw, dtype=np.float32, count=cnt, offset=off).reshape(-1, 3).copy()
        off += cnt * 4
        nrm = np.frombuffer(raw, dtype=np.int8, count=cnt, offset=off).reshape(-1, 3).copy()
        off = (off + cnt + 3) & ~3
        idx = np.frombuffer(raw, dtype=np.uint32, count=m["i"], offset=off).copy()
        off += m["i"] * 4
        meshes.append({"meta": dict(m), "pos": pos, "nrm": nrm, "idx": idx})
    return meshes


def pack_xkm1(meshes) -> bytes:
    info = []
    chunks = []
    for m in meshes:
        pos = np.ascontiguousarray(m["pos"], dtype=np.float32)
        nrm = np.ascontiguousarray(m["nrm"], dtype=np.int8)
        idx = np.ascontiguousarray(m["idx"], dtype=np.uint32)
        meta = dict(m["meta"])
        meta["n"] = int(len(pos))
        meta["i"] = int(len(idx))
        info.append(meta)
        pb = pos.tobytes()
        nb = nrm.tobytes()
        nb_pad = nb + b"\x00" * ((4 - (len(nb) & 3)) & 3)
        ib = idx.tobytes()
        chunks.append((pb, nb_pad, ib))
    meta_bytes = json.dumps(info, separators=(",", ":")).encode("utf-8")
    pad_len = (4 - ((8 + len(meta_bytes)) & 3)) & 3
    parts = [b"XKM1", struct.pack("<I", len(meta_bytes)), meta_bytes, b"\x00" * pad_len]
    for pb, nb_pad, ib in chunks:
        parts.extend([pb, nb_pad, ib])
    return b"".join(parts)


class MeshBuilder:
    def __init__(self):
        self.pos = []
        self.nrm = []
        self.idx = []

    def add_quad(self, a, b, c, d, normal=None):
        a = np.asarray(a, dtype=np.float32)
        b = np.asarray(b, dtype=np.float32)
        c = np.asarray(c, dtype=np.float32)
        d = np.asarray(d, dtype=np.float32)
        if normal is None:
            n = np.cross(b - a, c - a)
            ln = float(np.linalg.norm(n))
            n = n / ln if ln > 1e-6 else np.array([0.0, 1.0, 0.0], dtype=np.float32)
        else:
            n = np.asarray(normal, dtype=np.float32)
            ln = float(np.linalg.norm(n))
            n = n / ln if ln > 1e-6 else np.array([0.0, 1.0, 0.0], dtype=np.float32)
        ni = np.clip(np.round(n * 127.0), -127, 127).astype(np.int8)
        base = len(self.pos)
        self.pos.extend([a, b, c, d])
        self.nrm.extend([ni, ni, ni, ni])
        self.idx.extend([base, base + 1, base + 2, base, base + 2, base + 3])

    def build_arrays(self):
        if not self.pos:
            return (
                np.zeros((0, 3), dtype=np.float32),
                np.zeros((0, 3), dtype=np.int8),
                np.zeros((0,), dtype=np.uint32),
            )
        return (
            np.asarray(self.pos, dtype=np.float32),
            np.asarray(self.nrm, dtype=np.int8),
            np.asarray(self.idx, dtype=np.uint32),
        )


def strip_old_road_tris(mesh, kill_pts_xz: np.ndarray, radius: float, protect_fn):
    pos = mesh["pos"]
    idx = mesh["idx"].reshape(-1, 3)
    tri_pos = pos[idx]  # (T, 3, 3)
    cx = tri_pos[:, :, 0].mean(axis=1)
    cz = tri_pos[:, :, 2].mean(axis=1)
    dx = cx[:, None] - kill_pts_xz[None, :, 0]
    dz = cz[:, None] - kill_pts_xz[None, :, 1]
    min_d2 = (dx * dx + dz * dz).min(axis=1)
    keep = min_d2 > (radius * radius)
    keep |= protect_fn(cx, cz)
    mesh["idx"] = idx[keep].reshape(-1).astype(np.uint32)


def carve_corridor(mesh, lines: list, half=3.6, lo=0.12, hi=1.6, max_edge=1.5):
    """把伸進新路面淨空（中心線兩側 half、路面上方 lo～hi）的舊三角形切掉。
    大三角形（舊草坡邊長可到 60）先四等分，只丟真的擋路的小塊，不在地面挖大洞。lines 要夠密。
    落在線段端點外的不算（接縫處的上坡舊路會比端點高，切掉會破洞）。"""
    idx = mesh["idx"].reshape(-1, 3)
    if not len(idx):
        return
    g = np.array([(a / 6, b / 6, 1 - a / 6 - b / 6) for a in range(7) for b in range(7 - a)])
    line = np.concatenate(lines)
    ends = np.zeros(len(line), dtype=bool)
    k = 0
    for ln_ in lines:
        ends[k] = ends[k + len(ln_) - 1] = True
        k += len(ln_)
    bmin, bmax = line.min(0) - half, line.max(0) + half

    def state(tri):   # 0 不擋路、1 整塊在淨空裡、2 部分擋路
        a, b = tri.min(0), tri.max(0)
        if a[0] > bmax[0] or b[0] < bmin[0] or a[2] > bmax[2] or b[2] < bmin[2]:
            return 0
        s = g @ tri
        d2 = (s[:, None, 0] - line[None, :, 0]) ** 2 + (s[:, None, 2] - line[None, :, 2]) ** 2
        j = d2.argmin(1)
        dy = s[:, 1] - line[j, 1]
        inside = (d2[np.arange(len(s)), j] < half * half) & (dy > lo) & (dy < hi) & ~ends[j]
        return 0 if not inside.any() else (1 if inside.all() else 2)

    pos, nrm = mesh["pos"], mesh["nrm"]
    keep, new_pos, new_nrm = [], [], []
    base = len(pos)
    changed = False
    for tri in idx:
        P = pos[tri].astype(np.float64)
        if state(P) == 0:
            keep.extend(tri)
            continue
        changed = True
        stack = [P]
        while stack:
            q = stack.pop()
            st = state(q)
            if st == 0:
                k = base + len(new_pos)
                new_pos.extend(q)
                new_nrm.extend([nrm[tri[0]]] * 3)   # 平面，三個頂點法線相同
                keep.extend([k, k + 1, k + 2])
            elif st == 2 and np.linalg.norm(q - np.roll(q, 1, axis=0), axis=1).max() > max_edge:
                a, b, c = q
                ab, bc, ca = (a + b) / 2, (b + c) / 2, (c + a) / 2
                stack += [np.array(v) for v in ((a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca))]
    if changed:
        if new_pos:
            mesh["pos"] = np.concatenate([pos, np.array(new_pos, dtype=np.float32)])
            mesh["nrm"] = np.concatenate([nrm, np.array(new_nrm, dtype=np.int8)])
        mesh["idx"] = np.array(keep, dtype=np.uint32)
        compact_mesh(mesh)


def add_segment_geometry(pts, builders, dash_phase=0.0):
    """Build exact-profile road, curb, edge stripes, skirt, yellow dashes, grass bank, guardrail."""
    b_asphalt, b_curb, b_edge, b_skirt, b_dash, b_grass, b_rail, b_post = builders
    n = len(pts)
    # Precompute tangents & right-normals in XZ plane
    tang = np.zeros((n, 2), dtype=np.float64)
    for i in range(n):
        a = pts[max(0, i - 1)]
        b = pts[min(n - 1, i + 1)]
        dx, dz = b[0] - a[0], b[2] - a[2]
        ln = math.hypot(dx, dz) or 1.0
        tang[i] = [dx / ln, dz / ln]
    # Matches game.js trackPt: right offset = (+dz/len, -dx/len)
    nrm = np.stack([tang[:, 1], -tang[:, 0]], axis=1)

    def at(i, lat, dy=0.0):
        return (pts[i][0] + nrm[i, 0] * lat, pts[i][1] + dy, pts[i][2] + nrm[i, 1] * lat)

    acc = dash_phase
    post_acc = 0.0
    for i in range(n - 1):
        seg_len = float(np.hypot(pts[i + 1, 0] - pts[i, 0], pts[i + 1, 2] - pts[i, 2]))
        if seg_len < 1e-4:
            continue
        # 35 asphalt [-3.75, +3.75]
        b_asphalt.add_quad(at(i, -3.75, 0.0), at(i, 3.75, 0.0), at(i + 1, 3.75, 0.0), at(i + 1, -3.75, 0.0), (0, 1, 0))
        # 37 white edge lines
        for l0, l1 in [(-3.55, -3.45), (3.45, 3.55)]:
            b_edge.add_quad(at(i, l0, 0.022), at(i, l1, 0.022), at(i + 1, l1, 0.022), at(i + 1, l0, 0.022), (0, 1, 0))
        # 39 yellow center dashes (every 2.4 Bu draw 1.3 Bu)
        if (acc % 2.4) < 1.3:
            b_dash.add_quad(at(i, -0.07, 0.024), at(i, 0.07, 0.024), at(i + 1, 0.07, 0.024), at(i + 1, -0.07, 0.024), (0, 1, 0))
        # 36 raised curbs (top + inner vertical wall)
        for side in (-1, 1):
            lin = side * 3.75
            lout = side * 4.02
            if side < 0:
                b_curb.add_quad(at(i, lout, 0.145), at(i, lin, 0.145), at(i + 1, lin, 0.145), at(i + 1, lout, 0.145), (0, 1, 0))
            else:
                b_curb.add_quad(at(i, lin, 0.145), at(i, lout, 0.145), at(i + 1, lout, 0.145), at(i + 1, lin, 0.145), (0, 1, 0))
            b_curb.add_quad(at(i, lin, 0.0), at(i, lin, 0.145), at(i + 1, lin, 0.145), at(i + 1, lin, 0.0), (-nrm[i, 0] * side, 0, -nrm[i, 1] * side))
            # 38 dark road base skirt
            b_skirt.add_quad(at(i, lin, -1.75), at(i, lin, 0.0), at(i + 1, lin, 0.0), at(i + 1, lin, -1.75), (nrm[i, 0] * side, 0, nrm[i, 1] * side))
            # 24 deep grass embankment skirt (narrowed to ±9.2 Bu to avoid S-curve fan self-intersection)
            y0 = pts[i][1]
            y1 = pts[i + 1][1]
            b_grass.add_quad(
                at(i, lout, 0.08),
                (pts[i][0] + nrm[i, 0] * (side * 9.2), min(y0 - 1.4, -2.18), pts[i][2] + nrm[i, 1] * (side * 9.2)),
                (pts[i + 1][0] + nrm[i + 1, 0] * (side * 9.2), min(y1 - 1.4, -2.18), pts[i + 1][2] + nrm[i + 1, 1] * (side * 9.2)),
                at(i + 1, lout, 0.08),
                (0, 1, 0),
            )
            # Outer guardrail beam (idx 5) — exact RGB & height matched to filterRailOpenings!
            rl = side * 3.88
            b_rail.add_quad(at(i, rl, 0.36), at(i, rl, 0.56), at(i + 1, rl, 0.56), at(i + 1, rl, 0.36), (-nrm[i, 0] * side, 0, -nrm[i, 1] * side))
        # Guardrail posts (idx 6) every ~2.6 Bu
        post_acc += seg_len
        if post_acc >= 2.6:
            post_acc = 0.0
            for side in (-1, 1):
                px = pts[i][0] + nrm[i, 0] * (side * 3.92)
                py = pts[i][1]
                pz = pts[i][2] + nrm[i, 1] * (side * 3.92)
                hw = 0.08
                p0 = (px - hw, py + 0.0, pz - hw)
                p1 = (px + hw, py + 0.0, pz - hw)
                p2 = (px + hw, py + 0.0, pz + hw)
                p3 = (px - hw, py + 0.0, pz + hw)
                q0 = (px - hw, py + 0.58, pz - hw)
                q1 = (px + hw, py + 0.58, pz - hw)
                q2 = (px + hw, py + 0.58, pz + hw)
                q3 = (px - hw, py + 0.58, pz + hw)
                b_post.add_quad(p0, p1, q1, q0, (0, 0, -1))
                b_post.add_quad(p1, p2, q2, q1, (1, 0, 0))
                b_post.add_quad(p2, p3, q3, q2, (0, 0, 1))
                b_post.add_quad(p3, p0, q0, q3, (-1, 0, 0))
        acc += seg_len
    return acc


def append_mesh_data(mesh, builder: MeshBuilder):
    npos, nnrm, nidx = builder.build_arrays()
    if len(npos) == 0:
        return
    base = len(mesh["pos"])
    mesh["pos"] = np.concatenate([mesh["pos"], npos], axis=0)
    mesh["nrm"] = np.concatenate([mesh["nrm"], nnrm], axis=0)
    mesh["idx"] = np.concatenate([mesh["idx"], nidx + base], axis=0)


def compact_mesh(mesh):
    idx = mesh["idx"]
    if len(idx) == 0:
        mesh["pos"] = np.zeros((0, 3), dtype=np.float32)
        mesh["nrm"] = np.zeros((0, 3), dtype=np.int8)
        return
    used = np.unique(idx)
    remap = np.full(len(mesh["pos"]), -1, dtype=np.int64)
    remap[used] = np.arange(len(used), dtype=np.int64)
    mesh["pos"] = mesh["pos"][used]
    mesh["nrm"] = mesh["nrm"][used]
    mesh["idx"] = remap[idx].astype(np.uint32)


def draw_route_png(shared, loop, office):
    try:
        from PIL import Image, ImageDraw, ImageFont
    except ImportError:
        print("略過 docs/kart-route.png（未安裝 Pillow）")
        return
    W, H = 1400, 860
    img = Image.new("RGB", (W, H), (18, 25, 32))
    d = ImageDraw.Draw(img)
    font_path = r"C:\Windows\Fonts\msjhbd.ttc"
    try:
        f_title = ImageFont.truetype(font_path, 38)
        f_sub = ImageFont.truetype(font_path, 22)
        f_lbl = ImageFont.truetype(font_path, 18)
    except Exception:
        f_title = f_sub = f_lbl = ImageFont.load_default()

    d.text((54, 34), "彰化三圈賽道 v2（加長至 ~1,530m）", fill=(246, 232, 184), font=f_title)
    d.text((54, 86), "鎖定前段地標、大佛山頂、民生地下道與星鴻辦公室；東擴彰化霓虹夜市 S 彎、南擴改裝維修灣。", fill=(166, 188, 198), font=f_sub)

    # Panel 1: Outdoor map
    d.rounded_rectangle((46, 140, 910, 800), radius=18, fill=(28, 38, 46), outline=(58, 74, 86), width=2)
    s_pts = sample_cr_blender(shared, sub=8)
    l_pts = sample_cr_blender(loop, sub=8)

    def to_px(x, z):
        # Blender x in [-90..105], Blender y = -z in [-115..80]
        by = -z
        px = 100 + (x - (-88)) / 195 * 760
        py = 760 - (by - (-112)) / 190 * 570
        return (px, py)

    # subtle grid
    for gx in range(-80, 110, 20):
        d.line([to_px(gx, 112), to_px(gx, -78)], fill=(38, 50, 58), width=1)
    for gy in range(-100, 80, 20):
        d.line([to_px(-88, -gy), to_px(105, -gy)], fill=(38, 50, 58), width=1)

    d.line([to_px(p[0], p[2]) for p in s_pts], fill=(92, 196, 232), width=10)
    d.line([to_px(p[0], p[2]) for p in l_pts], fill=(242, 168, 78), width=10)

    marks = [
        (-62, 47, "星鴻總部起跑＋主看台", (255, 224, 112)),
        (-56, 7.6, "稅務局", (220, 240, 245)),
        (-62, -29.8, "八卦山牌樓", (220, 240, 245)),
        (-35, -63, "大佛跳台", (255, 210, 100)),
        (1, -58.3, "開彰祖廟", (220, 240, 245)),
        (31, -43, "戶政事務所", (220, 240, 245)),
        (82, 22, "S3 夜市 S 彎", (255, 130, 210)),
        (0, 29, "民生地下道", (255, 200, 120)),
        (-58, 98, "S4 改裝維修灣", (120, 240, 220)),
    ]
    for mx, mz, lbl, col in marks:
        px, py = to_px(mx, mz)
        d.ellipse((px - 6, py - 6, px + 6, py + 6), fill=col, outline=(20, 24, 30), width=2)
        d.text((px + 10, py - 10), lbl, fill=col, font=f_lbl)

    # Panel 2: Office summary
    d.rounded_rectangle((940, 140, 1354, 800), radius=18, fill=(28, 38, 46), outline=(58, 74, 86), width=2)
    d.text((974, 174), "第 3 圈：星鴻辦公室", fill=(208, 232, 132), font=f_sub)
    o_pts = sample_cr_blender(office, sub=6)
    def op(x, z):
        by = -z
        px = 1147 + x * 9
        py = 650 - by * 9
        return (px, py)
    d.line([op(p[0], p[2]) for p in o_pts], fill=(192, 224, 108), width=9)
    d.text((974, 742), "藍線：三圈共用  橘線：前兩圈折返", fill=(180, 198, 208), font=f_lbl)
    img.save(ROUTE_PNG)
    print(f"已更新路線圖：{ROUTE_PNG}")


def check_bin():
    raw = BIN_PATH.read_bytes()
    assert len(raw) <= MAX_BYTES, f"changhua.bin {len(raw)/1024/1024:.2f} MB 超過上限 {MAX_BYTES/1024/1024:.2f} MB"
    meshes = unpack_xkm1(raw)
    tris = sum(len(m["idx"]) // 3 for m in meshes)
    print(f"OK changhua.bin: {len(raw)/1024/1024:.2f} MB ({len(raw)} B), meshes={len(meshes)}, tris={tris}")


def _road_near(P, line):
    """P (N,3) 每點最近的中心線：回傳水平距離、該處路面高度、索引。"""
    d, y, k = np.empty(len(P)), np.empty(len(P)), np.empty(len(P), dtype=np.int64)
    for i in range(0, len(P), 2048):
        p = P[i : i + 2048]
        d2 = (p[:, None, 0] - line[None, :, 0]) ** 2 + (p[:, None, 2] - line[None, :, 2]) ** 2
        j = d2.argmin(1)
        d[i : i + 2048] = np.sqrt(d2[np.arange(len(p)), j])
        k[i : i + 2048] = j
        # 路面高度要投影到線段上內插：只拿最近取樣點的高度，上坡路段會壓出波浪
        best, h = np.full(len(p), np.inf), line[j, 1].copy()
        for nb in (np.maximum(j - 1, 0), np.minimum(j + 1, len(line) - 1)):
            a, e = line[j], line[nb] - line[j]
            L2 = e[:, 0] ** 2 + e[:, 2] ** 2
            t = np.clip(((p[:, 0] - a[:, 0]) * e[:, 0] + (p[:, 2] - a[:, 2]) * e[:, 2]) / np.maximum(L2, 1e-12), 0, 1)
            dist = (p[:, 0] - a[:, 0] - t * e[:, 0]) ** 2 + (p[:, 2] - a[:, 2] - t * e[:, 2]) ** 2
            use = (L2 > 1e-9) & (L2 < 4.0) & (dist < best)   # 兩段取樣接點距離很遠，不可拿來內插
            best[use], h[use] = dist[use], a[use, 1] + t[use] * e[use, 1]
        y[i : i + 2048] = h
    return d, y, k


def _tri_near_line(tri, line, half):
    """三角形（水平投影）是否有任何部分落在中心線 half 以內。大三角形也不會漏。"""
    lo, hi = tri.min(0) - half, tri.max(0) + half
    P = line[(line[:, 0] >= lo[0]) & (line[:, 0] <= hi[0]) & (line[:, 2] >= lo[2]) & (line[:, 2] <= hi[2])][:, [0, 2]]
    if not len(P):
        return False
    V = tri[:, [0, 2]]
    signs, best = [], np.full(len(P), np.inf)
    for i in range(3):
        a, e = V[i], V[(i + 1) % 3] - V[i]
        w = P - a
        signs.append(e[0] * w[:, 1] - e[1] * w[:, 0])
        t = np.clip((w @ e) / max(float(e @ e), 1e-12), 0, 1)
        best = np.minimum(best, np.linalg.norm(w - t[:, None] * e, axis=1))
    s = np.stack(signs)
    inside = (s >= 0).all(0) | (s <= 0).all(0)
    return bool(inside.any() or (best < half).any())


def press_below_road(mesh, line, half, target, above, max_edge=1.1, rise=6.0, drop_hidden=True):
    """伸進路面走廊、高過 road+above 的地面／舊柏油：切細後把頂點壓到 road+target。
    只搬不刪（完全在路面中央底下的小塊除外），所以不會挖出洞。half 要大於路面半寬＋max_edge。"""
    idx = mesh["idx"].reshape(-1, 3)
    if not len(idx):
        return 0
    under = lambda p: (np.abs(p[:, 0]) < 4.8) & (p[:, 2] > 19.0) & (p[:, 2] < 42.5)   # 地下道不動
    pos, nrm = mesh["pos"].astype(np.float64), mesh["nrm"]
    d, ry, _ = _road_near(pos, line)
    T_ = pos[idx]
    lo, hi = T_.min(1), T_.max(1)
    bmin, bmax = line.min(0) - half, line.max(0) + half
    maybe = (hi[:, 0] >= bmin[0]) & (lo[:, 0] <= bmax[0]) & (hi[:, 2] >= bmin[2]) & (lo[:, 2] <= bmax[2]) & (hi[:, 1] > bmin[1])
    keep, extra_p, extra_n, moved = [], [], [], 0
    for ti, tri in enumerate(idx):
        P = T_[ti]
        if not maybe[ti] or not _tri_near_line(P, line, half):
            keep.extend(tri)
            continue
        near_y = line[(np.abs(line[:, 0] - P[:, 0].mean()) < (hi[ti, 0] - lo[ti, 0]) / 2 + half)
                      & (np.abs(line[:, 2] - P[:, 2].mean()) < (hi[ti, 2] - lo[ti, 2]) / 2 + half), 1]
        if not len(near_y) or P[:, 1].max() <= near_y.min() + above:
            keep.extend(tri)
            continue
        changed, out, stack = False, [], [P]
        while stack:
            q = stack.pop()
            if not _tri_near_line(q, line, half):
                out.append(q)
                continue
            qd, qy, _ = _road_near(q, line)
            edge = np.linalg.norm(q - np.roll(q, 1, axis=0), axis=1).max()
            if edge > max_edge and not ((qd < half).all() and edge <= 3.0):
                a, b, c = q
                ab, bc, ca = (a + b) / 2, (b + c) / 2, (c + a) / 2
                stack += [np.array(v) for v in ((a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca))]
                continue
            hit = (qd < half) & (q[:, 1] > qy + above) & (q[:, 1] < qy + rise) & ~under(q)
            if hit.any():
                changed = True
                moved += int(hit.sum())
                q = q.copy()
                q[hit, 1] = qy[hit] + target
            if drop_hidden and (qd < 3.5).all() and (np.abs(q[:, 1] - qy) < 0.2).all() and not under(q).any():
                changed = True   # 整塊藏在柏油正下方，看不到，丟掉省檔案
                continue
            out.append(q)
        if not changed:
            keep.extend(tri)
            continue
        for q in out:
            k = len(pos) + len(extra_p)
            extra_p.extend(q)
            extra_n.extend([nrm[tri[0]]] * 3)
            keep.extend([k, k + 1, k + 2])
    if moved:
        allp = np.concatenate([pos, np.array(extra_p).reshape(-1, 3)]).astype(np.float32)
        alln = np.concatenate([nrm, np.array(extra_n, dtype=np.int8).reshape(-1, 3)])
        mesh["pos"], mesh["nrm"], mesh["idx"] = allp, alln, np.array(keep, dtype=np.uint32)
        weld_mesh(mesh)
    return moved


def push_outside_road(mesh, line, edge, to, inner=2.9, lift=-0.06):
    """切進路面的護欄／立柱／路緣：沿中心線法向把頂點推回 to（只搬不刪，不會斷）。"""
    if not len(mesh["idx"]):
        return 0
    pos = mesh["pos"].astype(np.float64)
    d, ry, j = _road_near(pos, line)
    divider = (pos[:, 0] > -1.8) & (pos[:, 0] < 0.4) & (pos[:, 2] > 19.0) & (pos[:, 2] < 42.5)
    hit = (d > inner) & (d < edge) & (pos[:, 1] > ry + lift) & (pos[:, 1] < ry + 2.8) & ~divider
    if hit.any():
        base = line[j[hit]][:, [0, 2]]
        v = pos[hit][:, [0, 2]] - base
        pos[np.ix_(hit, [0, 2])] = base + v / d[hit, None] * to
        mesh["pos"] = pos.astype(np.float32)
    return int(hit.sum())


def tidy_edge_strip(mesh, line, edge, to, seg=2.2):
    """護欄／立柱／路緣：長直段在彎道上會「弦」進路面 → 先對半切短再推回原位；
    急彎內側自己繞進路面中間的碎片直接拿掉（地下道中央分隔島不動）。"""
    if not len(mesh["idx"]):
        return 0, 0
    under = lambda p: (p[0] > -1.8) and (p[0] < 0.4) and (p[2] > 19.0) and (p[2] < 42.5)
    pos, nrm = mesh["pos"].astype(np.float64), mesh["nrm"]
    g = np.array([(a / 4, b / 4, 1 - a / 4 - b / 4) for a in range(5) for b in range(5 - a)])
    idx = mesh["idx"].reshape(-1, 3)
    d, ry, _ = _road_near(np.einsum("sk,tkc->tsc", g, pos[idx]).reshape(-1, 3), line)
    y = np.einsum("sk,tkc->tsc", g, pos[idx]).reshape(-1, 3)[:, 1]
    close = ((d < edge) & (y > ry - 0.1) & (y < ry + 2.8)).reshape(len(idx), len(g)).any(1)
    keep, extra_p, extra_n = list(idx[~close].reshape(-1)), [], []
    for tri in idx[close]:
        stack = [pos[tri]]
        while stack:
            q = stack.pop()
            ln = np.linalg.norm(q - np.roll(q, -1, axis=0), axis=1)   # 邊 i→i+1
            i = int(ln.argmax())
            if ln[i] > seg:
                a, b, c = q[i], q[(i + 1) % 3], q[(i + 2) % 3]
                m = (a + b) / 2
                stack += [np.array([a, m, c]), np.array([m, b, c])]
                continue
            k = len(pos) + len(extra_p)
            extra_p.extend(q)
            extra_n.extend([nrm[tri[0]]] * 3)
            keep.extend([k, k + 1, k + 2])
    mesh["pos"] = np.concatenate([pos, np.array(extra_p).reshape(-1, 3)]).astype(np.float32)
    mesh["nrm"] = np.concatenate([nrm, np.array(extra_n, dtype=np.int8).reshape(-1, 3)])
    T_ = mesh["pos"][np.array(keep).reshape(-1, 3)].astype(np.float64)
    c = T_.mean(1)
    cd, cy, _ = _road_near(c, line)
    cross = (cd < 3.3) & (c[:, 1] > cy - 0.02) & (c[:, 1] < cy + 2.8)
    cross &= ~np.array([under(p) for p in c])
    mesh["idx"] = np.array(keep, dtype=np.uint32).reshape(-1, 3)[~cross].reshape(-1)
    compact_mesh(mesh)
    pushed = push_outside_road(mesh, line, edge, to, inner=3.25)
    weld_mesh(mesh)
    return int(cross.sum()), pushed


def weld_mesh(mesh):
    """合併位置＋法線相同的頂點並丟掉沒用到的，讓切細後的檔案不膨脹。"""
    compact_mesh(mesh)
    if not len(mesh["idx"]):
        return
    key = np.concatenate([np.round(mesh["pos"] * 512).astype(np.int64), mesh["nrm"].astype(np.int64)], axis=1)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    mesh["pos"], mesh["nrm"] = mesh["pos"][first], mesh["nrm"][first]
    mesh["idx"] = inv.reshape(-1)[mesh["idx"]].astype(np.uint32)

def strip_old_rail_tris(mesh, kill_pts_xz: np.ndarray, kill_pts_y: np.ndarray, radius: float, protect_fn):
    """僅移除位於舊拆除路段高度帶內的護欄／立柱殘留，避免誤傷高樓窗框與牆面。"""
    idx = mesh["idx"].reshape(-1, 3)
    if not len(idx):
        return 0
    tri_pos = mesh["pos"][idx]
    c = tri_pos.mean(axis=1)
    dx = c[:, None, 0] - kill_pts_xz[None, :, 0]
    dz = c[:, None, 2] - kill_pts_xz[None, :, 1]
    d2 = dx * dx + dz * dz
    j = d2.argmin(axis=1)
    near_old = d2[np.arange(len(c)), j] <= (radius * radius)
    in_band = (c[:, 1] > kill_pts_y[j] - 0.6) & (c[:, 1] < kill_pts_y[j] + 1.8)
    kill = near_old & in_band & (~protect_fn(c[:, 0], c[:, 2]))
    removed = int(kill.sum())
    if removed:
        mesh["idx"] = idx[~kill].reshape(-1).astype(np.uint32)
        compact_mesh(mesh)
    return removed


def main():
    if "--check" in sys.argv:
        check_bin()
        return
    raw_orig = subprocess.check_output(
        ["git", "show", f"{BASE_REV}:art/kart/scene/changhua.bin"], cwd=ROOT
    )
    meshes = unpack_xkm1(raw_orig)
    shared_new, loop_new, office_new, _scale = load_data_track()
    shared_old, loop_old = load_orig_track()

    # Old segments replaced: shared_old[17..25] (east) and loop_old[12..19] (south)
    # Keep [0..17] (up to [34, 28]) and [25..] (from [0, -45] into underpass)
    # 岔點前一段 [16,17] 的曲線會跟著後面的控制點改變，所以新舊都從控制點 16 起重鋪（取整條曲線再切，端點切線才跟遊戲一致）
    east_old_pts = sample_cr_blender(shared_old, sub=8)[16 * 8 : 25 * 8 + 1]
    # Exclude endpoints slightly inside strip mask so we seamlessly join at [34,28] and [0,-45]
    south_old_pts = sample_cr_blender(loop_old[12:], sub=8)

    kill_pts = np.concatenate([east_old_pts[2:-2, [0, 2]], south_old_pts[2:-2, [0, 2]]], axis=0)

    kept = sample_cr_blender(shared_old, sub=8)[: 16 * 8]

    def protect(cx, cz):
        # Protect underpass (x near 0, z in [12..46]), fork (x in [-24..8], z in [4..15]), and start/tower (x<-54, z in [40..54])
        p_up = (np.abs(cx) < 6.0) & (cz > 12.0) & (cz < 44.0)
        p_fork = (cx > -24.5) & (cx < 8.0) & (cz > 4.0) & (cz < 15.0)
        p_start = (cx < -54.0) & (cx > -72.0) & (cz > 40.0) & (cz < 50.0)
        p_hh = (cx > 26.0) & (cx < 42.0) & (cz > -38.0) & (cz < -26.0)
        # 岔點前保留的舊路：離保留段比離拆除段近的三角形不拆（免得拆除半徑往回吃掉路面）
        d_keep = ((cx[:, None] - kept[None, :, 0]) ** 2 + (cz[:, None] - kept[None, :, 2]) ** 2).min(axis=1)
        d_kill = ((cx[:, None] - kill_pts[None, :, 0]) ** 2 + (cz[:, None] - kill_pts[None, :, 1]) ** 2).min(axis=1)
        return p_up | p_fork | p_start | p_hh | (d_keep < d_kill)

    for idx in (35, 36, 37, 38, 39):
        strip_old_road_tris(meshes[idx], kill_pts, radius=5.6, protect_fn=protect)
        compact_mesh(meshes[idx])

    # 同步清除舊拆除路段的護欄／立柱殘留（只刪舊路段高度帶內的三角形，保護高樓窗框與保留路段）
    old_rail_pts = np.concatenate([east_old_pts[2:-2], south_old_pts[2:-2]], axis=0)
    for idx in (5, 6):
        rem = strip_old_rail_tris(meshes[idx], old_rail_pts[:, [0, 2]], old_rail_pts[:, 1], radius=5.2, protect_fn=protect)
        if rem:
            print(f"清除舊護欄/立柱 mesh[{idx}]: {rem} 三角形")

    builders = [MeshBuilder() for _ in range(8)]
    east_new_pts = sample_cr_blender(shared_new, sub=8)[16 * 8 : 31 * 8 + 1]   # 岔點前一段 -> [0,-45]
    south_new_pts = sample_cr_blender(loop_new, sub=8)[12 * 8 :]      # [-23,-6.8] -> [-62,-47]

    # Also clear any old background blockhouse triangles (view='', idx 36/45/54/55) encroaching onto NEW east/south road corridor!
    new_corridor = np.concatenate([east_new_pts[2:-2, [0, 2]], south_new_pts[2:-2, [0, 2]]], axis=0)
    for idx in (36, 45, 54, 55):
        strip_old_road_tris(meshes[idx], new_corridor, radius=6.8, protect_fn=protect)
        compact_mesh(meshes[idx])

    # 整圈路面走廊整形：地面與舊柏油壓到路面下、護欄與路緣推回原位（室內 view=office 不動）
    whole = np.concatenate([sample_cr_blender(shared_new, sub=20), sample_cr_blender(loop_new, sub=20)])
    for m_idx, target, above in ((0, -0.06, -0.04), (24, -0.06, -0.04), (49, -0.06, -0.04), (35, -0.012, 0.08)):
        print(f"壓平 mesh[{m_idx}]: {press_below_road(meshes[m_idx], whole, 4.85, target, above, drop_hidden=m_idx != 35)} 頂點")

    # 舊護欄、舊草坡、舊路緣伸進新路面的部分切掉（室內 view=office 不動）
    dense = [sample_cr_blender(shared_new, sub=24)[16 * 24 : 31 * 24 + 1], sample_cr_blender(loop_new, sub=24)[12 * 24 :]]
    for m in meshes:
        if m["meta"].get("view") != "office":
            carve_corridor(m, dense)

    ph = add_segment_geometry(east_new_pts, builders, dash_phase=0.0)
    add_segment_geometry(south_new_pts, builders, dash_phase=ph)

    # 地下道入口接縫：舊柏油刪除範圍超過 [0,-45]，往下道方向補一小段柏油（略低 0.004 避免閃爍）
    after = sample_cr_blender(shared_new[30:34], sub=48)
    seam = np.array([0.0, after[0, 1], 45.0])
    j = int(np.hypot(after[:, 0] - seam[0], after[:, 2] - seam[2]).argmin())
    run = 0.0
    while j + 1 < len(after) and run < 2.5:
        a, b = after[j], after[j + 1]
        d = np.array([b[0] - a[0], b[2] - a[2]])
        ln = float(np.linalg.norm(d)) or 1.0
        r = np.array([d[1] / ln, -d[0] / ln])
        at = lambda p, lat: (p[0] + r[0] * lat, p[1] - 0.004, p[2] + r[1] * lat)
        builders[0].add_quad(at(a, -3.75), at(a, 3.75), at(b, 3.75), at(b, -3.75), (0, 1, 0))
        run += ln
        j += 1

    # 南段接合點前外緣細縫（線上版就有）：補一條略低的柏油墊片
    join = sample_cr_blender(loop_new, sub=40)[10 * 40 : 12 * 40 + 1]
    for a, b in zip(join[:-1], join[1:]):
        if not (-23.6 < a[0] < -17.0):
            continue
        v = np.array([b[0] - a[0], b[2] - a[2]])
        ln = float(np.linalg.norm(v)) or 1.0
        r = np.array([v[1] / ln, -v[0] / ln])
        b = b + (b - a) * 0.3   # 彎道上相鄰墊片稍微重疊，免得露縫
        at = lambda p, lat: (p[0] + r[0] * lat, p[1] - 0.01, p[2] + r[1] * lat)
        builders[0].add_quad(at(a, -4.1), at(a, -3.2), at(b, -3.2), at(b, -4.1), (0, 1, 0))

    target_indices = [35, 36, 37, 38, 39, 24, 5, 6]
    for m_idx, b in zip(target_indices, builders):
        append_mesh_data(meshes[m_idx], b)

    for m_idx, edge, to in ((5, 3.82, 3.88), (6, 3.85, 3.92), (36, 3.72, 3.755)):
        dropped, pushed = tidy_edge_strip(meshes[m_idx], whole, edge, to)
        print(f"整理 mesh[{m_idx}]: 拿掉 {dropped} 片、推回 {pushed} 頂點")

    # 路緣／裙邊伸進車道的碎片（half 3.4 < 路緣內緣 3.75，正常路緣不動）
    for m_idx in (36, 38):
        print(f"壓掉碎片 mesh[{m_idx}]: {press_below_road(meshes[m_idx], whole, 3.4, -0.06, -0.04)} 頂點")

    # Upgrade asphalt albedo (idx 35) from near-black [0.034,0.044,0.051] to sleek dark-slate racing tarmac
    meshes[35]["meta"]["color"] = [0.09, 0.10, 0.115]
    # 追加的新路段三角形繞向朝下：雙面材質會把法向量翻面，打出比舊路段黑很多的色塊，接合處像多出一塊路。柏油與漆線一律朝上
    for m_idx in (35, 37, 39):
        P, tri = meshes[m_idx]["pos"], meshes[m_idx]["idx"].copy().reshape(-1, 3)
        a, b, c = P[tri[:, 0]], P[tri[:, 1]], P[tri[:, 2]]
        down = (b[:, 2] - a[:, 2]) * (c[:, 0] - a[:, 0]) - (b[:, 0] - a[:, 0]) * (c[:, 2] - a[:, 2]) < 0
        tri[down] = tri[down][:, [0, 2, 1]]
        meshes[m_idx]["idx"] = tri.reshape(-1)
        # 原本靠雙面翻面才打對光的面（繞向、法向量都朝下），翻正繞向後法向量也要一起朝上
        nrm = meshes[m_idx]["nrm"].copy()
        under = nrm[:, 1] < 0
        nrm[under] = -np.maximum(nrm[under], -127)
        meshes[m_idx]["nrm"] = nrm
        print(f"mesh[{m_idx}] 翻正 {int(down.sum())} 片")

    out_bytes = pack_xkm1(meshes)
    if len(out_bytes) > MAX_BYTES:
        raise RuntimeError(f"changhua.bin {len(out_bytes)/1024/1024:.2f} MB 超過 9.5 MB 上限")
    BIN_PATH.write_bytes(out_bytes)
    check_bin()
    draw_route_png(shared_new, loop_new, office_new)


if __name__ == "__main__":
    main()
