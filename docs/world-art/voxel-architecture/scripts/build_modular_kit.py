"""
build_modular_kit.py — 《星鴻物語》可重複使用模組化彰化街景素材庫建置與展示圖渲染
產出：
  - source_blend/modular_assets_library.blend（A/B 雙風格分層 Collection、原點對齊可編輯原始檔）
  - renders/modular_kit_showcase.png（1920×1080 攝影棚棚拍模組資產展示圖）
"""
import math
import os
import sys
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import common_layout as CL
import build_style_a as SA
import build_style_b as SB


def setup_studio_light_and_cam(col_cam):
    """明亮柔和建築模型展示棚光（清楚呈現體素微倒角與像素材質細節）"""
    scene = bpy.context.scene
    world = bpy.data.worlds.new("Studio_Kit_World")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.14, 0.16, 0.21, 1.0)
        bg.inputs["Strength"].default_value = 0.9

    # 暖金主光
    key = bpy.data.lights.new("Studio_Key", type="AREA")
    key.energy = 1400.0
    key.size = 7.0
    key.color = (1.0, 0.88, 0.72)
    ko = bpy.data.objects.new("Studio_Key", key)
    col_cam.objects.link(ko)
    ko.location = (-6.5, -8.5, 9.0)
    ko.rotation_euler = (Vector((0.0, 0.0, 1.5)) - ko.location).to_track_quat("-Z", "Y").to_euler()

    # 冷藍補光
    fill = bpy.data.lights.new("Studio_Fill", type="AREA")
    fill.energy = 650.0
    fill.size = 9.0
    fill.color = (0.68, 0.82, 1.0)
    fo = bpy.data.objects.new("Studio_Fill", fill)
    col_cam.objects.link(fo)
    fo.location = (8.5, -5.0, 6.5)
    fo.rotation_euler = (Vector((0.0, 0.0, 1.5)) - fo.location).to_track_quat("-Z", "Y").to_euler()

    # 背部輪廓光
    rim = bpy.data.lights.new("Studio_Rim", type="AREA")
    rim.energy = 900.0
    rim.size = 10.0
    rim.color = (1.0, 0.78, 0.52)
    ro = bpy.data.objects.new("Studio_Rim", rim)
    col_cam.objects.link(ro)
    ro.location = (0.0, 9.0, 7.5)
    ro.rotation_euler = (Vector((0.0, 0.0, 1.2)) - ro.location).to_track_quat("-Z", "Y").to_euler()

    # 展示底座地板
    floor_mat = CL.make_pbr_mat("Studio_Floor", "#232832", roughness=0.45, coat=0.2, bevel_radius=0.0)
    SB.make_box("Studio_BackdropFloor", -18.0, 18.0, -14.0, 16.0, -0.20, 0.0, floor_mat, col_cam)

    # 攝影棚展示鏡頭（斜 3/4 俯視，清楚展開上下兩排 8 組模組零遮擋！）
    cam_cfg = {
        "loc": (0.1, -15.2, 8.6),
        "target": (0.1, 0.4, 1.30),
        "lens": 42.0,
        "dof_target": (0.0, 0.2, 1.2),
        "fstop": 6.4,
    }
    return CL.setup_camera("Camera_Kit_Showcase", cam_cfg, col_cam)


def make_pedestal(name, cx, cy, w, d, col, accent_hex="#344055"):
    base_m = CL.make_pbr_mat(f"Ped_Base_{accent_hex}", "#2C3340", roughness=0.52, bevel_radius=0.004)
    trim_m = CL.make_pbr_mat(f"Ped_Trim_{accent_hex}", accent_hex, roughness=0.35, emission_hex=accent_hex, emission_strength=0.45, bevel_radius=0.002)
    SB.make_box(f"{name}_Pad", cx - w * 0.5, cx + w * 0.5, cy - d * 0.5, cy + d * 0.5, 0.0, 0.12, base_m, col)
    SB.make_box(f"{name}_Rim", cx - w * 0.5 - 0.03, cx + w * 0.5 + 0.03, cy - d * 0.5 - 0.03, cy - d * 0.5 + 0.03, 0.02, 0.11, trim_m, col)


