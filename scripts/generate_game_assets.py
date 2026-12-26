"""
Sequential asset generation pipeline for Кото-Лапки (Three Cats Gacha) M1.

Generates:
  - 15 new cat portraits (src/assets/cats/{cat_id}_char.webp, 512x680 RGBA)
  - 15 home furnishings  (src/assets/home/{item_id}.webp, 512x512 RGBA)
  - 4 room backdrops     (src/assets/home/{home_id}_bg.webp, 780x585 RGB)

All raw intermediates are written strictly under --raw-dir (defaulting to the
scratch directory outside the repository). Each transparent sprite goes through
cutout + interior pocket removal + strict QA, with up to 3 automatic retries
on QA failure.
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional

from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import prepare_new_assets as prep  # noqa: E402

ROOT_DIR = SCRIPT_DIR.parent
CATS_DIR = ROOT_DIR / "src" / "assets" / "cats"
HOME_DIR = ROOT_DIR / "src" / "assets" / "home"

DEFAULT_RAW_DIR = Path(
    r"C:\Users\cass\.gemini\antigravity\scratch\teamwork_tmp"
    r"\b4a4bb51-7bc8-41b0-bbea-af8dc3738fed\raw_assets"
)


@dataclass(frozen=True)
class AssetSpec:
    asset_id: str
    category: str  # 'cat' | 'furnishing' | 'backdrop'
    ref_element: str
    aspect_ratio: str
    prompt_detail: str
    is_light_fur: bool = False


CAT_SPECS: List[AssetSpec] = [
    AssetSpec(
        "cat_honey",
        "cat",
        "sun",
        "3:4",
        "A cream-gold Scottish Straight chubby cat wearing a cute yellow bumblebee hoodie with tiny translucent bee wings and antennae on the hood, holding a small wooden honey dipper in one paw. Warm honey-amber eyes.",
    ),
    AssetSpec(
        "cat_matcha",
        "cat",
        "mint",
        "3:4",
        "A soft warm-cream Japanese Bobtail chubby cat with bright mint-green eyes, wearing a sage-green cafe apron with a tiny tea-leaf pin, holding a miniature bamboo matcha whisk.",
    ),
    AssetSpec(
        "cat_sorbet",
        "cat",
        "berry",
        "3:4",
        "A soft pastel pink-cream Birman chubby cat with rosy cheeks and berry-pink eyes, wearing a cute red-pink strawberry beret hat and a pink polka-dot neck bow.",
    ),
    AssetSpec(
        "cat_breeze",
        "cat",
        "sky",
        "3:4",
        "A chubby white and soft sky-blue tabby kitten wearing a crisp blue sailor collar with white stripes and a cute folded sky-blue paper boat hat on its head.",
        is_light_fur=True,
    ),
    AssetSpec(
        "cat_pepper",
        "cat",
        "plum",
        "3:4",
        "A smoky grey-lavender Chartreux chubby cat with golden-amber eyes, wearing oversized cozy purple star-patterned round glasses and a knitted plum-lavender scarf.",
    ),
    AssetSpec(
        "cat_citrus",
        "cat",
        "sun",
        "3:4",
        "A cheerful ginger-and-cream Munchkin chubby cat wearing bright orange-slice hairclips on its head and sunny orange-and-cream striped overalls with brass buttons.",
    ),
    AssetSpec(
        "cat_basil",
        "cat",
        "mint",
        "3:4",
        "An olive-tabby fluffy Norwegian Forest chubby cat wearing a woven gardener straw hat with a green sprout badge and a cozy moss-green canvas gardening vest.",
    ),
    AssetSpec(
        "cat_macaron",
        "cat",
        "berry",
        "3:4",
        "A pastel rose-lilac Exotic Shorthair chubby cat with round sweet eyes, wearing a puffy white-and-cream patisserie chef toque hat and a pastel strawberry-pink neckerchief.",
    ),
    AssetSpec(
        "cat_fjord",
        "cat",
        "sky",
        "3:4",
        "A fluffy silver-blue Siberian chubby cat with icy-teal eyes, wearing a cozy Nordic snowflake-patterned knit sweater and a woollen sky-blue pom-pom beanie.",
    ),
    AssetSpec(
        "cat_croissant",
        "cat",
        "sun",
        "3:4",
        "A golden-caramel fluffy Persian chubby cat wearing a warm chocolate-brown velvet baker vest with gold trim and a golden buttery croissant lapel badge.",
    ),
    AssetSpec(
        "cat_bamboo",
        "cat",
        "mint",
        "3:4",
        "A jade-eyed cream-and-sage spotted Bengal chubby cat wearing a teal-and-sage kimono-inspired haori jacket with delicate bamboo leaf embroidery and gold cord clasp.",
    ),
    AssetSpec(
        "cat_lychee",
        "cat",
        "berry",
        "3:4",
        "A pearl-pink Abyssinian chubby cat with large glossy magenta eyes, wearing a floral cherry-blossom pink capelet fastened at the neck with a glowing ruby pendant.",
    ),
    AssetSpec(
        "cat_glacier",
        "cat",
        "sky",
        "3:4",
        "A frost-white fluffy Turkish Angora chubby cat with sparkling sapphire eyes, wearing a richly shaded icy-blue crystal mantle cape with a silver snowflake brooch.",
        is_light_fur=True,
    ),
    AssetSpec(
        "cat_aurora",
        "cat",
        "sky",
        "3:4",
        "An imperial iridescent pearl-azure Maine Coon Empress chubby cat wearing an ornate northern-lights golden crown with aqua gems and a shimmering teal-violet star cloak with fur trim.",
        is_light_fur=True,
    ),
    AssetSpec(
        "cat_amethyst",
        "cat",
        "plum",
        "3:4",
        "A royal violet-silver fluffy Ragdoll Mystic chubby cat with glowing amethyst eyes, wearing a golden crescent amethyst diadem crown and a deep plum astral cape with gold star embroidery.",
    ),
]

FURNISHING_SPECS: List[AssetSpec] = [
    AssetSpec(
        "furn_wicker_basket",
        "furnishing",
        "sun",
        "1:1",
        "A cozy woven honey-wicker round cat bed basket with a plump cream-and-amber quilted cushion inside. Solid closed woven wicker base with no thin hollow gaps.",
    ),
    AssetSpec(
        "furn_pastel_sofa",
        "furnishing",
        "berry",
        "1:1",
        "A plush pastel strawberry-pink and cream macaron-shaped miniature cat sofa with plump round cushions and short sturdy wooden feet.",
    ),
    AssetSpec(
        "furn_bookshelf_nook",
        "furnishing",
        "sun",
        "1:1",
        "A cute compact warm-wood cat bookshelf nook with colorful storybook volumes, a tiny potted succulent, and carved cat-ear top trim, backed by solid warm wood panels.",
    ),
    AssetSpec(
        "furn_window_hammock",
        "furnishing",
        "mint",
        "1:1",
        "A cozy wooden-framed freestanding cat hammock lounger with a soft mint-and-cream striped quilted fabric sling and sturdy wooden A-frame supports.",
    ),
    AssetSpec(
        "furn_tea_table",
        "furnishing",
        "berry",
        "1:1",
        "A charming round berry-pastel cafe tea table with scalloped cream cloth, a tiny pastel teapot, and a plate of strawberry macarons.",
    ),
    AssetSpec(
        "furn_royal_canopy",
        "furnishing",
        "plum",
        "1:1",
        "An ornate pastel lavender-and-gold princess canopy cat bed with plump plum velvet pillows, draped soft curtains, and a golden crown finial.",
    ),
    AssetSpec(
        "scratch_sisal_post",
        "furnishing",
        "sun",
        "1:1",
        "A classic cozy natural sisal-rope cat scratching post on a thick paw-shaped wooden base with a dangling golden fuzzy pom-pom ball.",
    ),
    AssetSpec(
        "scratch_cactus_tower",
        "furnishing",
        "mint",
        "1:1",
        "A cute mint-green sisal cactus-shaped cat scratching tower with two little cactus arms, tiny yellow blossoms on top, and a round terracotta pot base.",
    ),
    AssetSpec(
        "scratch_mushroom_house",
        "furnishing",
        "berry",
        "1:1",
        "A whimsical red-berry polka-dot mushroom cat condo and scratcher house with a cozy dark-shaded round doorway and thick cream sisal stem.",
    ),
    AssetSpec(
        "scratch_celestial_castle",
        "furnishing",
        "plum",
        "1:1",
        "A multi-tier pastel violet-and-gold starlight cat castle tower with a cozy moon-shaped perch, plush cushions, and wrapped sisal pillars.",
    ),
    AssetSpec(
        "toy_yarn_ball",
        "furnishing",
        "sun",
        "1:1",
        "A plump, tactile golden-amber knitted wool yarn ball cat toy with a neat curly trailing yarn strand.",
    ),
    AssetSpec(
        "toy_feather_wand",
        "furnishing",
        "mint",
        "1:1",
        "A cute wooden cat teaser wand with a cluster of colorful mint, teal, and gold fluffy feathers and a tiny shiny brass bell at the tip.",
    ),
    AssetSpec(
        "toy_plush_mouse",
        "furnishing",
        "berry",
        "1:1",
        "An adorable stitched berry-pink felt plush mouse cat toy with soft round ears, tiny embroidered whiskers, button nose, and curly cord tail.",
    ),
    AssetSpec(
        "toy_fish_pillow",
        "furnishing",
        "sun",
        "1:1",
        "A plump stuffed catnip koi fish cat kicker pillow with cheerful coral-orange, cream, and gold calico fabric patterns and stitched fins.",
    ),
    AssetSpec(
        "toy_laser_orb",
        "furnishing",
        "plum",
        "1:1",
        "A magical glowing pastel violet-and-cyan starlight crystal cat toy orb resting on a tiny golden crescent-moon cradle base.",
    ),
]

BACKDROP_SPECS: List[AssetSpec] = [
    AssetSpec(
        "home_sunny_attic",
        "backdrop",
        "sun",
        "4:3",
        "Cozy sunlit attic cat room interior. Lower 38% is warm honey-oak wooden floorboards with a soft round pastel woven rug centered on the floor. Upper 62% has warm cream cottage walls, wooden rafters, and a bright arched dormer window showing blue sky and leafy green treetops. Leave the lower floor space open and uncluttered for placing cats and furniture.",
    ),
    AssetSpec(
        "home_matcha_veranda",
        "backdrop",
        "mint",
        "4:3",
        "Tranquil Japanese-inspired matcha garden veranda interior. Lower 38% is warm cedar wood porch boards and a smooth tatami mat border. Upper 62% has open wooden shoji sliding frames overlooking a sunlit lush green bamboo and moss garden with soft dappled light. Keep the lower floor space open and uncluttered.",
    ),
    AssetSpec(
        "home_berry_patisserie",
        "backdrop",
        "berry",
        "4:3",
        "Charming pastel strawberry patisserie cat lounge interior. Lower 38% is warm cream-and-blush-pink checkered floor tiles with a soft scalloped runner. Upper 62% has berry-pastel striped wainscoting walls, delicate pastel bunting, and an arched cafe window letting in rosy morning light. Keep the lower floor open and uncluttered.",
    ),
    AssetSpec(
        "home_starlight_observatory",
        "backdrop",
        "plum",
        "4:3",
        "Enchanting twilight lavender starlight observatory loft interior. Lower 38% is polished dark-plum wood planks with a round indigo star-embroidered rug. Upper 62% has a grand arched astronomical skylight window showing a glowing crescent moon, starry night sky, and warm golden fairy string lights. Keep the lower floor open and uncluttered.",
    ),
]


def prepare_reference_images(raw_dir: Path) -> Dict[str, Path]:
    """
    Composite existing transparent element cat WebPs onto pure #FFFFFF RGB PNGs
    in raw_dir/refs/ so gemini-api --input receives clean solid-white references.
    """
    refs_dir = raw_dir / "refs"
    refs_dir.mkdir(parents=True, exist_ok=True)
    refs: Dict[str, Path] = {}
    for el in ("sun", "mint", "berry", "sky", "plum"):
        out_png = refs_dir / f"{el}_ref.png"
        if not out_png.exists():
            src_webp = CATS_DIR / f"{el}_char.webp"
            fg = Image.open(src_webp).convert("RGBA")
            bg = Image.new("RGBA", fg.size, (255, 255, 255, 255))
            bg.alpha_composite(fg)
            bg.convert("RGB").save(out_png, format="PNG")
        refs[el] = out_png
    return refs


def build_prompt(spec: AssetSpec, attempt: int) -> str:
    if spec.category == "cat":
        light_clause = ""
        if spec.is_light_fur:
            light_clause = (
                " CRITICAL OUTLINE & FUR RULE: Draw a thick, unbroken dark-charcoal/brown ink outline "
                "around the ENTIRE outer silhouette (head, ears, paws, tail, cloak). Shade the fur with warm "
                "cream, pearl-grey, or soft ice-blue cel-shaded tones — NEVER leave interior fur flat pure #FFFFFF."
            )
        retry_clause = ""
        if attempt > 1:
            retry_clause = (
                " RETRY FIX: Keep arms close enough or clearly outlined without floating white gaps, "
                "ensure 100% pure solid flat #FFFFFF exterior background with generous empty white margin "
                "around all sides (never touch image edges), and keep zero drop shadow on the floor."
            )
        return (
            f"Match the EXACT warm hand-illustrated cel-shaded storybook art style, proportions, "
            f"chubby standing front-facing upright pose (arms slightly out, tail peeking behind), "
            f"glossy expressive eyes, clean dark brown/charcoal ink outlines, and soft painterly cel shading "
            f"of the reference character image. Subject: {spec.prompt_detail}"
            f"{light_clause} "
            f"Isolated single character centered with comfortable empty margin on all four edges on a "
            f"100% pure solid #FFFFFF white background. ZERO cast shadow, ZERO floor, ZERO pedestal, "
            f"ZERO frame, ZERO text or watermarks.{retry_clause}"
        )

    if spec.category == "furnishing":
        retry_clause = ""
        if attempt > 1:
            retry_clause = (
                " RETRY FIX: Ensure solid closed shading with NO enclosed hollow white background holes "
                "inside the object, thick clean dark brown ink outline around the entire silhouette, "
                "generous pure #FFFFFF margin on all four sides, and zero cast shadow."
            )
        return (
            f"Use the input image ONLY as a visual reference for art style: warm hand-illustrated "
            f"cel-shaded storybook illustration with clean dark brown ink outlines and cozy soft painterly shading. "
            f"Do NOT include any cat, animal, or character in the image. "
            f"Draw ONLY this single isolated cozy prop in a clean 3/4 front view: {spec.prompt_detail} "
            f"Centered with generous empty margin on all four edges on a 100% pure solid #FFFFFF white background. "
            f"ZERO cast shadow, ZERO floor plane, ZERO room background, ZERO frame, ZERO text.{retry_clause}"
        )

    # backdrop
    return (
        f"Warm hand-illustrated cel-shaded storybook background painting matching cozy pastel mobile game art "
        f"(soft painterly colors, gentle dark-brown ink architectural linework, inviting warm lighting). "
        f"Do NOT include any cats, characters, animals, or text. "
        f"Scene: {spec.prompt_detail} "
        f"Full-bleed 4:3 room interior illustration filling the entire canvas with no border or frame."
    )


def run_gemini_image(
    prompt: str,
    aspect_ratio: str,
    out_path: Path,
    ref_image: Optional[Path] = None,
    model: str = "gemini-nano-banana-2.1",
) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "gemini-api",
        "image",
        prompt,
        "--aspect-ratio",
        aspect_ratio,
        "--image-size",
        "1K",
        "--model",
        model,
        "--out",
        str(out_path),
    ]
    if ref_image is not None:
        cmd.extend(["--input", str(ref_image)])

    res = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if res.returncode != 0 or not out_path.exists():
        raise RuntimeError(
            f"gemini-api image failed (rc={res.returncode}): {res.stderr.strip() or res.stdout.strip()}"
        )


def process_and_validate(spec: AssetSpec, raw_path: Path) -> List[str]:
    if spec.category == "cat":
        out_path = CATS_DIR / f"{spec.asset_id}_char.webp"
        ok, errs, summary = prep.process_cat_sprite(raw_path, out_path, spec.asset_id)
        print(f"    -> {summary}")
        return [] if ok else errs
    if spec.category == "furnishing":
        out_path = HOME_DIR / f"{spec.asset_id}.webp"
        ok, errs, summary = prep.process_furnishing_sprite(raw_path, out_path, spec.asset_id)
        print(f"    -> {summary}")
        return [] if ok else errs
    out_path = HOME_DIR / f"{spec.asset_id}_bg.webp"
    w, h = prep.prepare_room_backdrop(raw_path, out_path)
    errs = prep.qa_check_backdrop(out_path, spec.asset_id)
    print(f"    -> {spec.asset_id}_bg: {w}x{h}")
    return errs


def output_exists_and_passes(spec: AssetSpec) -> bool:
    if spec.category == "cat":
        p = CATS_DIR / f"{spec.asset_id}_char.webp"
        if not p.exists():
            return False
        import numpy as np
        arr = np.array(Image.open(p).convert("RGBA"))
        return len(prep.qa_check_sprite_rgba(arr, prep.CAT_W, prep.CAT_H, spec.asset_id)) == 0
    if spec.category == "furnishing":
        p = HOME_DIR / f"{spec.asset_id}.webp"
        if not p.exists():
            return False
        import numpy as np
        arr = np.array(Image.open(p).convert("RGBA"))
        return len(prep.qa_check_sprite_rgba(arr, prep.ITEM_SIZE, prep.ITEM_SIZE, spec.asset_id)) == 0
    p = HOME_DIR / f"{spec.asset_id}_bg.webp"
    return len(prep.qa_check_backdrop(p, spec.asset_id)) == 0


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate M1 game assets sequentially")
    parser.add_argument("--raw-dir", type=Path, default=DEFAULT_RAW_DIR)
    parser.add_argument("--model", type=str, default="gemini-nano-banana-2.1")
    parser.add_argument("--only", nargs="*", default=None, help="Only generate specific asset IDs")
    parser.add_argument("--force", action="store_true", help="Regenerate even if passing output exists")
    parser.add_argument("--max-attempts", type=int, default=3)
    args = parser.parse_args()

    raw_dir: Path = args.raw_dir
    raw_dir.mkdir(parents=True, exist_ok=True)
    refs = prepare_reference_images(raw_dir)

    all_specs = CAT_SPECS + FURNISHING_SPECS + BACKDROP_SPECS
    if args.only:
        wanted = set(args.only)
        all_specs = [s for s in all_specs if s.asset_id in wanted]

    failures: List[str] = []

    for idx, spec in enumerate(all_specs, start=1):
        if not args.force and output_exists_and_passes(spec):
            print(f"[{idx}/{len(all_specs)}] SKIP {spec.asset_id} (already exists & passes QA)")
            continue

        subdir = {"cat": "cats", "furnishing": "home_items", "backdrop": "home_bgs"}[spec.category]
        raw_path = raw_dir / subdir / f"{spec.asset_id}_raw.png"
        ref_path = refs[spec.ref_element] if spec.category in ("cat", "furnishing") else None

        passed = False
        last_errs: List[str] = []
        for attempt in range(1, args.max_attempts + 1):
            print(f"[{idx}/{len(all_specs)}] Generating {spec.asset_id} (attempt {attempt}/{args.max_attempts})...")
            prompt = build_prompt(spec, attempt)
            try:
                run_gemini_image(
                    prompt=prompt,
                    aspect_ratio=spec.aspect_ratio,
                    out_path=raw_path,
                    ref_image=ref_path,
                    model=args.model,
                )
                last_errs = process_and_validate(spec, raw_path)
                if not last_errs:
                    print(f"    PASS {spec.asset_id}")
                    passed = True
                    break
                print(f"    QA FAIL {spec.asset_id}: {last_errs}")
            except Exception as exc:
                last_errs = [str(exc)]
                print(f"    ERROR {spec.asset_id}: {exc}")
            time.sleep(1.0)

        if not passed:
            failures.append(f"{spec.asset_id}: {last_errs}")

    # Always refresh contact sheets in raw_dir/sheets for visual inspection
    sheets_dir = raw_dir / "sheets"
    cat_pairs = [(s.asset_id, CATS_DIR / f"{s.asset_id}_char.webp") for s in CAT_SPECS]
    item_pairs = [(s.asset_id, HOME_DIR / f"{s.asset_id}.webp") for s in FURNISHING_SPECS]
    bg_pairs = [(s.asset_id, HOME_DIR / f"{s.asset_id}_bg.webp") for s in BACKDROP_SPECS]
    prep.build_contact_sheet(cat_pairs, sheets_dir / "cats_contact_sheet.png", cols=5, cell_w=220, cell_h=280)
    prep.build_contact_sheet(item_pairs, sheets_dir / "home_items_contact_sheet.png", cols=5, cell_w=220, cell_h=220)
    prep.build_contact_sheet(bg_pairs, sheets_dir / "home_bgs_contact_sheet.png", cols=2, cell_w=400, cell_h=300)
    print(f"\nContact sheets written to {sheets_dir}")

    if failures:
        print("\nFAILED ASSETS:")
        for f in failures:
            print(" ", f)
        raise SystemExit(1)

    print("\nAll requested assets generated and passed QA!")


if __name__ == "__main__":
    main()
