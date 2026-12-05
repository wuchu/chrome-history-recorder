## 1. Frame surface token

- [x] 1.1 In `packages/ui/src/theme/tokens.ts`, add `SurfaceFrame` to `ThemePalette` (light `#E9E8E4`, dark `#171717`) and map `'--surface-frame': 'SurfaceFrame'` in `CSS_VAR_MAP`.
- [x] 1.2 In `packages/ui/src/styles/global.css`, declare `--surface-frame` in the light `:root` block, the explicit dark block, and the `prefers-color-scheme` fallback block with the same values; keep the existing grouping/comments.

## 2. Home band surface

- [x] 2.1 In `packages/ui/src/styles/shell.css`, add `body.section-home #titleband { background: var(--surface-frame); border-bottom: 0; }` so the Home band uses the frame surface and loses its separator; confirm non-Home bands are unchanged.

## 3. Chrome tab anatomy

- [x] 3.1 Re-anchor the strip: `.tab-strip`/`.tab-list` use `align-items: flex-end`; `.tab-list` drops its `gap`; tabs become `height: 34px`, `border: 0`, `border-radius: 10px 10px 0 0`, `background: transparent`, `position: relative`.
- [x] 3.2 Active and hover states: `.tab.active { background: var(--panel); color: var(--fg); }` with no border/shadow; `.tab:hover:not(.active) { background: var(--interactive-hover); color: var(--fg); }`.
- [x] 3.3 Hairline separators: `.tab + .tab::before` draws a 1px, ~16px-tall centered divider with `background: var(--line)`; hide it on `.tab.active::before`, `.tab:hover::before`, `.tab.active + .tab::before`, and `.tab:hover + .tab::before`.
- [x] 3.4 Close affordance: hide `.tab-close` on inactive, unhovered tabs with `opacity: 0` and `pointer-events: none`; reveal it for `.tab.active`, `.tab:hover`, and `.tab:focus-within`; add a short opacity transition while preserving the button's layout width.
- [x] 3.5 New-tab alignment: give `#tab-new` a 4px bottom margin so its center matches the 34px tab row; keep the existing circular hover and position.

## 4. Verification

- [x] 4.1 Run `pnpm lint`, `pnpm test` (theme token sync), and `pnpm build:ui`.
- [x] 4.2 In light and dark themes on Home: the active tab fills with the toolbar surface and merges into the address row with no outline or seam; inactive tabs are transparent; separators hide next to the active/hovered tab; the close control appears on hover and on the active tab only, without text reflow.
- [x] 4.3 Overflow, drag, and behavior: many tabs still scroll horizontally with the new-tab control visible; tabs stay clickable, middle-click closes, double-click on the band still performs the title-bar action; the band remains a drag region outside tabs.
- [x] 4.4 Non-Home sections (媒体库/标签/任务/设置/下载) keep the panel band with its bottom border; docked-chat and floating-chat presentations leave the tab strip unchanged.
- [x] 4.5 Add and complete a manual item in `packages/desktop/MANUAL-CHECKLIST.md` covering the Home tab strip anatomy in both themes.
