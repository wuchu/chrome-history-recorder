## Context

The macOS desktop app is packaged with electron-builder (`packages/desktop/electron-builder.yml`, `buildResources: build`) but configures no application icon, so the released `.app` still carries the stock `electron.icns`. The WXT Chrome extension declares no icons and has no `public/` icon assets. As a result, Dock, Finder, the Chrome toolbar, and extension management pages all show a generic Electron/extension identity while unsigned internal test builds are being handed out.

An icon exploration compared three directions:

| Direction | Metaphor | 16 px behavior |
| --- | --- | --- |
| A. Aperture ring + play, red dot in the ring gap | lens capture + media | ring/triangle/dot survive; gap detail lost |
| **B. Viewfinder corners + play + red dot** | capture frame + media + recording | brackets fade but "frame + triangle" still reads |
| C. Stacked media cards + AI sparkle | library + AI organization | collapses into a blob |

Direction B was selected because it maps most literally onto the product name ("Capture Browser") and the automatic-capture mental model, and it degrades best at toolbar sizes. A's teal→violet gradient language is reused so the mark still looks like a crafted tool rather than a generic play button.

Constraints: packaging is macOS arm64 only; `sharp` (0.33) is already a root devDependency; the extension is WXT 0.20 with a standard `public/` directory; generated assets should exist in a fresh checkout so `pnpm dev` shows a real icon before the first packaging run.

## Goals / Non-Goals

**Goals:**

- One master SVG as the single source of truth, rasterized deterministically into every icon surface.
- A macOS application icon that replaces the stock Electron icon in the packaged `.app`.
- A complete extension icon set (16/32/48/96/128) wired into the MV3 manifest, including the toolbar action icon.
- Legibility at 16 px and correct macOS safe-area margins.
- Cheap verification: regenerate in the build, assert output dimensions/alpha, inspect the packaged bundle once per change.

**Non-Goals:**

- Tray icon replacement (stays the current programmatic 16 px template image).
- Wordmark/typography, App Store screenshots and marketing art, website favicon.
- Alternate light/dark or seasonal icon variants.
- Changes to in-UI iconography (`desktop-iconography` spec) or signing/notarization.

## Decisions

### 1. Adopt direction B with A's gradient palette

Composition baseline (design tokens, 1024 px canvas):

| Token | Value |
| --- | --- |
| Canvas | 1024×1024, transparent |
| Squircle tile | 824×824 centered at (100,100), radius ≈188 (Apple icon grid) |
| Background | linear gradient `#17254E` → `#0C1226` (60%) → `#060A14` |
| Bracket stroke | ≈62 px, round caps, gradient `#5EEAD4` → `#38BDF8` (50%) → `#818CF8` |
| Play glyph | `#F8FAFC`, ≈210 px tall, optically centered |
| Recording dot | `#FF453A`, Ø≈108 px at tile upper-right, clear of the brackets |
| Baked shadow | none (Dock/Finder add depth) |

Alternatives: direction A's ring (rejected — the gap-and-dot detail is the first thing lost below 32 px, and the ring reads more "camera app" than "browser capture"); direction C (rejected — too much detail, fails 16 px, and "library/AI" is secondary to "capture"). The chosen mark deliberately contains no text and no sparkle so it survives the ladder down to 16 px.

The exploration sketch uses a 512 canvas with a tighter 24 px inset; the production master normalizes to Apple's 824/1024 grid so the icon does not look oversized next to native apps in the Dock.

### 2. Master SVG lives at `packages/desktop/build/icon.svg`

`build/` is already electron-builder's `buildResources` directory and is not gitignored (only `build/backend/` is), so the master and its generated `icon.png` sit together next to the packaging config. Alternatives considered: a new root `assets/` folder (extra top-level concept for two consumers) and `packages/ui` (the icon is not UI). The extension consumes generated PNGs, not the SVG, so it does not need a copy.

### 3. Rasterize with an ESM script using the existing `sharp` devDependency

