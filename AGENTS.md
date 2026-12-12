# AGENTS.md — PrivateGIF MVP

This repository is a pure-frontend, 7-page static Astro + React GIF optimization workbench (`gif-studio-mvp`).

## Key Paths
- `docs/SPEC.md` — Product, architecture, engine, and SEO specification.
- `src/config/site.ts` — Site-wide constants (brand name, origin fallback, limits, solver defaults).
- `src/config/tools.ts` — Single source of truth for all 7 tool pages (routes, presets, SEO metadata, specs tables, FAQs).
- `src/lib/gif/` — Pure TypeScript GIF decoder (`gifuct-js`), Gifsicle command builder, WASM runner (`gifsicle-wasm-browser`), target-size solver, and ZIP exporter (`fflate`).
- `src/components/studio/` — Interactive React workbench island (`GifStudio.tsx`, stage previews, crop canvas, frame timeline, controls).
- `src/pages/` — 7 static Astro pages (`index.astro` + 6 scenario routes).
- `public/samples/` — Built-in sample GIFs for zero-friction testing.

## Engineering Rules
1. Keep GIF processing 100% client-side. Never upload user files or add external runtime API calls.
2. Always include `-U` before Gifsicle crop/resize/frame operations so transparent GIFs remain intact.
3. Preserve playback duration when dropping frames by accumulating dropped frame delays into kept frames.
4. Keep unit tests in `tests/unit/` passing (`npm test`) and verify static production build (`npm run build`) and type checking (`npm run check`) before finishing.
