"""
Headless Blender 4.5 EEVEE_NEXT Cel/Toon + Freestyle ink-outline renderer for
Кото-Лапки (Three Cats Gacha) M1 remaining assets:
  - 3 Room Backdrops  (home_matcha_veranda, home_berry_patisserie, home_starlight_observatory)
  - 14 Furnishings    (5 furniture, 4 scratchers, 5 toys)
  - 4 Cat Outfit Overlays (bamboo haori, lychee blossom capelet, aurora crown+cloak, amethyst diadem+cape)

Run via:
  blender.exe -b --python scripts/blender_render_assets.py -- --raw-dir <RAW_DIR> [--group backdrops|items|overlays|all] [--only <id>...]
"""

from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path
from typing import Iterable, List, Optional, Tuple

import bmesh
import bpy
from mathutils import Euler, Vector

DEFAULT_RAW_DIR = Path(
    r"C:\Users\cass\.gemini\antigravity\scratch\teamwork_tmp"
    r"\b4a4bb51-7bc8-41b0-bbea-af8dc3738fed\raw_assets"
)

INK_COLOR_LINEAR = (0.042, 0.018, 0.009)  # #3a251a warm dark brown ink


def srgb_to_linear(hex_or_rgb: Tuple[float, float, float]) -> Tuple[float, float, float]:
    out = []
    for c in hex_or_rgb:
        if c <= 0.04045:
            out.append(c / 12.92)
        else:
            out.append(((c + 0.055) / 1.055) ** 2.4)
    return (out[0], out[1], out[2])


