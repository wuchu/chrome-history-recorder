# Proposal: App brand icon

## Why

The macOS build currently ships Electron's default icon (the released app bundle still contains `Contents/Resources/electron.icns`), and the Chrome extension declares no icon set at all. In the Dock, Finder, Chrome toolbar, and extension management pages the product is therefore indistinguishable from a stock Electron app. Now that internal test builds are being distributed, the product needs one recognizable, on-message mark that works from a 1024 px Dock icon down to a 16 px toolbar slot.

## What Changes

- Add a master SVG mark (direction **B** from the icon exploration): viewfinder corner brackets framing a play glyph, a red recording dot, on a deep-navy squircle with a teal→violet gradient. The SVG becomes the single source of truth; no hand-edited PNGs.
- Add a deterministic raster generation script driven by the existing root `sharp` devDependency. It produces:
  - `packages/desktop/build/icon.png` (1024×1024) consumed by electron-builder for the macOS `.app` icon.
  - Extension icons at 16/32/48/96/128 px under `packages/extension/public/icon/`.
- Wire the generated assets into packaging:
  - point electron-builder's macOS target at the generated icon explicitly;
  - declare `manifest.icons` explicitly in `packages/extension/wxt.config.ts`.
- Add an `icons:generate` root script and document it where packaging is described.
- Add verification that a packaged app bundle contains the custom `.icns` and that the built extension manifest lists the icons.

**Not in scope:** tray template icon redesign (stays the current programmatic placeholder), wordmark/typography, App Store listing artwork, alternate light/dark or holiday icon variants.

## Capabilities

### New Capabilities

- `brand-icon`: single-source vector product mark, its rasterization pipeline, and consumption by the desktop app and extension icon surfaces.

### Modified Capabilities

<!-- None: desktop-iconography governs in-UI Ant Design glyphs, which are unchanged. -->

## Impact

- New assets: `packages/desktop/build/icon.svg`, generated `packages/desktop/build/icon.png`, and `packages/extension/public/icon/*.png`.
- Config: `packages/desktop/electron-builder.yml` (mac icon), `packages/extension/wxt.config.ts` (`manifest.icons`).
- Tooling: new `scripts/generate-app-icons.mjs` and `icons:generate` entry in the root `package.json`; uses the already-present `sharp` devDependency, so no dependency changes.
- Docs: packaging notes in `packages/desktop/README.md`.
- No runtime behavior changes; affects build output and packaging only.
