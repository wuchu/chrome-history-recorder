## 1. Steady-state chrome transparency

- [x] 1.1 In `packages/ui/src/styles/shell.css`, change the base `html, body` background to `transparent` and delete the `html.chrome-popover-open` rule.
- [x] 1.2 In `packages/ui/src/shell/Shell.tsx`, remove the `chrome-popover-open` class add/remove from `setChromePopover`; keep the controlled `toolsOpen` state and the `IPC.chromePopover` call, and still close the menu when the IPC fails.
- [x] 1.3 In `packages/ui/src/styles/shell.css`, give `.modal-layer` an opaque `--panel` base beneath the `--scrim` layer so permission/confirmation dialogs keep obscuring the page.

## 2. Borderless toolbar icon buttons

- [x] 2.1 In `packages/ui/src/styles/global.css`, add `--icon-hover` (`rgb(52 50 46 / 10%)` light, `rgb(255 255 255 / 14%)` dark) beside `--interactive-hover`, including the duplicated prefers-color-scheme dark declaration.
- [x] 2.2 In `packages/ui/src/styles/shell.css`, add `#more` to the borderless resting group shared with `#back`, `#forward`, and `#reload` (transparent border and background, muted icon color).
- [x] 2.3 In `packages/ui/src/styles/shell.css`, replace the separate hover rules with one shared hover rule for `#back`, `#forward`, `#reload`, `#more`, and `#toggle-capture`: transparent border, `background: var(--icon-hover)`, `color: var(--fg)`; keep the capture dot on `--danger` and preserve the disabled and pressed-panel states.

## 3. Docs and verification

- [x] 3.1 Update `packages/desktop/MANUAL-CHECKLIST.md`: opening/closing the tools menu never flashes the window over an opaque page, the Capture panel, or the docked Chat; rest-state transparency across both themes, the blank tab, section views, and the Capture panel page; dialog backdrop stays opaque; borderless 更多 plus hover/disabled states for all five controls.
- [x] 3.2 Run `pnpm test`, `pnpm lint`, `pnpm --filter desktop exec tsc -p tsconfig.json`, and `pnpm build:ui`; format touched files with Prettier.
- [x] 3.3 Runtime check in an isolated development profile (temporary `BMR_HOME` and Electron user-data dir): record the window at 60fps while opening and closing the tools menu at least five times in both themes and confirm no full-window flash frame, the page stays visible around the menu, dialogs still obscure the page, and the five controls match the hover/disabled spec; then tear the instance down.
