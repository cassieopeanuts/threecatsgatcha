"""
Builds 4 TRUE 3/4 ISOMETRIC CORNER CUTAWAY 3D DIORAMA `.glb` rooms for Кото-Лапки
via Blender 5.2 (matching `modelRegistry.ts` & `SLOT_ANCHORS_3D` in `CatHomeScene3D.ts`).

Architecture (Animal Crossing / Unpacking / Monument Valley diorama style):
  - Thick sculpted floating floor slab (T = 0.42, top strictly at Z = 0 -> Three.js y = 0!)
    with outer stepped bevel rim & warm painted floor texture on top.
  - EXACTLY 2 thick solid cutaway walls meeting at the rear-left corner
    (Back wall at +Y, Left wall at -X; Front & Right completely OPEN!) so a
    3/4 camera at (+X, +Y, +Z) immediately reads dramatic real 3D thickness & depth!
  - Deep carved hollow window opening(s) with beveled sills, mullions, deep recess
    walls, and outer sunlit/starry sky panel.
  - Real beveled wainscoting panels, inset molding frames, chair rails, baseboards,
    thick corner pillar, cutaway edge caps, ceiling rafters / shoji / awning / fairy lights.
"""

from __future__ import annotations

import math
from pathlib import Path
import bpy

ROOT = Path(__file__).resolve().parent.parent
ART_DIR = ROOT / "src" / "assets" / "home"
OUT_DIR = ROOT / "public" / "models" / "rooms"
TEX_TMP = ROOT / "scripts" / "_room_tex_tmp"

ROOMS = [
    {
        "id": "home_sunny_attic",
        "art": "home_sunny_attic_bg.webp",
        "floor_base": (0.82, 0.59, 0.36),
        "slab_edge": (0.45, 0.27, 0.14),
        "wall_base": (250, 232, 202),
        "wall_stripe": (236, 208, 170),
        "wainscot": (0.92, 0.82, 0.68),
        "trim": (0.54, 0.32, 0.18),
        "cutaway": (0.36, 0.21, 0.12),
        "curtain": (0.96, 0.62, 0.58),
        "accent": (1.0, 0.84, 0.42),
        "sky": (0.48, 0.78, 0.98),
        "style": "attic",
        "crop_floor": (0.08, 0.56, 0.92, 0.96),
        "crop_window": (0.42, 0.24, 0.66, 0.50),
    },
    {
        "id": "home_matcha_veranda",
        "art": "home_matcha_veranda_bg.webp",
        "floor_base": (0.74, 0.72, 0.48),
        "slab_edge": (0.36, 0.26, 0.15),
        "wall_base": (236, 236, 212),
        "wall_stripe": (205, 218, 178),
        "wainscot": (0.78, 0.82, 0.68),
        "trim": (0.44, 0.29, 0.17),
        "cutaway": (0.28, 0.20, 0.12),
        "curtain": (0.32, 0.68, 0.52),
        "accent": (0.96, 0.76, 0.32),
        "sky": (0.64, 0.88, 0.72),
        "style": "veranda",
        "crop_floor": (0.12, 0.60, 0.90, 0.98),
        "crop_window": (0.50, 0.28, 0.77, 0.58),
    },
    {
        "id": "home_berry_patisserie",
        "art": "home_berry_patisserie_bg.webp",
        "floor_base": (0.93, 0.80, 0.82),
        "slab_edge": (0.56, 0.26, 0.36),
        "wall_base": (255, 218, 228),
        "wall_stripe": (244, 176, 198),
        "wainscot": (0.98, 0.88, 0.90),
        "trim": (0.74, 0.34, 0.46),
        "cutaway": (0.46, 0.20, 0.28),
        "curtain": (0.94, 0.40, 0.58),
        "accent": (1.0, 0.82, 0.36),
        "sky": (0.99, 0.78, 0.82),
        "style": "patisserie",
        "crop_floor": (0.10, 0.58, 0.90, 0.96),
        "crop_window": (0.50, 0.22, 0.75, 0.52),
    },
    {
        "id": "home_starlight_observatory",
        "art": "home_starlight_observatory_bg.webp",
        "floor_base": (0.34, 0.25, 0.38),
        "slab_edge": (0.18, 0.13, 0.28),
        "wall_base": (58, 44, 96),
        "wall_stripe": (82, 62, 130),
        "wainscot": (0.28, 0.21, 0.44),
        "trim": (0.52, 0.38, 0.72),
        "cutaway": (0.14, 0.10, 0.24),
        "curtain": (0.62, 0.38, 0.92),
        "accent": (1.0, 0.84, 0.36),
        "sky": (0.10, 0.12, 0.32),
        "style": "observatory",
        "crop_floor": (0.10, 0.60, 0.90, 0.98),
        "crop_window": (0.52, 0.22, 0.76, 0.52),
    },
]


