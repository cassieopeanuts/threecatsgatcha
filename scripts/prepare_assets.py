"""
Deterministic alpha-cutout, defringing, anatomical pair registration,
contour extraction, and QA pipeline for Кото-Лапки (Three Cats Gacha).

Produces:
  - src/assets/cats/{sun,mint,berry,sky,plum}_{paw_front,paw_back}.webp (512x512 RGBA)
  - src/assets/cats/{sun,mint,berry,sky,plum}_char.webp (512x680 RGBA)
  - src/assets/catAssets.ts (static ES imports + PAW_ASSET_URLS + PAW_CONTOURS + getCatAssets)
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Dict, List, Sequence, Tuple

import cv2
import numpy as np
from PIL import Image

ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_CATS_DIR = ROOT_DIR / "src" / "assets" / "cats"
OUT_TS_PATH = ROOT_DIR / "src" / "assets" / "catAssets.ts"

UPLOAD_DIR = Path(
    "C:/Users/cass/.gemini/antigravity/brain/"
    "f2534524-5c34-40b6-ab9a-5e49b7089c7b/.user_uploaded"
)

TILE_KINDS: Tuple[str, ...] = ("sun", "mint", "berry", "sky", "plum")

SOURCES: Dict[str, Dict[str, str]] = {
    "sun": {
        "paw_front": "media_1798198779907_1aaa8216.webp",
        "paw_back": "media_1798198817313_bea05922.webp",
        "char": "media_1798198884106_ef166792.webp",
    },
    "mint": {
        "paw_front": "media_1798198788062_772de2b2.webp",
        "paw_back": "media_1798198822295_7b43698f.webp",
        "char": "media_1798198891514_26d4c3a6.webp",
    },
    "berry": {
        "paw_front": "media_1798198792013_bbdd39b6.webp",
        "paw_back": "media_1798198826441_0a2a5c75.webp",
        "char": "media_1798198896200_d8afbe17.webp",
    },
    "sky": {
        "paw_front": "media_1798198802029_dd21280f.webp",
        "paw_back": "media_1798198833052_e9dc46fd.webp",
        "char": "media_1798198893600_f70947b2.webp",
    },
    "plum": {
        "paw_front": "media_1798198783836_83bbee9e.webp",
        "paw_back": "media_1798198820111_8af8c2a9.webp",
        "char": "media_1798198886922_33e01363.webp",
    },
}

# Verified enclosed background pocket seeds (x, y) in source coordinates
# where limb/tail outlines pinch off a small piece of pure-white backdrop.
VERIFIED_POCKET_SEEDS: Dict[str, List[Tuple[int, int]]] = {
    "plum_char": [(466, 956)],
}

PAW_SIZE = 512
PAW_TARGET_BOX = 472.0  # >= 20px transparent border on 512x512
CHAR_W = 512
CHAR_H = 680
CHAR_MAX_W = 476.0
CHAR_MAX_H = 640.0
CHAR_BOTTOM_MARGIN = 20.0
CONTOUR_HALF_EXTENT = 0.45
CONTOUR_VERTEX_COUNT = 60


def cutout_rgba(
    src_path: Path,
    asset_key: str,
) -> np.ndarray:
    """
    Perform border-seeded near-white flood-fill cutout with verified pocket opening,
    whisker-safe isolated speckle removal, and strict exterior transition
    white-background decontamination. Returns uint8 RGBA array (H, W, 4).
    """
    rgb = np.array(Image.open(src_path).convert("RGB"), dtype=np.uint8)
    h, w, _ = rgb.shape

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

    for sx, sy in VERIFIED_POCKET_SEEDS.get(asset_key, []):
        lbl = int(bg_labels[sy, sx])
        if lbl != 0 and bg_stats[lbl, cv2.CC_STAT_AREA] < 1000:
            border_labels.add(lbl)

    bg_hard = np.isin(bg_labels, list(border_labels))
    fg_hard = (~bg_hard).astype(np.uint8)

    # Whisker-safe speckle removal: keep main body and anything within 28px of it,
    # only drop tiny isolated dust specks far outside the subject silhouette.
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

    # Distance from each foreground pixel to nearest exterior background pixel
    dist_to_bg = cv2.distanceTransform(fg_hard, cv2.DIST_L2, 3)

    # Compute local interior luminance reference from pixels >= 1.8px inside the rim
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

    # Build continuous alpha strictly on the 1.5px exterior transition rim
    alpha = fg_hard.astype(np.float32)
    rim_mask = (fg_hard > 0) & (dist_to_bg <= 1.5)

    # Pixels on the exterior rim that are blended toward white background get smooth alpha
    rim_alpha = np.clip(
        (255.0 - lum) / np.maximum(255.0 - local_ref_lum, 45.0),
        0.0,
        1.0,
    )
    # Only reduce alpha below 1.0 where pixel is noticeably light/blended (> local_ref_lum)
    alpha = np.where(rim_mask & (lum > local_ref_lum), rim_alpha, alpha)
    alpha = np.where(bg_hard, 0.0, alpha)

    # Strict exterior decontamination ONLY on 0 < alpha < 1 transition pixels.
    # Opaque interior pixels (alpha == 1.0, including cream/white fur & highlights) are untouched.
    out_rgb = rgb.astype(np.float32).copy()
    trans_mask = (alpha > 0.0) & (alpha < 0.999)
    a3 = alpha[..., None]
    decontaminated = np.clip(
        (out_rgb - (1.0 - a3) * 255.0) / np.maximum(a3, 0.12),
        0.0,
        255.0,
    )
    out_rgb = np.where(trans_mask[..., None], decontaminated, out_rgb)
    # Zero RGB on fully transparent pixels for clean compression
    out_rgb = np.where((alpha <= 0.0)[..., None], 0.0, out_rgb)

    rgba = np.dstack(
        [
            np.round(out_rgb).clip(0, 255).astype(np.uint8),
            np.round(alpha * 255.0).clip(0, 255).astype(np.uint8),
        ]
    )
    return rgba


def warp_rgba_premultiplied(
    rgba: np.ndarray,
    matrix_2x3: np.ndarray,
    out_w: int,
    out_h: int,
) -> np.ndarray:
    """
    Apply affine transform in premultiplied alpha space so resizing/warping
    never introduces black or white halo fringes along semi-transparent edges.
    """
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


def register_back_to_front(
    front_rgba: np.ndarray,
    back_rgba: np.ndarray,
) -> np.ndarray:
    """
    Anatomically align back paw to front paw (accounting for horizontal mirror UV
    when flipped rotation.y = Math.PI in 3D) via multi-scale IoU maximization on
    256x256 downsampled masks, then warp full-res back_rgba in premultiplied space.
    """
    h, w = front_rgba.shape[:2]
    f_mask = (front_rgba[..., 3] >= 128).astype(np.uint8)
    b_mask_mir = (back_rgba[:, ::-1, 3] >= 128).astype(np.uint8)

    # Downsample 4x to 256x256 for fast exhaustive search
    s_dim = 256
    f_small = cv2.resize(f_mask, (s_dim, s_dim), interpolation=cv2.INTER_NEAREST)
    b_small = cv2.resize(b_mask_mir, (s_dim, s_dim), interpolation=cv2.INTER_NEAREST)
    scx, scy = (s_dim - 1) * 0.5, (s_dim - 1) * 0.5

    best_iou = -1.0
    best_params = (1.0, 0.0, 0.0)

    # Coarse grid at 256x256
    for scale in np.linspace(0.82, 1.12, 61):
        m_scale = cv2.getRotationMatrix2D((scx, scy), 0.0, float(scale))
        b_scaled = cv2.warpAffine(b_small, m_scale, (s_dim, s_dim), flags=cv2.INTER_NEAREST)
        for dy in range(-12, 13):
            for dx in range(-4, 5):
                m_shift = np.float32([[1.0, 0.0, float(dx)], [0.0, 1.0, float(dy)]])
                b_shifted = cv2.warpAffine(
                    b_scaled, m_shift, (s_dim, s_dim), flags=cv2.INTER_NEAREST
                )
                inter = int(np.sum((f_small & b_shifted) > 0))
                union = int(np.sum((f_small | b_shifted) > 0))
                iou = inter / max(union, 1)
                if iou > best_iou:
                    best_iou = iou
                    best_params = (float(scale), float(dx) * (w / s_dim), float(dy) * (h / s_dim))

    scale_opt, dx_mir_opt, dy_opt = best_params
    # Fine refinement at 512x512
    f_mid = cv2.resize(f_mask, (512, 512), interpolation=cv2.INTER_NEAREST)
    b_mid = cv2.resize(b_mask_mir, (512, 512), interpolation=cv2.INTER_NEAREST)
    mcx, mcy = 255.5, 255.5
    best_mid_iou = -1.0
    for ds in np.linspace(-0.015, 0.015, 7):
        s_try = scale_opt + float(ds)
        m_scale = cv2.getRotationMatrix2D((mcx, mcy), 0.0, s_try)
        b_scaled = cv2.warpAffine(b_mid, m_scale, (512, 512), flags=cv2.INTER_NEAREST)
        for dy in np.linspace(dy_opt * 0.5 - 3.0, dy_opt * 0.5 + 3.0, 7):
            for dx in np.linspace(dx_mir_opt * 0.5 - 2.0, dx_mir_opt * 0.5 + 2.0, 5):
                m_shift = np.float32([[1.0, 0.0, float(dx)], [0.0, 1.0, float(dy)]])
                b_shifted = cv2.warpAffine(
                    b_scaled, m_shift, (512, 512), flags=cv2.INTER_NEAREST
                )
                inter = int(np.sum((f_mid & b_shifted) > 0))
                union = int(np.sum((f_mid | b_shifted) > 0))
                iou = inter / max(union, 1)
                if iou > best_mid_iou:
                    best_mid_iou = iou
                    best_params = (s_try, float(dx) * (w / 512.0), float(dy) * (h / 512.0))

    scale_opt, dx_mir_opt, dy_opt = best_params
    # Un-mirrored horizontal shift is -dx_mir_opt
    dx_opt = -dx_mir_opt
    cx, cy = (w - 1) * 0.5, (h - 1) * 0.5
    m_full = cv2.getRotationMatrix2D((cx, cy), 0.0, scale_opt)
    m_full[0, 2] += dx_opt
    m_full[1, 2] += dy_opt

    aligned_back = warp_rgba_premultiplied(back_rgba, m_full, w, h)
    print(
        f"  Pair registration: scale={scale_opt:.4f}, dx={dx_opt:+.1f}px, "
        f"dy={dy_opt:+.1f}px, IoU={best_mid_iou:.4f}"
    )
    return aligned_back


def normalize_paw_pair(
    front_rgba: np.ndarray,
    back_aligned_rgba: np.ndarray,
) -> Tuple[np.ndarray, np.ndarray]:
    """
    Jointly frame front and aligned back paws into 512x512 RGBA using a shared
    uniform scale & centering derived from their union silhouette.
    """
    union_mask = (front_rgba[..., 3] >= 24) | (back_aligned_rgba[:, ::-1, 3] >= 24)
    ys, xs = np.where(union_mask)
    x0, x1 = int(xs.min()), int(xs.max())
    y0, y1 = int(ys.min()), int(ys.max())
    uw = float(x1 - x0 + 1)
    uh = float(y1 - y0 + 1)

    pair_scale = min(PAW_TARGET_BOX / uw, PAW_TARGET_BOX / uh)
    src_cx = (x0 + x1 + 1) * 0.5
    src_cy = (y0 + y1 + 1) * 0.5
    dst_cx = PAW_SIZE * 0.5
    dst_cy = PAW_SIZE * 0.5

    m = np.float32(
        [
            [pair_scale, 0.0, dst_cx - pair_scale * src_cx],
            [0.0, pair_scale, dst_cy - pair_scale * src_cy],
        ]
    )

    out_front = warp_rgba_premultiplied(front_rgba, m, PAW_SIZE, PAW_SIZE)
    out_back = warp_rgba_premultiplied(back_aligned_rgba, m, PAW_SIZE, PAW_SIZE)
    return out_front, out_back


def normalize_character(char_rgba: np.ndarray) -> np.ndarray:
    """
    Scale character uniformly inside 476x640, horizontally centered and
    bottom-aligned (bottom margin = 20px) on a 512x680 RGBA canvas.
    """
    ys, xs = np.where(char_rgba[..., 3] >= 12)
    x0, x1 = int(xs.min()), int(xs.max())
    y0, y1 = int(ys.min()), int(ys.max())
    cw = float(x1 - x0 + 1)
    ch = float(y1 - y0 + 1)

    scale = min(CHAR_MAX_W / cw, CHAR_MAX_H / ch)
    src_cx = (x0 + x1 + 1) * 0.5
    src_bottom = float(y1 + 1)

    dst_cx = CHAR_W * 0.5
    dst_bottom = CHAR_H - CHAR_BOTTOM_MARGIN

    m = np.float32(
        [
            [scale, 0.0, dst_cx - scale * src_cx],
            [0.0, scale, dst_bottom - scale * src_bottom],
        ]
    )
    return warp_rgba_premultiplied(char_rgba, m, CHAR_W, CHAR_H)


def signed_area_2d(pts: Sequence[Tuple[float, float]]) -> float:
    n = len(pts)
    area = 0.0
    for i in range(n):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % n]
        area += x1 * y2 - x2 * y1
    return 0.5 * area


def segments_intersect(
    a: Tuple[float, float],
    b: Tuple[float, float],
    c: Tuple[float, float],
    d: Tuple[float, float],
) -> bool:
    def orient(p: Tuple[float, float], q: Tuple[float, float], r: Tuple[float, float]) -> float:
        return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])

    o1 = orient(a, b, c)
    o2 = orient(a, b, d)
    o3 = orient(c, d, a)
    o4 = orient(c, d, b)
    return (o1 * o2 < 0.0) and (o3 * o4 < 0.0)


def has_self_intersection(pts: Sequence[Tuple[float, float]]) -> bool:
    n = len(pts)
    for i in range(n):
        a = pts[i]
        b = pts[(i + 1) % n]
        for j in range(i + 2, n):
            if i == 0 and j == n - 1:
                continue
            c = pts[j]
            d = pts[(j + 1) % n]
            if segments_intersect(a, b, c, d):
                return True
    return False


def extract_paw_contour(
    front_512: np.ndarray,
    back_512: np.ndarray,
    vertex_count: int = CONTOUR_VERTEX_COUNT,
) -> List[Tuple[float, float]]:
    """
    Extract a smooth, CCW, non-self-intersecting 2D outer contour polygon in
    [-0.45, 0.45] board X/Y units from the union of front + mirrored-back paw
    silhouettes. Coordinates map directly to texture UVs:
        u = x / 0.90 + 0.5,  v = y / 0.90 + 0.5
    """
    union = ((front_512[..., 3] >= 96) | (back_512[:, ::-1, 3] >= 96)).astype(np.uint8)
    # Close tiny gaps between fur tufts and gently smooth so bevel extrusion never self-intersects
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
    closed = cv2.morphologyEx(union, cv2.MORPH_CLOSE, kernel)
    blurred = cv2.GaussianBlur(closed.astype(np.float32), (11, 11), 2.5)
    smooth_mask = (blurred >= 0.48).astype(np.uint8)

    contours, _ = cv2.findContours(
        smooth_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE
    )
    if not contours:
        raise RuntimeError("Failed to extract paw contour")
    largest = max(contours, key=cv2.contourArea)
    raw_pts = largest[:, 0, :].astype(np.float64)  # (N, 2) in (px, py)

    # Compute cumulative arc length and resample uniformly to `vertex_count`
    diffs = np.roll(raw_pts, -1, axis=0) - raw_pts
    seg_lens = np.hypot(diffs[:, 0], diffs[:, 1])
    total_len = float(np.sum(seg_lens))
    cum_len = np.concatenate([[0.0], np.cumsum(seg_lens[:-1])])

    target_dists = np.linspace(0.0, total_len, vertex_count, endpoint=False)
    resampled = np.zeros((vertex_count, 2), dtype=np.float64)
    closed_pts = np.vstack([raw_pts, raw_pts[0:1]])
    closed_cum = np.concatenate([cum_len, [total_len]])

    idx = 0
    for i, td in enumerate(target_dists):
        while idx + 1 < len(closed_cum) and closed_cum[idx + 1] < td:
            idx += 1
        span = max(closed_cum[idx + 1] - closed_cum[idx], 1e-8)
        t = (td - closed_cum[idx]) / span
        resampled[i] = closed_pts[idx] * (1.0 - t) + closed_pts[idx + 1] * t

    # One light Chaikin/Laplacian pass to guarantee smooth curvature for 3D beveling
    smoothed = 0.2 * np.roll(resampled, 1, axis=0) + 0.6 * resampled + 0.2 * np.roll(resampled, -1, axis=0)

    # Map pixel (px, py) in [0, 512] -> board (x, y) in [-0.45, 0.45]
    board_pts: List[Tuple[float, float]] = []
    for px, py in smoothed:
        bx = round(float((px / PAW_SIZE - 0.5) * (2.0 * CONTOUR_HALF_EXTENT)), 4)
        by = round(float((0.5 - py / PAW_SIZE) * (2.0 * CONTOUR_HALF_EXTENT)), 4)
        bx = max(-CONTOUR_HALF_EXTENT, min(CONTOUR_HALF_EXTENT, bx))
        by = max(-CONTOUR_HALF_EXTENT, min(CONTOUR_HALF_EXTENT, by))
        board_pts.append((bx, by))

    # Ensure strictly CCW winding in board (X right, Y up) coordinates
    if signed_area_2d(board_pts) < 0.0:
        board_pts.reverse()

    return board_pts


def qa_check_rgba(
    rgba: np.ndarray,
    expected_w: int,
    expected_h: int,
    name: str,
) -> None:
    h, w, c = rgba.shape
    assert (w, h, c) == (expected_w, expected_h, 4), (
        f"{name}: expected {(expected_w, expected_h, 4)}, got {(w, h, c)}"
    )

    alpha = rgba[..., 3]
    # (a) Outer 2px border & corners must have alpha == 0
    assert int(alpha[:2, :].max()) == 0, f"{name}: top 2px border non-zero alpha"
    assert int(alpha[-2:, :].max()) == 0, f"{name}: bottom 2px border non-zero alpha"
    assert int(alpha[:, :2].max()) == 0, f"{name}: left 2px border non-zero alpha"
    assert int(alpha[:, -2:].max()) == 0, f"{name}: right 2px border non-zero alpha"
    for cy, cx in [(0, 0), (0, w - 1), (h - 1, 0), (h - 1, w - 1)]:
        assert int(alpha[cy, cx]) == 0, f"{name}: corner ({cx},{cy}) non-zero"

    # (b) Non-empty subject bounds
    ys, xs = np.where(alpha >= 16)
    assert len(xs) > 0, f"{name}: empty alpha mask"
    bw = int(xs.max() - xs.min() + 1)
    bh = int(ys.max() - ys.min() + 1)
    assert bw > 120 and bh > 120, f"{name}: subject too small ({bw}x{bh})"

    # (c) Zero opaque near-white exterior fringe over dark #1a1423 (26, 20, 35) backdrop
    a_f = alpha.astype(np.float32) / 255.0
    bg_dark = np.array([26.0, 20.0, 35.0], dtype=np.float32)
    comp = rgba[..., :3].astype(np.float32) * a_f[..., None] + bg_dark * (1.0 - a_f[..., None])

    # Identify exterior 2px rim of the alpha mask
    fg_bin = (alpha > 0).astype(np.uint8)
    dist = cv2.distanceTransform(fg_bin, cv2.DIST_L2, 3)
    ext_rim = (alpha > 0) & (dist <= 1.5)
    # Check transition pixels (0 < alpha < 255) on exterior rim over dark backdrop
    # for near-white halo (high intensity across all R, G, B channels)
    ext_trans = ext_rim & (alpha < 255)
    if np.any(ext_trans):
        max_comp_min_rgb = float(comp[ext_trans].min(axis=1).max())
        assert max_comp_min_rgb < 190.0, (
            f"{name}: white exterior halo detected over #1a1423 (max min_rgb={max_comp_min_rgb:.1f})"
        )

    # Also verify no opaque pure-white (#f8f8f8+) pixel exists right on the 1px exterior boundary
    rim1_opaque = (alpha == 255) & (dist <= 1.0)
    if np.any(rim1_opaque):
        rim_min_rgb = rgba[..., :3][rim1_opaque].min(axis=1)
        bright_count = int(np.sum(rim_min_rgb >= 245))
        assert bright_count == 0, (
            f"{name}: {bright_count} opaque near-white pixels on outer 1px perimeter"
        )

    print(
        f"  QA PASS {name:16s}: {w}x{h} bounds=({xs.min()},{ys.min()})-"
        f"({xs.max()},{ys.max()}) [{bw}x{bh}]"
    )


def qa_check_contour(kind: str, pts: Sequence[Tuple[float, float]]) -> None:
    assert 48 <= len(pts) <= 72, f"{kind} contour vertex count {len(pts)} out of [48, 72]"
    area = signed_area_2d(pts)
    assert area > 0.05, f"{kind} contour not CCW or area too small ({area:.4f})"
    for x, y in pts:
        assert -CONTOUR_HALF_EXTENT <= x <= CONTOUR_HALF_EXTENT, f"{kind} x={x} out of range"
        assert -CONTOUR_HALF_EXTENT <= y <= CONTOUR_HALF_EXTENT, f"{kind} y={y} out of range"
    assert not has_self_intersection(pts), f"{kind} contour has self-intersection"
    print(f"  Contour QA PASS {kind:6s}: {len(pts)} vertices, area={area:.4f} (CCW, simple)")


def write_cat_assets_ts(contours: Dict[str, List[Tuple[float, float]]]) -> None:
    lines: List[str] = [
        "import type { CatDefinition, TileKind } from '../core/types.ts';",
        "",
    ]

    for kind in TILE_KINDS:
        lines.append(f"import {kind}PawFrontUrl from './cats/{kind}_paw_front.webp';")
        lines.append(f"import {kind}PawBackUrl from './cats/{kind}_paw_back.webp';")
        lines.append(f"import {kind}CharUrl from './cats/{kind}_char.webp';")

    lines.extend(
        [
            "",
            "export interface PawAssetPair {",
            "  front: string;",
            "  back: string;",
            "}",
            "",
            "export interface CatAssetSet {",
            "  element: TileKind;",
            "  pawFrontUrl: string;",
            "  pawBackUrl: string;",
            "  characterUrl: string;",
            "}",
            "",
            "/**",
            " * Normalized 512x512 RGBA front/back paw sprites keyed by TileKind.",
            " * Each pair is jointly registered so front & back toes/palms align 1:1",
            " * when flipped rotation.y = Math.PI with horizontal mirror UV.",
            " */",
            "export const PAW_ASSET_URLS: Record<TileKind, PawAssetPair> = {",
        ]
    )
    for kind in TILE_KINDS:
        lines.append(
            f"  {kind}: {{ front: {kind}PawFrontUrl, back: {kind}PawBackUrl }},"
        )
    lines.extend(
        [
            "};",
            "",
            "export const CHAR_ASSET_URLS: Record<TileKind, string> = {",
        ]
    )
    for kind in TILE_KINDS:
        lines.append(f"  {kind}: {kind}CharUrl,")
    lines.extend(
        [
            "};",
            "",
            "/**",
            " * Half-extent of the normalized paw texture coordinate frame in board units.",
            " * Contour coordinates (x, y) in [-0.45, 0.45] map to texture UV via:",
            " *   u = x / (2 * PAW_CONTOUR_HALF_EXTENT) + 0.5",
            " *   v = y / (2 * PAW_CONTOUR_HALF_EXTENT) + 0.5",
            " */",
            f"export const PAW_CONTOUR_HALF_EXTENT = {CONTOUR_HALF_EXTENT};",
            "",
            "/**",
            " * Smooth CCW outer silhouette polygons per TileKind in [-0.45, 0.45] board X/Y units.",
            " */",
            "export const PAW_CONTOURS: Record<TileKind, Array<[number, number]>> = {",
        ]
    )
    for kind in TILE_KINDS:
        lines.append(f"  {kind}: [")
        pts = contours[kind]
        for i in range(0, len(pts), 4):
            chunk = ", ".join(f"[{x:.4f}, {y:.4f}]" for x, y in pts[i : i + 4])
            lines.append(f"    {chunk},")
        lines.append("  ],")
    lines.extend(
        [
            "};",
            "",
            "export function getCatAssets(catOrKind: TileKind | CatDefinition): CatAssetSet {",
            "  const element: TileKind =",
            "    typeof catOrKind === 'string' ? catOrKind : catOrKind.element;",
            "  return {",
            "    element,",
            "    pawFrontUrl: PAW_ASSET_URLS[element].front,",
            "    pawBackUrl: PAW_ASSET_URLS[element].back,",
            "    characterUrl: CHAR_ASSET_URLS[element],",
            "  };",
            "}",
            "",
        ]
    )

    OUT_TS_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_TS_PATH.write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {OUT_TS_PATH}")


def save_webp(rgba: np.ndarray, out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(rgba, mode="RGBA").save(
        out_path,
        format="WEBP",
        quality=92,
        method=6,
        lossless=False,
    )


def main() -> None:
    OUT_CATS_DIR.mkdir(parents=True, exist_ok=True)
    contours: Dict[str, List[Tuple[float, float]]] = {}

    for kind in TILE_KINDS:
        print(f"\nProcessing TileKind={kind}...")
        src = SOURCES[kind]
        front_raw = cutout_rgba(UPLOAD_DIR / src["paw_front"], f"{kind}_paw_front")
        back_raw = cutout_rgba(UPLOAD_DIR / src["paw_back"], f"{kind}_paw_back")
        back_aligned = register_back_to_front(front_raw, back_raw)
        front_512, back_512 = normalize_paw_pair(front_raw, back_aligned)

        front_out = OUT_CATS_DIR / f"{kind}_paw_front.webp"
        back_out = OUT_CATS_DIR / f"{kind}_paw_back.webp"
        save_webp(front_512, front_out)
        save_webp(back_512, back_out)

        # Re-read exported WebPs for QA verification (catches WebP quantization edge effects)
        front_check = np.array(Image.open(front_out).convert("RGBA"))
        back_check = np.array(Image.open(back_out).convert("RGBA"))
        qa_check_rgba(front_check, PAW_SIZE, PAW_SIZE, f"{kind}_paw_front")
        qa_check_rgba(back_check, PAW_SIZE, PAW_SIZE, f"{kind}_paw_back")

        contour = extract_paw_contour(front_check, back_check)
        qa_check_contour(kind, contour)
        contours[kind] = contour

        char_raw = cutout_rgba(UPLOAD_DIR / src["char"], f"{kind}_char")
        char_680 = normalize_character(char_raw)
        char_out = OUT_CATS_DIR / f"{kind}_char.webp"
        save_webp(char_680, char_out)

        char_check = np.array(Image.open(char_out).convert("RGBA"))
        qa_check_rgba(char_check, CHAR_W, CHAR_H, f"{kind}_char")

    write_cat_assets_ts(contours)
    print("\nAll 15 assets + catAssets.ts generated and verified successfully.")


if __name__ == "__main__":
    main()
