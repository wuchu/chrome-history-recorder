## 1. Title band separator

- [x] 1.1 In `packages/ui/src/styles/shell.css`, remove `#titleband`'s `border-bottom` and add a `#titleband::after` 1px separator with `left: var(--rail-width); right: 0; bottom: 0`
- [x] 1.2 Confirm the separator's leading edge meets `#nav-rail`'s `border-right` corner with no gap in collapsed and expanded states
- [x] 1.3 Keep `body.section-home #titleband` free of a separator and untouched by the new pseudo-element
- [x] 1.4 Move the glass separator color to the pseudo-element (`var(--glass-edge)`) and keep the reduced-transparency fallback (`var(--line)`) in the existing media block

## 2. Rail collapse toggle

- [x] 2.1 In `#nav-toggle`, remove the border and inset resting fill; keep size, margin, and hit area
- [x] 2.2 Add a hover state using `var(--interactive-hover)` with `--fg` icon color, no border
- [x] 2.3 Remove the glass and reduced-transparency overrides that re-add a border or fill to `#nav-toggle`

## 3. Global Chat toggle

- [x] 3.1 In `#global-controls button`, remove the border and inset resting fill; keep 32px size and trailing placement
- [x] 3.2 Add a hover state using `var(--interactive-hover)` with `--fg` icon color, no border
- [x] 3.3 Replace the `.active` accent-border indicator with a persistent `var(--selection-bg)` fill and `--fg` icon, declared after the hover rule so the selected fill survives hover
- [x] 3.4 Remove the glass and reduced-transparency overrides that re-add a border or fill to the Chat toggle

## 4. Verification

- [x] 4.1 Run the UI dev shell and check non-Home sections: separator starts at the rail and joins the rail border; Home unchanged
- [x] 4.2 Collapse and expand the rail; confirm the separator follows the rail width and the corner stays aligned
- [x] 4.3 Hover both toggles; confirm hover highlight, no border; open the chat and confirm the selected fill in light and dark themes
- [x] 4.4 Check the traffic-light line stub (x=56-80) in the running app and confirm it reads acceptably
- [x] 4.5 Run `pnpm --filter ui test` and `pnpm build:ui` to confirm existing theme-token checks and type/build pass
