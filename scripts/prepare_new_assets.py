"""
Cutout, interior pocket removal, normalization, backdrop resizing, and strict QA
for the 34 new assets in Кото-Лапки (Three Cats Gacha):
  - 15 new cat portraits: src/assets/cats/{cat_id}_char.webp (512x680 RGBA)
  - 15 home furnishings:  src/assets/home/{item_id}.webp (512x512 RGBA)
  - 4 room backdrops:     src/assets/home/{home_id}_bg.webp (780x585 RGB)
"""

from __future__ import annotations

import argparse
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Sequence, Tuple

import cv2
import numpy as np
from PIL import Image

ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_CATS_DIR = ROOT_DIR / "src" / "assets" / "cats"
OUT_HOME_DIR = ROOT_DIR / "src" / "assets" / "home"

CAT_W = 512
CAT_H = 680
CAT_MAX_W = 476.0
CAT_MAX_H = 640.0
CAT_BOTTOM_MARGIN = 20.0

ITEM_SIZE = 512
ITEM_MAX_W = 472.0
ITEM_MAX_H = 472.0
ITEM_BOTTOM_MARGIN = 20.0

BG_W = 780
BG_H = 585

LIGHT_FUR_CATS = {"cat_glacier", "cat_breeze", "cat_aurora"}

# Optional per-asset manual pocket seed overrides in normalized or raw coords if ever needed
POCKET_SEEDS: Dict[str, List[Tuple[int, int]]] = {}


def remove_interior_white_pockets(
    rgb: np.ndarray,
    bg_hard: np.ndarray,
    is_light_fur: bool = False,
    pocket_seeds: Optional[Sequence[Tuple[int, int]]] = None,
) -> np.ndarray:
    """
    Remove enclosed near-white background pockets trapped inside dark ink
    outlines (e.g., between arms and torso, legs, furniture arches/legs,
    scratcher gaps) while preserving shaded white/cream fur and highlights.
    """
    mn = rgb.min(axis=2)
    mx = rgb.max(axis=2)
    lum = rgb.mean(axis=2).astype(np.float32)

    if is_light_fur:
        candidate = (~bg_hard) & (mn >= 246) & ((mx - mn) <= 8)
    else:
        candidate = (~bg_hard) & (mn >= 242) & ((mx - mn) <= 14)

    num_cc, cc_labels, cc_stats, _ = cv2.connectedComponentsWithStats(
        candidate.astype(np.uint8), connectivity=4
    )
    if num_cc <= 1:
        return bg_hard

    updated_bg = bg_hard.copy()
    k3 = np.ones((3, 3), dtype=np.uint8)
    k5 = np.ones((5, 5), dtype=np.uint8)

    # Seed overrides if provided
    if pocket_seeds:
        h, w = bg_hard.shape
        for sx, sy in pocket_seeds:
            if 0 <= sx < w and 0 <= sy < h:
                lbl = int(cc_labels[sy, sx])
                if lbl > 0:
                    updated_bg |= cc_labels == lbl

    flat_white_mask = (mn >= 247) & ((mx - mn) <= 7)

    for lbl in range(1, num_cc):
        area = int(cc_stats[lbl, cv2.CC_STAT_AREA])
        if area < 40:
            continue

        x, y, bw, bh, _ = [int(v) for v in cc_stats[lbl]]
        pad = 4
        x0 = max(0, x - pad)
        y0 = max(0, y - pad)
        x1 = min(rgb.shape[1], x + bw + pad)
        y1 = min(rgb.shape[0], y + bh + pad)

        comp_roi = cc_labels[y0:y1, x0:x1] == lbl
        dil_roi = cv2.dilate(comp_roi.astype(np.uint8), k5) > 0
        ring_roi = dil_roi & (~comp_roi) & (~bg_hard[y0:y1, x0:x1])

        ring_count = int(np.sum(ring_roi))
        if ring_count == 0:
            continue

        ring_lum = lum[y0:y1, x0:x1][ring_roi]
        dark_border_ratio = float(np.mean(ring_lum < 135.0))
        flat_ratio = float(np.mean(flat_white_mask[y0:y1, x0:x1][comp_roi]))

        # Also check 1px tight border for crisp dark ink line
        dil_tight = cv2.dilate(comp_roi.astype(np.uint8), k3) > 0
        tight_ring = dil_tight & (~comp_roi) & (~bg_hard[y0:y1, x0:x1])
        tight_dark_ratio = (
            float(np.mean(lum[y0:y1, x0:x1][tight_ring] < 145.0))
            if np.any(tight_ring)
            else dark_border_ratio
        )
        effective_dark = max(dark_border_ratio, tight_dark_ratio)

        if is_light_fur:
            # Strict rule for light-coated cats so shaded cream/ice-blue fur is never pierced
            is_pocket = (area >= 60 and flat_ratio >= 0.80 and effective_dark >= 0.55) or (
                area >= 220 and flat_ratio >= 0.90 and effective_dark >= 0.42
            )
        else:
            is_pocket = (area >= 40 and flat_ratio >= 0.68 and effective_dark >= 0.45) or (
                area >= 180 and flat_ratio >= 0.82 and effective_dark >= 0.28
            )

        if is_pocket:
            updated_bg[y0:y1, x0:x1] |= comp_roi

    return updated_bg


