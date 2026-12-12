# PrivateGIF — Architecture & Product Specification (7-Page Pure-Frontend MVP)

## 1. Product Positioning & Core Differentiation

**PrivateGIF** is a 100% browser-local GIF optimization, editing, and platform-preview workbench built for developers, QA engineers, designers, and Discord/Slack users.

Core differentiators vs. legacy upload-based tools (Ezgif, etc.):
1. **Zero Upload Privacy**: All GIF decoding, cropping, resizing, speed editing, frame extraction, and lossy compression run locally in WebAssembly (`gifsicle-wasm-browser`) and Canvas (`gifuct-js`). Files never leave the browser.
2. **Single-Screen Unified Pipeline**: Combine Crop + Resize + Speed/Reverse/Frame-Drop + Target-Size Compression in one pass without jumping between separate tool pages.
3. **Real Platform Live Preview**: Inspect how a transparent or compressed GIF actually renders inside realistic **Discord Dark/Light** and **Slack Dark/Light** chat bubbles (inline emoji, reaction pill, sticker, attachment) before downloading.

## 2. Technology Stack

- **Framework**: Astro 7 (`output: 'static'`, `trailingSlash: 'never'`) + `@astrojs/react` + `@astrojs/sitemap`
- **UI**: React 19 + TypeScript + Tailwind CSS v4 (`@tailwindcss/vite`) + `lucide-react`
- **GIF Engine**:
  - `gifsicle-wasm-browser@1.5.19` — ESM default export (`import gifsicle from 'gifsicle-wasm-browser'`), internally executes Gifsicle 1.92 WASM inside an inlined Blob Web Worker (`gifsicle.run({ input: [{ file, name }], command: [...] }) => Promise<File[]>`).
  - `gifuct-js@2.1.2` — Decodes GIF frames, dimensions, delays (ms), disposal types, and transparent color indices for Canvas rendering, interactive crop overlay, and frame extraction.
  - `fflate@0.8.4` — Client-side ZIP creation for bulk PNG frame export.
- **Testing**: `vitest` (unit tests for command builder, target-size solver logic, frame delay math, preset definitions, filename helpers) + Playwright Chromium E2E verification.
- **Deployment Target**: Cloudflare Pages / Vercel static hosting (`dist/`).

## 3. Site Architecture (7 Static Pages — Pure English)

All 7 pages are pre-rendered static HTML with unique `<title>`, `<meta name="description">`, `<link rel="canonical">`, Open Graph / Twitter tags, `WebApplication` + `FAQPage` JSON-LD, concise reference specs, FAQ, and cross-tool internal links.

| Route | Tool Key | Target Intent | Default Preset & Active Stage Tab |
| :--- | :--- | :--- | :--- |
| `/` | `home` | Local GIF Optimizer / All-in-One GIF Editor | Freeform optimize (`lossy: 40`, `colors: 256`, `O2`), Compare stage |
| `/compress-gif-for-discord` | `discord` | Compress GIF for Discord (Emoji / Sticker / Upload) | Presets: **Emoji (`≤256 KB`, `128×128`)** [default], Sticker (`≤512 KB`, `320×320`), Free Upload (`≤10 MB`); Stage defaults to **Discord Preview** (Dark & Light chat) |
| `/compress-gif-for-slack` | `slack` | Compress GIF for Slack Custom Emoji | Presets: **Slack Emoji (`≤128 KB`, `128×128`)** [default], Square High-Detail (`≤128 KB`, `96×96`); Stage defaults to **Slack Preview** (Dark & Light workspace messages + reaction pill) |
| `/compress-gif-to-target-size` | `target-size` | Compress GIF to Exact Target File Size (KB / MB) | Quick pills (`128 KB`, `256 KB`, `500 KB`, `1 MB`, `2 MB`, `5 MB`, `10 MB`) + custom KB/MB input; Auto binary/staged solver enabled by default; Compare stage |
| `/crop-gif-online` | `crop` | Crop GIF Online Without Losing Transparency | Interactive Canvas crop box (`Free`, `1:1`, `16:9`, `4:3`, `Circle Guide`) + optional auto trim transparency (`--crop-transparency`) + checkerboard/dark/light backdrop check; Stage defaults to **Crop** |
| `/change-gif-speed` | `speed` | Change GIF Speed, Reverse & Drop Frames | Speed presets (`0.25x`, `0.5x`, `0.75x`, `1x`, `1.25x`, `1.5x`, `2x`, `3x`, `4x`), custom multiplier slider, Reverse playback toggle, Drop every Nth frame (`None`, `Every 2nd`, `Every 3rd`, `Every 4th`) with duration preservation; Compare stage |
| `/gif-frame-extractor` | `extractor` | GIF Frame Extractor & GIF to PNG (ZIP) | Decoded timeline + frame grid with frame index & delay (`ms`), scrub/play/step controls, single-frame PNG download, and "Download All Frames (ZIP)"; Stage defaults to **Frames** |

## 4. Technical Design Requirements

### 4.1 Centralized Configuration (`src/config/site.ts` & `src/config/tools.ts`)
- `src/config/site.ts`: Brand name (`PrivateGIF`), site URL (from `import.meta.env.SITE`), default OG image, max recommended browser file size warning (`50 MB` soft warning, `100 MB` hard guard with clear message), compression solver constants (documented with units).
- `src/config/tools.ts`: Strongly-typed definitions for all 7 pages: route, title, meta description, hero headline/subtitle, default studio state, preset buttons, platform limits table, FAQs, and related links.

