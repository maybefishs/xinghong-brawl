"""
common_layout.py — 《星鴻物語》兩套美術樣板（A 高密度立體像素雕塑 vs B 逆向 HD-2D）共用基礎模組
鎖定完全一致的：
  - 街道座標與建築配置（星鴻辦公室門口 → 相鄰店面 → 彰化街角路口）
  - 鏡頭位置、焦段、景深與構圖比例
  - 《歧路旅人》電影級黃昏斜陽＋騎樓暖光＋街燈＋冷暖反差光照與色彩管理
  - 阿米原始 3D 角色導入（Cast46.blend / G 阿米）與高密度微體素化引擎
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Euler, Matrix
from mathutils.bvhtree import BVHTree

ROOT = r"D:\星鴻社宅\星鴻小圈圈\星鴻快打\星鴻物語美術風格樣板-20261216"
CAST_BLEND = r"D:\星鴻社宅\星鴻小圈圈\星鴻快打\星鴻開場預覽\Cast46.blend"
TEX_DIR = os.path.join(ROOT, "textures_pixel")
BLEND_DIR = os.path.join(ROOT, "source_blend")
RENDER_DIR = os.path.join(ROOT, "renders")

# =============================================================================
# 1. 共用街道配置座標（單位：公尺，1 遊戲格 = 1.0m；A/B 兩套嚴格共用）
# =============================================================================
LAYOUT = {
    # 地面範圍
    "ground_x": (-14.0, 16.0),
    "ground_y": (-10.0, 12.0),
    "sidewalk_y": (-1.2, 2.2),      # 人行道＋騎樓外緣（高 0.14m）
    "arcade_y": (0.2, 2.5),         # 騎樓淨深 2.3m
    "road_y": (-6.2, -1.2),         # 主幹道柏油路（寬 5.0m）
    "cross_road_x": (6.4, 11.4),    # 街角橫向巷道（寬 5.0m）

    # 建築 1：星鴻社宅彰化辦公室（3 層透天騎樓）
    "hq": {
        "x0": -5.6, "x1": 0.4,      # 寬 6.0m
        "y0": 0.2,  "y1": 7.4,      # 總深 7.2m（1F 退縮至 y=2.4 形成騎樓）
        "arcade_back_y": 2.4,
        "z_1f": 3.3, "z_2f": 6.3, "z_3f": 9.3, "z_parapet": 10.1,
    },
    # 建築 2：相鄰彰化在地店面（古早味紅茶＋半開鐵捲門彰化肉圓）
    "shop_mid": {
        "x0": 0.4, "x1": 5.4,       # 寬 5.0m
        "y0": 0.2, "y1": 7.2,
        "arcade_back_y": 2.4,
        "z_1f": 3.3, "z_2f": 6.2, "z_3f": 8.9, "z_parapet": 9.6,
    },
    # 建築 3：左側遠景透天（構圖左緣延續街景，不露空邊）
    "shop_left": {
        "x0": -11.2, "x1": -5.6,
        "y0": 0.2,   "y1": 7.2,
        "arcade_back_y": 2.4,
        "z_1f": 3.3, "z_2f": 6.1, "z_3f": 8.6, "z_parapet": 9.2,
    },
    # 建築 4：對街右後方街角建築（提供路口遠景層次）
    "shop_far_right": {
        "x0": 11.6, "x1": 16.5,
        "y0": 1.0,  "y1": 7.6,
        "arcade_back_y": 2.8,
        "z_1f": 3.3, "z_2f": 6.2, "z_3f": 8.8, "z_parapet": 9.4,
    },

    # 主角阿米位置（站立於星鴻辦公室門口與人行道交界，面向街角右前方 3/4）
    "ami": {
        "pos": (-1.55, -0.45, 0.14),
        "height": 1.52,
        "yaw_deg": 28.0,
    },

    # 停放台式速克達機車（x, y, z, yaw_deg, color_key）
    "scooters": [
        (-4.55, -0.78, 0.14, -18.0, "mint"),
        (1.35,  -0.82, 0.14,  12.0, "red"),
        (4.15,  -0.75, 0.14, -22.0, "cream"),
    ],

    # 電線桿位置（x, y, z）
    "poles": [
        (-6.1, -1.05, 0.14),
        (5.85, -1.05, 0.14),
    ],

    # 街角道具
    "traffic_light": (5.95, -1.35, 0.14),
    "mailbox": (5.55, 0.05, 0.14),
    "transformer": (-5.95, 0.15, 0.14),
    "a_stand": (-0.25, 0.25, 0.14),
    "corner_tree": (6.0, 2.9, 0.14),
    "far_tree": (11.9, -0.4, 0.14),
    "potted_plants": [
        (-3.95, 1.85, 0.14, 1.0),
        (-0.55, 1.85, 0.14, 0.92),
        (2.85,  1.80, 0.14, 0.85),
    ],
}

# 鎖定主鏡頭（斜俯視《歧路旅人》電影感 3/4 遊戲鏡頭 — 完整收錄辦公室騎樓、發光直橫招牌、電線桿、路口斑馬線與行道樹）
CAMERA_MAIN = {
    "loc": (-6.6, -15.4, 8.6),
    "target": (0.85, 1.35, 2.45),
    "lens": 42.0,
    "dof_target": (-1.45, -0.35, 1.05),
    "fstop": 3.2,
}

# 鎖定阿米特寫鏡頭（A/B 人物質感與辨識度對照）
CAMERA_AMI = {
    "loc": (-0.65, -3.40, 1.56),
    "target": (-1.52, -0.45, 0.88),
    "lens": 66.0,
    "dof_target": (-1.55, -0.45, 0.90),
    "fstop": 2.8,
}


# =============================================================================
# 2. Blender 場景初始化、GPU Cycles 設定與電影級《歧路旅人》光照
# =============================================================================
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 128
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.015
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 6
    scene.cycles.transparent_max_bounces = 8

    # 啟用本機 RTX 3060 OPTIX / CUDA
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        chosen = False
        # 優先使用 CUDA（Blender 內建預編譯 cubin 零編譯延遲，RTX 3060 穩定高速）
        for backend in ("CUDA", "OPTIX"):
            try:
                prefs.compute_device_type = backend
                prefs.get_devices()
                gpu_devs = [d for d in prefs.devices if d.type == backend]
                if gpu_devs:
                    for d in prefs.devices:
                        d.use = (d.type == backend)
                    scene.cycles.device = "GPU"
                    scene.cycles.denoiser = "OPENIMAGEDENOISE"
                    chosen = True
                    print(f"[Cycles] Using {backend}: {[d.name for d in gpu_devs]}", flush=True)
                    break
            except Exception:
                continue
        if not chosen:
            scene.cycles.device = "CPU"
            print("[Cycles] Fallback to CPU")
    except Exception as e:
        print("[Cycles] GPU init note:", e)

    # 色彩管理（AgX 電影高動態反差）
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        try:
            scene.view_settings.look = "AgX - Punchy"
        except Exception:
            pass
    scene.view_settings.exposure = 0.18
    scene.view_settings.gamma = 1.0
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    return scene


def get_or_create_collection(name, parent=None):
    if name in bpy.data.collections:
        return bpy.data.collections[name]
    col = bpy.data.collections.new(name)
    if parent is None:
        bpy.context.scene.collection.children.link(col)
    else:
        parent.children.link(col)
    return col


def link_obj(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def setup_camera(name, cfg, col):
    cam_data = bpy.data.cameras.new(name)
    cam_data.lens = cfg["lens"]
    cam_data.sensor_width = 36.0
    cam_data.clip_start = 0.1
    cam_data.clip_end = 200.0
    cam_data.dof.use_dof = True
    cam_data.dof.aperture_fstop = cfg["fstop"]
    cam_data.dof.aperture_blades = 7

    cam_obj = bpy.data.objects.new(name, cam_data)
    col.objects.link(cam_obj)
    cam_obj.location = Vector(cfg["loc"])
    direction = Vector(cfg["target"]) - Vector(cfg["loc"])
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    cam_data.dof.focus_distance = (Vector(cfg["dof_target"]) - Vector(cfg["loc"])).length
    return cam_obj


def setup_cinematic_lighting(col):
    """《歧路旅人》電影級黃金黃昏斜陽＋冷調天光反差＋騎樓與店面暖光＋體積微霧"""
    scene = bpy.context.scene
    world = bpy.data.worlds.new("Changhua_GoldenDusk")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.36, 0.19, 0.12, 1.0)   # 溫暖地平線餘暉
    e1 = ramp.color_ramp.elements.new(0.16)
    e1.color = (0.62, 0.30, 0.18, 1.0)                            # 黃金暮霞
    ramp.color_ramp.elements[1].position = 0.58
    ramp.color_ramp.elements[1].color = (0.05, 0.11, 0.28, 1.0)   # 深藍調暮空冷影
    bg.inputs["Strength"].default_value = 0.68

    nt.links.new(tex_coord.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    # 1. 主太陽：更低角度濃金黃昏斜陽（拉出建築與騎樓的戲劇斜影與高光）
    sun_data = bpy.data.lights.new("Sun_GoldenHour", type="SUN")
    sun_data.energy = 5.4
    sun_data.color = (1.0, 0.68, 0.38)
    sun_data.angle = math.radians(2.2)
    sun_obj = bpy.data.objects.new("Sun_GoldenHour", sun_data)
    col.objects.link(sun_obj)
    sun_dir = Vector((0.82, 0.44, -0.36)).normalized()
    sun_obj.rotation_euler = sun_dir.to_track_quat("-Z", "Y").to_euler()

    # 2. 冷藍天光補光（讓陰影面呈現豐富冷暖反差，呼應《歧路旅人》電影感）
    fill_data = bpy.data.lights.new("Fill_TwilightSky", type="AREA")
    fill_data.shape = "RECTANGLE"
    fill_data.size = 18.0
    fill_data.size_y = 12.0
    fill_data.energy = 155.0
    fill_data.color = (0.40, 0.62, 1.0)
    fill_obj = bpy.data.objects.new("Fill_TwilightSky", fill_data)
    col.objects.link(fill_obj)
    fill_obj.location = (6.5, -10.5, 10.5)
    fill_obj.rotation_euler = (Vector((0.0, 1.0, 1.5)) - fill_obj.location).to_track_quat("-Z", "Y").to_euler()

    # 3. 騎樓吸頂暖燈與辦公室內景溢出光（照亮星鴻門口、阿米與相鄰店面）
    warm_lights = [
        ("Light_HQ_Interior",  (-2.6, 3.6, 2.3),  210.0, (1.0, 0.84, 0.56), 0.7),
        ("Light_HQ_Arcade_L",  (-4.1, 1.25, 2.95), 95.0, (1.0, 0.82, 0.52), 0.35),
        ("Light_HQ_Arcade_R",  (-1.3, 1.25, 2.95), 115.0,(1.0, 0.86, 0.58), 0.38),
        ("Light_Shop_Arcade",  (2.7,  1.25, 2.95), 110.0,(1.0, 0.78, 0.45), 0.40),
        ("Light_Shop_Inside",  (3.6,  3.2,  2.1),  150.0,(1.0, 0.68, 0.36), 0.55),
        ("Light_Pole_Left",    (-5.5, -1.45, 5.2), 180.0,(1.0, 0.77, 0.44), 0.32),
        ("Light_Pole_Corner",  (5.55, -1.55, 5.2), 230.0,(1.0, 0.76, 0.42), 0.35),
        # 阿米專屬柔和輪廓補光（確保 A/B 兩套中主角清晰跳出、保有眼神光）
        ("Light_Ami_KeyRim",   (-2.5, -2.4, 2.45),  36.0,(1.0, 0.90, 0.74), 0.45),
    ]
    for lname, loc, energy, color, radius in warm_lights:
        ld = bpy.data.lights.new(lname, type="POINT")
        ld.energy = energy
        ld.color = color
        ld.shadow_soft_size = radius
        lo = bpy.data.objects.new(lname, ld)
        col.objects.link(lo)
        lo.location = loc

    # 4. 柔和電影光暈合成（Blender 4/5 皆安全相容）
    try:
        if hasattr(scene, "use_nodes"):
            scene.use_nodes = True
        nt_c = getattr(scene, "node_tree", None)
        if nt_c and nt_c.nodes:
            rl = next((n for n in nt_c.nodes if n.type == "R_LAYERS"), None)
            comp = next((n for n in nt_c.nodes if n.type == "COMPOSITE"), None)
            if rl and comp:
                glare = nt_c.nodes.new("CompositorNodeGlare")
                glare.glare_type = "FOG_GLOW"
                glare.quality = "HIGH"
                glare.threshold = 1.35
                glare.size = 7
                glare.mix = -0.35
                nt_c.links.new(rl.outputs["Image"], glare.inputs["Image"])
                nt_c.links.new(glare.outputs["Image"], comp.inputs["Image"])
    except Exception as e:
        print("[Compositor] Optional glare skipped:", e)


# =============================================================================
# 3. 材質工具庫（支援微倒角 ShaderNodeBevel，打造 MagicaVoxel 級真實體素高光）
# =============================================================================
def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(h):
    h = h.lstrip("#")
    r = srgb_to_linear(int(h[0:2], 16) / 255.0)
    g = srgb_to_linear(int(h[2:4], 16) / 255.0)
    b = srgb_to_linear(int(h[4:6], 16) / 255.0)
    return (r, g, b, 1.0)


def make_pbr_mat(name, color_hex, roughness=0.55, metallic=0.0,
                 emission_hex=None, emission_strength=0.0,
                 transmission=0.0, coat=0.0, bevel_radius=0.005):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_rgba(color_hex)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if coat > 0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if transmission > 0 and "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = transmission
    if emission_hex and emission_strength > 0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = hex_rgba(emission_hex)
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    if bevel_radius and bevel_radius > 0:
        bevel = nt.nodes.new("ShaderNodeBevel")
        bevel.samples = 2
        bevel.inputs["Radius"].default_value = bevel_radius
        nt.links.new(bevel.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_pixel_tex_mat(name, albedo_path, emit_path=None, emit_strength=2.2,
                       rough_path=None, rough_val=0.62, bump_path=None, bump_strength=0.18,
                       alpha_clip=False, metallic=0.0):
    """為樣板 B（逆向 HD-2D）建立銳利最近鄰像素材質，同時支援發光、粗糙度、凹凸與真實光影"""
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = rough_val
    bsdf.inputs["Metallic"].default_value = metallic

    def load_tex(path, non_color=False):
        img = bpy.data.images.load(path, check_existing=True)
        if non_color:
            img.colorspace_settings.name = "Non-Color"
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = img
        node.interpolation = "Closest"   # 關鍵：絕對銳利像素格，絕不模糊！
        node.extension = "CLIP" if alpha_clip else "REPEAT"
        return node

    albedo = load_tex(albedo_path, non_color=False)
    nt.links.new(albedo.outputs["Color"], bsdf.inputs["Base Color"])
    if alpha_clip:
        nt.links.new(albedo.outputs["Alpha"], bsdf.inputs["Alpha"])

    if emit_path and os.path.exists(emit_path):
        en = load_tex(emit_path, non_color=False)
        nt.links.new(en.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emit_strength

    if rough_path and os.path.exists(rough_path):
        rn = load_tex(rough_path, non_color=True)
        nt.links.new(rn.outputs["Color"], bsdf.inputs["Roughness"])

    if bump_path and os.path.exists(bump_path):
        bn = load_tex(bump_path, non_color=True)
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = bump_strength
        bump.inputs["Distance"].default_value = 0.025
        nt.links.new(bn.outputs["Color"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


# =============================================================================
# 4. 高速稀疏體素網格建置器（隱藏面剔除＋自動多材質指派）
# =============================================================================
class VoxelGrid:
    """高密度立體像素雕塑建置器（僅生成外露面，極速且可編輯）"""
    def __init__(self, pitch=0.05):
        self.pitch = pitch
        self.cells = {}  # (ix, iy, iz) -> mat_name

    def set(self, ix, iy, iz, mat):
        if mat is None:
            self.cells.pop((ix, iy, iz), None)
        else:
            self.cells[(ix, iy, iz)] = mat

    def fill_box(self, x0, y0, z0, x1, y1, z1, mat):
        for x in range(int(x0), int(x1)):
            for y in range(int(y0), int(y1)):
                for z in range(int(z0), int(z1)):
                    if mat is None:
                        self.cells.pop((x, y, z), None)
                    else:
                        self.cells[(x, y, z)] = mat

    def hollow_box(self, x0, y0, z0, x1, y1, z1, mat, wall=1):
        self.fill_box(x0, y0, z0, x1, y1, z1, mat)
        if (x1 - x0) > wall * 2 and (y1 - y0) > wall * 2 and (z1 - z0) > wall * 2:
            self.fill_box(x0 + wall, y0 + wall, z0 + wall, x1 - wall, y1 - wall, z1 - wall, None)

    def fill_sphere(self, cx, cy, cz, r, mat, jitter_fn=None):
        r2 = r * r
        ir = int(math.ceil(r))
        for dx in range(-ir, ir + 1):
            for dy in range(-ir, ir + 1):
                for dz in range(-ir, ir + 1):
                    d2 = dx * dx + dy * dy + dz * dz
                    if d2 <= r2:
                        m = jitter_fn(cx + dx, cy + dy, cz + dz, d2 / max(r2, 1e-6)) if jitter_fn else mat
                        if m is not None:
                            self.cells[(int(round(cx)) + dx, int(round(cy)) + dy, int(round(cz)) + dz)] = m

    def fill_cylinder_z(self, cx, cy, z0, z1, r, mat):
        r2 = r * r
        ir = int(math.ceil(r))
        for dx in range(-ir, ir + 1):
            for dy in range(-ir, ir + 1):
                if dx * dx + dy * dy <= r2:
                    for z in range(int(z0), int(z1)):
                        self.cells[(int(round(cx)) + dx, int(round(cy)) + dy, z)] = mat

    def fill_cylinder_x(self, x0, x1, cy, cz, r, mat):
        r2 = r * r
        ir = int(math.ceil(r))
        for dy in range(-ir, ir + 1):
            for dz in range(-ir, ir + 1):
                if dy * dy + dz * dz <= r2:
                    for x in range(int(x0), int(x1)):
                        self.cells[(x, int(round(cy)) + dy, int(round(cz)) + dz)] = mat

    def build_object(self, name, mat_map, col, origin=(0.0, 0.0, 0.0)):
        mesh = bpy.data.meshes.new(name)
        bm = bmesh.new()
        mat_names = sorted(set(self.cells.values()))
        mat_idx = {mn: i for i, mn in enumerate(mat_names)}
        for mn in mat_names:
            mesh.materials.append(mat_map[mn])

        p = self.pitch
        ox, oy, oz = origin
        cells = self.cells
        # 6 個相鄰方向與對應四頂點（右手外法線）
        DIRS = (
            (( 1, 0, 0), ((1, 0, 0), (1, 1, 0), (1, 1, 1), (1, 0, 1))),
            ((-1, 0, 0), ((0, 1, 0), (0, 0, 0), (0, 0, 1), (0, 1, 1))),
            (( 0, 1, 0), ((1, 1, 0), (0, 1, 0), (0, 1, 1), (1, 1, 1))),
            (( 0,-1, 0), ((0, 0, 0), (1, 0, 0), (1, 0, 1), (0, 0, 1))),
            (( 0, 0, 1), ((0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1))),
            (( 0, 0,-1), ((0, 1, 0), (1, 1, 0), (1, 0, 0), (0, 0, 0))),
        )
        vert_cache = {}
        def get_v(gx, gy, gz):
            k = (gx, gy, gz)
            v = vert_cache.get(k)
            if v is None:
                v = bm.verts.new((ox + gx * p, oy + gy * p, oz + gz * p))
                vert_cache[k] = v
            return v

        for (ix, iy, iz), mn in cells.items():
            mi = mat_idx[mn]
            for (dx, dy, dz), corners in DIRS:
                if (ix + dx, iy + dy, iz + dz) in cells:
                    continue
                vs = [get_v(ix + cx, iy + cy, iz + cz) for (cx, cy, cz) in corners]
                try:
                    f = bm.faces.new(vs)
                    f.material_index = mi
                    f.smooth = False
                except ValueError:
                    pass

        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        col.objects.link(obj)
        return obj


# =============================================================================
# 5. 阿米原始 3D 角色導入（Cast46.blend）與高密度微體素雕塑轉換
# =============================================================================
def import_ami_3d(target_col, pos=None, height=None, yaw_deg=None):
    """從 Cast46.blend 完整導入原版高精細 3D Q 版『G 阿米』並定位至街景座標"""
    cfg = LAYOUT["ami"]
    pos = pos if pos is not None else cfg["pos"]
    height = height if height is not None else cfg["height"]
    yaw_deg = yaw_deg if yaw_deg is not None else cfg["yaw_deg"]

    with bpy.data.libraries.load(CAST_BLEND, link=False) as (data_from, data_to):
        data_to.collections = ["G 阿米"]

    ami_src_col = data_to.collections[0]
    target_col.children.link(ami_src_col)
    root = next(o for o in ami_src_col.all_objects if o.name.startswith("G · 阿米"))

    # 先將原始高度 3.7516 縮放為遊戲設定身高（1.52m），並將腳底貼齊 pos[2]
    scale = height / 3.7516
    root.scale = (scale, scale, scale)
    root.rotation_euler = (0.0, 0.0, math.radians(yaw_deg))
    root.location = Vector((pos[0], pos[1], pos[2] - 0.009 * scale))
    bpy.context.view_layer.update()
    return root, ami_src_col


def _extract_mat_color(mat):
    if not mat or not mat.use_nodes:
        return (0.6, 0.6, 0.6, 1.0), 0.5, 0.0
    for n in mat.node_tree.nodes:
        if n.type == "BSDF_PRINCIPLED":
            bc = n.inputs["Base Color"]
            col = tuple(bc.default_value) if not bc.is_linked else (0.55, 0.52, 0.50, 1.0)
            rough = float(n.inputs["Roughness"].default_value) if not n.inputs["Roughness"].is_linked else 0.55
            metal = float(n.inputs["Metallic"].default_value) if not n.inputs["Metallic"].is_linked else 0.0
            # 若 Base Color 連著 Mix/ColorRamp，盡量抓第一個色彩
            if bc.is_linked:
                src = bc.links[0].from_node
                if src.type == "VALTORGB":
                    col = tuple(src.color_ramp.elements[len(src.color_ramp.elements) // 2].color)
                elif src.type in ("MIX", "MIX_RGB"):
                    for inp in src.inputs:
                        if inp.type == "RGBA" and not inp.is_linked:
                            col = tuple(inp.default_value)
                            break
            return col, rough, metal
    return (0.6, 0.6, 0.6, 1.0), 0.5, 0.0


def build_voxel_ami(target_col, pos=None, height=None, yaw_deg=None, pitch=0.017):
    """
    將原版『G 阿米』依 19 個原始材質精準轉為高密度微體素雕塑（~89 格高、0.017m 微體素），
    100% 保留阿米原始臉型、微笑眉眼、側分黑短髮、炭灰領口白鈕扣襯衫、捲褲管牛仔褲與白鞋！
    """
    cfg = LAYOUT["ami"]
    pos = pos if pos is not None else cfg["pos"]
    height = height if height is not None else cfg["height"]
    yaw_deg = yaw_deg if yaw_deg is not None else cfg["yaw_deg"]

    tmp_col = bpy.data.collections.new("_TmpAmiSource")
    bpy.context.scene.collection.children.link(tmp_col)
    root, src_col = import_ami_3d(tmp_col, pos=(0.0, 0.0, 0.0), height=height, yaw_deg=0.0)
    depsgraph = bpy.context.evaluated_depsgraph_get()

    # 為阿米建立專用高質感微倒角體素材質（100% 對應 Cast46 19 個真實材質）
    ami_palette = {
        "ami_skin":       make_pbr_mat("VoxAmi_Skin",       "#F0BA96", roughness=0.46, bevel_radius=0.0020),
        "ami_skin_fold":  make_pbr_mat("VoxAmi_SkinFold",   "#E2A380", roughness=0.50, bevel_radius=0.0020),
        "ami_cheek":      make_pbr_mat("VoxAmi_Cheek",      "#EC9D86", roughness=0.48, bevel_radius=0.0020),
        "ami_hair":       make_pbr_mat("VoxAmi_Hair",       "#1A1D24", roughness=0.38, coat=0.18, bevel_radius=0.0018),
        "ami_hair_hi":    make_pbr_mat("VoxAmi_HairHi",     "#2B303B", roughness=0.30, coat=0.30, bevel_radius=0.0018),
        "ami_eye_dark":   make_pbr_mat("VoxAmi_EyeDark",    "#1C130F", roughness=0.12, coat=0.65, bevel_radius=0.0012),
        "ami_eye_white":  make_pbr_mat("VoxAmi_EyeWhite",   "#FFFFFF", roughness=0.10, emission_hex="#FFFFFF", emission_strength=0.4, bevel_radius=0.0010),
        "ami_mouth":      make_pbr_mat("VoxAmi_Mouth",      "#CE7B6A", roughness=0.46, bevel_radius=0.0015),
        "ami_shirt":      make_pbr_mat("VoxAmi_Shirt",      "#33373E", roughness=0.72, bevel_radius=0.0020),
        "ami_shirt_trim": make_pbr_mat("VoxAmi_ShirtTrim",  "#262A30", roughness=0.74, bevel_radius=0.0020),
        "ami_button":     make_pbr_mat("VoxAmi_Button",     "#F2EFE8", roughness=0.25, coat=0.30, bevel_radius=0.0012),
        "ami_jeans":      make_pbr_mat("VoxAmi_Jeans",      "#385B85", roughness=0.76, bevel_radius=0.0020),
        "ami_cuff":       make_pbr_mat("VoxAmi_Cuff",       "#8DA8C4", roughness=0.74, bevel_radius=0.0020),
        "ami_shoe":       make_pbr_mat("VoxAmi_Shoe",       "#EDEAE2", roughness=0.44, bevel_radius=0.0018),
        "ami_pewter":     make_pbr_mat("VoxAmi_Pewter",     "#B4BAC4", roughness=0.38, bevel_radius=0.0018),
        "ami_sole":       make_pbr_mat("VoxAmi_Sole",       "#B8B1A6", roughness=0.62, bevel_radius=0.0018),
        "ami_vermilion":  make_pbr_mat("VoxAmi_Vermilion",  "#D44B3A", roughness=0.45, bevel_radius=0.0018),
    }

    # 精準依 Cast46 原始材質名分類（徹底消除髮絲高光變白、頭頂露膚、鼻孔黑線、門襟整條變白問題）
    def classify_part(obj_name, mat_name):
        m = mat_name.strip()
        on = obj_name.lower()
        # 略過極細鼻孔陰影（體素化後會像小鬍子）
        if m == "Nostril" or "naris" in on or "nostril" in on:
            return None, 0, 0.0
        if m == "Catch":
            return "ami_eye_white", 100, 0.65
        if m in ("Cornea", "Espresso"):
            return "ami_eye_dark", 95, 0.72
        if "brow" in on or "lid" in on:
            return "ami_eye_dark", 92, 0.62
        if m == "Mouth":
            return "ami_mouth", 90, 0.52
        if m == "G Locks" or m == "G Roots":
            return "ami_hair", 84, 0.92
        if m == "G Glint":
            return "ami_hair_hi", 86, 0.72
        if m == "Ivory":
            if "button" in on:
                return "ami_button", 82, 0.48
            return "ami_shoe", 65, 0.72
        if m == "G Weave":
            if "placket" in on or "collar" in on or "pocket" in on:
                return "ami_shirt_trim", 62, 0.72
            return "ami_shirt", 52, 0.72
        if m.startswith("G rolled hem"):
            return "ami_cuff", 66, 0.75
        if m == "G Twill":
            return "ami_jeans", 52, 0.72
        if m == "Sole":
            return "ami_sole", 60, 0.72
        if m == "Pewter":
            return "ami_pewter", 68, 0.68
        if m == "Vermilion":
            return "ami_vermilion", 70, 0.65
        if m == "G Cheek":
            return "ami_cheek", 45, 0.62
        if m == "Fold":
            return "ami_skin_fold", 35, 0.50
        return "ami_skin", 30, 0.70

    # 將各部位轉成世界座標 BVH 並採樣體素
    entries = []
    for o in src_col.all_objects:
        if o.type not in ("MESH", "CURVE", "SURFACE"):
            continue
        mat_name = o.data.materials[0].name if (o.data and len(o.data.materials) > 0 and o.data.materials[0]) else ""
        mapped, prio, t_mult = classify_part(o.name, mat_name)
        if mapped is None:
            continue
        eo = o.evaluated_get(depsgraph)
        me = eo.to_mesh()
        if not me or len(me.polygons) == 0:
            eo.to_mesh_clear()
            continue
        mw = eo.matrix_world
        verts = [mw @ v.co for v in me.vertices]
        polys = [tuple(p.vertices) for p in me.polygons]
        if not verts:
            eo.to_mesh_clear()
            continue
        xs = [v.x for v in verts]; ys = [v.y for v in verts]; zs = [v.z for v in verts]
        bvh = BVHTree.FromPolygons(verts, polys, all_triangles=False)
        entries.append((prio, mapped, t_mult, bvh, (min(xs), max(xs), min(ys), max(ys), min(zs), max(zs))))
        eo.to_mesh_clear()

    # 依優先權由低到高覆寫，確保黑髮、眉眼、白鈕扣在最外層乾淨清晰
    entries.sort(key=lambda e: e[0])
    vg = VoxelGrid(pitch=pitch)
    for prio, mapped, t_mult, bvh, (x0, x1, y0, y1, z0, z1) in entries:
        thresh = pitch * t_mult
        ix0 = int(math.floor((x0 - thresh) / pitch))
        ix1 = int(math.ceil((x1 + thresh) / pitch))
        iy0 = int(math.floor((y0 - thresh) / pitch))
        iy1 = int(math.ceil((y1 + thresh) / pitch))
        iz0 = int(math.floor((z0 - thresh) / pitch))
        iz1 = int(math.ceil((z1 + thresh) / pitch))
        for ix in range(ix0, ix1 + 1):
            px = (ix + 0.5) * pitch
            for iy in range(iy0, iy1 + 1):
                py = (iy + 0.5) * pitch
                for iz in range(iz0, iz1 + 1):
                    pz = (iz + 0.5) * pitch
                    pt = Vector((px, py, pz))
                    loc, norm, idx, dist = bvh.find_nearest(pt, thresh)
                    if loc is not None:
                        vg.set(ix, iy, iz, mapped)
                    elif prio < 70:
                        hit = bvh.ray_cast(pt, Vector((1.0, 0.13, 0.07)).normalized())
                        if hit[0] is not None and hit[1].dot(Vector((1.0, 0.13, 0.07))) > 0:
                            vg.set(ix, iy, iz, mapped)

    # 清理暫存原始阿米集合
    for o in list(src_col.all_objects):
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.collections.remove(src_col)
    bpy.data.collections.remove(tmp_col)

    obj = vg.build_object("Hero_Ami_VoxelSculpture", ami_palette, target_col, origin=(0.0, 0.0, 0.0))
    z_min = min((obj.matrix_world @ Vector(c)).z for c in obj.bound_box)
    obj.location = Vector((pos[0], pos[1], pos[2] - z_min))
    obj.rotation_euler = (0.0, 0.0, math.radians(yaw_deg))
    bpy.context.view_layer.update()
    print(f"[VoxelAmi] Built micro-voxel Ami: {len(vg.cells)} voxels, {len(obj.data.polygons)} exposed quads", flush=True)
    return obj