def cutout_rgba(
    src_path: Path,
    asset_key: str,
    is_light_fur: bool = False,
    pocket_seeds: Optional[Sequence[Tuple[int, int]]] = None,
) -> np.ndarray:
    """
    Border-seeded near-white flood-fill cutout + interior enclosed white-pocket
    removal + whisker-safe speckle removal + strict 1.5px exterior white
    decontamination. Returns uint8 RGBA array (H, W, 4).
    """
    rgb = np.array(Image.open(src_path).convert("RGB"), dtype=np.uint8)
    mn = rgb.min(axis=2)
    mx = rgb.max(axis=2)

    near_white = ((mn >= 238) & ((mx - mn) <= 18)).astype(np.uint8)
    num_bg, bg_labels, bg_stats, _ = cv2.connectedComponentsWithStats(
        near_white, connectivity=4
    )
    border_labels = (
        set(np.unique(bg_labels[0, :]).tolist())
        | set(np.unique(bg_labels[-1, :]).tolist())
        | set(np.unique(bg_labels[:, 0]).tolist())
        | set(np.unique(bg_labels[:, -1]).tolist())
    )
    border_labels.discard(0)

    seeds = list(pocket_seeds or []) + POCKET_SEEDS.get(asset_key, [])
    for sx, sy in seeds:
        if 0 <= sx < rgb.shape[1] and 0 <= sy < rgb.shape[0]:
            lbl = int(bg_labels[sy, sx])
            if lbl != 0 and bg_stats[lbl, cv2.CC_STAT_AREA] < 50000:
                border_labels.add(lbl)

    bg_hard = np.isin(bg_labels, list(border_labels))
    bg_hard = remove_interior_white_pockets(
        rgb, bg_hard, is_light_fur=is_light_fur, pocket_seeds=seeds
    )
    fg_hard = (~bg_hard).astype(np.uint8)

    # Whisker-safe speckle removal
    num_fg, fg_labels, fg_stats, _ = cv2.connectedComponentsWithStats(
        fg_hard, connectivity=8
    )
    if num_fg > 1:
        areas = fg_stats[1:, cv2.CC_STAT_AREA]
        main_label = int(np.argmax(areas)) + 1
        main_mask = (fg_labels == main_label).astype(np.uint8)
        dilate_kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (57, 57))
        main_envelope = cv2.dilate(main_mask, dilate_kernel) > 0

        keep_mask = np.zeros_like(fg_hard, dtype=bool)
        keep_mask |= fg_labels == main_label
        for lbl in range(1, num_fg):
            if lbl == main_label:
                continue
            comp = fg_labels == lbl
            if fg_stats[lbl, cv2.CC_STAT_AREA] >= 120 or np.any(comp & main_envelope):
                keep_mask |= comp
        fg_hard = keep_mask.astype(np.uint8)
        bg_hard = ~keep_mask

    dist_to_bg = cv2.distanceTransform(fg_hard, cv2.DIST_L2, 3)

    lum = rgb.mean(axis=2).astype(np.float32)
    core_mask = dist_to_bg > 1.8
    core_lum = np.where(core_mask, lum, 0.0).astype(np.float32)
    core_cnt = core_mask.astype(np.float32)
    k5 = np.ones((5, 5), dtype=np.float32)
    sum_lum = cv2.filter2D(core_lum, -1, k5, borderType=cv2.BORDER_REPLICATE)
    sum_cnt = cv2.filter2D(core_cnt, -1, k5, borderType=cv2.BORDER_REPLICATE)
    local_ref_lum = np.where(
        sum_cnt > 0.5, sum_lum / np.maximum(sum_cnt, 1.0), 145.0
    )
    local_ref_lum = np.clip(local_ref_lum, 60.0, 200.0)

    alpha = fg_hard.astype(np.float32)
    rim_mask = (fg_hard > 0) & (dist_to_bg <= 1.5)
    rim_alpha = np.clip(
        (255.0 - lum) / np.maximum(255.0 - local_ref_lum, 45.0),
        0.0,
        1.0,
    )
    alpha = np.where(rim_mask & (lum > local_ref_lum), rim_alpha, alpha)
    alpha = np.where(bg_hard, 0.0, alpha)

    out_rgb = rgb.astype(np.float32).copy()
    trans_mask = (alpha > 0.0) & (alpha < 0.999)
    a3 = alpha[..., None]
    decontaminated = np.clip(
        (out_rgb - (1.0 - a3) * 255.0) / np.maximum(a3, 0.12),
        0.0,
        255.0,
    )
    out_rgb = np.where(trans_mask[..., None], decontaminated, out_rgb)
    out_rgb = np.where((alpha <= 0.0)[..., None], 0.0, out_rgb)

    return np.dstack(
        [
            np.round(out_rgb).clip(0, 255).astype(np.uint8),
            np.round(alpha * 255.0).clip(0, 255).astype(np.uint8),
        ]
    )


