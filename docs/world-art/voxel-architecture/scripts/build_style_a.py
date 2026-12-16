"""
build_style_a.py — 樣板 A：高密度立體像素雕塑（High-Density Voxel Sculpture）
以附件 10 張概念圖為視覺基準：
  - 全場景（星鴻社宅辦公室、相鄰店面、騎樓、二丁掛磁磚、半開鐵捲門、發光繁中招牌、
    停放速克達、電線桿電纜、紅綠郵筒、變電箱、紅綠燈、微體素行道樹、高密度微體素阿米）
    皆採真正高密度微體素雕塑網格（0.02m–0.08m）＋ Cycles 微倒角真實材質與光影。
  - 使用 common_layout.py 鎖定鏡頭、街道配置與電影級黃昏光照，確保與樣板 B 100% 公平對照。
"""
import math
import os
import random
import sys
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import numpy as np
import common_layout as CL

RNG = random.Random(20261216)


def build_voxel_materials():
    """建立全場景高密度體素 PBR 材質庫（微倒角捕捉黃昏金光邊緣高光）"""
    B = 0.0045
    return {
        # 建築磁磚與磚牆
        "tile_cream":    CL.make_pbr_mat("Vox_TileCream",   "#DED0BA", roughness=0.38, coat=0.25, bevel_radius=B),
        "tile_cream_d":  CL.make_pbr_mat("Vox_TileCreamD",  "#C9B89E", roughness=0.44, coat=0.20, bevel_radius=B),
        "grout":         CL.make_pbr_mat("Vox_Grout",       "#8A7E6E", roughness=0.82, bevel_radius=0.002),
        "brick_red":     CL.make_pbr_mat("Vox_BrickRed",    "#B85236", roughness=0.68, bevel_radius=B),
        "brick_red_d":   CL.make_pbr_mat("Vox_BrickRedD",   "#8E3A25", roughness=0.74, bevel_radius=B),
        "brick_warm":    CL.make_pbr_mat("Vox_BrickWarm",   "#CE6B48", roughness=0.64, bevel_radius=B),
        "tile_teal":     CL.make_pbr_mat("Vox_TileTeal",    "#3A7A75", roughness=0.35, coat=0.35, bevel_radius=B),
        "tile_teal_d":   CL.make_pbr_mat("Vox_TileTealD",   "#285A56", roughness=0.40, coat=0.30, bevel_radius=B),
        "concrete":      CL.make_pbr_mat("Vox_Concrete",    "#A7A198", roughness=0.80, bevel_radius=B),
        "concrete_d":    CL.make_pbr_mat("Vox_ConcreteD",   "#757069", roughness=0.84, bevel_radius=B),
        "trim_white":    CL.make_pbr_mat("Vox_TrimWhite",   "#EDE4D5", roughness=0.52, bevel_radius=B),
        "roof_dark":     CL.make_pbr_mat("Vox_RoofDark",    "#4B3732", roughness=0.72, bevel_radius=B),
        "roof_tin":      CL.make_pbr_mat("Vox_RoofTin",     "#5C758A", roughness=0.42, metallic=0.65, bevel_radius=B),
        # 金屬、鐵捲門、鋁窗、玻璃
        "shutter_hi":    CL.make_pbr_mat("Vox_ShutterHi",   "#B8C2CC", roughness=0.34, metallic=0.82, bevel_radius=0.003),
        "shutter_lo":    CL.make_pbr_mat("Vox_ShutterLo",   "#78828D", roughness=0.42, metallic=0.78, bevel_radius=0.003),
        "iron_dark":     CL.make_pbr_mat("Vox_IronDark",    "#262C34", roughness=0.45, metallic=0.72, bevel_radius=0.003),
        "steel":         CL.make_pbr_mat("Vox_Steel",       "#CBD3DC", roughness=0.22, metallic=0.92, bevel_radius=0.003),
        "glass_clear":   CL.make_pbr_mat("Vox_GlassClear",  "#CFE8F5", roughness=0.06, transmission=0.85, coat=0.5, bevel_radius=0.0),
        "glass_dark":    CL.make_pbr_mat("Vox_GlassDark",   "#2C4660", roughness=0.10, coat=0.65, bevel_radius=0.002),
        "win_glow":      CL.make_pbr_mat("Vox_WinGlow",     "#FFE2A4", roughness=0.20, emission_hex="#FFB95A", emission_strength=3.2, bevel_radius=0.002),
        "win_glow_soft": CL.make_pbr_mat("Vox_WinGlowSoft", "#FFD488", roughness=0.25, emission_hex="#FF9F42", emission_strength=2.1, bevel_radius=0.002),
        "lamp_glow":     CL.make_pbr_mat("Vox_LampGlow",    "#FFF4D0", roughness=0.10, emission_hex="#FFD27D", emission_strength=8.5, bevel_radius=0.002),
        # 招牌與發光字
        "sign_navy":     CL.make_pbr_mat("Vox_SignNavy",    "#142C54", roughness=0.28, coat=0.4, emission_hex="#18386E", emission_strength=0.65, bevel_radius=0.003),
        "sign_gold":     CL.make_pbr_mat("Vox_SignGold",    "#F6CA52", roughness=0.25, metallic=0.35, emission_hex="#FFE27A", emission_strength=4.5, bevel_radius=0.002),
        "sign_cyan":     CL.make_pbr_mat("Vox_SignCyan",    "#8CE2FF", roughness=0.25, emission_hex="#7AD8FF", emission_strength=3.6, bevel_radius=0.002),
        "sign_green":    CL.make_pbr_mat("Vox_SignGreen",   "#1B7A52", roughness=0.30, coat=0.35, emission_hex="#229664", emission_strength=1.1, bevel_radius=0.003),
        "sign_red":      CL.make_pbr_mat("Vox_SignRed",     "#CC3428", roughness=0.30, coat=0.35, emission_hex="#E64032", emission_strength=1.4, bevel_radius=0.003),
        "sign_white":    CL.make_pbr_mat("Vox_SignWhite",   "#FFF7DF", roughness=0.22, emission_hex="#FFF4D2", emission_strength=4.2, bevel_radius=0.002),
        "awning_red":    CL.make_pbr_mat("Vox_AwningRed",   "#D43A2E", roughness=0.68, bevel_radius=0.003),
        "awning_white":  CL.make_pbr_mat("Vox_AwningWhite", "#F2ECE0", roughness=0.65, bevel_radius=0.003),
        # 騎樓地板、道路與標線
        "floor_tile_a":  CL.make_pbr_mat("Vox_FloorA",      "#BA9C80", roughness=0.45, coat=0.15, bevel_radius=0.003),
        "floor_tile_b":  CL.make_pbr_mat("Vox_FloorB",      "#A6886D", roughness=0.48, coat=0.12, bevel_radius=0.003),
        "curb":          CL.make_pbr_mat("Vox_Curb",        "#C2BBB0", roughness=0.72, bevel_radius=0.004),
        "asphalt":       CL.make_pbr_mat("Vox_Asphalt",     "#2B3038", roughness=0.42, coat=0.18, bevel_radius=0.003),
        "asphalt_d":     CL.make_pbr_mat("Vox_AsphaltD",    "#22262E", roughness=0.38, coat=0.22, bevel_radius=0.003),
        "line_yellow":   CL.make_pbr_mat("Vox_LineYellow",  "#F0BF40", roughness=0.45, bevel_radius=0.002),
        "line_white":    CL.make_pbr_mat("Vox_LineWhite",   "#E4E8EE", roughness=0.48, bevel_radius=0.002),
        # 室內家具、機車、街角道具、植栽
        "wood":          CL.make_pbr_mat("Vox_Wood",        "#8C5A38", roughness=0.58, bevel_radius=0.003),
        "wood_hi":       CL.make_pbr_mat("Vox_WoodHi",      "#B87D4E", roughness=0.52, bevel_radius=0.003),
        "plastic_red":   CL.make_pbr_mat("Vox_PlasticRed",  "#DC382E", roughness=0.32, coat=0.3, bevel_radius=0.003),
        "scooter_mint":  CL.make_pbr_mat("Vox_ScooterMint", "#47B5A5", roughness=0.22, coat=0.7, bevel_radius=0.003),
        "scooter_red":   CL.make_pbr_mat("Vox_ScooterRed",  "#D43E32", roughness=0.22, coat=0.7, bevel_radius=0.003),
        "scooter_cream": CL.make_pbr_mat("Vox_ScooterCrm",  "#EAE1CC", roughness=0.24, coat=0.65, bevel_radius=0.003),
        "tire":          CL.make_pbr_mat("Vox_Tire",        "#1D2026", roughness=0.82, bevel_radius=0.003),
        "headlight":     CL.make_pbr_mat("Vox_Headlight",   "#FFF5C4", roughness=0.1, emission_hex="#FFE89C", emission_strength=6.0, bevel_radius=0.002),
        "taillight":     CL.make_pbr_mat("Vox_Taillight",   "#FF4236", roughness=0.15, emission_hex="#FF3326", emission_strength=5.5, bevel_radius=0.002),
        "green_light":   CL.make_pbr_mat("Vox_GreenLight",  "#34E882", roughness=0.1, emission_hex="#2CE67A", emission_strength=9.0, bevel_radius=0.002),
        "mail_green":    CL.make_pbr_mat("Vox_MailGreen",   "#258246", roughness=0.35, coat=0.4, bevel_radius=0.003),
        "mail_red":      CL.make_pbr_mat("Vox_MailRed",     "#C8342A", roughness=0.35, coat=0.4, bevel_radius=0.003),
        "trans_green":   CL.make_pbr_mat("Vox_TransGreen",  "#3E7A56", roughness=0.52, metallic=0.3, bevel_radius=0.003),
        "pot_clay":      CL.make_pbr_mat("Vox_PotClay",     "#A6593B", roughness=0.74, bevel_radius=0.003),
        "bark":          CL.make_pbr_mat("Vox_Bark",        "#593D2D", roughness=0.85, bevel_radius=0.004),
        "leaf_d":        CL.make_pbr_mat("Vox_LeafD",       "#2D5E38", roughness=0.64, bevel_radius=0.003),
        "leaf_m":        CL.make_pbr_mat("Vox_LeafM",       "#4D8A46", roughness=0.60, bevel_radius=0.003),
        "leaf_l":        CL.make_pbr_mat("Vox_LeafL",       "#78B04F", roughness=0.56, bevel_radius=0.003),
        "leaf_gold":     CL.make_pbr_mat("Vox_LeafGold",    "#DF9C3B", roughness=0.54, bevel_radius=0.003),
        "leaf_amber":    CL.make_pbr_mat("Vox_LeafAmber",   "#F2C655", roughness=0.52, bevel_radius=0.003),
    }