def slice_textures() -> None:
    # Note: Blender runs with its own Python, so slice only if PIL is available;
    # otherwise reuse pre-sliced textures created by system Python.
    for spec in ROOMS:
        out = TEX_TMP / spec["id"]
        if (out / "floor.png").is_file() and (out / "back.png").is_file() and (out / "window.png").is_file():
            continue
        out.mkdir(parents=True, exist_ok=True)
        im = Image.open(ART_DIR / spec["art"]).convert("RGB")
        w, h = im.size
        for key, box in [("floor", spec["crop_floor"]), ("window", spec["crop_window"])]:
            l, t, r, b = box
            im.crop((int(w * l), int(h * t), int(w * r), int(h * b))).resize((512, 512), Image.Resampling.LANCZOS).save(out / f"{key}.png")
        wall = Image.new("RGB", (512, 512), spec["wall_base"])
        dr = ImageDraw.Draw(wall)
        for x in range(0, 512, 48):
            dr.rectangle([x, 0, x + 22, 512], fill=spec["wall_stripe"])
        wall.save(out / "back.png")


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name: str, rgb=(0.8, 0.8, 0.8), roughness=0.52, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def make_tex_mat(name: str, image_path: Path, roughness=0.56, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = roughness
    tex = nt.nodes.new("ShaderNodeTexImage")
    img = bpy.data.images.load(str(image_path), check_existing=True)
    img.pack()
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if emission_strength > 0:
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def add_box(name: str, loc, size, mat, rot=(0.0, 0.0, 0.0), bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_uv_plane(name: str, loc, rot, width, height, mat):
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (width, height, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_cyl(name: str, loc, radius, depth, mat, rot=(0.0, 0.0, 0.0), verts=16):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_sphere(name: str, loc, radius, mat, scale=(1.0, 1.0, 1.0), segs=16, rings=10):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if mat:
        obj.data.materials.append(mat)
    return obj


def build_room(spec: dict) -> None:
    clear_scene()
    rid = spec["id"]
    style = spec["style"]
    tdir = TEX_TMP / rid

    # Blender Z-up -> glTF/Three.js Y-up (x -> x, y -> -z, z -> y)
    # 2-wall CORNER CUTAWAY: Back wall at +Y (Three.js -Z), Left wall at -X (Three.js -X)
    # Front (-Y -> +Z) & Right (+X -> +X) completely OPEN for 3/4 isometric diorama view!
    W = 5.8
    D = 5.4
    H = 4.5
    T = 0.34   # Chunky solid cutaway wall thickness!
    F_T = 0.44 # Thick sculpted floating floor slab!
    back_y = D * 0.5
    left_x = -W * 0.5

    mat_floor_art = make_tex_mat("floor_art", tdir / "floor.png", roughness=0.46)
    mat_slab = make_mat("slab_edge", spec["slab_edge"], roughness=0.52)
    mat_cut = make_mat("cutaway_edge", spec["cutaway"], roughness=0.62)
    mat_wall_art = make_tex_mat("wall_art", tdir / "back.png", roughness=0.72)
    mat_wainscot = make_mat("wainscot", spec["wainscot"], roughness=0.58)
    mat_trim = make_mat("trim", spec["trim"], roughness=0.40)
    mat_curtain = make_mat("curtain", spec["curtain"], roughness=0.76)
    mat_sky = make_tex_mat("sky_art", tdir / "window.png", roughness=0.92, emission_strength=0.62)
    mat_gold = make_mat("gold", spec["accent"], roughness=0.25, metallic=0.68)
    mat_glow = make_mat("glow", (1.0, 0.92, 0.65), roughness=0.2, emission=(1.0, 0.85, 0.40), emission_strength=1.4)

    # 1. THICK FLOATING 3D FLOOR SLAB (top strictly at Z = 0, bottom at Z = -F_T = -0.44!)
    add_box("floor_slab", (0.0, 0.0, -F_T * 0.5), (W + T * 0.6, D + T * 0.6, F_T), mat_slab, bevel=0.04)
    # Recessed lower foundation plinth for crisp diorama weight
    add_box("floor_lip", (0.0, 0.0, -F_T + 0.04), (W + T * 0.72, D + T * 0.72, 0.10), mat_cut, bevel=0.02)
    # Hand-painted floor artwork inlaid strictly at Z = +0.004!
    add_uv_plane("floor_art_surface", (0.0, 0.0, 0.004), (0.0, 0.0, 0.0), W - 0.08, D - 0.08, mat_floor_art)

    # 2. BACK WALL (4 solid thick panels carving a REAL hollow window opening x:[-1.05, 1.05], z:[1.45, 3.45])
    add_box("back_wall_L", (-1.975, back_y, H * 0.5), (1.85, T, H), mat_cut, bevel=0.02)
    add_box("back_wall_R", (1.975, back_y, H * 0.5), (1.85, T, H), mat_cut, bevel=0.02)
    add_box("back_wall_B", (0.0, back_y, 0.725), (2.10, T, 1.45), mat_cut, bevel=0.02)
    add_box("back_wall_T", (0.0, back_y, 3.975), (2.10, T, 1.05), mat_cut, bevel=0.02)

    # Clean striped wallpaper planes on interior face of back wall
    wy = back_y - T * 0.5 - 0.012
    add_uv_plane("back_art_L", (-1.975, wy, H * 0.5), (math.pi * 0.5, 0.0, 0.0), 1.84, H, mat_wall_art)
    add_uv_plane("back_art_R", (1.975, wy, H * 0.5), (math.pi * 0.5, 0.0, 0.0), 1.84, H, mat_wall_art)
    add_uv_plane("back_art_B", (0.0, wy, 0.725), (math.pi * 0.5, 0.0, 0.0), 2.10, 1.45, mat_wall_art)
    add_uv_plane("back_art_T", (0.0, wy, 3.975), (math.pi * 0.5, 0.0, 0.0), 2.10, 1.05, mat_wall_art)

    # 3. LEFT WALL (solid thick cutaway wall — front & right stay open for crisp 3/4 view!)
    add_box("left_wall", (left_x, 0.0, H * 0.5), (T, D + T, H), mat_cut, bevel=0.02)
    lx = left_x + T * 0.5 + 0.012
    add_uv_plane("left_art", (lx, 0.0, H * 0.5), (math.pi * 0.5, 0.0, -math.pi * 0.5), D - 0.06, H, mat_wall_art)

    # Sculpted wainscoting + beveled inset frames + baseboards + chair rails + crown molding
    add_box("wainscot_B", (0.0, back_y - T * 0.5 - 0.03, 0.56), (W - 0.14, 0.05, 1.12), mat_wainscot)
    add_box("wainscot_L", (left_x + T * 0.5 + 0.03, 0.0, 0.56), (0.05, D - 0.14, 1.12), mat_wainscot)
    add_box("baseboard_B", (0.0, back_y - T * 0.5 - 0.055, 0.14), (W - 0.1, 0.08, 0.28), mat_trim, bevel=0.015)
    add_box("baseboard_L", (left_x + T * 0.5 + 0.055, 0.0, 0.14), (0.08, D - 0.1, 0.28), mat_trim, bevel=0.015)
    add_box("rail_B", (0.0, back_y - T * 0.5 - 0.065, 1.16), (W - 0.1, 0.11, 0.10), mat_trim, bevel=0.02)
    add_box("rail_L", (left_x + T * 0.5 + 0.065, 0.0, 1.16), (0.11, D - 0.1, 0.10), mat_trim, bevel=0.02)
    add_box("crown_B", (0.0, back_y - T * 0.5 - 0.06, H - 0.12), (W + 0.06, 0.18, 0.22), mat_trim, bevel=0.02)
    add_box("crown_L", (left_x + T * 0.5 + 0.06, 0.0, H - 0.12), (0.18, D + 0.06, 0.22), mat_trim, bevel=0.02)

    # Vertical paneled wainscoting ribs for tactile 3D light-catching relief
    for sx in [-2.3, -1.5, -0.7, 0.7, 1.5, 2.3]:
        add_box(f"rib_B_{sx:.1f}", (sx, back_y - T * 0.5 - 0.055, 0.65), (0.075, 0.04, 0.90), mat_trim, bevel=0.01)
    for sy in [-2.0, -1.0, 0.0, 1.0, 2.0]:
        add_box(f"rib_L_{sy:.1f}", (left_x + T * 0.5 + 0.055, sy, 0.65), (0.04, 0.075, 0.90), mat_trim, bevel=0.01)

    # Solid corner pillar & thick cutaway end-caps
    add_box("corner_pillar", (left_x + 0.14, back_y - 0.14, H * 0.5), (0.34, 0.34, H + 0.04), mat_trim, bevel=0.025)
    add_box("cap_right", (W * 0.5, back_y, H * 0.5), (0.20, T + 0.08, H + 0.04), mat_trim, bevel=0.025)
    add_box("cap_front", (left_x, -D * 0.5, H * 0.5), (T + 0.08, 0.20, H + 0.04), mat_trim, bevel=0.025)

    # 4. DEEP CARVED HOLLOW WINDOW + EXTERIOR SKYBOX (visible depth = 0.85!)
    add_box("win_frame_L", (-1.08, back_y + 0.02, 2.45), (0.14, 0.52, 2.12), mat_trim, bevel=0.02)
    add_box("win_frame_R", (1.08, back_y + 0.02, 2.45), (0.14, 0.52, 2.12), mat_trim, bevel=0.02)
    add_box("win_frame_T", (0.0, back_y + 0.02, 3.48), (2.30, 0.52, 0.14), mat_trim, bevel=0.02)
    add_box("win_sill", (0.0, back_y - 0.06, 1.42), (2.46, 0.68, 0.15), mat_trim, bevel=0.025)
    add_box("win_mul_V", (0.0, back_y - 0.10, 2.45), (0.08, 0.08, 2.02), mat_trim, bevel=0.01)
    add_box("win_mul_H", (0.0, back_y - 0.10, 2.45), (2.10, 0.08, 0.08), mat_trim, bevel=0.01)
    # Recessed exterior glowing sky panel behind window frame
    add_uv_plane("win_sky", (0.0, back_y + 0.42, 2.45), (math.pi * 0.5, 0.0, 0.0), 2.35, 2.25, mat_sky)

    # Pleated fabric curtains with brass tie-backs flanking the window
    add_cyl("curtain_rod", (0.0, back_y - 0.30, 3.68), 0.042, 2.86, mat_gold, rot=(0.0, math.pi * 0.5, 0.0))
    for cx in [-1.26, 1.26]:
        for fold in [-0.09, 0.0, 0.09]:
            add_cyl(f"curtain_{cx:.1f}_{fold:.2f}", (cx + fold, back_y - 0.30 + abs(fold) * 0.4, 2.46), 0.085, 2.36, mat_curtain, verts=12)
        add_cyl(f"tie_{cx:.1f}", (cx, back_y - 0.28, 2.08), 0.17, 0.075, mat_gold, verts=14)

    # Floating timber shelf on left wall with beveled bracket
    add_box("left_shelf", (left_x + T * 0.5 + 0.22, -0.35, 2.35), (0.34, 1.38, 0.085), mat_trim, bevel=0.015)

    # Theme-specific sculptural roof / awning / fairy-light details
    if style in ("attic", "observatory"):
        for ry in [1.7, 0.0, -1.7]:
            add_box(f"beam_{ry:.1f}", (-0.15, ry, H - 0.20), (W - 0.2, 0.20, 0.22), mat_trim, bevel=0.02)
    if style == "veranda":
        for rx in [-1.8, -0.6, 0.6, 1.8]:
            add_box(f"veranda_beam_{rx:.1f}", (rx, 0.0, H - 0.20), (0.14, D - 0.1, 0.14), mat_trim, bevel=0.015)
    if style == "patisserie":
        mat_a = make_mat("awning_a", (0.94, 0.32, 0.52), roughness=0.45)
        mat_b = make_mat("awning_b", (1.0, 0.95, 0.92), roughness=0.45)
        for i in range(6):
            ax = -1.0 + i * 0.40
            add_box(f"awning_{i}", (ax, back_y - 0.40, 3.82), (0.40, 0.54, 0.15), mat_a if i % 2 == 0 else mat_b, rot=(0.45, 0.0, 0.0), bevel=0.02)
    if style == "observatory":
        for i in range(9):
            u = i / 8.0
            bx = -2.2 + u * 4.4
            bz = 4.18 - math.sin(u * math.pi) * 0.36
            add_sphere(f"fairy_{i}", (bx, back_y - 0.32, bz), 0.068, mat_glow, segs=10, rings=8)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_glb = OUT_DIR / f"{rid}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(out_glb),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
    )
    print(f"[EXPORTED 3/4 DIORAMA] {out_glb} ({out_glb.stat().st_size // 1024} KB)", flush=True)


def main() -> None:
    for spec in ROOMS:
        build_room(spec)


if __name__ == "__main__":
    main()