def warp_rgba_premultiplied(
    rgba: np.ndarray,
    matrix_2x3: np.ndarray,
    out_w: int,
    out_h: int,
) -> np.ndarray:
    a = rgba[..., 3:4].astype(np.float32) / 255.0
    rgb_pm = rgba[..., :3].astype(np.float32) * a
    pm = np.concatenate([rgb_pm, a], axis=2)

    warped_pm = cv2.warpAffine(
        pm,
        matrix_2x3,
        (out_w, out_h),
        flags=cv2.INTER_AREA if (matrix_2x3[0, 0] < 0.9) else cv2.INTER_LINEAR,
        borderMode=cv2.BORDER_CONSTANT,
        borderValue=(0.0, 0.0, 0.0, 0.0),
    )

    wa = np.clip(warped_pm[..., 3:4], 0.0, 1.0)
    wrgb = np.where(wa > 1e-4, warped_pm[..., :3] / np.maximum(wa, 1e-4), 0.0)
    wrgb = np.where(wa <= 1.0 / 510.0, 0.0, wrgb)

    return np.concatenate(
        [
            np.round(wrgb).clip(0, 255).astype(np.uint8),
            np.round(wa * 255.0).clip(0, 255).astype(np.uint8),
        ],
        axis=2,
    )


def normalize_sprite(
    rgba: np.ndarray,
    out_w: int,
    out_h: int,
    max_w: float,
    max_h: float,
    bottom_margin: float,
) -> np.ndarray:
    ys, xs = np.where(rgba[..., 3] >= 12)
    if len(xs) == 0:
        raise ValueError("Cannot normalize empty sprite (0 foreground pixels)")
    x0, x1 = int(xs.min()), int(xs.max())
    y0, y1 = int(ys.min()), int(ys.max())
    cw = float(x1 - x0 + 1)
    ch = float(y1 - y0 + 1)

    scale = min(max_w / cw, max_h / ch)
    src_cx = (x0 + x1 + 1) * 0.5
    src_bottom = float(y1 + 1)

    dst_cx = out_w * 0.5
    dst_bottom = out_h - bottom_margin

    m = np.float32(
        [
            [scale, 0.0, dst_cx - scale * src_cx],
            [0.0, scale, dst_bottom - scale * src_bottom],
        ]
    )
    return warp_rgba_premultiplied(rgba, m, out_w, out_h)


def qa_check_sprite_rgba(
    rgba: np.ndarray,
    expected_w: int,
    expected_h: int,
    name: str,
) -> List[str]:
    """
    Validate sprite dimensions, clean outer borders/corners, outer 12px ring
    mean alpha < 0.12, transparentRatio >= 0.15, fgArea / (W*H) >= 0.12,
    zero exterior white halo over #1a1423, and zero large opaque pure-white
    flat interior pockets (area >= 250).
    Returns a list of error messages (empty list == PASS).
    """
    errors: List[str] = []
    h, w, c = rgba.shape
    if (w, h, c) != (expected_w, expected_h, 4):
        errors.append(f"{name}: expected {(expected_w, expected_h, 4)}, got {(w, h, c)}")
        return errors

    alpha = rgba[..., 3]

    if int(alpha[:2, :].max()) != 0:
        errors.append(f"{name}: top 2px border non-zero alpha ({int(alpha[:2, :].max())})")
    if int(alpha[-2:, :].max()) != 0:
        errors.append(f"{name}: bottom 2px border non-zero alpha ({int(alpha[-2:, :].max())})")
    if int(alpha[:, :2].max()) != 0:
        errors.append(f"{name}: left 2px border non-zero alpha ({int(alpha[:, :2].max())})")
    if int(alpha[:, -2:].max()) != 0:
        errors.append(f"{name}: right 2px border non-zero alpha ({int(alpha[:, -2:].max())})")
    for cy, cx in [(0, 0), (0, w - 1), (h - 1, 0), (h - 1, w - 1)]:
        if int(alpha[cy, cx]) != 0:
            errors.append(f"{name}: corner ({cx},{cy}) non-zero")

    ring_mask = np.zeros((h, w), dtype=bool)
    ring_mask[:12, :] = True
    ring_mask[-12:, :] = True
    ring_mask[:, :12] = True
    ring_mask[:, -12:] = True
    ring_mean_alpha = float(np.mean(alpha[ring_mask].astype(np.float32) / 255.0))
    if ring_mean_alpha >= 0.12:
        errors.append(f"{name}: outer 12px ring mean alpha {ring_mean_alpha:.3f} >= 0.12")

    transparent_ratio = float(np.mean(alpha < 16))
    if transparent_ratio < 0.15:
        errors.append(f"{name}: transparentRatio {transparent_ratio:.3f} < 0.15")

    fg_area = int(np.sum(alpha >= 16))
    fg_ratio = fg_area / float(w * h)
    if fg_ratio < 0.12:
        errors.append(f"{name}: fgArea/(W*H) {fg_ratio:.3f} < 0.12 (subject too small/eroded)")

    ys, xs = np.where(alpha >= 16)
    if len(xs) == 0:
        errors.append(f"{name}: empty alpha mask")
        return errors

    # Check exterior white halo over #1a1423
    a_f = alpha.astype(np.float32) / 255.0
    bg_dark = np.array([26.0, 20.0, 35.0], dtype=np.float32)
    comp = rgba[..., :3].astype(np.float32) * a_f[..., None] + bg_dark * (1.0 - a_f[..., None])

    fg_bin = (alpha > 0).astype(np.uint8)
    dist = cv2.distanceTransform(fg_bin, cv2.DIST_L2, 3)
    ext_rim = (alpha > 0) & (dist <= 1.5)
    ext_trans = ext_rim & (alpha < 255)
    if np.any(ext_trans):
        max_comp_min_rgb = float(comp[ext_trans].min(axis=1).max())
        if max_comp_min_rgb >= 190.0:
            errors.append(
                f"{name}: white exterior halo over #1a1423 (max min_rgb={max_comp_min_rgb:.1f})"
            )

    rim1_opaque = (alpha == 255) & (dist <= 1.0)
    if np.any(rim1_opaque):
        rim_min_rgb = rgba[..., :3][rim1_opaque].min(axis=1)
        bright_count = int(np.sum(rim_min_rgb >= 245))
        if bright_count > 0:
            errors.append(
                f"{name}: {bright_count} opaque near-white pixels on outer 1px perimeter"
            )

    # Check for large opaque flat-white interior pockets (area >= 250)
    mn = rgba[..., :3].min(axis=2)
    mx = rgba[..., :3].max(axis=2)
    flat_white_opaque = ((alpha >= 200) & (mn >= 248) & ((mx - mn) <= 6)).astype(np.uint8)
    num_fw, _, fw_stats, _ = cv2.connectedComponentsWithStats(flat_white_opaque, connectivity=4)
    if num_fw > 1:
        max_fw_area = int(fw_stats[1:, cv2.CC_STAT_AREA].max())
        if max_fw_area >= 250:
            errors.append(
                f"{name}: large opaque pure-white interior pocket detected (area={max_fw_area} >= 250)"
            )

    return errors