`scripts/generate-app-icons.mjs` reads the master SVG and writes:

- `packages/desktop/build/icon.png` — 1024×1024.
- `packages/extension/public/icon/{16,32,48,96,128}.png`.

Implementation notes: `sharp(svg).resize(size, size, { fit: 'contain' }).png({ compressionLevel: 9 })`, transparent background, `density` high enough that the SVG is rendered above target then downsampled. Paths resolve from the script location so it works from any cwd. The script fails loudly if `sharp` cannot load or an output cannot be written.

The generated PNGs are committed so a fresh clone can run `pnpm dev` and show the real icon without first building. The root `build` script runs `pnpm icons:generate` before the extension/desktop builds, so committed rasters cannot drift from the SVG during packaging. `dist:mac*` scripts already run `pnpm -w build`, so one hook covers packaging.

### 4. Electron-builder consumes the PNG and converts it to `.icns`

Add `icon: build/icon.png` under `mac:` in `electron-builder.yml`. electron-builder's app-builder converts the PNG to the bundle's `.icns`; this avoids shelling out to macOS `iconutil` and keeps the script cross-platform.

Alternative: generate an `.iconset` + `.icns` in the script via `iconutil` (macOS-only, more moving parts, iconset clutter in `build/`). Rejected as the default; kept as a fallback if PNG conversion quality or support turns out to be inadequate.

### 5. Extension icons live in `public/icon/` and are declared explicitly

Write the five PNGs to `packages/extension/public/icon/` and declare in `wxt.config.ts`:

- `manifest.icons` → `{16,32,48,96,128}` pointing at `icon/<size>.png`.
- `manifest.action.default_icon` → same map (so the toolbar never falls back to a generic puzzle glyph).

WXT can auto-discover icons from `public/icon/`, but explicit manifest entries document intent and are testable in the built `manifest.json`. Leading slash is omitted to match WXT/Chrome examples.

### 6. Verification is cheap and mostly automated

Add `scripts/check-app-icons.mjs` (`pnpm icons:check`) that asserts: all outputs exist, PNG dimensions match their names, 1024 desktop icon has alpha, and — when a built extension is present — its `manifest.json` lists all five icons and every referenced file resolves. Manual checks per change: view generated PNGs at 16/32/64/128/1024 on light and dark desktops, then confirm a packaged `.app` shows the new icon (and is not serving a cached Dock icon).

## Risks / Trade-offs

- **electron-builder does not convert `icon.png` to `.icns` as expected** → the first `dist:mac:dir` verification catches it; fallback is to add an `iconutil` iconset step to the generation script and point `mac.icon` at `build/icon.icns`.
- **Dock icon cache masks the new icon during verification** → inspect the built `.app/Contents/Resources` first, then test with a cleared icon cache/relaunch; the bundle file is the source of truth.
- **16 px legibility loss** (brackets thinning, dot sub-pixel) → bracket stroke and dot size are tuned against a real 16 px render; the mark was chosen specifically for this ladder. If the dot disappears, enlarge it slightly rather than adding glow.
- **Committed rasters drift from SVG** → root `build` regenerates before packaging, and `icons:check` compares dimensions; reviewers regenerate when touching the SVG.
- **SVG rasterization differences** (fonts/features) → the master contains only shapes and gradients, no text or filters.
- **Extension branding mismatch** (manifest still says "Media Recorder") → out of scope here; the icon does not depend on the display name.

## Migration Plan

Land the master SVG, generated PNGs, config changes, and scripts in one change. Existing installs keep working; the next build picks up the icon. Rollback: revert the config/asset files; electron-builder falls back to the stock icon. No data or runtime migration.

## Open Questions

- Should the tray glyph be replaced by a monochrome template version of the new mark in a follow-up? (Deferred; template rendering needs its own 16/32 assets and `main.ts` wiring.)
- Brand naming: `Capture Browser` (desktop) vs `Media Recorder` (extension manifest) — can be aligned later; the mark is name-independent.