def build_voxel_facade_module(mats, col, origin):
    """可重複拼接的彰化騎樓立面標準模組（1 單位寬 2.4m × 3.4m，含二丁掛磁磚柱、窗戶、冷氣與發光橫招）"""
    p = 0.0625
    vg = CL.VoxelGrid(pitch=p)
    W, D, H = 38, 22, 54
    # 騎樓左柱＋基座
    vg.fill_box(0, 0, 0, 8, 8, 30, "tile_cream")
    vg.fill_box(0, 0, 0, 8, 8, 6, "brick_red_d")
    # 2F 牆面（二丁掛磁磚＋凹窗＋防盜鐵窗）
    vg.fill_box(0, 0, 30, W, D, H, "concrete_d")
    SA._voxel_wall_with_tiles(vg, 0, W, 0, 30, H, "tile_cream", "tile_cream_d", grout_every_z=4, brick_w=5)
    SA._carve_voxel_window(vg, 8, 30, 0, 34, 49, lit=True, grille=True)
    # 1F 半開波浪鐵捲門＋紅白雨棚
    vg.fill_box(8, 14, 0, W, D, 30, "concrete_d")
    for sz in range(14, 29):
        m = "shutter_hi" if (sz % 2 == 0) else "shutter_lo"
        vg.fill_box(9, 13 if sz % 2 == 0 else 14, sz, W - 2, 15, sz + 1, m)
    vg.fill_box(10, 15, 1, W - 3, 17, 14, "win_glow_soft")
    # 紅白斜遮雨棚
    for step in range(6):
        for sx in range(8, W - 1):
            m = "awning_red" if ((sx // 3) % 2 == 0) else "awning_white"
            vg.set(sx, -1 - step, 29 - (step // 2), m)
    # 頂部發光「星鴻社宅」模組橫招（高解析微體素浮雕）
    vg.fill_box(2, -3, 27, W - 2, 0, 35, "sign_navy")
    o_main = vg.build_object("MOD_A_ChanghuaArcadeUnit", mats, col, origin=origin)
    SA.build_hi_res_voxel_sign_board(
        "MOD_A_ArcadeSign_HiRes", os.path.join(CL.TEX_DIR, "hq_front_albedo.png"),
        mats, col,
        origin=(origin[0] + 0.14, origin[1] - 0.21, origin[2] + 28 * p),
        width_m=2.10, height_m=0.38,
        bg_mat="sign_navy", fg_mat="sign_gold", threshold=155,
        crop_box=(10, 184, 182, 212), double_sided=False
    )
    return o_main


def build_voxel_mailbox_and_stand(mats, col, origin_mb, origin_tf):
    """可重用台灣紅綠郵筒＋變電箱＋盆栽體素模組"""
    p = 0.035
    vg = CL.VoxelGrid(pitch=p)
    # 紅綠雙色郵筒
    vg.fill_box(4, 3, 0, 8, 7, 12, "iron_dark")
    vg.fill_box(16, 3, 0, 20, 7, 12, "iron_dark")
    vg.fill_box(1, 1, 11, 11, 9, 28, "mail_green")
    vg.fill_box(13, 1, 11, 23, 9, 28, "mail_red")
    vg.fill_box(3, 0, 22, 9, 1, 24, "iron_dark")
    vg.fill_box(15, 0, 22, 21, 1, 24, "iron_dark")
    vg.fill_box(0, 0, 28, 12, 10, 30, "mail_green")
    vg.fill_box(12, 0, 28, 24, 10, 30, "mail_red")
    o1 = vg.build_object("MOD_A_TaiwanMailbox", mats, col, origin=origin_mb)

    # 台電變電箱
    vgt = CL.VoxelGrid(pitch=0.05)
    vgt.fill_box(0, 0, 0, 18, 14, 4, "concrete")
    vgt.fill_box(1, 1, 4, 17, 13, 26, "trans_green")
    vgt.fill_box(3, 0, 14, 15, 1, 22, "sign_gold")
    o2 = vgt.build_object("MOD_A_TaipowerTransformer", mats, col, origin=origin_tf)
    return o1, o2


def main():
    scene = CL.reset_scene()
    col_cam = CL.get_or_create_collection("Studio_Stage")
    col_mod_a = CL.get_or_create_collection("Modules_StyleA_VoxelSculpture")
    col_mod_b = CL.get_or_create_collection("Modules_StyleB_ReverseHD2D")

    cam = setup_studio_light_and_cam(col_cam)
    mats_a = SA.build_voxel_materials()
    mats_b = SB.build_pixel_materials()

    # =========================================================================
    # 後排（Y = +2.4）：高聳建築與樹組（全部 4 座皆無前排遮擋！）
    # =========================================================================
    print("[Kit] Building back-row architectural & tree modules...")
    # A1: 方案 A 彰化騎樓體素建築單元
    make_pedestal("Ped_A1", -4.8, 2.4, 2.8, 2.4, col_cam, "#E8A938")
    build_voxel_facade_module(mats_a, col_mod_a, origin=(-6.0, 1.7, 0.12))

    # A2: 方案 A 微體素秋金行道樹
    make_pedestal("Ped_A2", -1.6, 2.4, 2.6, 2.4, col_cam, "#E8A938")
    SA.build_voxel_tree("MOD_A_StreetTree", mats_a, col_mod_a, (-1.6, 2.4, 0.12), scale=0.86, autumn=True)

    # B1: 方案 B 逆向 HD-2D 銳利像素星鴻店面＋發光直招牌（移至後排，完全不遮擋機車！）
    make_pedestal("Ped_B1", 1.7, 2.4, 3.0, 2.4, col_cam, "#4AB8E8")
    SB.make_uv_quad(
        "MOD_B_HQ_Storefront",
        [(0.35, 2.55, 0.12), (2.75, 2.55, 0.12), (2.75, 2.55, 3.15), (0.35, 2.55, 3.15)],
        [(0.0, 0.0), (1.0, 0.0), (1.0, 0.65), (0.0, 0.65)],
        mats_b["hq_front"], col_mod_b
    )
    SB.make_uv_quad(
        "MOD_B_Sign_HQVert",
        [(2.82, 2.35, 0.90), (3.30, 2.35, 0.90), (3.30, 2.35, 2.95), (2.82, 2.35, 2.95)],
        [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)],
        mats_b["sign_hq_vert"], col_mod_b
    )

    # B2-Tree: 方案 B 逆向 HD-2D 星形交叉像素行道樹＋街角體素郵筒變電箱
    make_pedestal("Ped_A4", 5.0, 2.4, 2.8, 2.4, col_cam, "#E8A938")
    build_voxel_mailbox_and_stand(mats_a, col_mod_a, (3.95, 2.25, 0.12), (5.05, 2.30, 0.12))
    SA.build_voxel_potted_plant("MOD_A_PottedPlant", mats_a, col_mod_a, (6.0, 1.95, 0.12), scale=1.0)

    # =========================================================================
    # 前排（Y = -1.9）：雙風格主角對照＋雙風格速克達與街角道具（低矮展品，後排一覽無遺！）
    # =========================================================================
    print("[Kit] Building front-row Ami A/B pair & scooter/prop modules...")
    # C1: 微體素阿米（Style A）
    make_pedestal("Ped_Ami_A", -4.7, -1.9, 2.2, 2.0, col_cam, "#E8A938")
    ami_v = CL.build_voxel_ami(col_mod_a, pitch=0.017)
    ami_v.location = Vector((-4.7, -1.9, 0.12))
    ami_v.rotation_euler = (0.0, 0.0, math.radians(18.0))

    # C2: 原始平滑 3D 阿米（Style B）
    make_pedestal("Ped_Ami_B", -1.9, -1.9, 2.2, 2.0, col_cam, "#4AB8E8")
    ami_3d, _ = CL.import_ami_3d(col_mod_b, pos=(-1.9, -1.9, 0.12), yaw_deg=18.0)

    # A3: 方案 A 微體素台式速克達雙色（薄荷綠＋復古紅，前排正面展示！）
    make_pedestal("Ped_A3", 1.4, -1.9, 3.0, 2.0, col_cam, "#E8A938")
    SA.build_voxel_scooter("MOD_A_Scooter_Mint", mats_a, col_mod_a, (0.65, -1.95, 0.12), -20.0, "mint")
    SA.build_voxel_scooter("MOD_A_Scooter_Red", mats_a, col_mod_a, (2.15, -1.85, 0.12), 18.0, "red")

    # B2: 方案 B 逆向 HD-2D 2.5D 像素速克達＋郵筒＋立牌＋盆栽＋像素樹
    make_pedestal("Ped_B2", 4.9, -1.9, 3.2, 2.0, col_cam, "#4AB8E8")
    SB.make_pixel_thick_scooter("MOD_B_Scooter_Mint", mats_b["scooter_mint"], col_mod_b, (4.15, -2.15, 0.12), -14.0)
    for k, ang in enumerate((0.0, 60.0, 120.0)):
        SB.make_pixel_card(f"MOD_B_Tree_{k}", mats_b["tree"], col_mod_b, (5.55, -1.35, 0.12), 1.9, 2.35, yaw_deg=ang)
    SB.make_pixel_card("MOD_B_Mailbox", mats_b["mailbox"], col_mod_b, (4.85, -2.35, 0.12), 0.78, 1.05, yaw_deg=10.0)
    SB.make_pixel_card("MOD_B_Standee", mats_b["standee"], col_mod_b, (5.85, -2.30, 0.12), 0.58, 0.88, yaw_deg=8.0)
    SB.make_pixel_card("MOD_B_Potted", mats_b["potted"], col_mod_b, (3.55, -1.65, 0.12), 0.65, 0.88, yaw_deg=10.0, crossed=True)

    # 儲存完整模組化可編輯 .blend
    bpy.ops.file.pack_all()
    blend_path = os.path.join(CL.BLEND_DIR, "modular_assets_library.blend")
    os.makedirs(CL.BLEND_DIR, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"[Kit] Saved modular library: {blend_path}")

    # 渲染 1920×1080 模組展示圖
    scene.camera = cam
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1080
    scene.cycles.samples = 80
    out_img = os.path.join(CL.RENDER_DIR, "modular_kit_showcase.png")
    scene.render.filepath = out_img
    print(f"[Kit] Rendering modular kit showcase -> {out_img}")
    bpy.ops.render.render(write_still=True)
    print("[Kit] DONE!")


if __name__ == "__main__":
    main()