def _load_rgb_topdown(img_path, crop_box=None, target_size=None):
    """使用 Blender 原生 bpy.data.images 讀取 PNG 轉為 (H, W, 3) uint8（頂部為 row 0）"""
    img = bpy.data.images.load(img_path, check_existing=True)
    w, h = img.size
    arr = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
    rgb = np.clip(arr[::-1, :, :3] * 255.0, 0, 255).astype(np.uint8)
    if crop_box is not None:
        x0, y0, x1, y1 = crop_box
        rgb = rgb[y0:y1, x0:x1]
    if target_size is not None:
        tw, th = target_size
        sh, sw = rgb.shape[:2]
        ys = np.linspace(0, sh - 1, th).astype(int)
        xs = np.linspace(0, sw - 1, tw).astype(int)
        rgb = rgb[ys][:, xs]
    return rgb


def build_hi_res_voxel_sign_board(name, img_path, mats, col, origin, width_m, height_m, bg_mat, fg_mat, threshold=155, crop_box=None, double_sided=False):
    """以獨立超高解析微體素（約 0.024–0.032m）直接雕塑繁體中文發光浮雕招牌，筆畫 100% 銳利可讀！"""
    rgb = _load_rgb_topdown(img_path, crop_box=crop_box)
    h, w = rgb.shape[:2]
    # 計算精準微體素邊長（使整面招牌寬度對齊 width_m）
    p = width_m / max(1, w)
    # 若垂直高度略異，按比例重採樣至等邊立方體素
    th = max(4, int(round(height_m / p)))
    if th != h:
        rgb = _load_rgb_topdown(img_path, crop_box=crop_box, target_size=(w, th))
        h, w = rgb.shape[:2]
    vg = CL.VoxelGrid(pitch=p)
    for j in range(h):
        iz = h - 1 - j
        for i in range(w):
            r, g, b = int(rgb[j, i, 0]), int(rgb[j, i, 1]), int(rgb[j, i, 2])
            lum = 0.299 * r + 0.587 * g + 0.114 * b
            is_fg = lum >= threshold
            vg.set(i, 0, iz, bg_mat)
            if double_sided:
                vg.set(i, 1, iz, bg_mat)
            if is_fg:
                vg.set(i, -1, iz, fg_mat)
                if double_sided:
                    vg.set(i, 2, iz, fg_mat)
    return vg.build_object(name, mats, col, origin=origin)


def stamp_image_text_on_voxels(vg, img_path, face_axis, origin_ixyz, scale_div=1, bg_mat="sign_navy", fg_mat="sign_gold", threshold=155, crop_box=None, target_size=None):
    """讀取清晰繁中像素招牌圖，直接轉為 3D 立體浮雕發光體素招牌！"""
    rgb = _load_rgb_topdown(img_path, crop_box=crop_box, target_size=target_size)
    h, w = rgb.shape[:2]
    ox, oy, oz = origin_ixyz
    for j in range(0, h, scale_div):
        for i in range(0, w, scale_div):
            r, g, b = int(rgb[j, i, 0]), int(rgb[j, i, 1]), int(rgb[j, i, 2])
            lum = 0.299 * r + 0.587 * g + 0.114 * b
            is_fg = lum >= threshold
            ix = i // scale_div
            iz = (h - 1 - j) // scale_div
            if face_axis == "Y-":
                vg.set(ox + ix, oy, oz + iz, bg_mat)
                if is_fg:
                    vg.set(ox + ix, oy - 1, oz + iz, fg_mat)
            elif face_axis == "X+":
                vg.set(ox, oy + ix, oz + iz, bg_mat)
                if is_fg:
                    vg.set(ox + 1, oy + ix, oz + iz, fg_mat)
            elif face_axis == "Y-_DOUBLE":
                # 雙面直式招牌（垂直街道伸出，面對 Y- / Y+）
                vg.set(ox + ix, oy, oz + iz, bg_mat)
                vg.set(ox + ix, oy + 1, oz + iz, bg_mat)
                if is_fg:
                    vg.set(ox + ix, oy - 1, oz + iz, fg_mat)
                    vg.set(ox + ix, oy + 2, oz + iz, fg_mat)


