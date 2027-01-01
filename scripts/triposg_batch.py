#!/usr/bin/env python3
"""
Reusable Nano Banana -> TripoSG Studio batch 3D asset generator for Кото-Лапки.
Connects to local TripoSG Studio server (default http://127.0.0.1:8765), submits
jobs sequentially to respect GPU VRAM & HDD thermal limits, polls progress,
and copies exported GLBs into public/models/ matching src/assets/modelRegistry.ts.

Usage:
  python scripts/triposg_batch.py --manifest scratch/triposg_manifest.json
  python scripts/triposg_batch.py --manifest scratch/triposg_manifest.json --only cat_tabby,cat_mint
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import shutil
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional

from PIL import Image

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_OUTPUT_DIR = Path(r"S:\PROJECTS\tripoSGGUI\output")
DEFAULT_API = "http://127.0.0.1:8765"

CAT_DEFAULT_CLIPS = [
    "Idle",
    "Wave",
    "Dance",
    "Sit",
    "Jump",
    "Cast_Spell",
    "Attack",
    "Tail_Wag",
    "Interact",
]


def image_to_white_png_data_url(img_path: Path, max_dim: int = 1024, bg_rgb=(255, 255, 255), add_margin_pct: float = 0.08) -> str:
    """Load any image (WebP/PNG/JPG, RGBA or RGB), composite onto flat background with clean margin, return PNG data URL."""
    img = Image.open(img_path)
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        rgba = img.convert("RGBA")
        # Crop tightly only if image has substantial transparent border
        alpha = rgba.split()[-1]
        bbox = alpha.getbbox()
        if bbox:
            rgba = rgba.crop(bbox)
        w, h = rgba.size
        side = int(max(w, h) * (1.0 + 2.0 * add_margin_pct))
        side = max(side, 64)
        canvas = Image.new("RGBA", (side, side), (*bg_rgb, 255))
        canvas.paste(rgba, ((side - w) // 2, (side - h) // 2), rgba)
        rgb = canvas.convert("RGB")
    else:
        rgb = img.convert("RGB")
        if max(rgb.size) > max_dim:
            rgb.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)

    if max(rgb.size) > max_dim:
        rgb = rgb.resize((max_dim, max_dim), Image.Resampling.LANCZOS)

    buf = io.BytesIO()
    rgb.save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{b64}"


def raw_png_data_url(img_path: Path) -> str:
    """Send image as PNG data URL without altering margins (for matched back/normal maps)."""
    img = Image.open(img_path).convert("RGB")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{b64}"


def http_json(url: str, payload: Optional[Dict[str, Any]] = None, timeout: float = 30.0) -> Dict[str, Any]:
    data = None
    headers = {}
    method = "GET"
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
        method = "POST"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def wait_for_server(api_base: str, timeout_s: float = 30.0) -> bool:
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        try:
            http_json(f"{api_base}/api/models", timeout=3.0)
            return True
        except Exception:
            time.sleep(1.0)
    return False


def wait_for_job_idle(api_base: str, label: str, max_wait_s: float = 600.0) -> Dict[str, Any]:
    start = time.time()
    last_stage = ""
    while time.time() - start < max_wait_s:
        st = http_json(f"{api_base}/api/job", timeout=10.0)
        status = st.get("status")
        stage = str(st.get("stage") or "")
        prog = st.get("progress", 0)
        if stage != last_stage:
            elapsed = time.time() - start
            print(f"  [{label}] {prog:>3}% ({elapsed:5.1f}s) {stage}", flush=True)
            last_stage = stage
        if status == "done":
            return st
        if status in ("error", "cancelled"):
            err = st.get("error") or "unknown error"
            logs = "\n".join(st.get("logs", [])[-10:])
            raise RuntimeError(f"TripoSG job failed ({status}): {err}\n{logs}")
        time.sleep(2.5)
    raise TimeoutError(f"TripoSG job timed out after {max_wait_s:.0f}s for {label}")


def run_job(api_base: str, output_dir: Path, job: Dict[str, Any], force: bool = False) -> bool:
    asset_id = job["id"]
    dest = ROOT_DIR / job["dest_rel"]
    if dest.is_file() and dest.stat().st_size > 10_000 and not force:
        print(f"[SKIP] {asset_id} -> {dest.relative_to(ROOT_DIR)} already exists ({dest.stat().st_size // 1024} KB)", flush=True)
        return True

    front_path = Path(job["front"])
    if not front_path.is_file():
        print(f"[MISS] {asset_id}: missing front image {front_path}", flush=True)
        return False

    mode = job.get("mode", "prop")
    auto_rig = bool(job.get("auto_rig", mode == "creature"))
    auto_animate = bool(job.get("auto_animate", auto_rig))
    bg_rgb = tuple(job.get("bg_rgb", [255, 255, 255]))
    is_raw_front = bool(job.get("raw_front", False))

    payload: Dict[str, Any] = {
        "name": f"tcg_{asset_id}",
        "mode": mode,
        "front_data_url": raw_png_data_url(front_path) if is_raw_front else image_to_white_png_data_url(front_path, bg_rgb=bg_rgb, add_margin_pct=float(job.get("margin_pct", 0.10))),
        "steps": int(job.get("steps", 30 if mode == "creature" else 26)),
        "octree_depth": int(job.get("octree_depth", 8)),
        "seed": int(job.get("seed", 42)),
        "target_faces": int(job.get("target_faces", 6000 if mode == "creature" else 4000)),
        "target_height": float(job.get("target_height", 1.15 if mode == "creature" else 1.0)),
        "scale_mode": job.get("scale_mode", "height"),
        "tex_size": int(job.get("tex_size", 512)),
        "visual_style": job.get("visual_style", "pbr_clean"),
        "uv_mode": job.get("uv_mode", "front_back" if job.get("back") else "blend"),
        "pivot": job.get("pivot", "bottom"),
        "remove_holes": bool(job.get("remove_holes", True)),
        "erode_px": int(job.get("erode_px", 1)),
        "hole_fill": job.get("hole_fill", "voronoi"),
        "mesh_repair": job.get("mesh_repair", "auto"),
        "bg_remove": job.get("bg_remove", "auto"),
        "front_axis": job.get("front_axis", "-y"),
        "auto_pbr": bool(job.get("auto_pbr", False)),
        "auto_rig": auto_rig,
        "auto_animate": auto_animate,
    }

    for slot in ("back", "left", "right", "top", "normal", "normal_back"):
        val = job.get(slot)
        if val:
            sp = Path(val)
            if sp.is_file():
                if slot in ("normal", "normal_back"):
                    payload[f"{slot}_data_url"] = raw_png_data_url(sp)
                else:
                    payload[f"{slot}_data_url"] = raw_png_data_url(sp) if is_raw_front else image_to_white_png_data_url(sp, bg_rgb=bg_rgb, add_margin_pct=float(job.get("margin_pct", 0.10)))

    if auto_rig:
        payload["rig"] = {
            "preset": job.get("rig_preset", "creature_tail"),
            "rig_mode": "blender_auto",
            "normalize": True,
            "hip_offset": float(job.get("hip_offset", -0.10)),
            "shoulder_offset": float(job.get("shoulder_offset", -0.12)),
            "shoulder_scale": float(job.get("shoulder_scale", 0.85)),
            "leg_scale": float(job.get("leg_scale", 1.35)),
            "tail_pitch": float(job.get("tail_pitch", 0.0)),
        }
    if auto_animate:
        payload["animate"] = {
            "clips": job.get("clips", CAT_DEFAULT_CLIPS),
            "in_place": True,
        }

    print(f"\n[START] {asset_id} ({mode}, rig={auto_rig}, anim={auto_animate}, faces={payload['target_faces']})", flush=True)
    t0 = time.time()
    resp = http_json(f"{api_base}/api/generate", payload, timeout=60.0)
    model_id = resp.get("model_id")
    if not model_id:
        raise RuntimeError(f"No model_id returned for {asset_id}: {resp}")

    wait_for_job_idle(api_base, asset_id, max_wait_s=float(job.get("timeout_s", 480.0)))
    elapsed = time.time() - t0

    folder = output_dir / model_id
    candidates = []
    if auto_animate:
        candidates.append(folder / "animated.glb")
    if auto_rig:
        candidates.append(folder / "rigged.glb")
    candidates.append(folder / "model.glb")

    chosen = next((p for p in candidates if p.is_file() and p.stat().st_size > 1000), None)
    if not chosen:
        raise FileNotFoundError(f"No exported GLB found in {folder}")

    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(chosen, dest)
    kb = dest.stat().st_size // 1024
    print(f"[DONE] {asset_id} in {elapsed:.1f}s -> {dest.relative_to(ROOT_DIR)} ({chosen.name}, {kb} KB, src={model_id})", flush=True)
    return True


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", required=True, help="Path to JSON manifest file")
    parser.add_argument("--api", default=DEFAULT_API)
    parser.add_argument("--output-dir", default=str(DEFAULT_OUTPUT_DIR))
    parser.add_argument("--only", default="", help="Comma-separated asset IDs to run")
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--pause-s", type=float, default=3.0, help="Brief cool-down pause between jobs")
    args = parser.parse_args()

    manifest_path = Path(args.manifest)
    jobs: List[Dict[str, Any]] = json.loads(manifest_path.read_text(encoding="utf-8"))
    if args.only:
        allowed = {x.strip() for x in args.only.split(",") if x.strip()}
        jobs = [j for j in jobs if j["id"] in allowed]

    if not wait_for_server(args.api, timeout_s=20.0):
        print(f"ERROR: TripoSG Studio server not reachable at {args.api}", file=sys.stderr)
        return 1

    output_dir = Path(args.output_dir)
    ok = 0
    fail = 0
    for idx, job in enumerate(jobs):
        try:
            if run_job(args.api, output_dir, job, force=args.force):
                ok += 1
            else:
                fail += 1
        except Exception as e:
            print(f"[FAIL] {job['id']}: {e}", file=sys.stderr, flush=True)
            fail += 1
        if idx < len(jobs) - 1 and args.pause_s > 0:
            time.sleep(args.pause_s)

    print(f"\n=== BATCH SUMMARY: {ok} succeeded, {fail} failed ===", flush=True)
    return 0 if fail == 0 else 2


if __name__ == "__main__":
    raise SystemExit(main())