### 4.2 GIF Decoding & Canvas Compositing (`src/lib/gif/decoder.ts`)
- Uses `parseGIF` + `decompressFrames(parsed, true)` from `gifuct-js`.
- **CRITICAL**: Correctly implements GIF frame disposal methods (`disposalType`: `0/1` keep, `2` restore to background/transparent, `3` restore to previous) onto a full-canvas RGBA buffer (`width × height`) so transparent frames and partial-patch sub-frames render accurately without ghosting or black artifacts!
- Extracts metadata: `width`, `height`, `frameCount`, `totalDurationMs`, `averageFps`, `hasTransparency`, `fileSizeBytes`, per-frame `delayMs` (defaulting `0` or `<20ms` per browser convention cleanly while preserving raw delay for calculations).
- Supports rendering any frame index to a PNG `Blob` (for single frame or bulk ZIP export).

### 4.3 Gifsicle Command Builder & Engine (`src/lib/gif/commandBuilder.ts` & `src/lib/gif/engine.ts`)
- Pure, unit-tested command builder (`buildGifsicleCommand(options)`):
  - Always passes `-U` (`--unoptimize`) before geometry/frame transforms so transparent & optimized GIFs crop/resize cleanly without black borders or frame corruption.
  - Crop: `--crop ${x},${y}+${w}x${h}` (clamped to valid integer bounds within source dimensions). Optional `--crop-transparency`.
  - Resize:
    - Fit mode (default for Discord/Slack): `--resize-fit ${w}x${h}`
    - Exact / width-only / height-only: `--resize ${w}x${h}` / `${w}x_` / `_x${h}`
  - Frame selection, reverse & speed:
    - Computes kept frame indices (accounting for `dropEvery` and `reverse`).
    - Computes per-frame delay in centiseconds (`Math.max(2, Math.round(accumulatedMs / 10 / speedMultiplier))`) so dropping every 2nd frame preserves total playback duration instead of accidentally doubling speed!
    - Emits `-d<cs> #<index>` tokens only when delay changes from previous frame (keeps command compact).
  - Compression:
    - Optimization level: `-O1` / `-O2` / `-O3` (defaults to `-O2`; automatically steps down to `-O1` for inputs `>= 8 MB` to keep WASM fast).
    - `--lossy=${lossy}` (when `lossy > 0`, range `0..200`).
    - `--colors=${colors}` (when `colors < 256`, valid range `2..256`).
  - Always outputs to `-o /out/output.gif`.
- **Target Size Solver (`src/lib/gif/targetSolver.ts`)**:
  - Deterministic, bounded multi-pass solver (max 10 passes, abortable via `AbortSignal` / run token so rapid clicks never race or overwrite newer results!):
    1. First pass runs user's baseline transforms with gentle compression (`lossy: 20, colors: 256`). If already `<= targetBytes`, return immediately!
    2. Binary / staged search over quality ladder:
       - Phase A (Full resolution, full frames): test `(lossy, colors)` candidates from gentle to aggressive (`lossy: 45/256`, `lossy: 80/256`, `lossy: 120/128`, `lossy: 160/96`, `lossy: 200/64`, `lossy: 200/32`). Once a candidate passes `<= targetBytes`, optionally run 1 refinement pass halfway back toward the last failing quality to maximize visual fidelity under the budget!
       - Phase B (If still `> targetBytes` and `allowFrameDrop` is true and `frameCount >= 6`): drop every 2nd frame (preserving playback speed) and test `(lossy: 80/128)` → `(lossy: 160/64)` → `(lossy: 200/32)`.
       - Phase C (If still `> targetBytes` and `allowScaleDown` is true): scale dimensions to `80%`, then `65%`, then `50%` (respecting minimum `48px`) with `(lossy: 140/96)` / `(lossy: 200/48)`.
    3. Tracks best passing result (largest quality that fits `<= targetBytes`) and smallest overall result. Returns structured diagnostics: `{ file, achievedTarget, passes, appliedSummary }`.

### 4.4 Built-in Sample GIFs (`public/samples/`)
Generate 3 real, lightweight, visually clear animated GIFs via a reproducible script (`scripts/generate-samples.mjs` or `scripts/generate_samples.py`) committed to the repo:
1. `public/samples/transparent-emoji.gif` (`256×256`, 16 frames, transparent background, colorful bouncing geometric mascot/badge, ~160–320 KB so Discord `256KB` / Slack `128KB` compression visibly shrinks it!).
2. `public/samples/qa-bug-repro.gif` (`640×360`, 24 frames, synthetic crisp app UI recording with moving cursor, button hover, toast alert, ~350–650 KB — ideal for target size, speed, crop, and frame extractor).
3. `public/samples/neon-badge-transparent.gif` (`200×200`, 14 frames, transparent background with high-contrast dark + light outlines — ideal for inspecting dark/light chat bubble edges).

### 4.5 UX & Accessibility Checklist
- Support drag-and-drop anywhere on dropzone, file input click, and clipboard paste (`paste` event for GIF files).
- Clean light/dark theme toggle persisted in `localStorage` without flash-of-wrong-theme.
- Mobile-responsive layout (stacks cleanly at `390px` viewport without horizontal overflow).
- Clear disabled/loading states, progress indicator (`Pass 3/8 · 184 KB → target 128 KB`), cancel/re-run safety, and explicit non-GIF / corrupt-GIF error handling.
- All buttons have generous hit area (`min-h-10`), clear focus rings, and crisp labels.
- Zero external network requests during GIF processing (100% local verification!).

### 4.6 Documentation & Maintainability
- `README.md`: Local dev, build, test commands, configuration locations, sample regeneration, Cloudflare Pages deploy steps, and QA acceptance checklist.
- `AGENTS.md`: Project conventions for future AI agents.
