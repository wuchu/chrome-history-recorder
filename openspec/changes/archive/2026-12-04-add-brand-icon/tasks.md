## 1. Master artwork

- [x] 1.1 Create `packages/desktop/build/icon.svg` with the direction-B mark (viewfinder brackets, play glyph, recording dot) on a 1024 canvas using the 824/1024 squircle, gradient palette, and proportions from `design.md`
- [x] 1.2 Render the SVG at 1024/128/32/16 and tune bracket stroke, play size, and dot diameter so the 16 px silhouette still reads frame + triangle + dot

## 2. Generation tooling

- [x] 2.1 Add `scripts/generate-app-icons.mjs` that reads the master SVG via `sharp` and writes `packages/desktop/build/icon.png` (1024) plus `packages/extension/public/icon/{16,32,48,96,128}.png`
- [x] 2.2 Add `icons:generate` to the root `package.json` and run it as the first step of the root `build` script
- [x] 2.3 Run `pnpm icons:generate` and commit the generated PNG outputs so a fresh checkout has icons in dev mode

## 3. Desktop packaging

- [x] 3.1 Set `mac.icon: build/icon.png` in `packages/desktop/electron-builder.yml`
- [x] 3.2 Run `pnpm --filter desktop dist:mac:dir` and confirm the `.app` bundle contains a brand `.icns` referenced as the bundle icon instead of the stock `electron.icns`
- [x] 3.3 Open the packaged app in Finder/Dock and verify the icon renders correctly at native size (clear the Dock icon cache if a stale icon appears)

## 4. Extension integration

- [x] 4.1 Declare `manifest.icons` and `manifest.action.default_icon` (16/32/48/96/128 → `icon/<size>.png`) in `packages/extension/wxt.config.ts`
- [x] 4.2 Build the extension and verify the built `manifest.json` lists all five sizes and that every referenced file exists at its declared dimensions

## 5. Verification and documentation

- [x] 5.1 Add `scripts/check-app-icons.mjs` (`pnpm icons:check`) asserting output existence, PNG dimensions, desktop alpha, and built-manifest icon entries when a build is present
- [x] 5.2 Review the generated PNGs at 16/32/48/96/128/1024 on light and dark desktops and confirm the mark stays legible
- [x] 5.3 Update packaging notes in `packages/desktop/README.md` (and the root README if it documents icon/build assets) with the `icons:generate` workflow and source-of-truth location
- [x] 5.4 Run `pnpm format:check` and `pnpm lint` on the changed files, then `pnpm build` to confirm the full pipeline remains green
