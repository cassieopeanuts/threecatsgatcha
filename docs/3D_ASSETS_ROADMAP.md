# 3D Assets Roadmap («Кото-Лапки»)

The codebase is wired through a unified **3D-ready asset registry** ([`src/assets/modelRegistry.ts`](../src/assets/modelRegistry.ts)) and a lazy Three.js actor adapter ([`src/render3d/catActor3D.ts`](../src/render3d/catActor3D.ts)) so 2D illustrated sprites and future `.glb` / `.gltf` 3D models can coexist or be swapped one asset at a time with zero gameplay rewrites.

## Drop-In Convention (Vite `base: './'`)
Place exported `.glb` files under `public/models/` (copied verbatim into `dist/models/`):

| Category | Path pattern | Expected animation clips | Target scale (`1u ≈ 1m`) |
|---|---|---|---|
| Cats (27) | `public/models/cats/{cat_id}.glb` | `idle`, `happy`, `pet`, `skill`, `sleep` | `1.15` |
| Paws (5) | `public/models/paws/paw_{element}.glb` | `idle`, `squish`, `flip` | `0.90` |
| Furniture (6) | `public/models/home/{item_id}.glb` | `idle`, `interact` | `0.85–1.85` |
| Scratchers (4) | `public/models/home/{item_id}.glb` | `idle`, `interact` | `1.45–2.00` |
| Toys (5) | `public/models/home/{item_id}.glb` | `idle`, `roll` / `sway` / `pulse` | `0.42–0.75` |
| Homes (4) | `public/models/rooms/{home_id}.glb` | `idle` | `6.00` |
| Gacha Capsule | `public/models/gacha/paw_capsule.glb` | `drop`, `wobble`, `open` | `0.65` |

## Export Guidelines
- Pivot origin normalized at bottom-center `(0, 0, 0)` so props and cats sit flush on room floor/cushions.
- Single-sided outward normals, warm cel-shaded PBR (`MeshToonMaterial` or clamped `MeshStandardMaterial` + subtle rim lighting).
- Prefer 512–1024px Draco/WebP-compressed textures for mobile WebGL performance on Android/iOS browsers and Yandex Games.
- Once a file is exported, call `registerGlbModel(id, './models/...')` (or flip `status: 'ready'` inside `modelRegistry.ts`).