def build_ground_and_road(mats, col):
    """高密度體素騎樓地磚、人行道緣石、柏油路與街角斑馬線"""
    p = 0.10  # 10cm 精細地磚／路面體素
    vg = CL.VoxelGrid(pitch=p)
    x0, x1 = int(-13.5 / p), int(16.0 / p)
    y0, y1 = int(-8.5 / p), int(10.0 / p)

    # 1. 柏油路基底（z = 0）
    for ix in range(x0, x1):
        for iy in range(y0, y1):
            wx, wy = ix * p, iy * p
            m = "asphalt" if ((ix * 7 + iy * 13) % 5 != 0) else "asphalt_d"
            # 主幹道雙黃實線
            if wx < 5.1 and (abs(wy - (-3.55)) < 0.08 or abs(wy - (-3.85)) < 0.08):
                m = "line_yellow"
            # 路側白線
            elif wx < 5.3 and abs(wy - (-1.35)) < 0.07:
                m = "line_white"
            # 白色停止線
            elif 5.25 <= wx <= 5.55 and -6.0 <= wy <= -1.35:
                m = "line_white"
            # 路口橫向斑馬線（右巷口）
            elif 6.7 <= wx <= 11.1 and -3.1 <= wy <= -1.45 and (int((wx - 6.7) / 0.45) % 2 == 0):
                m = "line_white"
            # 路口縱向斑馬線
            elif 5.85 <= wx <= 6.35 and -5.8 <= wy <= -1.55 and (int((wy + 5.8) / 0.45) % 2 == 0):
                m = "line_white"
            vg.set(ix, iy, 0, m)

    # 2. 人行道與騎樓墊高地磚（z = 1..2，高 0.14–0.20m，含緣石與棋盤磚紋）
    for ix in range(x0, int(6.2 / p)):
        for iy in range(int(-1.15 / p), int(8.2 / p)):
            # 街角圓弧倒角（x > 5.4, y < -0.5）
            wx, wy = ix * p, iy * p
            if wx > 5.5 and wy < -0.5 and ((wx - 5.5) ** 2 + (wy + 0.5) ** 2 > 0.65 ** 2):
                continue
            is_curb = (iy <= int(-0.95 / p)) or (ix >= int(5.95 / p) and wy < 2.6)
            if is_curb:
                vg.set(ix, iy, 1, "curb")
            else:
                tile_m = "floor_tile_a" if (((ix // 4) + (iy // 4)) % 2 == 0) else "floor_tile_b"
                vg.set(ix, iy, 1, tile_m)

    # 對街右側人行道
    for ix in range(int(11.4 / p), x1):
        for iy in range(int(-1.15 / p), int(8.2 / p)):
            is_curb = (iy <= int(-0.95 / p)) or (ix <= int(11.6 / p))
            vg.set(ix, iy, 1, "curb" if is_curb else "floor_tile_b")

    obj = vg.build_object("Ground_Road_Arcade_Voxel", mats, col, origin=(0.0, 0.0, -0.06))
    return obj


def _voxel_wall_with_tiles(vg, x0, x1, y, z0, z1, base_a, base_b, grout_every_z=3, brick_w=5, axis="Y"):
    """繪製帶真實二丁掛磁磚縫紋理的高密度體素牆面"""
    if axis == "Y":
        for iz in range(z0, z1):
            row_off = (brick_w // 2) if ((iz // grout_every_z) % 2 == 1) else 0
            for ix in range(x0, x1):
                is_grout = (iz % grout_every_z == 0) or ((ix + row_off) % brick_w == 0)
                m = "grout" if is_grout else (base_a if ((ix // brick_w + iz // grout_every_z) % 3 != 0) else base_b)
                vg.set(ix, y, iz, m)
    else:
        for iz in range(z0, z1):
            row_off = (brick_w // 2) if ((iz // grout_every_z) % 2 == 1) else 0
            for iy in range(x0, x1):
                is_grout = (iz % grout_every_z == 0) or ((iy + row_off) % brick_w == 0)
                m = "grout" if is_grout else (base_a if ((iy // brick_w + iz // grout_every_z) % 3 != 0) else base_b)
                vg.set(y, iy, iz, m)


def _carve_voxel_window(vg, x0, x1, y_front, z0, z1, lit=True, grille=True):
    """在體素牆面開出立體深窗洞、突出窗台、鋁框、發光玻璃與防盜鐵窗"""
    # 清空窗洞兩層形成真實凹陷陰影
    vg.fill_box(x0, y_front, z0, x1, y_front + 3, z1, None)
    # 內縮玻璃面
    glass_m = "win_glow" if lit else "glass_dark"
    vg.fill_box(x0 + 1, y_front + 2, z0 + 1, x1 - 1, y_front + 3, z1 - 1, glass_m)
    # 外鋁框與中柱
    vg.fill_box(x0, y_front + 1, z0, x1, y_front + 2, z0 + 1, "iron_dark")
    vg.fill_box(x0, y_front + 1, z1 - 1, x1, y_front + 2, z1, "iron_dark")
    vg.fill_box(x0, y_front + 1, z0, x0 + 1, y_front + 2, z1, "iron_dark")
    vg.fill_box(x1 - 1, y_front + 1, z0, x1, y_front + 2, z1, "iron_dark")
    xm = (x0 + x1) // 2
    vg.fill_box(xm, y_front + 1, z0, xm + 1, y_front + 2, z1, "iron_dark")
    # 突出窗台
    vg.fill_box(x0 - 1, y_front - 1, z0 - 1, x1 + 1, y_front + 2, z0, "trim_white")
    # 台灣防盜鐵窗立體外凸格條
    if grille:
        for gx in range(x0 + 3, x1 - 2, 4):
            vg.fill_box(gx, y_front - 1, z0 + 1, gx + 1, y_front, z1 - 1, "iron_dark")
        vg.fill_box(x0 + 1, y_front - 1, z0 + (z1 - z0) // 2, x1 - 1, y_front, z0 + (z1 - z0) // 2 + 1, "iron_dark")


def build_starhung_hq_voxel(mats, col):
    """建築 1：星鴻社宅彰化辦公室（3 層透天騎樓＋室內透明辦公空間＋立體發光中文招牌）"""
    p = 0.0625  # 1/16 m（超高密度微體素建築！）
    vg = CL.VoxelGrid(pitch=p)
    cfg = CL.LAYOUT["hq"]
    W = int(round((cfg["x1"] - cfg["x0"]) / p))   # 96
    D = int(round((cfg["y1"] - cfg["y0"]) / p))   # 115
    AB = int(round((cfg["arcade_back_y"] - cfg["y0"]) / p))  # 35（騎樓退縮深度）
    Z1 = int(round(cfg["z_1f"] / p))              # 53
    Z2 = int(round(cfg["z_2f"] / p))              # 101
    Z3 = int(round(cfg["z_3f"] / p))              # 149
    ZP = int(round(cfg["z_parapet"] / p))         # 162

    # 1. 騎樓兩根厚實方柱（左右各一，包暖白二丁掛磁磚＋赭紅基座）
    for cx0 in (0, W - 10):
        vg.fill_box(cx0, 0, 0, cx0 + 10, 10, Z1, "tile_cream")
        vg.fill_box(cx0, 0, 0, cx0 + 10, 10, 8, "brick_red_d")
        _voxel_wall_with_tiles(vg, cx0, cx0 + 10, 0, 8, Z1, "tile_cream", "tile_cream_d", grout_every_z=4, brick_w=5)
    # 騎樓天花板＋嵌燈
    vg.fill_box(0, 0, Z1 - 3, W, AB + 2, Z1 + 1, "trim_white")
    for lx in (24, 70):
        vg.fill_box(lx - 2, 14, Z1 - 4, lx + 2, 18, Z1 - 3, "lamp_glow")

    # 2. 1F 辦公室門面（內縮於 y = AB，設落地透明玻璃門＋真實辦公室內景！）
    vg.fill_box(0, AB, 0, W, D, Z1, "concrete_d")
    vg.fill_box(3, AB + 2, 1, W - 3, D - 3, Z1 - 3, None)   # 挖空一樓辦公室內室！
    # 一樓正面圍牆與門框
    _voxel_wall_with_tiles(vg, 0, W, AB, 0, Z1, "tile_cream", "tile_cream_d", grout_every_z=4, brick_w=5)
    # 挖出寬大落地玻璃櫥窗與雙開自動門（x=10..86, z=2..44）
    vg.fill_box(10, AB - 1, 2, W - 10, AB + 3, 44, None)
    # 鋁框與雙開門框
    vg.fill_box(9, AB, 1, W - 9, AB + 2, 45, "iron_dark")
    vg.fill_box(11, AB, 2, W - 11, AB + 2, 43, None)
    for mx in (34, 48, 62):
        vg.fill_box(mx, AB, 2, mx + 2, AB + 2, 43, "iron_dark")
    # 門上金色門把與星鴻金星徽章
    vg.fill_box(45, AB - 1, 16, 47, AB + 1, 23, "sign_gold")
    vg.fill_box(51, AB - 1, 16, 53, AB + 1, 23, "sign_gold")
    vg.fill_box(46, AB - 1, 34, 52, AB + 1, 39, "sign_gold")
    # 透明玻璃片（y = AB + 1）
    vg.fill_box(11, AB + 1, 2, 34, AB + 2, 43, "glass_clear")
    vg.fill_box(36, AB + 1, 2, 48, AB + 2, 43, "glass_clear")
    vg.fill_box(50, AB + 1, 2, 62, AB + 2, 43, "glass_clear")
    vg.fill_box(64, AB + 1, 2, W - 11, AB + 2, 43, "glass_clear")

    # 一樓室內暖色背景牆、木質接待櫃檯、發光電腦螢幕與書櫃（透過玻璃清晰可見！）
    vg.fill_box(4, D - 4, 2, W - 4, D - 3, Z1 - 4, "win_glow_soft")
    vg.fill_box(16, AB + 14, 1, 42, AB + 22, 16, "wood")
    vg.fill_box(15, AB + 13, 16, 43, AB + 23, 18, "wood_hi")
    vg.fill_box(22, AB + 16, 18, 32, AB + 18, 25, "iron_dark")
    vg.fill_box(23, AB + 15, 19, 31, AB + 16, 24, "sign_cyan")   # 辦公電腦發光螢幕
    vg.fill_box(68, AB + 20, 1, 86, AB + 28, 36, "wood")
    for bz in (8, 16, 24):
        vg.fill_box(70, AB + 19, bz, 84, AB + 21, bz + 5, "trim_white")
    vg.fill_box(12, AB + 24, Z1 - 5, W - 12, AB + 28, Z1 - 4, "lamp_glow")

    # 3. 2F–3F 透天外殼（米白二丁掛磁磚主體＋兩側赭紅磚柱收邊）
    vg.hollow_box(0, 0, Z1, W, D, Z3, "tile_cream", wall=3)
    _voxel_wall_with_tiles(vg, 10, W - 10, 0, Z1, Z3, "tile_cream", "tile_cream_d", grout_every_z=4, brick_w=6)
    _voxel_wall_with_tiles(vg, 0, 10, 0, Z1, Z3, "brick_red", "brick_red_d", grout_every_z=4, brick_w=5)
    _voxel_wall_with_tiles(vg, W - 10, W, 0, Z1, Z3, "brick_red", "brick_red_d", grout_every_z=4, brick_w=5)
    _voxel_wall_with_tiles(vg, 0, D, 0, Z1, Z3, "tile_cream", "tile_cream_d", grout_every_z=4, brick_w=6, axis="X")
    _voxel_wall_with_tiles(vg, 0, D, W - 1, Z1, Z3, "tile_cream", "tile_cream_d", grout_every_z=4, brick_w=6, axis="X")
    # 樓層腰帶與突出飾線
    for zb in (Z1, Z2, Z3):
        vg.fill_box(-1, -2, zb - 2, W + 1, 2, zb + 1, "brick_red_d")
        vg.fill_box(-1, -2, zb + 1, W + 1, 1, zb + 2, "trim_white")

    # 2F 與 3F 兩組深窗洞＋冷氣室外機＋小陽台欄杆
    _carve_voxel_window(vg, 16, 44, 0, Z1 + 12, Z2 - 10, lit=True, grille=True)
    _carve_voxel_window(vg, 52, 80, 0, Z1 + 12, Z2 - 10, lit=True, grille=True)
    _carve_voxel_window(vg, 16, 44, 0, Z2 + 12, Z3 - 10, lit=True, grille=True)
    _carve_voxel_window(vg, 52, 80, 0, Z2 + 12, Z3 - 10, lit=False, grille=True)
    # 2F 窗旁突出冷氣室外機
    vg.fill_box(45, -5, Z1 + 16, 51, 0, Z1 + 25, "trim_white")
    vg.fill_box(46, -6, Z1 + 18, 50, -5, Z1 + 23, "iron_dark")

    # 4. 屋頂女兒牆、台灣經典不鏽鋼圓柱水塔與鐵皮小加蓋
    vg.fill_box(0, 0, Z3, W, D, Z3 + 2, "concrete_d")
    vg.fill_box(0, 0, Z3, W, 3, ZP, "roof_dark")
    vg.fill_box(0, D - 3, Z3, W, D, ZP, "roof_dark")
    vg.fill_box(0, 0, Z3, 3, D, ZP, "roof_dark")
    vg.fill_box(W - 3, 0, Z3, W, D, ZP, "roof_dark")
    vg.fill_box(-1, -1, ZP, W + 1, 4, ZP + 2, "trim_white")
    # 不鏽鋼圓柱水塔＋腳架
    for lx, ly in ((16, 58), (24, 58), (16, 66), (24, 66)):
        vg.fill_box(lx, ly, Z3 + 2, lx + 2, ly + 2, Z3 + 12, "iron_dark")
    vg.fill_cylinder_z(21, 63, Z3 + 11, Z3 + 29, 7, "steel")
    vg.fill_cylinder_z(21, 63, Z3 + 29, Z3 + 31, 5, "steel")
    # 屋頂後方小階梯間加蓋
    vg.fill_box(48, 48, Z3 + 2, 84, 88, Z3 + 22, "roof_tin")
    vg.fill_box(46, 46, Z3 + 22, 86, 90, Z3 + 25, "roof_dark")

    # 5. 1F 騎樓門楣超醒目 3D 浮雕發光橫招牌「星鴻社宅」（外框在建築網格＋超高密度微體素中文字體浮雕！）
    vg.fill_box(4, -3, Z1 - 7, W - 4, 0, Z1 + 9, "sign_navy")
    vg.fill_box(4, -4, Z1 - 7, W - 4, -3, Z1 - 6, "sign_gold")
    vg.fill_box(4, -4, Z1 + 8, W - 4, -3, Z1 + 9, "sign_gold")
    vg.fill_box(4, -4, Z1 - 7, 5, -3, Z1 + 9, "sign_gold")
    vg.fill_box(W - 5, -4, Z1 - 7, W - 4, -3, Z1 + 9, "sign_gold")

    # 6. 右側外掛直式發光招牌支架
    vg.fill_box(W - 4, -15, Z1 + 14, W - 2, 0, Z1 + 16, "iron_dark")
    vg.fill_box(W - 4, -15, Z2 + 6, W - 2, 0, Z2 + 8, "iron_dark")

    bldg_obj = vg.build_object("Bldg_StarhungHQ_Voxel", mats, col, origin=(cfg["x0"], cfg["y0"], 0.14))

    # 超高解析微體素發光橫招「星鴻社宅」（每像素 1:1 轉 3D 浮雕金字！）
    build_hi_res_voxel_sign_board(
        "Sign_HQ_Horiz_MicroVoxel", os.path.join(CL.TEX_DIR, "hq_front_albedo.png"),
        mats, col,
        origin=(cfg["x0"] + 0.38, cfg["y0"] - 0.21, 0.14 + (Z1 - 6) * p),
        width_m=5.24, height_m=0.88,
        bg_mat="sign_navy", fg_mat="sign_gold", threshold=155,
        crop_box=(10, 184, 182, 212), double_sided=False
    )
    # 超高解析微體素雙面直招「星鴻社宅」
    build_hi_res_voxel_sign_board(
        "Sign_HQ_Vert_MicroVoxel", os.path.join(CL.TEX_DIR, "sign_hq_vert_albedo.png"),
        mats, col,
        origin=(cfg["x1"] - 0.88, cfg["y0"] - 0.90, 0.14 + (Z1 + 10) * p),
        width_m=0.76, height_m=2.85,
        bg_mat="sign_navy", fg_mat="sign_gold", threshold=160,
        double_sided=True
    )
    return bldg_obj


def build_shop_mid_voxel(mats, col):
    """建築 2：彰化在地透天店面（2-3F 暖紅磚＋青綠磁磚腰帶＋1F 紅白雨棚、半拉下波浪鐵捲門與發光招牌）"""
    p = 0.0625
    vg = CL.VoxelGrid(pitch=p)
    cfg = CL.LAYOUT["shop_mid"]
    W = int(round((cfg["x1"] - cfg["x0"]) / p))   # 80
    D = int(round((cfg["y1"] - cfg["y0"]) / p))   # 112
    AB = int(round((cfg["arcade_back_y"] - cfg["y0"]) / p))  # 35
    Z1 = int(round(cfg["z_1f"] / p))              # 53
    Z2 = int(round(cfg["z_2f"] / p))              # 99
    Z3 = int(round(cfg["z_3f"] / p))              # 142
    ZP = int(round(cfg["z_parapet"] / p))         # 154

    # 騎樓轉角方柱（右側近街角＋中柱）
    for cx0 in (0, W - 10):
        vg.fill_box(cx0, 0, 0, cx0 + 10, 10, Z1, "brick_red")
        vg.fill_box(cx0, 0, 0, cx0 + 10, 10, 8, "concrete_d")
        _voxel_wall_with_tiles(vg, cx0, cx0 + 10, 0, 8, Z1, "brick_red", "brick_red_d", grout_every_z=4, brick_w=5)
    vg.fill_box(0, 0, Z1 - 3, W, AB + 2, Z1 + 1, "trim_white")
    vg.fill_box(38, 14, Z1 - 4, 42, 18, Z1 - 3, "lamp_glow")

    # 1F 店面內縮牆（左半：古早味紅茶開放吧台；右半：半拉下立體波浪鐵捲門＋暖光小吃店！）
    vg.fill_box(0, AB, 0, W, D, Z1, "brick_red_d")
    vg.fill_box(3, AB + 2, 1, W - 3, D - 3, Z1 - 3, None)
    # 內部暖光牆
    vg.fill_box(4, AB + 20, 2, W - 4, AB + 22, Z1 - 4, "win_glow_soft")
    # 左半茶飲木吧台（x=4..38）
    vg.fill_box(4, AB - 1, 1, 38, AB + 10, 44, None)
    vg.fill_box(5, AB + 1, 1, 37, AB + 8, 15, "wood")
    vg.fill_box(4, AB, 15, 38, AB + 9, 17, "wood_hi")
    vg.fill_box(10, AB + 3, 17, 16, AB + 7, 24, "steel")
    vg.fill_box(20, AB + 3, 17, 26, AB + 7, 23, "wood_hi")
    # 紅白條紋斜遮雨棚（x=2..40，呼應概念圖 1 & 5！）
    for step in range(10):
        az = Z1 - 10 - step // 2
        ay = -1 - step
        for ax in range(2, 40):
            am = "awning_red" if (((ax - 2) // 4) % 2 == 0) else "awning_white"
            vg.set(ax, ay, az, am)
            vg.set(ax, ay, az - 1, am)

    # 右半：正宗台灣「半拉下金屬波浪鐵捲門（Rolling Shutter）」（x=42..76）
    vg.fill_box(42, AB - 1, 1, 76, AB + 6, 44, None)
    # 上半波浪鋼板凹凸條紋（z=21..44，每 2 格高低凹凸呈現真實金屬浪板反光！）
    for sz in range(21, 44):
        m = "shutter_hi" if (sz % 2 == 0) else "shutter_lo"
        dy = 0 if (sz % 2 == 0) else 1
        vg.fill_box(42, AB + dy, sz, 76, AB + dy + 2, sz + 1, m)
    # 底部加厚鋼條＋拉把
    vg.fill_box(41, AB - 1, 20, 77, AB + 2, 22, "iron_dark")
    vg.fill_box(57, AB - 2, 19, 61, AB, 21, "steel")
    # 鐵捲門下半開著的小吃店木桌與經典紅塑膠圓凳！
    vg.fill_box(48, AB + 7, 1, 68, AB + 15, 11, "wood")
    vg.fill_box(47, AB + 6, 11, 69, AB + 16, 13, "wood_hi")
    vg.fill_box(54, AB + 2, 1, 60, AB + 6, 8, "plastic_red")

    # 2F–3F 紅磚外牆＋青綠磁磚腰帶＋右側街角立面
    vg.hollow_box(0, 0, Z1, W, D, Z3, "brick_red", wall=3)
    _voxel_wall_with_tiles(vg, 0, W, 0, Z1, Z3, "brick_red", "brick_warm", grout_every_z=4, brick_w=6)
    _voxel_wall_with_tiles(vg, 0, D, W - 1, Z1, Z3, "tile_cream", "tile_cream_d", grout_every_z=4, brick_w=5, axis="X")
    # 右側街角 1F 側牆＋全關側邊鐵捲門（面向街角十字路口，細節豐富！）
    vg.fill_box(W - 3, AB, 0, W, D, Z1, "tile_cream_d")
    for sz in range(2, 42):
        m = "shutter_hi" if (sz % 2 == 0) else "shutter_lo"
        vg.fill_box(W - 1, AB + 14, sz, W + (1 if sz % 2 == 0 else 0), AB + 52, sz + 1, m)
    # 青綠馬賽克腰帶
    vg.fill_box(-1, -1, Z2 - 3, W + 1, 1, Z2 + 2, "tile_teal")
    vg.fill_box(-1, -1, Z2 + 2, W + 1, 1, Z2 + 3, "trim_white")
    # 2F/3F 窗戶
    _carve_voxel_window(vg, 10, 34, 0, Z1 + 12, Z2 - 10, lit=True, grille=True)
    _carve_voxel_window(vg, 46, 70, 0, Z1 + 12, Z2 - 10, lit=True, grille=True)
    _carve_voxel_window(vg, 10, 34, 0, Z2 + 10, Z3 - 10, lit=False, grille=True)
    _carve_voxel_window(vg, 46, 70, 0, Z2 + 10, Z3 - 10, lit=True, grille=True)
    # 屋頂女兒牆與綠植花台
    vg.fill_box(0, 0, Z3, W, D, Z3 + 2, "concrete_d")
    vg.fill_box(0, 0, Z3, W, 3, ZP, "roof_dark")
    vg.fill_box(0, D - 3, Z3, W, D, ZP, "roof_dark")
    vg.fill_box(W - 3, 0, Z3, W, D, ZP, "roof_dark")
    vg.fill_box(0, -1, ZP, W + 1, 4, ZP + 2, "trim_white")

    # 橫式發光店招底箱＋街角直式招牌支架
    vg.fill_box(2, -3, Z1 - 6, 39, 0, Z1 + 7, "sign_green")
    vg.fill_box(41, -3, Z1 - 6, W - 2, 0, Z1 + 7, "sign_red")
    vg.fill_box(W, 6, Z1 + 18, W + 12, 8, Z1 + 20, "iron_dark")
    vg.fill_box(W, 6, Z2 + 12, W + 12, 8, Z2 + 14, "iron_dark")

    bldg_obj = vg.build_object("Bldg_ChanghuaShop_Voxel", mats, col, origin=(cfg["x0"], cfg["y0"], 0.14))

    # 超高解析微體素發光橫招「古早味茶」＋「彰化肉圓」＋街角雙面直招「彰化肉圓」
    shop_path = os.path.join(CL.TEX_DIR, "shop_mid_albedo.png")
    build_hi_res_voxel_sign_board(
        "Sign_Tea_Horiz_MicroVoxel", shop_path, mats, col,
        origin=(cfg["x0"] + 0.18, cfg["y0"] - 0.21, 0.14 + (Z1 - 5) * p),
        width_m=2.22, height_m=0.72,
        bg_mat="sign_green", fg_mat="sign_white", threshold=180,
        crop_box=(6, 176, 80, 200), double_sided=False
    )
    build_hi_res_voxel_sign_board(
        "Sign_Food_Horiz_MicroVoxel", shop_path, mats, col,
        origin=(cfg["x0"] + 2.60, cfg["y0"] - 0.21, 0.14 + (Z1 - 5) * p),
        width_m=2.22, height_m=0.72,
        bg_mat="sign_red", fg_mat="sign_gold", threshold=170,
        crop_box=(86, 176, 154, 200), double_sided=False
    )
    build_hi_res_voxel_sign_board(
        "Sign_Food_Vert_MicroVoxel", os.path.join(CL.TEX_DIR, "sign_food_vert_albedo.png"),
        mats, col,
        origin=(cfg["x1"] + 0.06, cfg["y0"] + 0.30, 0.14 + (Z1 + 12) * p),
        width_m=0.76, height_m=2.85,
        bg_mat="sign_red", fg_mat="sign_gold", threshold=170,
        double_sided=True
    )
    return bldg_obj


def build_context_buildings_voxel(mats, col):
    """左右背景透天建物（維持街景延續與《歧路旅人》景深層次）"""
    p = 0.12
    objs = []
    for key, wall_a, wall_b in (("shop_left", "tile_teal", "tile_teal_d"), ("shop_far_right", "tile_cream_d", "brick_warm")):
        cfg = CL.LAYOUT[key]
        vg = CL.VoxelGrid(pitch=p)
        W = int(round((cfg["x1"] - cfg["x0"]) / p))
        D = int(round((cfg["y1"] - cfg["y0"]) / p))
        Z1 = int(round(cfg["z_1f"] / p))
        Z3 = int(round(cfg["z_3f"] / p))
        vg.hollow_box(0, 0, Z1, W, D, Z3, wall_a, wall=2)
        _voxel_wall_with_tiles(vg, 0, W, 0, Z1, Z3, wall_a, wall_b, grout_every_z=3, brick_w=4)
        vg.fill_box(0, 14, 0, W, D, Z1, "concrete_d")
        vg.fill_box(0, 0, 0, 5, 5, Z1, wall_b)
        vg.fill_box(W - 5, 0, 0, W, 5, Z1, wall_b)
        vg.fill_box(6, 13, 2, W - 6, 15, Z1 - 5, "win_glow_soft")
        for wz in (Z1 + 6, Z1 + 24):
            for wx in (8, W - 20):
                if wx + 12 < W:
                    vg.fill_box(wx, 0, wz, wx + 12, 2, wz + 11, "win_glow" if (wx + wz) % 3 == 0 else "glass_dark")
        objs.append(vg.build_object(f"Bldg_{key}_Voxel", mats, col, origin=(cfg["x0"], cfg["y0"], 0.14)))
    return objs


def build_voxel_scooter(name, mats, col, pos, yaw_deg, color_key):
    """高密度微體素台式速克達（pitch=0.032m，含車輪、踏板、座墊、斜板、頭尾燈、後照鏡）"""
    p = 0.032
    vg = CL.VoxelGrid(pitch=p)
    body_m = f"scooter_{color_key}"
    # 前後輪（X 軸為車長 0..48，Y 軸為車寬 0..18）
    for cx in (10, 38):
        for dx in range(-6, 7):
            for dz in range(-6, 7):
                d2 = dx * dx + dz * dz
                if d2 <= 36:
                    m = "steel" if d2 <= 10 else "tire"
                    vg.fill_box(cx + dx, 6, 6 + dz, cx + dx + 1, 12, 7 + dz, m)
    # 車殼尾翼、踏板與側身
    vg.fill_box(5, 4, 11, 28, 14, 19, body_m)
    vg.fill_box(16, 4, 8, 36, 14, 12, "iron_dark")   # 腳踏板
    # 棕色雙人座墊
    vg.fill_box(9, 5, 19, 26, 13, 23, "wood")
    # 車頭斜板與龍頭
    vg.fill_box(32, 4, 10, 41, 14, 29, body_m)
    vg.fill_box(34, 3, 28, 39, 15, 32, "iron_dark")   # 把手
    vg.fill_box(35, 1, 29, 38, 4, 31, "tire")
    vg.fill_box(35, 14, 29, 38, 17, 31, "tire")
    # 照後鏡
    for my in (3, 14):
        vg.fill_box(36, my, 32, 37, my + 1, 36, "steel")
        vg.fill_box(35, my - 1, 35, 38, my + 2, 38, "steel")
    # 發光頭燈與紅尾燈
    vg.fill_box(40, 7, 23, 42, 11, 27, "headlight")
    vg.fill_box(4, 7, 14, 6, 11, 17, "taillight")
    # 側柱
    vg.fill_box(20, 3, 0, 22, 5, 9, "iron_dark")

    obj = vg.build_object(name, mats, col, origin=(-24 * p, -9 * p, 0.0))
    obj.location = Vector(pos)
    obj.rotation_euler = (0.0, 0.0, math.radians(yaw_deg))
    return obj


def build_voxel_tree(name, mats, col, pos, scale=1.0, autumn=True):
    """高密度微體素金秋／翠綠行道樹（呼應概念圖 4 & 8 的細密葉簇與散落花瓣！）"""
    p = 0.065 * scale
    vg = CL.VoxelGrid(pitch=p)
    # 樹池花台
    vg.fill_box(-10, -10, 0, 11, 11, 4, "concrete")
    vg.fill_box(-8, -8, 1, 9, 9, 4, "bark")
    # 主幹與粗枝
    vg.fill_cylinder_z(0, 0, 3, 30, 3.2, "bark")
    for i in range(12):
        vg.fill_box(i, 0, 22 + i, i + 3, 3, 25 + i, "bark")
        vg.fill_box(-i - 2, -2, 24 + i, -i + 1, 1, 27 + i, "bark")
        vg.fill_box(0, i, 25 + i, 3, i + 3, 28 + i, "bark")

    # 多層高密度微體素葉團（受光頂部偏金黃、中層翠綠、底部深綠，帶自然鏤空！）
    leaf_mats = ["leaf_d", "leaf_m", "leaf_l", "leaf_gold", "leaf_amber"]
    blobs = [
        (0, 0, 42, 14), (-11, -5, 37, 10), (11, 4, 38, 11),
        (-6, 10, 40, 10), (7, -9, 36, 9), (2, 2, 51, 9),
    ]
    def leaf_pick(x, y, z, r2_norm):
        if r2_norm > 0.72 and ((x * 31 + y * 17 + z * 13) % 3 == 0):
            return None   # 外緣自然微體素鏤空，徹底告別方塊感！
        h_ratio = max(0.0, min(1.0, (z - 28) / 30.0))
        idx = min(4, max(0, int(h_ratio * 4.5 + ((x * 7 + y * 11 + z * 5) % 3 - 1) * 0.45)))
        return leaf_mats[idx]

    for cx, cy, cz, r in blobs:
        vg.fill_sphere(cx, cy, cz, r, "leaf_m", jitter_fn=leaf_pick)

    # 地面散落金黃落葉微體素（呼應概念圖 4 & 8！）
    for k in range(36):
        ang = k * 2.39996
        rad = 11 + (k % 12) * 1.4
        vg.set(int(math.cos(ang) * rad), int(math.sin(ang) * rad), 0, "leaf_amber" if k % 2 == 0 else "leaf_gold")

    obj = vg.build_object(name, mats, col, origin=pos)
    return obj


def build_street_props_voxel(mats, col):
    """台灣街角特色道具：電線桿＋路燈＋懸垂電纜、紅綠燈、雙色郵筒、變電箱、A字立牌、騎樓盆栽"""
    objs = []

    # 1. 兩座水泥電線桿＋橫擔＋暖黃路燈
    pole_tops = []
    for idx, pos in enumerate(CL.LAYOUT["poles"]):
        p = 0.06
        vg = CL.VoxelGrid(pitch=p)
        vg.fill_cylinder_z(0, 0, 0, 112, 2.2, "concrete")
        vg.fill_cylinder_z(0, 0, 0, 18, 2.5, "concrete_d")
        # 警示黃黑條紋（台灣電線桿標配！）
        for z in (12, 16, 20):
            vg.fill_cylinder_z(0, 0, z, z + 2, 2.55, "line_yellow")
        # 上方雙層鋼製橫擔與礙子
        for hz in (94, 104):
            vg.fill_box(-14, -1, hz, 15, 2, hz + 2, "iron_dark")
            for ix in (-12, -6, 6, 12):
                vg.fill_box(ix, -1, hz + 2, ix + 2, 2, hz + 4, "trim_white")
        # 伸向道路的暖黃街燈臂
        for s in range(14):
            vg.fill_box(-1, -s, 84 + s // 4, 2, -s + 1, 86 + s // 4, "steel")
        vg.fill_box(-3, -16, 86, 4, -11, 88, "iron_dark")
        vg.fill_box(-2, -15, 85, 3, -12, 86, "lamp_glow")
        o = vg.build_object(f"Prop_UtilityPole_{idx}_Voxel", mats, col, origin=pos)
        objs.append(o)
        pole_tops.append(Vector((pos[0], pos[1], pos[2] + 104 * p)))

    # 懸垂電纜線（橫越鏡頭上方，呼應概念圖 3/5/9 的戲劇剪影！）
    for wire_i, dy in enumerate((-0.45, 0.0, 0.45)):
        curve_data = bpy.data.curves.new(f"PowerLine_{wire_i}", type="CURVE")
        curve_data.dimensions = "3D"
        curve_data.bevel_depth = 0.018
        sp = curve_data.splines.new("BEZIER")
        sp.bezier_points.add(2)
        p0 = pole_tops[0] + Vector((0, dy, -0.15 * (wire_i % 2)))
        p2 = pole_tops[1] + Vector((0, dy, -0.15 * (wire_i % 2)))
        pm = (p0 + p2) * 0.5 + Vector((0, 0, -0.58))
        for pt, co in zip(sp.bezier_points, (p0, pm, p2)):
            pt.co = co
            pt.handle_left_type = "AUTO"
            pt.handle_right_type = "AUTO"
        wo = bpy.data.objects.new(f"PowerLine_{wire_i}", curve_data)
        wo.data.materials.append(mats["iron_dark"])
        col.objects.link(wo)
        objs.append(wo)

    # 2. 街角紅綠燈號誌桿（亮著翠綠燈！）
    p = 0.045
    vg = CL.VoxelGrid(pitch=p)
    vg.fill_cylinder_z(0, 0, 0, 96, 1.8, "iron_dark")
    vg.fill_box(0, -1, 88, 28, 2, 91, "iron_dark")
    # 燈箱（紅／黃／綠三燈）
    vg.fill_box(12, -3, 84, 24, 3, 94, "iron_dark")
    vg.fill_box(14, -4, 90, 16, -3, 92, "brick_red_d")
    vg.fill_box(17, -4, 90, 19, -3, 92, "wood_hi")
    vg.fill_box(20, -4, 90, 22, -3, 92, "green_light")
    # 台灣行人小綠人號誌箱
    vg.fill_box(-3, -4, 52, 3, 2, 66, "iron_dark")
    vg.fill_box(-2, -5, 54, 2, -4, 58, "green_light")
    objs.append(vg.build_object("Prop_TrafficLight_Voxel", mats, col, origin=CL.LAYOUT["traffic_light"]))

    # 3. 台灣經典紅綠雙色郵筒
    p = 0.032
    vg = CL.VoxelGrid(pitch=p)
    for bx, m in ((-8, "mail_green"), (4, "mail_red")):
        vg.fill_box(bx + 2, -2, 0, bx + 6, 2, 16, "iron_dark")
        vg.fill_box(bx, -4, 15, bx + 8, 4, 34, m)
        vg.fill_box(bx - 1, -5, 33, bx + 9, 5, 36, m)
        vg.fill_box(bx + 1, -5, 28, bx + 7, -4, 30, "iron_dark")
    objs.append(vg.build_object("Prop_MailboxTW_Voxel", mats, col, origin=CL.LAYOUT["mailbox"]))

    # 4. 台電綠色變電箱
    p = 0.045
    vg = CL.VoxelGrid(pitch=p)
    vg.fill_box(-10, -8, 0, 10, 8, 5, "concrete")
    vg.fill_box(-9, -7, 5, 9, 7, 29, "trans_green")
    vg.fill_box(-10, -8, 29, 10, 8, 31, "iron_dark")
    vg.fill_box(-5, -8, 16, 5, -7, 23, "line_yellow")
    objs.append(vg.build_object("Prop_Transformer_Voxel", mats, col, origin=CL.LAYOUT["transformer"]))

    # 5. 星鴻社宅門口 A 字立牌（微體素精緻支架＋星鴻招牌面）
    p = 0.025
    vg = CL.VoxelGrid(pitch=p)
    vg.fill_box(-10, -1, 5, 10, 1, 34, "sign_navy")
    vg.fill_box(-10, -2, 5, 10, -1, 6, "sign_gold")
    vg.fill_box(-10, -2, 33, 10, -1, 34, "sign_gold")
    vg.fill_box(-10, -2, 5, -9, -1, 34, "sign_gold")
    vg.fill_box(9, -2, 5, 10, -1, 34, "sign_gold")
    # 頂部星鴻金星圖示＋下方小條資訊
    vg.fill_box(-2, -2, 24, 2, -1, 28, "sign_gold")
    vg.fill_box(-6, -2, 16, 6, -1, 18, "sign_white")
    vg.fill_box(-5, -2, 11, 5, -1, 13, "sign_cyan")
    vg.fill_box(-9, -1, 0, -7, 1, 6, "iron_dark")
    vg.fill_box(7, -1, 0, 9, 1, 6, "iron_dark")
    vg.fill_box(-9, 5, 0, -7, 7, 32, "iron_dark")
    vg.fill_box(7, 5, 0, 9, 7, 32, "iron_dark")
    objs.append(vg.build_object("Prop_StandeeHQ_Voxel", mats, col, origin=CL.LAYOUT["a_stand"]))

    # 6. 騎樓微體素盆栽（3 盆）
    for i, (px, py, pz, sc) in enumerate(CL.LAYOUT["potted_plants"]):
        objs.append(build_voxel_potted_plant(f"Prop_PotPlant_{i}_Voxel", mats, col, (px, py, pz), scale=sc))

    return objs


def build_voxel_potted_plant(name, mats, col, pos, scale=1.0):
    p = 0.028 * scale
    vg = CL.VoxelGrid(pitch=p)
    vg.fill_cylinder_z(0, 0, 0, 12, 6.2, "pot_clay")
    vg.fill_cylinder_z(0, 0, 11, 14, 7.2, "pot_clay")
    vg.fill_cylinder_z(0, 0, 12, 22, 1.5, "bark")
    vg.fill_sphere(
        0, 0, 26, 8.5, "leaf_m",
        jitter_fn=lambda x, y, z, r2: None if (r2 > 0.68 and (x + y + z) % 2 == 0) else ("leaf_l" if z > 28 else "leaf_m" if z > 23 else "leaf_d")
    )
    return vg.build_object(name, mats, col, origin=pos)


def main():
    scene = CL.reset_scene()
    col_ground = CL.get_or_create_collection("01_Ground_Road")
    col_hq = CL.get_or_create_collection("02_Starhung_HQ")
    col_shops = CL.get_or_create_collection("03_Changhua_Shops")
    col_props = CL.get_or_create_collection("04_Street_Props")
    col_veh = CL.get_or_create_collection("05_Vehicles_Foliage")
    col_ami = CL.get_or_create_collection("06_Hero_Ami_Voxel")
    col_cam = CL.get_or_create_collection("07_Lighting_Camera")

    mats = build_voxel_materials()

    print("[Style A] Building ground, road & Changhua arcade...")
    build_ground_and_road(mats, col_ground)
    print("[Style A] Building Starhung HQ micro-voxel townhouse...")
    build_starhung_hq_voxel(mats, col_hq)
    print("[Style A] Building adjacent Changhua shophouse with rolling shutter...")
    build_shop_mid_voxel(mats, col_shops)
    build_context_buildings_voxel(mats, col_shops)
    print("[Style A] Building street props, scooters & autumn/green micro-voxel trees...")
    build_street_props_voxel(mats, col_props)
    for idx, (sx, sy, sz, yaw, ckey) in enumerate(CL.LAYOUT["scooters"]):
        build_voxel_scooter(f"Veh_Scooter_{idx}_{ckey}_Voxel", mats, col_veh, (sx, sy, sz), yaw, ckey)
    build_voxel_tree("Foliage_CornerTree_Voxel", mats, col_veh, CL.LAYOUT["corner_tree"], scale=1.0)
    build_voxel_tree("Foliage_FarTree_Voxel", mats, col_veh, CL.LAYOUT["far_tree"], scale=0.85)

    print("[Style A] Building micro-voxel sculpture Ami from original Cast46 G 阿米...", flush=True)
    CL.build_voxel_ami(col_ami, pitch=0.017)

    print("[Style A] Setting up shared cinematic lighting & locked cameras...", flush=True)
    CL.setup_cinematic_lighting(col_cam)
    cam_main = CL.setup_camera("Camera_GameMain", CL.CAMERA_MAIN, col_cam)
    cam_ami = CL.setup_camera("Camera_AmiCloseup", CL.CAMERA_AMI, col_cam)

    # 儲存可編輯 .blend 原始檔
    blend_path = os.path.join(CL.BLEND_DIR, "style_a_voxel_sculpture.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"[Style A] Saved editable source: {blend_path}", flush=True)

    # 1. 渲染 16:9 遊戲實際鏡頭效果圖（1920×1080）
    scene.camera = cam_main
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1080
    scene.cycles.samples = 64
    out_main = os.path.join(CL.RENDER_DIR, "style_a_voxel_16x9.png")
    scene.render.filepath = out_main
    bpy.ops.render.render(write_still=True)
    print(f"[Style A] Rendered main 16:9: {out_main}", flush=True)

    # 2. 渲染阿米特寫對照圖（900×900）
    scene.camera = cam_ami
    scene.render.resolution_x = 900
    scene.render.resolution_y = 900
    scene.cycles.samples = 64
    out_ami = os.path.join(CL.RENDER_DIR, "ami_closeup_a.png")
    scene.render.filepath = out_ami
    bpy.ops.render.render(write_still=True)
    print(f"[Style A] Rendered Ami closeup: {out_ami}", flush=True)


if __name__ == "__main__":
    main()