def save_webp_rgba(rgba: np.ndarray, out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(rgba, mode="RGBA").save(
        out_path,
        format="WEBP",
        quality=92,
        method=6,
        lossless=False,
    )


def prepare_room_backdrop(src_path: Path, out_path: Path) -> Tuple[int, int]:
    """
    Bypass cutout_rgba() completely for opaque room backdrops:
    center-crop to 4:3 and Lanczos-resize to 780x585 RGB WebP (quality=90).
    """
    img = Image.open(src_path).convert("RGB")
    sw, sh = img.size
    target_aspect = BG_W / float(BG_H)
    src_aspect = sw / float(sh)

    if src_aspect > target_aspect:
        new_w = int(round(sh * target_aspect))
        left = (sw - new_w) // 2
        img = img.crop((left, 0, left + new_w, sh))
    elif src_aspect < target_aspect:
        new_h = int(round(sw / target_aspect))
        top = (sh - new_h) // 2
        img = img.crop((0, top, sw, top + new_h))

    resized = img.resize((BG_W, BG_H), Image.Resampling.LANCZOS)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    resized.save(out_path, format="WEBP", quality=90, method=6)
    return resized.size


def qa_check_backdrop(out_path: Path, name: str) -> List[str]:
    errors: List[str] = []
    if not out_path.exists():
        return [f"{name}: missing file {out_path}"]
    img = Image.open(out_path).convert("RGB")
    arr = np.array(img, dtype=np.uint8)
    h, w, c = arr.shape
    if (w, h, c) != (BG_W, BG_H, 3):
        errors.append(f"{name}: expected {(BG_W, BG_H, 3)}, got {(w, h, c)}")
    if float(arr.std()) < 15.0:
        errors.append(f"{name}: low visual variance std={arr.std():.2f}")
    return errors


def load_or_cutout_rgba(
    src_path: Path,
    asset_key: str,
    is_light_fur: bool = False,
) -> np.ndarray:
    """
    If src_path already carries a clean transparent RGBA alpha channel
    (e.g., Blender film_transparent=True render or composited cat sprite),
    preserve its native alpha directly; otherwise run white-backdrop cutout_rgba().
    """
    img = Image.open(src_path)
    if img.mode == "RGBA":
        arr = np.array(img, dtype=np.uint8)
        alpha = arr[..., 3]
        if int(alpha[:2, :].max()) == 0 and float(np.mean(alpha < 16)) >= 0.15:
            # Zero RGB on fully transparent pixels for clean WebP compression
            arr = arr.copy()
            arr[alpha == 0, :3] = 0
            return arr
    return cutout_rgba(src_path, asset_key, is_light_fur=is_light_fur)


def process_cat_sprite(src_path: Path, out_path: Path, cat_id: str) -> Tuple[bool, List[str], str]:
    is_light = cat_id in LIGHT_FUR_CATS
    raw_rgba = load_or_cutout_rgba(src_path, cat_id, is_light_fur=is_light)
    norm_rgba = normalize_sprite(
        raw_rgba, CAT_W, CAT_H, CAT_MAX_W, CAT_MAX_H, CAT_BOTTOM_MARGIN
    )
    save_webp_rgba(norm_rgba, out_path)
    check = np.array(Image.open(out_path).convert("RGBA"), dtype=np.uint8)
    errors = qa_check_sprite_rgba(check, CAT_W, CAT_H, cat_id)
    alpha = check[..., 3]
    fg_ratio = float(np.sum(alpha >= 16)) / float(CAT_W * CAT_H)
    tr_ratio = float(np.mean(alpha < 16))
    summary = f"{cat_id}: 512x680 fg={fg_ratio:.2f} transp={tr_ratio:.2f}"
    return len(errors) == 0, errors, summary


def process_furnishing_sprite(src_path: Path, out_path: Path, item_id: str) -> Tuple[bool, List[str], str]:
    raw_rgba = load_or_cutout_rgba(src_path, item_id, is_light_fur=False)
    norm_rgba = normalize_sprite(
        raw_rgba, ITEM_SIZE, ITEM_SIZE, ITEM_MAX_W, ITEM_MAX_H, ITEM_BOTTOM_MARGIN
    )
    save_webp_rgba(norm_rgba, out_path)
    check = np.array(Image.open(out_path).convert("RGBA"), dtype=np.uint8)
    errors = qa_check_sprite_rgba(check, ITEM_SIZE, ITEM_SIZE, item_id)
    alpha = check[..., 3]
    fg_ratio = float(np.sum(alpha >= 16)) / float(ITEM_SIZE * ITEM_SIZE)
    tr_ratio = float(np.mean(alpha < 16))
    summary = f"{item_id}: 512x512 fg={fg_ratio:.2f} transp={tr_ratio:.2f}"
    return len(errors) == 0, errors, summary


def build_contact_sheet(
    items: Sequence[Tuple[str, Path]],
    out_path: Path,
    cols: int = 5,
    cell_w: int = 240,
    cell_h: int = 280,
    bg_rgb: Tuple[int, int, int] = (26, 20, 35),
) -> Path:
    rows = max(1, (len(items) + cols - 1) // cols)
    sheet = Image.new("RGB", (cols * cell_w, rows * cell_h), bg_rgb)
    for idx, (label, path) in enumerate(items):
        if not path.exists():
            continue
        r = idx // cols
        c = idx % cols
        im = Image.open(path).convert("RGBA")
        im.thumbnail((cell_w - 16, cell_h - 32), Image.Resampling.LANCZOS)
        ox = c * cell_w + (cell_w - im.width) // 2
        oy = r * cell_h + (cell_h - 24 - im.height) // 2
        sheet.paste(im, (ox, oy), im)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, format="PNG")
    return out_path


def recolor_eyes_in_rois(
    rgb: np.ndarray,
    centers: Sequence[Tuple[int, int]],
    target_hue_deg: float,
    sat_boost: float = 1.25,
    radius: int = 22,
) -> np.ndarray:
    out = rgb.copy()
    hsv = cv2.cvtColor(out, cv2.COLOR_RGB2HSV).astype(np.float32)
    h_img, w_img = out.shape[:2]
    yy, xx = np.ogrid[:h_img, :w_img]
    eye_roi = np.zeros((h_img, w_img), dtype=bool)
    for cx, cy in centers:
        eye_roi |= ((xx - cx) ** 2 + (yy - cy) ** 2) <= radius ** 2

    # Iris pixels only: colored (sat > 50) and not pitch-black pupil (val > 52)
    iris = eye_roi & (hsv[..., 1] > 50.0) & (hsv[..., 2] > 52.0)
    hsv[..., 0] = np.where(iris, target_hue_deg / 2.0, hsv[..., 0])
    hsv[..., 1] = np.where(iris, np.clip(hsv[..., 1] * sat_boost, 105.0, 235.0), hsv[..., 1])
    hsv[..., 2] = np.where(iris, np.clip(hsv[..., 2] * 1.06, 0.0, 245.0), hsv[..., 2])
    return cv2.cvtColor(hsv.clip(0, 255).astype(np.uint8), cv2.COLOR_HSV2RGB)


def tint_fur_preserving_ink(
    rgb: np.ndarray,
    alpha: np.ndarray,
    target_rgb: Tuple[float, float, float],
    strength_map: np.ndarray,
) -> np.ndarray:
    """
    Smoothly tint fur luminance toward target_rgb while preserving dark ink
    outlines and painterly shading contrast — capped below pure #FFFFFF so
    bright cream/pearl bellies retain soft cel shading without flat white patches.
    """
    f = rgb.astype(np.float32) / 255.0
    lum = (0.299 * f[..., 0] + 0.587 * f[..., 1] + 0.114 * f[..., 2])[..., None]
    t = np.array(target_rgb, dtype=np.float32).reshape(1, 1, 3) / 255.0
    # Preserve ink (lum < 0.28)
    ink_keep = np.clip((lum[..., 0] - 0.22) / 0.20, 0.0, 1.0)
    w = (strength_map * ink_keep * (alpha > 16).astype(np.float32))[..., None]
    # Scale by gentle normalized luminance (never > 0.985 so shading never clips flat white)
    shaded = np.clip(t * (0.22 + 0.78 * lum), 0.0, 0.96)
    blended = f * (1.0 - w) + shaded * w
    return np.round(blended * 255.0).clip(0, 255).astype(np.uint8)


def composite_rgba_over(base_rgba: np.ndarray, over_rgba: np.ndarray) -> np.ndarray:
    ba = base_rgba[..., 3:4].astype(np.float32) / 255.0
    oa = over_rgba[..., 3:4].astype(np.float32) / 255.0
    br = base_rgba[..., :3].astype(np.float32)
    orr = over_rgba[..., :3].astype(np.float32)
    out_a = oa + ba * (1.0 - oa)
    out_rgb = np.where(
        out_a > 1e-4,
        (orr * oa + br * ba * (1.0 - oa)) / np.maximum(out_a, 1e-4),
        0.0,
    )
    return np.concatenate(
        [
            np.round(out_rgb).clip(0, 255).astype(np.uint8),
            np.round(out_a * 255.0).clip(0, 255).astype(np.uint8),
        ],
        axis=2,
    )


def load_overlay_512(overlay_path: Path, shift_y: int = 0) -> np.ndarray:
    im = Image.open(overlay_path).convert("RGBA").resize((CAT_W, CAT_H), Image.Resampling.LANCZOS)
    arr = np.array(im, dtype=np.uint8)
    if shift_y != 0:
        shifted = np.zeros_like(arr)
        if shift_y > 0:
            shifted[shift_y:, :] = arr[:-shift_y, :]
        else:
            shifted[:shift_y, :] = arr[-shift_y:, :]
        return shifted
    return arr


def compose_four_cats(raw_dir: Path) -> None:
    """
    Craft the 4 remaining cats (cat_bamboo, cat_lychee, cat_aurora, cat_amethyst)
    by combining hand-illustrated cel-shaded cat fur/face/paws with coat & eye
    recoloring, breed markings, and Blender cel-shaded + Freestyle outfit overlays.
    """
    ov_dir = raw_dir / "cat_overlays"
    cats_raw = raw_dir / "cats"
    cats_raw.mkdir(parents=True, exist_ok=True)

    berry = np.array(Image.open(OUT_CATS_DIR / "berry_char.webp").convert("RGBA"), dtype=np.uint8)
    glacier = np.array(Image.open(OUT_CATS_DIR / "cat_glacier_char.webp").convert("RGBA"), dtype=np.uint8)

    h, w = CAT_H, CAT_W
    yy, xx = np.mgrid[:h, :w]

    # Color-accurate feature masks on berry_char (never circular fur rings!)
    b_r = berry[..., 0].astype(np.int16)
    b_g = berry[..., 1].astype(np.int16)
    b_b = berry[..., 2].astype(np.int16)
    berry_hsv = cv2.cvtColor(berry[..., :3], cv2.COLOR_RGB2HSV)
    berry_pink_feat = (yy < 215) & ((b_r - b_g) > 16) & ((b_r - b_b) > 8)
    berry_eye_iris = (
        (
            (((xx - 199) ** 2 + (yy - 166) ** 2) <= 23 ** 2)
            | (((xx - 312) ** 2 + (yy - 165) ** 2) <= 23 ** 2)
        )
        & (berry_hsv[..., 1] > 45)
    )
    berry_belly = np.exp(-(((xx - 256) / 76.0) ** 2 + ((yy - 440) / 120.0) ** 2))
    berry_coat_mask = (~berry_pink_feat & ~berry_eye_iris).astype(np.float32)

    # Smoothly inpaint berry_char's red bandana & bell using surrounding fur so zero red peeks under kimono/capelet
    bandana_px = (yy >= 228) & (yy <= 375) & ((b_r - b_g) > 22) & ((b_r - b_b) > 15)
    bell_px = (yy >= 255) & (yy <= 325) & (xx >= 225) & (xx <= 288) & ((b_r - b_b) > 30)
    inpaint_mask_b = cv2.dilate((bandana_px | bell_px).astype(np.uint8), np.ones((5, 5), np.uint8))
    berry_clean_rgb = cv2.inpaint(berry[..., :3], inpaint_mask_b, 9, cv2.INPAINT_TELEA)

    # Curved chin/jawline mask (only lower face/whisker pad, NOT upper ears/head!)
    chin_curve = 242.0 - 0.0022 * ((xx - 256) ** 2)
    chin_mask = (yy >= 175) & (yy < chin_curve) & (np.abs(xx - 256) < 110) & (berry[..., 3] > 20)

    # ------------------------------------------------------------------
    # 1. cat_bamboo: Cream-and-sage Bengal + jade eyes + teal kimono haori
    # ------------------------------------------------------------------
    b_rgb = berry_clean_rgb.copy()
    sage_strength = berry_coat_mask * (0.88 - 0.45 * berry_belly)
    b_rgb = tint_fur_preserving_ink(b_rgb, berry[..., 3], (182, 204, 158), sage_strength)
    b_rgb = tint_fur_preserving_ink(
        b_rgb, berry[..., 3], (238, 232, 204), berry_coat_mask * berry_belly * 0.85
    )
    spots_mask = np.zeros((h, w), dtype=np.float32)
    for sx, sy, r in [
        (110, 380, 11), (90, 405, 10), (402, 380, 11), (422, 405, 10),
        (162, 520, 12), (180, 560, 11), (350, 520, 12), (332, 560, 11),
        (225, 86, 8), (287, 86, 8), (256, 72, 9),
    ]:
        dist2 = ((xx - sx) ** 2 + (yy - sy) ** 2).astype(np.float32)
        spots_mask = np.maximum(spots_mask, np.exp(-dist2 / (r * r)))
    spots_mask *= berry_coat_mask * (berry[..., 3] > 200) * (1.0 - berry_belly)
    b_rgb = tint_fur_preserving_ink(b_rgb, berry[..., 3], (96, 128, 88), spots_mask * 0.72)
    b_rgb = recolor_eyes_in_rois(b_rgb, [(199, 166), (312, 165)], target_hue_deg=142.0, sat_boost=1.35, radius=23)

    bamboo_base = np.dstack([b_rgb, berry[..., 3]])
    bamboo_ov = load_overlay_512(ov_dir / "cat_bamboo_overlay.png", shift_y=12)
    bamboo_comp = composite_rgba_over(bamboo_base, bamboo_ov)
    bamboo_comp = np.where(chin_mask[..., None], bamboo_base, bamboo_comp)
    Image.fromarray(bamboo_comp, mode="RGBA").save(cats_raw / "cat_bamboo_raw.png")

    # ------------------------------------------------------------------
    # 2. cat_lychee: Pearl-pink coat + magenta eyes + cherry-blossom capelet
    # ------------------------------------------------------------------
    l_rgb = berry_clean_rgb.copy()
    rose_strength = berry_coat_mask * (0.90 - 0.30 * berry_belly)
    l_rgb = tint_fur_preserving_ink(l_rgb, berry[..., 3], (242, 194, 210), rose_strength)
    l_rgb = tint_fur_preserving_ink(
        l_rgb, berry[..., 3], (248, 224, 232), berry_coat_mask * berry_belly * 0.90
    )
    l_rgb = recolor_eyes_in_rois(l_rgb, [(199, 166), (312, 165)], target_hue_deg=332.0, sat_boost=1.45, radius=23)

    lychee_base = np.dstack([l_rgb, berry[..., 3]])
    lychee_ov = load_overlay_512(ov_dir / "cat_lychee_overlay.png", shift_y=10)
    lychee_comp = composite_rgba_over(lychee_base, lychee_ov)
    # Keep chin over capelet collar while preserving ear flower at y < 160
    lychee_comp = np.where(chin_mask[..., None], lychee_base, lychee_comp)
    Image.fromarray(lychee_comp, mode="RGBA").save(cats_raw / "cat_lychee_raw.png")

    # ------------------------------------------------------------------
    # Common masks on cat_glacier_char.webp (used cleanly by aurora & amethyst!)
    # ------------------------------------------------------------------
    g_r = glacier[..., 0].astype(np.int16)
    g_g = glacier[..., 1].astype(np.int16)
    g_b = glacier[..., 2].astype(np.int16)
    gl_hsv = cv2.cvtColor(glacier[..., :3], cv2.COLOR_RGB2HSV)
    gl_pink_feat = (yy < 220) & ((g_r - g_g) > 15) & ((g_r - g_b) > 8)
    gl_eye_iris = (
        (
            (((xx - 195) ** 2 + (yy - 169) ** 2) <= 23 ** 2)
            | (((xx - 316) ** 2 + (yy - 169) ** 2) <= 23 ** 2)
        )
        & (gl_hsv[..., 1] > 45)
    )
    gl_clean = glacier.copy()
    # Replace glacier's blue mantle AND its dark edge outline on shoulders cleanly before inpainting
    blue_cape = (yy >= 224) & (yy <= 405) & ((g_b - g_r) > 14) & (glacier[..., 3] > 20)
    inpaint_mask_g = cv2.dilate(blue_cape.astype(np.uint8), np.ones((11, 11), np.uint8))
    # Clear dark pixels inside inpaint mask so TELEA never smears dark outline onto shoulders
    gl_pre = glacier[..., :3].copy()
    gl_pre[inpaint_mask_g > 0] = np.array([228, 228, 232], dtype=np.uint8)
    gl_clean[..., :3] = cv2.inpaint(gl_pre, inpaint_mask_g, 9, cv2.INPAINT_TELEA)

    gl_coat_mask = (~gl_pink_feat & ~gl_eye_iris).astype(np.float32)
    gl_belly = np.exp(-(((xx - 256) / 76.0) ** 2 + ((yy - 455) / 110.0) ** 2))
    gl_chin_curve = 244.0 - 0.0020 * ((xx - 256) ** 2)
    gl_chin = (yy >= 175) & (yy < gl_chin_curve) & (np.abs(xx - 256) < 115) & (gl_clean[..., 3] > 20)

    # ------------------------------------------------------------------
    # 3. cat_aurora: Iridescent pearl-azure coat + aqua eyes + crown & star cloak
    # ------------------------------------------------------------------
    a_rgb = gl_clean[..., :3].copy()
    a_rgb = tint_fur_preserving_ink(
        a_rgb, gl_clean[..., 3], (182, 224, 245), gl_coat_mask * (0.90 - 0.35 * gl_belly)
    )
    a_rgb = tint_fur_preserving_ink(
        a_rgb, gl_clean[..., 3], (222, 240, 248), gl_coat_mask * gl_belly * 0.85
    )
    a_rgb = recolor_eyes_in_rois(a_rgb, [(195, 169), (316, 169)], target_hue_deg=178.0, sat_boost=1.45, radius=23)

    aurora_base = np.dstack([a_rgb, gl_clean[..., 3]])
    aurora_ov = load_overlay_512(ov_dir / "cat_aurora_overlay.png")
    aurora_comp = composite_rgba_over(aurora_base, aurora_ov)
    gl_arms = ((xx < 118) | (xx > 394)) & (yy >= 330) & (yy <= 465) & (aurora_base[..., 3] > 20)
    aurora_comp = np.where((gl_chin | gl_arms)[..., None], aurora_base, aurora_comp)
    Image.fromarray(aurora_comp, mode="RGBA").save(cats_raw / "cat_aurora_raw.png")

    # ------------------------------------------------------------------
    # 4. cat_amethyst: Silver-lilac Ragdoll + amethyst eyes + diadem & astral cape
    # ------------------------------------------------------------------
    pt_face = np.exp(-(((xx - 256) / 115.0) ** 2 + ((yy - 135) / 80.0) ** 2))
    pt_paws = np.exp(-(((xx - 72) / 52.0) ** 2 + ((yy - 425) / 48.0) ** 2)) + np.exp(
        -(((xx - 440) / 52.0) ** 2 + ((yy - 425) / 48.0) ** 2)
    )
    pt_feet = np.exp(-(((xx - 178) / 48.0) ** 2 + ((yy - 635) / 40.0) ** 2)) + np.exp(
        -(((xx - 334) / 48.0) ** 2 + ((yy - 635) / 40.0) ** 2)
    )
    pt_tail = np.exp(-(((xx - 256) / 40.0) ** 2 + ((yy - 590) / 55.0) ** 2))
    point_mask = np.clip(np.maximum.reduce([pt_face, pt_paws, pt_feet, pt_tail]), 0.0, 1.0)

    m_rgb = gl_clean[..., :3].copy()
    m_rgb = tint_fur_preserving_ink(m_rgb, gl_clean[..., 3], (224, 214, 240), gl_coat_mask * 0.88)
    m_rgb = tint_fur_preserving_ink(m_rgb, gl_clean[..., 3], (166, 136, 206), gl_coat_mask * point_mask * 0.72)
    m_rgb = recolor_eyes_in_rois(m_rgb, [(195, 169), (316, 169)], target_hue_deg=274.0, sat_boost=1.55, radius=23)

    amethyst_base = np.dstack([m_rgb, gl_clean[..., 3]])
    amethyst_ov = load_overlay_512(ov_dir / "cat_amethyst_overlay.png")
    amethyst_comp = composite_rgba_over(amethyst_base, amethyst_ov)
    amethyst_comp = np.where(gl_chin[..., None], amethyst_base, amethyst_comp)
    Image.fromarray(amethyst_comp, mode="RGBA").save(cats_raw / "cat_amethyst_raw.png")
    print("Composed 4 cats -> cat_bamboo_raw.png, cat_lychee_raw.png, cat_aurora_raw.png, cat_amethyst_raw.png")


def main() -> None:
    parser = argparse.ArgumentParser(description="Process and QA new game assets")
    parser.add_argument("--raw-dir", type=Path, required=True, help="Raw intermediate assets dir")
    parser.add_argument("--sheet-dir", type=Path, default=None, help="Optional contact sheet dir")
    parser.add_argument("--compose-cats", action="store_true", help="Compose 4 Blender-outfit cats first")
    args = parser.parse_args()

    raw_dir: Path = args.raw_dir
    if args.compose_cats:
        compose_four_cats(raw_dir)
    all_errors: List[str] = []

    cat_items: List[Tuple[str, Path]] = []
    for p in sorted((raw_dir / "cats").glob("*_raw.*")):
        cat_id = p.stem.replace("_raw", "")
        out_p = OUT_CATS_DIR / f"{cat_id}_char.webp"
        ok, errs, summary = process_cat_sprite(p, out_p, cat_id)
        print(("PASS " if ok else "FAIL ") + summary)
        all_errors.extend(errs)
        cat_items.append((cat_id, out_p))

    home_items: List[Tuple[str, Path]] = []
    for p in sorted((raw_dir / "home_items").glob("*_raw.*")):
        item_id = p.stem.replace("_raw", "")
        out_p = OUT_HOME_DIR / f"{item_id}.webp"
        ok, errs, summary = process_furnishing_sprite(p, out_p, item_id)
        print(("PASS " if ok else "FAIL ") + summary)
        all_errors.extend(errs)
        home_items.append((item_id, out_p))

    bg_items: List[Tuple[str, Path]] = []
    for p in sorted((raw_dir / "home_bgs").glob("*_raw.*")):
        home_id = p.stem.replace("_raw", "")
        out_p = OUT_HOME_DIR / f"{home_id}_bg.webp"
        prepare_room_backdrop(p, out_p)
        errs = qa_check_backdrop(out_p, home_id)
        print(("PASS " if not errs else "FAIL ") + f"{home_id}_bg: 780x585")
        all_errors.extend(errs)
        bg_items.append((home_id, out_p))

    if args.sheet_dir is not None:
        if cat_items:
            build_contact_sheet(cat_items, args.sheet_dir / "cats_contact_sheet.png", cols=5, cell_w=220, cell_h=280)
        if home_items:
            build_contact_sheet(home_items, args.sheet_dir / "home_items_contact_sheet.png", cols=5, cell_w=220, cell_h=220)
        if bg_items:
            build_contact_sheet(bg_items, args.sheet_dir / "home_bgs_contact_sheet.png", cols=2, cell_w=400, cell_h=300)

    if all_errors:
        for e in all_errors:
            print("QA ERROR:", e)
        raise SystemExit(1)
    print("All processed assets passed QA!")


if __name__ == "__main__":
    main()