def hex_rgb(h: str) -> Tuple[float, float, float]:
    h = h.lstrip("#")
    r = int(h[0:2], 16) / 255.0
    g = int(h[2:4], 16) / 255.0
    b = int(h[4:6], 16) / 255.0
    return srgb_to_linear((r, g, b))


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def setup_render(
    width: int,
    height: int,
    transparent: bool,
    line_thickness: float = 2.4,
    samples: int = 16,
) -> None:
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.eevee.taa_render_samples = samples
    scene.eevee.use_gtao = True
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = transparent
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA" if transparent else "RGB"

    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.0

    # World ambient (subtle fill so directional shadows & AO read crisply)
    world = bpy.data.worlds.new("StorybookWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (*hex_rgb("#f7efe8"), 1.0)
        bg.inputs["Strength"].default_value = 0.16

    # Freestyle ink outlines
    scene.render.use_freestyle = True
    vl = scene.view_layers[0]
    fs = vl.freestyle_settings
    fs.mode = "EDITOR"
    fs.crease_angle = math.radians(138.0)

    ls = bpy.data.linestyles.new("StorybookInk")
    ls.color = INK_COLOR_LINEAR
    ls.thickness = line_thickness
    ls.caps = "ROUND"
    ls.use_chaining = True
    ls.chaining = "PLAIN"

    if len(fs.linesets) == 0:
        lset = fs.linesets.new("InkLines")
    else:
        lset = fs.linesets[0]
    lset.linestyle = ls
    lset.select_silhouette = True
    lset.select_border = False
    lset.select_crease = True
    lset.select_contour = True
    lset.select_external_contour = True
    lset.select_material_boundary = False
    lset.select_edge_mark = False


def make_cel_material(
    name: str,
    hex_color: str,
    shadow_tint: Optional[str] = None,
    highlight_boost: float = 1.14,
    noise_scale: float = 14.0,
    noise_strength: float = 0.10,
    emission_strength: float = 0.0,
    wood_streak: bool = False,
    checker_hex: Optional[str] = None,
    checker_scale: float = 6.0,
    stripe_hex: Optional[str] = None,
    stripe_scale: float = 12.0,
    ao_dist: float = 0.85,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (700, 0)

    if emission_strength > 0.0:
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Color"].default_value = (*hex_rgb(hex_color), 1.0)
        em.inputs["Strength"].default_value = emission_strength
        nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
        return mat

    base = hex_rgb(hex_color)
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    tex_coord.location = (-950, 120)

    if checker_hex is not None:
        chk = nt.nodes.new("ShaderNodeTexChecker")
        chk.location = (-650, 220)
        chk.inputs["Scale"].default_value = checker_scale
        chk.inputs["Color1"].default_value = (*base, 1.0)
        chk.inputs["Color2"].default_value = (*hex_rgb(checker_hex), 1.0)
        nt.links.new(tex_coord.outputs["Object"], chk.inputs["Vector"])
        albedo_socket = chk.outputs["Color"]
    elif stripe_hex is not None:
        wave = nt.nodes.new("ShaderNodeTexWave")
        wave.location = (-680, 220)
        wave.wave_type = "BANDS"
        wave.bands_direction = "X"
        wave.inputs["Scale"].default_value = stripe_scale
        wave.inputs["Distortion"].default_value = 0.25
        nt.links.new(tex_coord.outputs["Object"], wave.inputs["Vector"])
        cr_st = nt.nodes.new("ShaderNodeValToRGB")
        cr_st.location = (-450, 220)
        cr_st.color_ramp.interpolation = "CONSTANT"
        cr_st.color_ramp.elements[0].position = 0.0
        cr_st.color_ramp.elements[0].color = (*base, 1.0)
        cr_st.color_ramp.elements[1].position = 0.5
        cr_st.color_ramp.elements[1].color = (*hex_rgb(stripe_hex), 1.0)
        nt.links.new(wave.outputs["Fac"], cr_st.inputs["Fac"])
        albedo_socket = cr_st.outputs["Color"]
    else:
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.location = (-680, 220)
        noise.inputs["Scale"].default_value = noise_scale
        noise.inputs["Detail"].default_value = 6.0
        noise.inputs["Roughness"].default_value = 0.65
        if wood_streak:
            mapping = nt.nodes.new("ShaderNodeMapping")
            mapping.location = (-820, 220)
            mapping.inputs["Scale"].default_value = (1.0, 10.0, 1.0)
            nt.links.new(tex_coord.outputs["Object"], mapping.inputs["Vector"])
            nt.links.new(mapping.outputs["Vector"], noise.inputs["Vector"])
        else:
            nt.links.new(tex_coord.outputs["Object"], noise.inputs["Vector"])

        mix_subtle = nt.nodes.new("ShaderNodeMix")
        mix_subtle.data_type = "RGBA"
        mix_subtle.location = (-360, 220)
        mix_subtle.inputs["A"].default_value = (*base, 1.0)
        dark_b = tuple(max(0.0, c * 0.72) for c in base)
        mix_subtle.inputs["B"].default_value = (*dark_b, 1.0)

        # Remap noise 0.3..0.7 -> 0..noise_strength*3 for subtle painterly brush texture
        map_r = nt.nodes.new("ShaderNodeMapRange")
        map_r.location = (-510, 180)
        map_r.inputs["From Min"].default_value = 0.32
        map_r.inputs["From Max"].default_value = 0.68
        map_r.inputs["To Min"].default_value = 0.0
        map_r.inputs["To Max"].default_value = min(0.85, noise_strength * 3.2)
        nt.links.new(noise.outputs["Fac"], map_r.inputs["Value"])
        nt.links.new(map_r.outputs["Result"], mix_subtle.inputs["Factor"])
        albedo_socket = mix_subtle.outputs["Result"]

    # Diffuse BSDF -> ShaderToRGB + Ambient Occlusion -> 3-band Storybook Cel Ramp
    diff = nt.nodes.new("ShaderNodeBsdfDiffuse")
    diff.location = (-520, -60)
    diff.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    diff.inputs["Roughness"].default_value = 0.75

    s2r = nt.nodes.new("ShaderNodeShaderToRGB")
    s2r.location = (-340, -60)
    nt.links.new(diff.outputs["BSDF"], s2r.inputs["Shader"])

    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.location = (-340, -220)
    ao.samples = 16
    ao.inputs["Distance"].default_value = ao_dist

    ao_mult = nt.nodes.new("ShaderNodeMix")
    ao_mult.data_type = "RGBA"
    ao_mult.blend_type = "MULTIPLY"
    ao_mult.location = (-160, -110)
    ao_mult.inputs["Factor"].default_value = 0.68
    nt.links.new(s2r.outputs["Color"], ao_mult.inputs["A"])
    nt.links.new(ao.outputs["Color"], ao_mult.inputs["B"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.location = (30, -90)
    ramp.color_ramp.interpolation = "EASE"
    elems = ramp.color_ramp.elements
    sh_col = hex_rgb(shadow_tint) if shadow_tint else (0.58, 0.50, 0.60)
    elems[0].position = 0.18
    elems[0].color = (*sh_col, 1.0)
    elems[1].position = 0.42
    elems[1].color = (0.94, 0.91, 0.90, 1.0)
    e2 = elems.new(0.72)
    e2.color = (1.0, 0.99, 0.97, 1.0)
    e3 = elems.new(0.86)
    e3.color = (highlight_boost, highlight_boost, highlight_boost, 1.0)
    nt.links.new(ao_mult.outputs["Result"], ramp.inputs["Fac"])

    mult = nt.nodes.new("ShaderNodeMix")
    mult.data_type = "RGBA"
    mult.blend_type = "MULTIPLY"
    mult.location = (300, 80)
    mult.inputs["Factor"].default_value = 1.0
    nt.links.new(albedo_socket, mult.inputs["A"])
    nt.links.new(ramp.outputs["Color"], mult.inputs["B"])

    final_em = nt.nodes.new("ShaderNodeEmission")
    final_em.location = (500, 80)
    final_em.inputs["Strength"].default_value = 1.0
    nt.links.new(mult.outputs["Result"], final_em.inputs["Color"])
    nt.links.new(final_em.outputs["Emission"], out.inputs["Surface"])
    return mat


def add_sun(
    name: str,
    rot_deg: Tuple[float, float, float],
    energy: float = 2.6,
    color_hex: str = "#fff7eb",
) -> bpy.types.Object:
    ldata = bpy.data.lights.new(name=name, type="SUN")
    ldata.energy = energy
    ldata.color = hex_rgb(color_hex)
    ldata.angle = math.radians(14.0)
    obj = bpy.data.objects.new(name, ldata)
    bpy.context.collection.objects.link(obj)
    obj.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
    return obj


def add_area(
    name: str,
    loc: Tuple[float, float, float],
    rot_deg: Tuple[float, float, float],
    energy: float = 40.0,
    size: float = 4.0,
    color_hex: str = "#f5eaff",
) -> bpy.types.Object:
    ldata = bpy.data.lights.new(name=name, type="AREA")
    ldata.energy = energy
    ldata.size = size
    ldata.color = hex_rgb(color_hex)
    obj = bpy.data.objects.new(name, ldata)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
    return obj


def add_point(
    name: str,
    loc: Tuple[float, float, float],
    energy: float = 35.0,
    color_hex: str = "#ffe099",
) -> bpy.types.Object:
    ldata = bpy.data.lights.new(name=name, type="POINT")
    ldata.energy = energy
    ldata.color = hex_rgb(color_hex)
    obj = bpy.data.objects.new(name, ldata)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    return obj


def smooth_shade(obj: bpy.types.Object) -> None:
    if obj.type != "MESH":
        return
    for poly in obj.data.polygons:
        poly.use_smooth = True


def add_bevel(obj: bpy.types.Object, width: float = 0.02, segments: int = 3) -> None:
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(30.0)


def add_subsurf(obj: bpy.types.Object, levels: int = 2) -> None:
    mod = obj.modifiers.new("Subsurf", "SUBSURF")
    mod.levels = levels
    mod.render_levels = levels


def make_box(
    name: str,
    loc: Tuple[float, float, float],
    size: Tuple[float, float, float],
    mat: bpy.types.Material,
    bevel: float = 0.02,
    rot_deg: Tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    obj.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0.0:
        add_bevel(obj, bevel, 2)
    smooth_shade(obj)
    obj.data.materials.append(mat)
    return obj


def make_cyl(
    name: str,
    loc: Tuple[float, float, float],
    radius: float,
    depth: float,
    mat: bpy.types.Material,
    verts: int = 32,
    rot_deg: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    bevel: float = 0.015,
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
    if bevel > 0.0:
        add_bevel(obj, bevel, 2)
    smooth_shade(obj)
    obj.data.materials.append(mat)
    return obj


def make_sphere(
    name: str,
    loc: Tuple[float, float, float],
    radius: float,
    scale: Tuple[float, float, float],
    mat: bpy.types.Material,
    rot_deg: Tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=18, radius=radius, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
    smooth_shade(obj)
    obj.data.materials.append(mat)
    return obj


def make_torus(
    name: str,
    loc: Tuple[float, float, float],
    major_r: float,
    minor_r: float,
    mat: bpy.types.Material,
    rot_deg: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    scale: Tuple[float, float, float] = (1.0, 1.0, 1.0),
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_torus_add(
        major_segments=36,
        minor_segments=16,
        major_radius=major_r,
        minor_radius=minor_r,
        location=loc,
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
    smooth_shade(obj)
    obj.data.materials.append(mat)
    return obj


def make_cone(
    name: str,
    loc: Tuple[float, float, float],
    r1: float,
    r2: float,
    depth: float,
    mat: bpy.types.Material,
    verts: int = 32,
    rot_deg: Tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cone_add(
        vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
    smooth_shade(obj)
    obj.data.materials.append(mat)
    return obj


def point_camera_at(cam_obj: bpy.types.Object, target: Tuple[float, float, float]) -> None:
    direction = Vector(target) - cam_obj.location
    rot_quat = direction.to_track_quat("-Z", "Y")
    cam_obj.rotation_euler = rot_quat.to_euler()


def setup_hero_camera_and_lights(
    dist: float = 3.2,
    azim_deg: float = -22.0,
    elev_deg: float = 20.0,
    target: Tuple[float, float, float] = (0.0, 0.0, 0.45),
    lens: float = 50.0,
    ortho: bool = False,
    ortho_scale: float = 2.0,
) -> bpy.types.Object:
    cam_data = bpy.data.cameras.new("HeroCam")
    if ortho:
        cam_data.type = "ORTHO"
        cam_data.ortho_scale = ortho_scale
    else:
        cam_data.lens = lens
    cam_obj = bpy.data.objects.new("HeroCam", cam_data)
    bpy.context.collection.objects.link(cam_obj)

    az = math.radians(azim_deg)
    el = math.radians(elev_deg)
    cam_obj.location = (
        target[0] + dist * math.cos(el) * math.sin(az),
        target[1] - dist * math.cos(el) * math.cos(az),
        target[2] + dist * math.sin(el),
    )
    point_camera_at(cam_obj, target)
    bpy.context.scene.camera = cam_obj

    add_sun("KeySun", (42.0, -18.0, 28.0), energy=2.5, color_hex="#fff6ea")
    add_area("FillArea", (3.5, -2.5, 2.5), (58.0, 0.0, 52.0), energy=45.0, size=4.0, color_hex="#f3e8ff")
    add_area("RimArea", (-2.2, 3.0, 2.8), (118.0, 0.0, -142.0), energy=35.0, size=3.5, color_hex="#fff1d6")
    return cam_obj


def auto_frame_camera(cam_obj: bpy.types.Object, margin_factor: float = 1.18) -> None:
    """Adjust camera distance so all visible mesh bounding-box corners fill ~80% cleanly."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    pts = []
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH" or obj.hide_render:
            continue
        eval_obj = obj.evaluated_get(depsgraph)
        mesh = eval_obj.to_mesh()
        for v in mesh.vertices:
            pts.append(obj.matrix_world @ v.co)
        eval_obj.to_mesh_clear()

    if not pts:
        return

    xs = [p.x for p in pts]
    ys = [p.y for p in pts]
    zs = [p.z for p in pts]
    center = Vector(((min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, (min(zs) + max(zs)) * 0.5))
    radius = max((p - center).length for p in pts)

    # Compute distance from FOV
    cam_data = cam_obj.data
    fov = min(cam_data.angle_x, cam_data.angle_y)
    dist = (radius * margin_factor) / max(math.sin(fov * 0.5), 0.1)

    direction = (cam_obj.location - center).normalized()
    cam_obj.location = center + direction * dist
    point_camera_at(cam_obj, tuple(center))


# =============================================================================
# 14 FURNISHINGS
# =============================================================================

def build_furn_pastel_sofa() -> None:
    setup_hero_camera_and_lights(azim_deg=-20.0, elev_deg=20.0, target=(0, 0, 0.38))
    m_pink = make_cel_material("SofaPink", "#f7a8bc", "#b56c84", noise_scale=18.0, noise_strength=0.05)
    m_cream = make_cel_material("SofaCream", "#fff2e6", "#bda99e", noise_scale=18.0, noise_strength=0.04)
    m_wood = make_cel_material("SofaWood", "#c98b5b", "#7a4a2b", wood_streak=True)
    m_mint = make_cel_material("SofaMint", "#a8e0c8", "#629c84", noise_scale=16.0, noise_strength=0.05)

    # 4 sturdy beech feet
    for sx in (-0.52, 0.52):
        for sy in (-0.28, 0.28):
            make_cone(f"Foot_{sx}_{sy}", (sx, sy, 0.08), 0.055, 0.075, 0.16, m_wood)

    # Base macaron lower shell + cream filling + top seat cushion
    make_sphere("BaseShell", (0, 0, 0.22), 1.0, (0.72, 0.42, 0.12), m_pink)
    make_sphere("CreamFill", (0, 0, 0.30), 1.0, (0.69, 0.39, 0.07), m_cream)
    make_sphere("SeatCush", (0, -0.02, 0.38), 1.0, (0.68, 0.38, 0.11), m_pink)

    # Scalloped backrest petals (5 plush puffs)
    for i, bx in enumerate((-0.44, -0.22, 0.0, 0.22, 0.44)):
        z_off = 0.62 if abs(bx) < 0.1 else (0.59 if abs(bx) < 0.3 else 0.54)
        make_sphere(f"BackPuff_{i}", (bx, 0.32, z_off), 0.22, (0.85, 0.62, 1.15), m_pink, rot_deg=(-8, 0, 0))

    # Rounded armrests
    for sx in (-0.64, 0.64):
        make_sphere(f"Arm_{sx}", (sx, 0.02, 0.46), 0.18, (0.78, 1.85, 0.85), m_pink)

    # Two cute macaron throw pillows
    make_sphere("PillowL", (-0.36, 0.04, 0.50), 0.16, (1.0, 0.55, 0.95), m_cream, rot_deg=(-18, 0, 22))
    make_sphere("PillowR", (0.35, 0.05, 0.49), 0.15, (1.0, 0.55, 0.95), m_mint, rot_deg=(-16, 0, -24))
    auto_frame_camera(bpy.context.scene.camera, 1.14)


def build_furn_bookshelf_nook() -> None:
    setup_hero_camera_and_lights(azim_deg=-22.0, elev_deg=18.0, target=(0, 0, 0.62))
    m_wood = make_cel_material("OakWood", "#d2965e", "#7d4c26", wood_streak=True)
    m_wood_dk = make_cel_material("OakBack", "#b07442", "#693c1c", wood_streak=True)
    m_cream = make_cel_material("CubbyCush", "#fff0dc", "#bfa590")
    m_pot = make_cel_material("SuccPot", "#e48c68", "#964b30")
    m_leaf = make_cel_material("SuccLeaf", "#7ecb8e", "#3e7d4f")

    # Solid back panel (prevents any see-through holes)
    make_box("BackPanel", (0, 0.18, 0.62), (0.98, 0.06, 1.24), m_wood_dk, bevel=0.015)
    # Left & right walls
    make_box("SideL", (-0.48, 0.0, 0.62), (0.08, 0.42, 1.24), m_wood, bevel=0.018)
    make_box("SideR", (0.48, 0.0, 0.62), (0.08, 0.42, 1.24), m_wood, bevel=0.018)
    # Base, middle shelves, top board
    for idx, sz in enumerate((0.06, 0.42, 0.80, 1.18)):
        make_box(f"Shelf_{idx}", (0, 0.0, sz), (1.02, 0.44, 0.07), m_wood, bevel=0.018)

    # Carved cat ears on top
    for sx in (-0.34, 0.34):
        make_cone(f"Ear_{sx}", (sx, 0.05, 1.32), 0.13, 0.02, 0.22, m_wood, verts=4, rot_deg=(0, 0, 45))

    # Cozy cushion in bottom cubby
    make_sphere("CubbyPillow", (0, -0.01, 0.15), 0.36, (1.05, 0.48, 0.26), m_cream)

    # Colorful books on middle and top shelves
    book_colors = ["#ef7b8d", "#74c2a8", "#f4b956", "#7aaee0", "#a685d1", "#f08c65"]
    mats = [make_cel_material(f"Bk_{i}", c) for i, c in enumerate(book_colors)]
    bx = -0.36
    for i in range(6):
        bw = 0.065 + (i % 2) * 0.015
        bh = 0.25 + ((i * 3) % 4) * 0.025
        make_box(f"BookM_{i}", (bx + bw * 0.5, -0.02, 0.455 + bh * 0.5), (bw, 0.26, bh), mats[i], bevel=0.008)
        bx += bw + 0.006

    # Top shelf books + potted succulent
    bx = -0.36
    for i in range(4):
        bw = 0.07
        bh = 0.24 + (i % 3) * 0.03
        make_box(f"BookT_{i}", (bx + bw * 0.5, -0.02, 0.835 + bh * 0.5), (bw, 0.25, bh), mats[(i + 2) % 6], bevel=0.008)
        bx += bw + 0.008

    make_cone("SuccPot", (0.24, -0.02, 0.90), 0.065, 0.085, 0.12, m_pot)
    for k in range(6):
        ang = k * math.pi / 3.0
        make_sphere(
            f"Leaf_{k}",
            (0.24 + 0.045 * math.cos(ang), -0.02 + 0.045 * math.sin(ang), 0.98),
            0.045,
            (1.2, 0.7, 0.6),
            m_leaf,
            rot_deg=(0, -25, math.degrees(ang)),
        )
    make_sphere("LeafTop", (0.24, -0.02, 1.00), 0.035, (1.0, 1.0, 0.8), m_leaf)
    auto_frame_camera(bpy.context.scene.camera, 1.15)


def build_furn_window_hammock() -> None:
    setup_hero_camera_and_lights(azim_deg=-22.0, elev_deg=20.0, target=(0, 0, 0.40))
    m_wood = make_cel_material("BirchWood", "#dba774", "#8a5c36", wood_streak=True)
    m_sling = make_cel_material("HammockSling", "#a6dfc4", "#5c9e82", stripe_hex="#fff5e6", stripe_scale=10.0)
    m_pill = make_cel_material("HammockPillow", "#ffe9c7", "#c4a27c")
    m_gold = make_cel_material("BrassRing", "#f0bf54", "#9e7020")

    # Sturdy A-frame side legs (left and right) connected by thick crossbars
    for sx in (-0.54, 0.54):
        make_cyl(f"LegF_{sx}", (sx, -0.22, 0.34), 0.045, 0.74, m_wood, rot_deg=(24, 0, 0))
        make_cyl(f"LegB_{sx}", (sx, 0.22, 0.34), 0.045, 0.74, m_wood, rot_deg=(-24, 0, 0))
        make_sphere(f"Cap_{sx}", (sx, 0.0, 0.68), 0.07, (1.0, 1.0, 1.0), m_wood)
    make_cyl("TopBar", (0, 0, 0.64), 0.042, 1.16, m_wood, rot_deg=(0, 90, 0))
    make_cyl("BotBar", (0, 0.32, 0.14), 0.038, 1.12, m_wood, rot_deg=(0, 90, 0))

    # Curved quilted hammock bed sling
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=20, y_subdivisions=12, size=1.0, location=(0, 0, 0.40))
    sling = bpy.context.active_object
    sling.name = "HammockSling"
    for v in sling.data.vertices:
        nx = v.co.x * 2.0  # -1..1
        ny = v.co.y * 2.0  # -1..1
        v.co.x *= 0.98
        v.co.y *= 0.56
        v.co.z = 0.18 * (nx ** 2) - 0.08 * (1.0 - ny ** 2)
    mod = sling.modifiers.new("Solid", "SOLIDIFY")
    mod.thickness = 0.045
    mod.offset = 0.0
    smooth_shade(sling)
    sling.data.materials.append(m_sling)

    # Suspension straps + rings
    for sx in (-0.48, 0.48):
        for sy in (-0.18, 0.18):
            make_cyl(f"Rope_{sx}_{sy}", (sx, sy * 0.55, 0.56), 0.015, 0.24, m_pill, rot_deg=(sy * 65, 0, 0))
        make_torus(f"Ring_{sx}", (sx, 0, 0.64), 0.055, 0.014, m_gold, rot_deg=(0, 90, 0))

    make_sphere("HeadPillow", (-0.25, 0.0, 0.41), 0.14, (0.75, 1.35, 0.55), m_pill, rot_deg=(0, -18, 0))
    auto_frame_camera(bpy.context.scene.camera, 1.15)


def build_furn_tea_table() -> None:
    setup_hero_camera_and_lights(azim_deg=-20.0, elev_deg=24.0, target=(0, 0, 0.46))
    m_wood = make_cel_material("CafeWood", "#f5d7c4", "#b5846e")
    m_cloth = make_cel_material("TableCloth", "#fff3ec", "#cfa99d")
    m_berry = make_cel_material("TeaPink", "#f07c98", "#9e3e58")
    m_gold = make_cel_material("TeaGold", "#f5c75b", "#9e7220")
    m_mint = make_cel_material("MacMint", "#9ee0be", "#569676")

    # Central pedestal & round base
    make_cyl("PedBase", (0, 0, 0.05), 0.34, 0.08, m_wood)
    make_cyl("PedCol", (0, 0, 0.30), 0.09, 0.50, m_wood)
    make_sphere("PedBulb", (0, 0, 0.28), 0.13, (1.0, 1.0, 1.3), m_wood)
    make_cyl("TableTop", (0, 0, 0.56), 0.58, 0.06, m_wood)

    # Scalloped cloth top
    make_cyl("ClothTop", (0, 0, 0.585), 0.59, 0.03, m_cloth)
    for k in range(16):
        ang = k * (2.0 * math.pi / 16.0)
        make_sphere(
            f"Scallop_{k}",
            (0.56 * math.cos(ang), 0.56 * math.sin(ang), 0.53),
            0.09,
            (0.7, 0.9, 1.1),
            m_cloth,
            rot_deg=(0, 0, math.degrees(ang)),
        )

    # Teapot on left
    make_sphere("TeapotBody", (-0.20, 0.05, 0.69), 0.12, (1.0, 1.0, 0.85), m_berry)
    make_sphere("TeapotKnob", (-0.20, 0.05, 0.80), 0.032, (1.0, 1.0, 1.0), m_gold)
    make_torus("TeapotHandle", (-0.31, 0.05, 0.70), 0.065, 0.018, m_berry, rot_deg=(90, 0, 0))
    make_cone("TeapotSpout", (-0.08, 0.05, 0.72), 0.032, 0.016, 0.11, m_berry, rot_deg=(0, 58, 0))

    # Tiered macaron stand on right
    make_cyl("StandStem", (0.20, -0.04, 0.66), 0.025, 0.14, m_gold)
    make_cyl("PlateBot", (0.20, -0.04, 0.61), 0.16, 0.02, m_cloth)
    make_cyl("PlateTop", (0.20, -0.04, 0.73), 0.12, 0.02, m_cloth)
    for mx, my, mz, mc in [
        (0.14, -0.06, 0.64, m_berry),
        (0.25, -0.02, 0.64, m_mint),
        (0.20, -0.04, 0.76, m_berry),
    ]:
        make_sphere(f"Mac_{mx}_{mz}", (mx, my, mz), 0.048, (1.0, 1.0, 0.65), mc)

    # Teacup front
    make_cyl("Cup", (-0.02, -0.24, 0.64), 0.055, 0.08, m_cloth)
    make_cyl("Saucer", (-0.02, -0.24, 0.605), 0.085, 0.015, m_berry)
    auto_frame_camera(bpy.context.scene.camera, 1.16)


def build_furn_royal_canopy() -> None:
    setup_hero_camera_and_lights(azim_deg=-20.0, elev_deg=18.0, target=(0, 0, 0.68))
    m_plum = make_cel_material("CanopyPlum", "#7c52a8", "#422564")
    m_lav = make_cel_material("CanopyLav", "#d4bdf2", "#886ab5")
    m_gold = make_cel_material("CanopyGold", "#f5c758", "#9e721c")
    m_cream = make_cel_material("CanopyCream", "#fff2e8", "#c2a89c")

    # Ornate base & thick velvet mattress
    make_box("BedBase", (0, 0, 0.14), (1.16, 0.84, 0.18), m_lav, bevel=0.04)
    make_sphere("Mattress", (0, -0.02, 0.27), 1.0, (0.56, 0.39, 0.11), m_cream)
    for sx in (-0.36, 0.36):
        make_sphere(f"Bolster_{sx}", (sx, 0.0, 0.36), 0.11, (0.8, 2.4, 0.8), m_plum)
    make_sphere("CenterPillow", (0, 0.14, 0.39), 0.18, (1.15, 0.65, 0.85), m_lav, rot_deg=(-22, 0, 0))

    # 4 corner posts
    for sx in (-0.54, 0.54):
        for sy in (-0.38, 0.38):
            make_cyl(f"Post_{sx}_{sy}", (sx, sy, 0.64), 0.042, 1.18, m_gold)
            make_sphere(f"Knob_{sx}_{sy}", (sx, sy, 1.24), 0.06, (1, 1, 1), m_gold)

    # Solid velvet back curtain & draped side curtains
    make_box("BackCurtain", (0, 0.39, 0.72), (1.06, 0.05, 0.96), m_plum, bevel=0.02)
    for sx in (-0.50, 0.50):
        make_cone(f"SideCurt_{sx}", (sx, -0.15, 0.74), 0.17, 0.11, 0.88, m_lav)

    # Crowned canopy dome top
    make_cone("CanopyRoof", (0, 0, 1.36), 0.72, 0.10, 0.36, m_plum, verts=8, rot_deg=(0, 0, 22.5))
    make_torus("CanopyTrim", (0, 0, 1.20), 0.58, 0.04, m_gold, scale=(1.05, 0.78, 1.0))
    make_sphere("CrownBall", (0, 0, 1.58), 0.075, (1.0, 1.0, 1.2), m_gold)
    auto_frame_camera(bpy.context.scene.camera, 1.14)


def build_scratch_sisal_post() -> None:
    setup_hero_camera_and_lights(azim_deg=-22.0, elev_deg=20.0, target=(0, 0, 0.55))
    m_wood = make_cel_material("BaseWood", "#d89d68", "#85522c", wood_streak=True)
    m_pad = make_cel_material("PawPad", "#f2a0b4", "#a85c70")
    m_sisal = make_cel_material("SisalRope", "#e6c78c", "#9e7c44", noise_scale=35.0, noise_strength=0.11)
    m_gold = make_cel_material("PomGold", "#f5c24c", "#a3741e")

    # Paw-shaped wooden base
    make_cyl("BasePalm", (0, 0, 0.05), 0.38, 0.09, m_wood)
    for tx, ty in [(-0.22, -0.28), (-0.08, -0.34), (0.08, -0.34), (0.22, -0.28)]:
        make_cyl(f"BaseToe_{tx}", (tx, ty, 0.05), 0.11, 0.09, m_wood)
        make_sphere(f"PadToe_{tx}", (tx, ty, 0.095), 0.06, (1.0, 1.0, 0.35), m_pad)

    # Ribbed sisal column
    for i in range(18):
        make_torus(f"Rope_{i}", (0, 0, 0.12 + i * 0.048), 0.11, 0.028, m_sisal)
    make_cyl("PostCore", (0, 0, 0.53), 0.105, 0.88, m_sisal)

    # Top wooden cap & dangling pom-pom
    make_cyl("TopCap", (0, 0, 0.98), 0.19, 0.06, m_wood)
    make_cyl("ArmOut", (0.16, -0.05, 0.98), 0.024, 0.28, m_wood, rot_deg=(0, 90, -15))
    make_cyl("Cord", (0.28, -0.08, 0.82), 0.01, 0.30, m_sisal)
    make_sphere("PomPom", (0.28, -0.08, 0.66), 0.085, (1, 1, 1), m_gold)
    auto_frame_camera(bpy.context.scene.camera, 1.15)


def build_scratch_cactus_tower() -> None:
    setup_hero_camera_and_lights(azim_deg=-20.0, elev_deg=18.0, target=(0, 0, 0.58))
    m_pot = make_cel_material("TerraPot", "#df8458", "#944626")
    m_soil = make_cel_material("PotSoil", "#7a533c", "#422818")
    m_cactus = make_cel_material("MintCactus", "#7cd49c", "#3e8a5c", noise_scale=28.0, noise_strength=0.09)
    m_flower = make_cel_material("CactusFlw", "#ffd65c", "#c98c24")
    m_center = make_cel_material("FlwCore", "#f0788c", "#9e3c50")

    # Terracotta pot
    make_cone("PotBody", (0, 0, 0.14), 0.24, 0.32, 0.28, m_pot)
    make_cyl("PotRim", (0, 0, 0.27), 0.34, 0.07, m_pot)
    make_cyl("Soil", (0, 0, 0.28), 0.30, 0.03, m_soil)

    # Ribbed main cactus trunk
    make_cyl("Trunk", (0, 0, 0.64), 0.16, 0.72, m_cactus)
    make_sphere("TrunkTop", (0, 0, 1.00), 0.16, (1, 1, 0.9), m_cactus)
    # Left & right cactus arms
    make_cyl("ArmL", (-0.25, 0, 0.72), 0.095, 0.28, m_cactus)
    make_sphere("ArmLCap", (-0.25, 0, 0.86), 0.095, (1, 1, 1), m_cactus)
    make_cyl("ArmLBridge", (-0.17, 0, 0.59), 0.085, 0.20, m_cactus, rot_deg=(0, 90, 0))

    make_cyl("ArmR", (0.24, 0, 0.64), 0.09, 0.24, m_cactus)
    make_sphere("ArmRCap", (0.24, 0, 0.76), 0.09, (1, 1, 1), m_cactus)
    make_cyl("ArmRBridge", (0.16, 0, 0.53), 0.08, 0.18, m_cactus, rot_deg=(0, 90, 0))

    # Cute blossoms on top
    for fx, fz, sc in [(0.0, 1.16, 1.0), (-0.25, 0.96, 0.75)]:
        for k in range(5):
            ang = k * (2.0 * math.pi / 5.0)
            make_sphere(
                f"Petal_{fx}_{k}",
                (fx + 0.055 * sc * math.cos(ang), 0.055 * sc * math.sin(ang), fz),
                0.045 * sc,
                (1.1, 0.9, 0.55),
                m_flower,
            )
        make_sphere(f"FlwCore_{fx}", (fx, 0, fz + 0.015), 0.032 * sc, (1, 1, 0.8), m_center)
    auto_frame_camera(bpy.context.scene.camera, 1.15)


def build_scratch_mushroom_house() -> None:
    setup_hero_camera_and_lights(azim_deg=-18.0, elev_deg=18.0, target=(0, 0, 0.52))
    m_stem = make_cel_material("MushStem", "#f4dfc0", "#ad8f6b", noise_scale=28.0, noise_strength=0.08)
    m_cap = make_cel_material("MushCap", "#e85c6e", "#942b3c", noise_scale=12.0, noise_strength=0.05)
    m_spot = make_cel_material("MushSpot", "#fff5ea", "#c9b5a6")
    m_dark = make_cel_material("DoorDark", "#3a2434", "#1f121c")
    m_grass = make_cel_material("GrassRim", "#9ad99e", "#508f5a")

    make_cyl("GrassBase", (0, 0, 0.04), 0.48, 0.07, m_grass)
    make_cone("StemBody", (0, 0, 0.34), 0.34, 0.28, 0.58, m_stem)

    # Cozy dark-shaded doorway arch (cleanly proud of flared stem so zero pinch)
    make_cyl("DoorBack", (0, -0.32, 0.24), 0.14, 0.12, m_dark, rot_deg=(90, 0, 0))
    make_box("DoorBot", (0, -0.32, 0.15), (0.28, 0.12, 0.18), m_dark, bevel=0.01)
    make_half_arch("DoorArch", (0, -0.37, 0.24), 0.15, 0.032, m_cap)

    # Toadstool dome cap
    make_sphere("DomeCap", (0, 0, 0.68), 0.56, (1.05, 1.05, 0.68), m_cap)
    # White spots clearly visible on front & top of dome
    spots = [
        (0.0, -0.50, 0.72, 0.11),
        (-0.38, -0.36, 0.70, 0.095),
        (0.38, -0.34, 0.70, 0.095),
        (-0.20, -0.26, 0.92, 0.085),
        (0.22, -0.24, 0.91, 0.085),
        (0.0, 0.12, 1.01, 0.09),
    ]
    for i, (sx, sy, sz, sr) in enumerate(spots):
        make_sphere(f"Spot_{i}", (sx, sy, sz), sr, (1.0, 0.85, 0.65), m_spot)
    auto_frame_camera(bpy.context.scene.camera, 1.15)


def build_scratch_celestial_castle() -> None:
    setup_hero_camera_and_lights(azim_deg=-20.0, elev_deg=18.0, target=(0, 0, 0.68))
    m_plum = make_cel_material("CastlePlum", "#7c5cb0", "#422c6e")
    m_lav = make_cel_material("CastleLav", "#d4bff4", "#8a6eb8")
    m_sisal = make_cel_material("CastleSisal", "#ebd6b2", "#a88d65", noise_scale=32.0, noise_strength=0.08)
    m_gold = make_cel_material("CastleGold", "#f7cc5c", "#a3741e")

    # Solid tiered base
    make_box("BasePlat", (0, 0, 0.06), (0.96, 0.68, 0.10), m_plum, bevel=0.03)
    # Sisal pillars
    make_cyl("PillarL", (-0.30, 0, 0.34), 0.075, 0.52, m_sisal)
    make_cyl("PillarR", (0.30, 0, 0.34), 0.075, 0.52, m_sisal)
    make_cyl("PillarC", (0.0, 0.12, 0.52), 0.085, 0.88, m_sisal)

    # Mid platform + cozy crescent condo box
    make_box("MidPlat", (-0.10, 0, 0.62), (0.76, 0.52, 0.08), m_lav, bevel=0.025)
    make_cyl("CondoBody", (-0.24, 0, 0.34), 0.20, 0.38, m_plum)
    make_cyl("CondoDoor", (-0.24, -0.15, 0.34), 0.11, 0.14, make_cel_material("CondoDark", "#2f1e47"), rot_deg=(90, 0, 0))

    # Top turret + pointed spire roof + gold moon finial
    make_cyl("Turret", (0.18, 0.06, 0.96), 0.22, 0.34, m_lav)
    make_cone("Spire", (0.18, 0.06, 1.32), 0.26, 0.02, 0.42, m_plum)
    make_sphere("MoonOrb", (0.18, 0.06, 1.56), 0.055, (1, 1, 1), m_gold)
    make_sphere("TopCush", (-0.20, 0, 0.70), 0.18, (1.1, 0.95, 0.4), m_lav)
    make_torus("MoonArch", (0.18, -0.14, 0.96), 0.10, 0.025, m_gold, rot_deg=(90, 0, 0))
    auto_frame_camera(bpy.context.scene.camera, 1.15)


def build_toy_yarn_ball() -> None:
    setup_hero_camera_and_lights(azim_deg=-22.0, elev_deg=22.0, target=(0, 0, 0.32))
    m_gold = make_cel_material("YarnGold", "#f5b642", "#9e5c1a", noise_scale=30.0, noise_strength=0.10)
    m_warm = make_cel_material("YarnWarm", "#ffd066", "#b06d22", noise_scale=30.0, noise_strength=0.08)

    make_sphere("Core", (0, 0, 0.32), 0.30, (1.0, 1.0, 0.96), m_gold)
    # Wrapped chunky yarn bands at varied angles
    angles = [
        (18, 12, 0),
        (72, -28, 35),
        (-45, 52, 15),
        (35, -62, -25),
        (88, 15, 70),
        (-20, -35, 55),
    ]
    for i, rot in enumerate(angles):
        make_torus(
            f"Wrap_{i}",
            (0, 0, 0.32),
            0.275,
            0.052,
            m_warm if i % 2 == 0 else m_gold,
            rot_deg=rot,
        )

    # Curly trailing yarn strand on the front-right
    curve_data = bpy.data.curves.new("YarnTail", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.bevel_depth = 0.022
    curve_data.bevel_resolution = 4
    spline = curve_data.splines.new("NURBS")
    pts = [
        (0.24, -0.14, 0.12),
        (0.38, -0.22, 0.04),
        (0.52, -0.12, 0.03),
        (0.46, 0.04, 0.03),
        (0.62, 0.10, 0.03),
    ]
    spline.points.add(len(pts) - 1)
    for idx, p in enumerate(pts):
        spline.points[idx].co = (*p, 1.0)
    spline.use_endpoint_u = True
    tail_obj = bpy.data.objects.new("YarnTail", curve_data)
    bpy.context.collection.objects.link(tail_obj)
    tail_obj.data.materials.append(m_gold)
    auto_frame_camera(bpy.context.scene.camera, 1.20)


def build_toy_feather_wand() -> None:
    setup_hero_camera_and_lights(azim_deg=-18.0, elev_deg=18.0, target=(0, 0, 0.48))
    m_wood = make_cel_material("WandWood", "#e3b684", "#946438", wood_streak=True)
    m_mint = make_cel_material("FthMint", "#76dbb2", "#3a8f6e")
    m_teal = make_cel_material("FthTeal", "#52bdd4", "#28728c")
    m_gold = make_cel_material("FthGold", "#ffd15c", "#ad781c")
    m_cord = make_cel_material("WandCord", "#fff2e0", "#bda58e")

    # Diagonal wand handle
    make_cyl("Handle", (-0.18, 0.0, 0.44), 0.025, 0.92, m_wood, rot_deg=(0, 38, 0))
    make_sphere("HandleEnd", (-0.46, 0.0, 0.08), 0.04, (1, 1, 1), m_gold)
    make_sphere("HandleTip", (0.10, 0.0, 0.80), 0.03, (1, 1, 1), m_gold)

    # Graceful curved string from tip down to feather cluster
    curve_data = bpy.data.curves.new("WandCord", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.bevel_depth = 0.008
    spline = curve_data.splines.new("NURBS")
    for idx, p in enumerate([(0.10, 0, 0.80), (0.24, -0.04, 0.72), (0.30, -0.05, 0.50), (0.28, -0.04, 0.36)]):
        if idx > 0:
            spline.points.add(1)
        spline.points[idx].co = (*p, 1.0)
    spline.use_endpoint_u = True
    cord = bpy.data.objects.new("WandCord", curve_data)
    bpy.context.collection.objects.link(cord)
    cord.data.materials.append(m_cord)

    # Brass bell + fluffy feather cluster
    make_sphere("Bell", (0.28, -0.04, 0.36), 0.052, (1, 1, 1), m_gold)
    for idx, (fx, fz, rot_y, fmat) in enumerate(
        [
            (0.24, 0.22, -22, m_mint),
            (0.32, 0.20, 18, m_teal),
            (0.28, 0.16, 4, m_gold),
            (0.20, 0.26, -38, m_teal),
            (0.36, 0.25, 34, m_mint),
        ]
    ):
        make_sphere(f"Feather_{idx}", (fx, -0.04 + idx * 0.01, fz), 0.13, (0.35, 0.18, 1.35), fmat, rot_deg=(0, rot_y, 0))
    auto_frame_camera(bpy.context.scene.camera, 1.18)


def build_toy_plush_mouse() -> None:
    setup_hero_camera_and_lights(azim_deg=-26.0, elev_deg=20.0, target=(0, 0, 0.24))
    m_pink = make_cel_material("MousePink", "#f28aa4", "#9e445c", noise_scale=24.0, noise_strength=0.06)
    m_cream = make_cel_material("MouseCream", "#ffe8ee", "#bd929e")
    m_berry = make_cel_material("MouseNose", "#d64266", "#7a1c34")
    m_dark = make_cel_material("MouseEye", "#331e28", "#1a0e14")

    # Plump mouse body
    make_sphere("Body", (0.0, 0.0, 0.20), 0.24, (1.42, 0.92, 0.85), m_pink, rot_deg=(0, -8, 0))
    # Cute round ears
    for sy in (-0.13, 0.13):
        make_sphere(f"Ear_{sy}", (-0.14, sy, 0.38), 0.105, (0.38, 1.0, 1.05), m_pink, rot_deg=(0, 18, sy * 160))
        make_sphere(f"EarIn_{sy}", (-0.16, sy, 0.38), 0.072, (0.35, 0.82, 0.85), m_cream, rot_deg=(0, 18, sy * 160))

    # Nose & eyes on front (-X side)
    make_sphere("Nose", (-0.34, 0.0, 0.22), 0.036, (1, 1, 1), m_berry)
    for sy in (-0.09, 0.09):
        make_sphere(f"Eye_{sy}", (-0.25, sy, 0.27), 0.026, (1, 1, 1), m_dark)

    # Curly pink cord tail (+X side)
    curve_data = bpy.data.curves.new("MouseTail", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.bevel_depth = 0.016
    spline = curve_data.splines.new("NURBS")
    for idx, p in enumerate([(0.32, 0, 0.15), (0.48, 0.06, 0.16), (0.56, -0.10, 0.22), (0.46, -0.20, 0.26)]):
        if idx > 0:
            spline.points.add(1)
        spline.points[idx].co = (*p, 1.0)
    spline.use_endpoint_u = True
    tail = bpy.data.objects.new("MouseTail", curve_data)
    bpy.context.collection.objects.link(tail)
    tail.data.materials.append(m_cream)
    auto_frame_camera(bpy.context.scene.camera, 1.22)


def build_toy_fish_pillow() -> None:
    setup_hero_camera_and_lights(azim_deg=-18.0, elev_deg=22.0, target=(0, 0, 0.22))
    m_coral = make_cel_material("KoiCoral", "#f78352", "#a84420", noise_scale=22.0, noise_strength=0.06)
    m_cream = make_cel_material("KoiCream", "#fff2e0", "#c2a890")
    m_gold = make_cel_material("KoiGold", "#ffca58", "#ad781c")
    m_dark = make_cel_material("KoiEye", "#331e18", "#1a0e0a")

    # Plump curved fish cushion body
    make_sphere("FishBody", (-0.04, 0.0, 0.20), 0.26, (1.65, 0.85, 0.62), m_coral, rot_deg=(0, 0, 6))
    # Calico belly/patch
    make_sphere("PatchCream", (-0.06, -0.05, 0.18), 0.22, (1.15, 0.82, 0.56), m_cream, rot_deg=(0, 0, 8))
    make_sphere("PatchGold", (0.12, -0.04, 0.21), 0.16, (0.95, 0.82, 0.58), m_gold)
    # Tail fin lobes
    make_sphere("TailTop", (0.42, 0.0, 0.26), 0.16, (1.15, 0.35, 0.72), m_gold, rot_deg=(0, -24, 0))
    make_sphere("TailBot", (0.40, 0.0, 0.13), 0.15, (1.15, 0.35, 0.68), m_coral, rot_deg=(0, 26, 0))
    # Dorsal & side fins
    make_sphere("DorsalFin", (0.02, 0.02, 0.37), 0.14, (1.25, 0.25, 0.62), m_gold, rot_deg=(0, -14, 0))
    make_sphere("SideFin", (-0.12, -0.20, 0.16), 0.10, (1.1, 0.45, 0.5), m_gold, rot_deg=(0, 12, -28))
    # Happy eye on head
    make_sphere("Eye", (-0.34, -0.14, 0.23), 0.028, (1, 1, 1), m_dark)
    auto_frame_camera(bpy.context.scene.camera, 1.20)


def build_toy_laser_orb() -> None:
    setup_hero_camera_and_lights(azim_deg=-20.0, elev_deg=20.0, target=(0, 0, 0.42))
    m_gold = make_cel_material("OrbGold", "#f5c758", "#9e6e1c")
    m_plum = make_cel_material("OrbPlum", "#6e4ea8", "#3a2264")
    m_orb = make_cel_material("OrbCrystal", "#8ef2ff", "#4f58c9", highlight_boost=1.28, noise_scale=8.0, noise_strength=0.14)
    m_star = make_cel_material("OrbGlow", "#fff7c2", "#d9b44a", emission_strength=1.4)

    # Ornate crescent-moon pedestal (open bottom crescent cradle)
    make_cyl("BaseFoot", (0, 0, 0.05), 0.26, 0.08, m_plum)
    make_cyl("BaseRing", (0, 0, 0.10), 0.20, 0.04, m_gold)
    cradle = make_half_arch("CrescentCradle", (0, 0, 0.44), 0.31, 0.036, m_gold)
    cradle.rotation_euler = Euler((math.radians(180), 0, 0), "XYZ")

    # Glowing cosmic orb
    make_sphere("CrystalOrb", (0, 0, 0.44), 0.24, (1, 1, 1), m_orb)
    # Orbiting starlight rings + tiny star gems
    make_torus("Ring1", (0, 0, 0.44), 0.34, 0.015, m_gold, rot_deg=(65, 22, 0))
    for sx, sy, sz in [(-0.28, -0.14, 0.56), (0.29, -0.10, 0.34), (0.04, -0.22, 0.68)]:
        make_sphere(f"Star_{sx}", (sx, sy, sz), 0.032, (1, 1, 1), m_star)
    auto_frame_camera(bpy.context.scene.camera, 1.18)


# =============================================================================
# 3 ROOM BACKDROPS (1040x780 -> 780x585)
# =============================================================================

def make_half_arch(
    name: str,
    loc: Tuple[float, float, float],
    radius: float,
    tube_r: float,
    mat: bpy.types.Material,
    segments: int = 24,
) -> bpy.types.Object:
    """Create a clean 180-degree top half-arch curve (no lower loop dipping below sill)."""
    curve = bpy.data.curves.new(name, type="CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = tube_r
    curve.bevel_resolution = 4
    spline = curve.splines.new("POLY")
    spline.points.add(segments)
    for i in range(segments + 1):
        ang = math.pi * (i / float(segments))
        x = radius * math.cos(ang)
        z = radius * math.sin(ang)
        spline.points[i].co = (x, 0.0, z, 1.0)
    obj = bpy.data.objects.new(name, curve)
    obj.location = loc
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def make_star_mesh(
    name: str,
    loc: Tuple[float, float, float],
    outer_r: float,
    inner_r: float,
    depth: float,
    mat: bpy.types.Material,
    rot_deg: Tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    bm = bmesh.new()
    pts = []
    for i in range(10):
        ang = math.radians(90.0 + i * 36.0)
        r = outer_r if i % 2 == 0 else inner_r
        pts.append(bm.verts.new((r * math.cos(ang), r * math.sin(ang), 0.0)))
    face = bm.faces.new(pts)
    res = bmesh.ops.extrude_face_region(bm, geom=[face])
    ext_verts = [e for e in res["geom"] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=ext_verts, vec=(0.0, 0.0, depth))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def make_catenary_wire(
    name: str,
    y_pos: float,
    x_min: float,
    x_max: float,
    z_ends: float,
    sag: float,
    radius: float,
    mat: bpy.types.Material,
    steps: int = 24,
) -> bpy.types.Object:
    curve = bpy.data.curves.new(name, type="CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    spline = curve.splines.new("POLY")
    spline.points.add(steps)
    half_span = max((x_max - x_min) * 0.5, 0.1)
    mid_x = (x_min + x_max) * 0.5
    for i in range(steps + 1):
        t = i / float(steps)
        x = x_min + (x_max - x_min) * t
        z = z_ends - sag * (1.0 - ((x - mid_x) / half_span) ** 2)
        spline.points[i].co = (x, y_pos, z, 1.0)
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def setup_room_camera(cam_loc=(0, -5.2, 1.85), target=(0, 0.5, 1.50), lens=28.0) -> bpy.types.Object:
    cam_data = bpy.data.cameras.new("RoomCam")
    cam_data.lens = lens
    cam_obj = bpy.data.objects.new("RoomCam", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    cam_obj.location = cam_loc
    point_camera_at(cam_obj, target)
    bpy.context.scene.camera = cam_obj
    return cam_obj


def build_home_matcha_veranda() -> None:
    setup_render(1040, 780, transparent=False, line_thickness=1.6, samples=28)
    setup_room_camera(cam_loc=(0.0, -5.1, 1.75), target=(0.0, 0.4, 1.38), lens=27.0)
    add_sun("SunKey", (54.0, -24.0, 38.0), energy=3.2, color_hex="#fff6dc")
    add_area("FrontFill", (0.0, -3.5, 2.5), (72.0, 0.0, 0.0), energy=45.0, size=5.0, color_hex="#fff5e6")
    add_area("GardenGlow", (0.0, 2.8, 2.2), (90.0, 0.0, 0.0), energy=35.0, size=3.5, color_hex="#d4ffd8")

    m_cedar = make_cel_material("CedarWood", "#cfa06e", "#784c28", wood_streak=True, noise_strength=0.14)
    m_cedar_dk = make_cel_material("CedarDk", "#94643b", "#4e2f16", wood_streak=True, noise_strength=0.14)
    m_tatami = make_cel_material("Tatami", "#d7d4a5", "#8a8656", noise_scale=42.0, noise_strength=0.12)
    m_t_trim = make_cel_material("TatamiTrim", "#4b7853", "#26422b")
    m_plaster = make_cel_material("WarmPlaster", "#f5edd9", "#b5a68c", noise_scale=12.0, noise_strength=0.07)
    m_bamboo = make_cel_material("BambooGreen", "#68b570", "#2f6638", noise_strength=0.10)
    m_leaf = make_cel_material("LeafMint", "#89d488", "#3e7d46", noise_strength=0.10)
    m_sky = make_cel_material("GardenSky", "#d8f5db", "#9ad4a8", emission_strength=1.02)
    m_shoji = make_cel_material("ShojiPaper", "#fbf4e6", "#bfb29d", noise_strength=0.06)
    m_lantern = make_cel_material("LanternGlow", "#ffeaad", "#e6b865", emission_strength=1.2)
    m_pot = make_cel_material("BonsaiPot", "#b86b48", "#6b3822")

    # Lower 38% open cedar porch floor + tatami mat
    make_box("Floor", (0, 0, -0.05), (9.0, 7.0, 0.10), m_cedar, bevel=0.0)
    for px in range(-7, 8):
        make_box(f"Plank_{px}", (px * 0.62, -1.2, 0.005), (0.58, 5.2, 0.015), m_cedar, bevel=0.006)
    make_box("TatamiTrim", (0, -1.25, 0.015), (3.4, 2.2, 0.02), m_t_trim, bevel=0.01)
    make_box("TatamiMat", (0, -1.25, 0.022), (3.15, 1.98, 0.02), m_tatami, bevel=0.008)

    # Side walls, baseboards & sloped attic-veranda cedar rafters
    make_box("WallL", (-3.8, -0.2, 2.2), (0.2, 7.0, 4.6), m_plaster, bevel=0.0)
    make_box("WallR", (3.8, -0.2, 2.2), (0.2, 7.0, 4.6), m_plaster, bevel=0.0)
    make_box("SkirtL", (-3.68, -0.2, 0.12), (0.08, 6.8, 0.24), m_cedar_dk, bevel=0.01)
    make_box("SkirtR", (3.68, -0.2, 0.12), (0.08, 6.8, 0.24), m_cedar_dk, bevel=0.01)
    make_box("Ceiling", (0, -0.2, 4.15), (8.4, 7.2, 0.2), m_cedar_dk, bevel=0.0)
    for ry in (-3.2, -1.8, -0.4, 1.0):
        make_box(f"Rafter_{ry}", (0, ry, 3.85), (8.0, 0.20, 0.24), m_cedar_dk, bevel=0.015)

    # Wall-to-wall back veranda framing + shoji doors
    make_box("BackLowWallL", (-2.6, 2.2, 0.55), (2.4, 0.18, 1.1), m_plaster, bevel=0.01)
    make_box("BackLowWallR", (2.6, 2.2, 0.55), (2.4, 0.18, 1.1), m_plaster, bevel=0.01)
    make_box("BackTopBeam", (0, 2.2, 3.35), (8.0, 0.24, 0.65), m_cedar_dk, bevel=0.015)
    make_box("BackTopFill", (0, 2.24, 3.85), (8.0, 0.20, 0.7), m_plaster, bevel=0.0)
    for px in (-3.65, -2.9, -1.45, 1.45, 2.9, 3.65):
        make_box(f"Post_{px}", (px, 2.2, 1.85), (0.18, 0.22, 3.7), m_cedar_dk, bevel=0.015)

    for sx in (-2.18, 2.18):
        make_box(f"ShojiPane_{sx}", (sx, 2.25, 2.02), (1.30, 0.04, 2.1), m_shoji, bevel=0.0)
        for gy in (1.35, 1.80, 2.25, 2.70):
            make_box(f"GridH_{sx}_{gy}", (sx, 2.20, gy), (1.30, 0.05, 0.045), m_cedar, bevel=0.0)
        for gx in (-0.32, 0.0, 0.32):
            make_box(f"GridV_{sx}_{gx}", (sx + gx, 2.20, 2.02), (0.045, 0.05, 2.1), m_cedar, bevel=0.0)

    # Organic bamboo grove & lush garden foliage outside
    make_box("GardenBack", (0, 5.8, 2.2), (10.0, 0.1, 6.0), m_sky, bevel=0.0)
    make_box("GardenGround", (0, 4.0, 0.02), (8.0, 3.2, 0.1), m_leaf, bevel=0.0)
    bamboo_layout = [
        (-1.25, 3.4, 0.075, 4.0),
        (-0.85, 4.2, 0.065, -3.0),
        (-0.32, 3.7, 0.085, 2.5),
        (0.28, 4.1, 0.070, -4.0),
        (0.78, 3.5, 0.080, 3.5),
        (1.22, 4.3, 0.068, -2.5),
    ]
    for idx, (bx, by, br, tilt) in enumerate(bamboo_layout):
        make_cyl(f"Bamboo_{idx}", (bx, by, 2.0), br, 4.2, m_bamboo, verts=16, rot_deg=(0, tilt, 0))
        for jz in (0.9, 1.6, 2.3, 3.0):
            make_torus(f"BNode_{idx}_{jz}", (bx, by, jz), br * 1.15, 0.015, m_cedar_dk)
        for k in range(6):
            lz = 1.9 + k * 0.34 + (idx % 2) * 0.16
            side = 1 if (k + idx) % 2 == 0 else -1
            for b_i in range(3):
                ang_z = side * (25 + b_i * 22)
                make_sphere(
                    f"BLeaf_{idx}_{k}_{b_i}",
                    (bx + side * (0.14 + b_i * 0.06), by - 0.12, lz - b_i * 0.04),
                    0.22,
                    (0.24, 0.10, 0.95),
                    m_leaf,
                    rot_deg=(10, ang_z, 0),
                )

    # Small potted bonsai on right corner ledge + hanging paper lanterns
    make_cone("BonsaiPot", (2.25, 1.80, 1.18), 0.16, 0.22, 0.16, m_pot)
    make_cyl("BonsaiTrunk", (2.25, 1.80, 1.38), 0.04, 0.28, m_cedar_dk, rot_deg=(0, 16, 0))
    make_sphere("BonsaiLeaf1", (2.18, 1.78, 1.56), 0.18, (1.2, 0.9, 0.6), m_leaf)
    make_sphere("BonsaiLeaf2", (2.34, 1.80, 1.48), 0.14, (1.1, 0.85, 0.55), m_bamboo)

    for lx in (-1.15, 1.15):
        make_cyl(f"LCord_{lx}", (lx, 1.75, 3.38), 0.014, 0.42, m_cedar_dk)
        make_sphere(f"Lantern_{lx}", (lx, 1.75, 3.04), 0.18, (0.95, 0.95, 1.12), m_lantern)
        make_cyl(f"LanternTop_{lx}", (lx, 1.75, 3.22), 0.09, 0.04, m_cedar_dk)
        make_cyl(f"LanternBot_{lx}", (lx, 1.75, 2.86), 0.08, 0.04, m_cedar_dk)


def build_home_berry_patisserie() -> None:
    setup_render(1040, 780, transparent=False, line_thickness=1.6, samples=28)
    setup_room_camera(cam_loc=(0.0, -5.1, 1.75), target=(0.0, 0.4, 1.40), lens=27.0)
    add_sun("SunKey", (54.0, -24.0, 38.0), energy=3.0, color_hex="#fff4f0")
    add_area("FrontFill", (0.0, -3.5, 2.5), (72.0, 0.0, 0.0), energy=38.0, size=5.0, color_hex="#fff2f5")
    add_area("WinBounce", (0.0, 2.0, 2.3), (85.0, 0.0, 0.0), energy=35.0, size=3.0, color_hex="#ffdbe6")

    m_floor = make_cel_material("TileCheck", "#fff1e8", "#c294a0", checker_hex="#f2bac8", checker_scale=4.5)
    m_rug = make_cel_material("RunnerRug", "#f59cb4", "#a85670", noise_strength=0.08)
    m_rug_trim = make_cel_material("RugTrim", "#fff6f0", "#bfa096")
    m_wall_up = make_cel_material("WallCream", "#fff2ea", "#c9b0aa", stripe_hex="#fbd8e2", stripe_scale=6.0)
    m_wall_side = make_cel_material("WallSide", "#fae6e2", "#bfa19c", noise_strength=0.06)
    m_wain = make_cel_material("Wainscot", "#f4c2d0", "#a66c7e", noise_strength=0.08)
    m_trim = make_cel_material("WhiteTrim", "#fff8f4", "#c2aea6")
    m_sky = make_cel_material("RosySky", "#ffe6ef", "#f2b8cf", emission_strength=1.02)
    m_gold = make_cel_material("CafeGold", "#f5c75a", "#9e6b18")
    m_mint = make_cel_material("CafeMint", "#96dbc0", "#4d8a70")
    m_berry = make_cel_material("CafeBerry", "#ed6c8a", "#96324b")
    m_wood = make_cel_material("CafeWood", "#d4986a", "#824e2b", wood_streak=True)

    # Checkered tile floor + scalloped runner rug
    make_box("TileFloor", (0, -0.4, -0.05), (9.0, 7.2, 0.10), m_floor, bevel=0.0)
    make_cyl("RugTrim", (0, -1.25, 0.01), 1.45, 0.02, m_rug_trim, verts=48)
    make_cyl("RugCenter", (0, -1.25, 0.018), 1.32, 0.02, m_rug, verts=48)

    # Walls, corner trim beams & wainscoting
    make_box("BackWall", (0, 2.3, 2.2), (8.6, 0.2, 4.8), m_wall_up, bevel=0.0)
    make_box("WallL", (-3.8, -0.2, 2.2), (0.2, 7.0, 4.8), m_wall_side, bevel=0.0)
    make_box("WallR", (3.8, -0.2, 2.2), (0.2, 7.0, 4.8), m_wall_side, bevel=0.0)
    make_box("Ceiling", (0, -0.2, 4.15), (8.4, 7.2, 0.2), m_trim, bevel=0.0)
    for rx in (-3.6, 3.6):
        make_box(f"CornerPost_{rx}", (rx, 2.18, 2.1), (0.22, 0.22, 4.4), m_wood, bevel=0.015)

    # Wainscoting on back and side walls
    make_box("WainBack", (0, 2.16, 0.55), (8.0, 0.08, 1.1), m_wain, bevel=0.01)
    make_box("WainL", (-3.66, -0.2, 0.55), (0.08, 6.8, 1.1), m_wain, bevel=0.01)
    make_box("WainR", (3.66, -0.2, 0.55), (0.08, 6.8, 1.1), m_wain, bevel=0.01)
    make_box("DadoRail", (0, 2.12, 1.12), (8.0, 0.14, 0.10), m_trim, bevel=0.015)

    # Grand arched cafe window (clean half-arch + sill, zero bottom loop!)
    make_cyl("WinSkyDisk", (0, 2.18, 2.40), 1.10, 0.06, m_sky, rot_deg=(90, 0, 0), verts=40)
    make_box("WinSkyRect", (0, 2.18, 1.82), (2.20, 0.06, 1.16), m_sky, bevel=0.0)
    make_half_arch("WinArchTop", (0, 2.10, 2.40), 1.12, 0.075, m_trim)
    for wx in (-1.12, 1.12):
        make_box(f"WinSide_{wx}", (wx, 2.10, 1.82), (0.15, 0.15, 1.18), m_trim, bevel=0.015)
    make_box("WinSill", (0, 2.02, 1.22), (2.56, 0.26, 0.11), m_trim, bevel=0.02)
    make_box("MulV", (0, 2.11, 2.34), (0.06, 0.08, 2.22), m_trim, bevel=0.005)
    for wy in (1.76, 2.40):
        make_box(f"MulH_{wy}", (0, 2.11, wy), (2.20, 0.08, 0.06), m_trim, bevel=0.005)

    # Catenary string + cute pastel bunting flags
    make_catenary_wire("BuntingWire", 1.86, -2.9, 2.9, 3.68, 0.28, 0.012, m_wood)
    bunting_mats = [m_berry, m_mint, m_gold, m_wain]
    for i, bx in enumerate([-2.5, -2.0, -1.5, -1.0, -0.5, 0.0, 0.5, 1.0, 1.5, 2.0, 2.5]):
        sag = 0.28 * (1.0 - (bx / 2.9) ** 2)
        make_cone(f"Flag_{i}", (bx, 1.86, 3.68 - sag - 0.13), 0.15, 0.01, 0.26, bunting_mats[i % 4], verts=3, rot_deg=(180, 0, 0))

    # Pastry wall shelves with macaron jars & tiny cake dome
    for sx in (-2.28, 2.28):
        make_box(f"WallShelf_{sx}", (sx, 2.0, 2.15), (1.18, 0.28, 0.08), m_wood, bevel=0.015)
        make_cyl(f"JarBody1_{sx}", (sx - 0.26, 1.98, 2.36), 0.12, 0.30, m_trim, verts=20)
        make_sphere(f"JarLid1_{sx}", (sx - 0.26, 1.98, 2.53), 0.11, (1, 1, 0.55), m_berry)
        make_cyl(f"JarBody2_{sx}", (sx + 0.18, 1.98, 2.33), 0.11, 0.25, m_mint, verts=20)
        make_sphere(f"JarLid2_{sx}", (sx + 0.18, 1.98, 2.47), 0.10, (1, 1, 0.55), m_gold)


def build_home_starlight_observatory() -> None:
    setup_render(1040, 780, transparent=False, line_thickness=1.6, samples=28)
    setup_room_camera(cam_loc=(0.0, -5.1, 1.75), target=(0.0, 0.4, 1.40), lens=27.0)
    add_sun("MoonKey", (52.0, -22.0, 34.0), energy=2.8, color_hex="#e6eeff")
    add_area("WarmFairy", (0.0, -3.0, 2.6), (68.0, 0.0, 0.0), energy=115.0, size=5.5, color_hex="#ffdfb0")

    m_plank = make_cel_material("DarkPlumWood", "#624780", "#322048", wood_streak=True, noise_strength=0.14)
    m_wall = make_cel_material("LavWall", "#8e6eb8", "#4e3670", noise_scale=10.0, noise_strength=0.10)
    m_wall_side = make_cel_material("LavSide", "#7b5ca6", "#422b61", noise_scale=10.0, noise_strength=0.10)
    m_trim = make_cel_material("StarGold", "#f2c65e", "#8f6216")
    m_rug = make_cel_material("AstroRug", "#362b6b", "#18123b", noise_strength=0.08)
    m_sky = make_cel_material("NightSky", "#26205c", "#15123d", emission_strength=1.0)
    m_moon = make_cel_material("MoonGlow", "#fff5c8", "#e3c574", emission_strength=1.35)
    m_fairy = make_cel_material("FairyGlow", "#ffe89e", "#e8b654", emission_strength=1.45)

    # Dark-plum plank floor + indigo star-embroidered round rug
    make_box("Floor", (0, -0.4, -0.05), (9.0, 7.2, 0.10), m_plank, bevel=0.0)
    for px in range(-7, 8):
        make_box(f"Plank_{px}", (px * 0.62, -1.2, 0.005), (0.58, 5.2, 0.015), m_plank, bevel=0.006)
    make_cyl("RugBorder", (0, -1.25, 0.012), 1.48, 0.02, m_trim, verts=48)
    make_cyl("RugBody", (0, -1.25, 0.018), 1.38, 0.02, m_rug, verts=48)
    for k in range(6):
        ang = k * math.pi / 3.0
        make_star_mesh(
            f"RugStar_{k}",
            (0.88 * math.cos(ang), -1.25 + 0.88 * math.sin(ang), 0.028),
            0.12,
            0.052,
            0.01,
            m_trim,
            rot_deg=(0, 0, math.degrees(ang)),
        )

    # Walls, corner trim beams & ceiling rafters
    make_box("BackWall", (0, 2.3, 2.2), (8.6, 0.2, 4.8), m_wall, bevel=0.0)
    make_box("WallL", (-3.8, -0.2, 2.2), (0.2, 7.0, 4.8), m_wall_side, bevel=0.0)
    make_box("WallR", (3.8, -0.2, 2.2), (0.2, 7.0, 4.8), m_wall_side, bevel=0.0)
    make_box("Ceiling", (0, -0.2, 4.15), (8.4, 7.2, 0.2), m_plank, bevel=0.0)
    for rx in (-3.6, 3.6):
        make_box(f"CornerPost_{rx}", (rx, 2.18, 2.1), (0.22, 0.22, 4.4), m_plank, bevel=0.015)
    for ry in (-2.6, -1.0, 0.6):
        make_box(f"CeilBeam_{ry}", (0, ry, 3.9), (8.0, 0.20, 0.22), m_plank, bevel=0.015)

    # Grand arched astronomical skylight window (clean half-arch!)
    make_cyl("SkyDisk", (0, 2.18, 2.40), 1.24, 0.06, m_sky, rot_deg=(90, 0, 0), verts=48)
    make_box("SkyRect", (0, 2.18, 1.78), (2.48, 0.06, 1.24), m_sky, bevel=0.0)
    make_half_arch("ArchGoldTop", (0, 2.10, 2.40), 1.26, 0.08, m_trim)
    for wx in (-1.26, 1.26):
        make_box(f"WinSide_{wx}", (wx, 2.10, 1.78), (0.16, 0.16, 1.24), m_trim, bevel=0.015)
    make_box("WinSill", (0, 2.02, 1.15), (2.82, 0.26, 0.11), m_plank, bevel=0.02)

    # Glowing moon & 5-pointed stars in skylight
    make_sphere("Moon", (-0.42, 2.12, 2.74), 0.28, (1.0, 0.2, 1.0), m_moon)
    for sx, sz, sr in [(0.45, 2.95, 0.065), (0.68, 2.45, 0.052), (0.15, 3.18, 0.058), (-0.75, 2.25, 0.048), (0.55, 1.92, 0.052)]:
        make_star_mesh(f"SkyStar_{sx}", (sx, 2.12, sz), sr, sr * 0.44, 0.02, m_fairy, rot_deg=(90, 0, 0))

    # Draped catenary string + warm golden fairy lights
    make_catenary_wire("FairyWire", 1.72, -3.4, 3.4, 3.72, 0.40, 0.012, m_plank)
    for i in range(13):
        fx = -3.0 + i * 0.50
        sag = 0.40 * (1.0 - (fx / 3.4) ** 2)
        make_sphere(f"Fairy_{i}", (fx, 1.72, 3.72 - sag - 0.04), 0.055, (1, 1, 1), m_fairy)

    # Side shelves: left book shelf + right brass telescope on tripod
    make_box("ShelfL", (-2.35, 1.95, 1.85), (1.15, 0.28, 0.08), m_plank, bevel=0.015)
    for bi, bc in enumerate(["#b57ce6", "#f2c65e", "#76a8e8"]):
        make_box(f"ObsBk_{bi}", (-2.60 + bi * 0.14, 1.94, 2.04), (0.10, 0.22, 0.30), make_cel_material(f"ObsB_{bi}", bc), bevel=0.008)

    make_box("ShelfR", (2.35, 1.95, 1.85), (1.15, 0.30, 0.08), m_plank, bevel=0.015)
    make_cyl("Telescope", (2.28, 1.88, 2.22), 0.072, 0.66, m_trim, rot_deg=(54, 0, -28))
    make_cyl("Tripod1", (2.20, 1.82, 2.03), 0.022, 0.32, m_plank, rot_deg=(12, -14, 0))
    make_cyl("Tripod2", (2.36, 1.82, 2.03), 0.022, 0.32, m_plank, rot_deg=(12, 14, 0))


# =============================================================================
# 4 CAT OUTFIT / CROWN / CAPE OVERLAYS (1024x1360 RGBA, orthographic)
# =============================================================================

def setup_overlay_camera() -> None:
    setup_render(1024, 1360, transparent=True, line_thickness=2.6, samples=16)
    # 512x680 aspect is 1:1.328125; ortho_scale = 2.65625 vertically, 2.0 horizontally
    cam_data = bpy.data.cameras.new("OverlayCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 2.65625
    cam_obj = bpy.data.objects.new("OverlayCam", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    cam_obj.location = (0.0, -3.5, 0.0)
    point_camera_at(cam_obj, (0.0, 0.0, 0.0))
    bpy.context.scene.camera = cam_obj

    add_sun("KeySun", (35.0, -16.0, 20.0), energy=2.5, color_hex="#fff7eb")
    add_area("FillArea", (3.0, -2.5, 1.5), (65.0, 0.0, 48.0), energy=45.0, size=4.0, color_hex="#f3ecff")


def build_overlay_cat_bamboo() -> None:
    """Teal-and-sage kimono haori jacket + gold cord clasp fitted to berry_char (z=+0.38..-0.35)."""
    setup_overlay_camera()
    m_teal = make_cel_material("HaoriTeal", "#3b8a82", "#1c4d49", noise_scale=24.0, noise_strength=0.06)
    m_sage = make_cel_material("HaoriSage", "#95cfa3", "#497d58")
    m_gold = make_cel_material("HaoriGold", "#f5c758", "#9e6e1e")

    # V-neck sage kimono collar covering berry's neck (z=+0.41 down to +0.10)
    make_box("LapelL", (-0.12, -0.14, 0.25), (0.12, 0.14, 0.36), m_sage, bevel=0.025, rot_deg=(0, 34, 0))
    make_box("LapelR", (0.12, -0.14, 0.25), (0.12, 0.14, 0.36), m_sage, bevel=0.025, rot_deg=(0, -34, 0))

    # Left & right open haori coat front panels (leave center belly fur strip visible!)
    make_box("PanelL", (-0.25, -0.05, 0.02), (0.34, 0.18, 0.62), m_teal, bevel=0.04, rot_deg=(0, 6, 0))
    make_box("PanelR", (0.25, -0.05, 0.02), (0.34, 0.18, 0.62), m_teal, bevel=0.04, rot_deg=(0, -6, 0))
    make_box("BackYoke", (0.0, 0.14, 0.22), (0.54, 0.12, 0.20), m_teal, bevel=0.03)

    # Flared kimono sleeves angling along arms (leaving hands/paws exposed!)
    make_cone("SleeveL", (-0.54, -0.02, 0.06), 0.20, 0.13, 0.38, m_teal, rot_deg=(0, 52, 0))
    make_cone("SleeveR", (0.54, -0.02, 0.06), 0.20, 0.13, 0.38, m_teal, rot_deg=(0, -52, 0))
    make_cyl("CuffL", (-0.65, -0.02, -0.04), 0.19, 0.05, m_sage, rot_deg=(0, 52, 0))
    make_cyl("CuffR", (0.65, -0.02, -0.04), 0.19, 0.05, m_sage, rot_deg=(0, -52, 0))

    # Gold braided cord clasp across chest + bamboo-leaf gold embroidery
    make_cyl("CordTie", (0.0, -0.18, 0.16), 0.016, 0.26, m_gold, rot_deg=(0, 90, 0))
    make_torus("GoldClasp", (0.0, -0.20, 0.16), 0.052, 0.016, m_gold, rot_deg=(90, 0, 0))
    make_sphere("ClaspGem", (0.0, -0.22, 0.16), 0.032, (1, 0.5, 1), m_sage)
    for bx, bz, rot in [(-0.28, -0.12, 24), (-0.23, -0.18, -22), (0.28, -0.12, -24), (0.23, -0.18, 22)]:
        make_sphere(f"EmbLeaf_{bx}_{bz}", (bx, -0.18, bz), 0.055, (0.32, 0.16, 1.15), m_gold, rot_deg=(0, rot, 0))


def build_overlay_cat_lychee() -> None:
    """Floral cherry-blossom pink capelet + ruby pendant + ear blossom fitted to berry_char."""
    setup_overlay_camera()
    m_pink = make_cel_material("CapePink", "#f7a6c0", "#b05e7a")
    m_blossom = make_cel_material("BlossomLight", "#ffe3ee", "#cfa0b4")
    m_gold = make_cel_material("LycheeGold", "#f5c85c", "#a3741c")
    m_ruby = make_cel_material("RubyGem", "#e03b66", "#801532")

    # Scalloped floral capelet cleanly covering berry_char's bandana (z=+0.44 down to -0.14)
    make_cone("CapeBase", (0.0, 0.02, 0.18), 0.58, 0.34, 0.48, m_pink)
    make_torus("NeckTrim", (0.0, -0.02, 0.39), 0.29, 0.044, m_blossom, rot_deg=(10, 0, 0), scale=(1.1, 0.8, 1.0))
    for i in range(9):
        ang = math.radians(-78 + i * 19.5)
        make_sphere(
            f"CapePetal_{i}",
            (0.52 * math.sin(ang), -0.34 * math.cos(ang), -0.04),
            0.125,
            (0.95, 0.60, 0.90),
            m_blossom if i % 2 == 1 else m_pink,
        )

    # Ruby brooch pendant at chest center (y~284 -> z=+0.22)
    make_torus("BroochRim", (0.0, -0.46, 0.22), 0.068, 0.018, m_gold, rot_deg=(90, 0, 0))
    make_sphere("RubyCenter", (0.0, -0.48, 0.22), 0.052, (0.9, 0.5, 1.1), m_ruby)

    # Cherry blossom flower tucked visibly beside right ear (x=+0.32, z=+0.96)
    fx, fz = (0.31, 0.96)
    for k in range(5):
        ang = k * (2.0 * math.pi / 5.0)
        make_sphere(
            f"EarPetal_{k}",
            (fx + 0.068 * math.cos(ang), -0.25, fz + 0.068 * math.sin(ang)),
            0.058,
            (1.0, 0.35, 1.0),
            m_blossom,
        )
    make_sphere("EarFlowerCore", (fx, -0.29, fz), 0.032, (1, 0.5, 1), m_gold)


def build_overlay_cat_aurora() -> None:
    """Northern-lights golden crown + shimmering teal-violet star cloak fitted to cat_glacier."""
    setup_overlay_camera()
    m_gold = make_cel_material("AurGold", "#f7cc5c", "#a3741e")
    m_aqua = make_cel_material("AurAqua", "#75f2ea", "#2a8f94", highlight_boost=1.25)
    m_cloak = make_cel_material("AurCloak", "#3d8eb5", "#3d2d73", noise_scale=18.0, noise_strength=0.07)
    m_fur = make_cel_material("AurFurTrim", "#e3f6ff", "#8fb8d0")

    # Ornate northern-lights crown sitting between ears on head top (z=+0.92..+1.24)
    make_cyl("CrownBand", (0.0, -0.08, 0.95), 0.21, 0.11, m_gold)
    for i, (cx, cz, ch) in enumerate([(-0.15, 1.05, 0.14), (-0.075, 1.09, 0.20), (0.0, 1.12, 0.25), (0.075, 1.09, 0.20), (0.15, 1.05, 0.14)]):
        make_cone(f"CrownSpike_{i}", (cx, -0.14, cz), 0.042, 0.011, ch, m_gold)
        make_sphere(f"CrownGem_{i}", (cx, -0.21, cz + ch * 0.45), 0.028, (1, 0.6, 1.2), m_aqua)
    make_sphere("CenterGem", (0.0, -0.30, 0.95), 0.048, (1.0, 0.5, 1.2), m_aqua)

    # Shimmering teal-violet open star cloak over shoulders (z=+0.44 down to -0.42)
    make_box("CloakL", (-0.38, 0.02, 0.02), (0.42, 0.18, 0.78), m_cloak, bevel=0.05, rot_deg=(0, 14, 0))
    make_box("CloakR", (0.38, 0.02, 0.02), (0.42, 0.18, 0.78), m_cloak, bevel=0.05, rot_deg=(0, -14, 0))
    make_box("CloakCollarBack", (0.0, 0.14, 0.30), (0.68, 0.16, 0.26), m_cloak, bevel=0.04)

    # Plush fur collar & continuous fur trim edges
    make_torus("FurCollar", (0.0, -0.02, 0.37), 0.35, 0.075, m_fur, rot_deg=(12, 0, 0), scale=(1.15, 0.85, 0.95))
    make_box("FurEdgeL", (-0.23, -0.10, -0.02), (0.10, 0.14, 0.74), m_fur, bevel=0.04, rot_deg=(0, 14, 0))
    make_box("FurEdgeR", (0.23, -0.10, -0.02), (0.10, 0.14, 0.74), m_fur, bevel=0.04, rot_deg=(0, -14, 0))

    # Gold clasp & aurora stars
    make_torus("CloakClasp", (0.0, -0.38, 0.26), 0.065, 0.017, m_gold, rot_deg=(90, 0, 0))
    make_sphere("ClaspAqua", (0.0, -0.41, 0.26), 0.048, (1, 0.6, 1), m_aqua)
    for sx, sz in [(-0.42, 0.04), (-0.46, -0.18), (0.42, 0.04), (0.46, -0.18)]:
        make_star_mesh(f"CloakStar_{sx}_{sz}", (sx, -0.16, sz), 0.048, 0.022, 0.02, m_gold, rot_deg=(90, 0, 0))


def build_overlay_cat_amethyst() -> None:
    """Golden crescent amethyst diadem + deep plum astral cape fitted to cat_glacier."""
    setup_overlay_camera()
    m_gold = make_cel_material("AmGold", "#f5c452", "#9e6d1a")
    m_am = make_cel_material("AmGem", "#b56eff", "#54218a", highlight_boost=1.25)
    m_plum = make_cel_material("AmCape", "#5b328a", "#2b134a")
    m_lav = make_cel_material("AmTrim", "#c8a8f2", "#7858ab")

    # Dainty crescent amethyst diadem between ears (z=+0.94..+1.22)
    make_half_arch("DiademArch", (0.0, -0.12, 0.94), 0.21, 0.024, m_gold)
    make_torus("Crescent", (0.0, -0.18, 1.18), 0.075, 0.020, m_gold, rot_deg=(90, 0, 0))
    make_sphere("DiademGem", (0.0, -0.22, 1.12), 0.052, (0.9, 0.5, 1.25), m_am)
    for sx in (-0.15, 0.15):
        make_sphere(f"SideGem_{sx}", (sx, -0.14, 1.08), 0.034, (1, 0.5, 1.2), m_am)

    # Deep plum astral cape cleanly covering cat_glacier's blue mantle (z=+0.44 down to -0.18)
    make_cone("AstralCape", (0.0, 0.04, 0.12), 0.72, 0.34, 0.56, m_plum)
    make_torus("AstralCollar", (0.0, -0.02, 0.38), 0.37, 0.068, m_lav, rot_deg=(12, 0, 0), scale=(1.15, 0.85, 0.9))

    # Gold clasp & embroidered astral stars clearly proud of the cone surface
    make_torus("AstralClasp", (0.0, -0.46, 0.22), 0.068, 0.018, m_gold, rot_deg=(90, 0, 0))
    make_sphere("AstralGem", (0.0, -0.48, 0.22), 0.048, (1, 0.5, 1.1), m_am)
    for sx, sz in [(-0.46, 0.04), (0.46, 0.04), (-0.28, -0.04), (0.28, -0.04)]:
        make_star_mesh(f"GoldStar_{sx}", (sx, -0.62, sz), 0.045, 0.020, 0.02, m_gold, rot_deg=(90, 0, 0))


# =============================================================================
# DISPATCHER
# =============================================================================

BACKDROP_BUILDERS = {
    "home_matcha_veranda": build_home_matcha_veranda,
    "home_berry_patisserie": build_home_berry_patisserie,
    "home_starlight_observatory": build_home_starlight_observatory,
}

ITEM_BUILDERS = {
    "furn_pastel_sofa": build_furn_pastel_sofa,
    "furn_bookshelf_nook": build_furn_bookshelf_nook,
    "furn_window_hammock": build_furn_window_hammock,
    "furn_tea_table": build_furn_tea_table,
    "furn_royal_canopy": build_furn_royal_canopy,
    "scratch_sisal_post": build_scratch_sisal_post,
    "scratch_cactus_tower": build_scratch_cactus_tower,
    "scratch_mushroom_house": build_scratch_mushroom_house,
    "scratch_celestial_castle": build_scratch_celestial_castle,
    "toy_yarn_ball": build_toy_yarn_ball,
    "toy_feather_wand": build_toy_feather_wand,
    "toy_plush_mouse": build_toy_plush_mouse,
    "toy_fish_pillow": build_toy_fish_pillow,
    "toy_laser_orb": build_toy_laser_orb,
}

OVERLAY_BUILDERS = {
    "cat_bamboo": build_overlay_cat_bamboo,
    "cat_lychee": build_overlay_cat_lychee,
    "cat_aurora": build_overlay_cat_aurora,
    "cat_amethyst": build_overlay_cat_amethyst,
}


def render_to(out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.context.scene.render.filepath = str(out_path)
    bpy.ops.render.render(write_still=True)


def parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Blender 4.5 cel-shaded asset renderer")
    parser.add_argument("--raw-dir", type=Path, default=DEFAULT_RAW_DIR)
    parser.add_argument("--group", choices=("backdrops", "items", "overlays", "all"), default="all")
    parser.add_argument("--only", nargs="*", default=None)
    return parser.parse_args(argv)


def main() -> None:
    args = parse_args()
    raw_dir: Path = args.raw_dir
    wanted = set(args.only) if args.only else None

    if args.group in ("backdrops", "all"):
        for bg_id, builder in BACKDROP_BUILDERS.items():
            if wanted and bg_id not in wanted:
                continue
            clear_scene()
            builder()
            out = raw_dir / "home_bgs" / f"{bg_id}_raw.png"
            print(f"[BLENDER] Rendering backdrop {bg_id} -> {out}")
            render_to(out)

    if args.group in ("items", "all"):
        for item_id, builder in ITEM_BUILDERS.items():
            if wanted and item_id not in wanted:
                continue
            clear_scene()
            setup_render(1024, 1024, transparent=True, line_thickness=2.4, samples=16)
            builder()
            out = raw_dir / "home_items" / f"{item_id}_raw.png"
            print(f"[BLENDER] Rendering item {item_id} -> {out}")
            render_to(out)

    if args.group in ("overlays", "all"):
        for cat_id, builder in OVERLAY_BUILDERS.items():
            if wanted and cat_id not in wanted:
                continue
            clear_scene()
            builder()
            out = raw_dir / "cat_overlays" / f"{cat_id}_overlay.png"
            print(f"[BLENDER] Rendering overlay {cat_id} -> {out}")
            render_to(out)


if __name__ == "__main__":
    main()
