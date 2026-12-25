# Three Cats Gacha

Base scaffold for a **3-in-a-row (match-3) game with gacha mechanics**.

> Status: Initial skeleton ready — awaiting full game design details.

## Quick Start

```bash
npm install
npm run dev
```

## Scripts

- `npm run dev` — Start local Vite dev server
- `npm run typecheck` — Run TypeScript type checking (`tsc --noEmit`)
- `npm run build` — Typecheck and build production bundle to `dist/`
- `npm run preview` — Preview the production build

## Project Layout

```
src/
├── main.ts            # Thin DOM shell for verifying the core loop
├── styles.css         # Minimal placeholder styling
├── config.ts          # Tunable board, reward, and gacha constants
├── core/
│   ├── types.ts       # Shared data structures
│   ├── rng.ts         # Seedable PRNG (Mulberry32)
│   └── board.ts       # Pure match-3 grid logic (no DOM/renderer deps)
├── gacha/
│   ├── catalog.ts     # Placeholder cat roster & banner definitions
│   └── roller.ts      # Weighted pull, pity tracking, duplicate handling
└── state/
    └── gameState.ts   # Wires board clears -> currency -> gacha pulls
docs/
└── DESIGN.md          # Open design notes to fill in
```

The simulation modules (`src/core/`, `src/gacha/`, `src/state/`) are decoupled from rendering so the UI can later be swapped to Canvas 2D, PixiJS, Three.js, React, or kept as DOM.
