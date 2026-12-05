## Context

The Home tab strip lives entirely in the chrome renderer:

- `#titleband` is a 44px fixed band on `--panel` with a 1px `--line` bottom border (`packages/ui/src/styles/shell.css`). The same element hosts section titles on non-Home destinations.
- `.tab-strip` and `.tab-list` vertically center tabs; `.tab` is a 210px-wide pill — `border-radius: 10px`, transparent border, 4px gaps; `.tab.active` uses `--surface-card-soft` plus a 1px border and a drop shadow.
- `#toolbar` sits directly below the band (`top: var(--titlebar-height)`, height 52px) on the same `--panel` surface, with its own bottom border toward the content.
- Theme surfaces are declared in `packages/ui/src/styles/global.css` and mirrored in `packages/ui/src/theme/tokens.ts` (`CSS_VAR_MAP`); `theme-tokens.test.ts` asserts the CSS values against the palette and the first-paint fallback block.

Light theme: `--panel` is `#ffffff`, `--surface-app` is `#efefee`. Dark theme: both `--panel` and `--surface-app` are `#1f1f1f`, so reusing `--surface-app` as a Chrome-like tab-strip frame would give zero contrast in dark mode.

Chrome's anatomy (reference: current Chrome on macOS): the tab strip is a frame-colored band above the toolbar; tabs are bottom-anchored with ~10px rounded top corners and square bottoms; the active tab fills with the toolbar surface and merges into it (no outline, no line under the tab); inactive tabs are transparent with hairline separators between them and a translucent hover fill; the close control shows on the active tab and on hover.

## Goals / Non-Goals

**Goals:**

- Home page tabs read as Chrome tabs: attached to the toolbar, no pill outline/shadow, active tab melting into the address row.
- Two distinct surfaces on Home (frame vs toolbar) on both light and dark themes.
- Inactive/hover/separator/close behavior matches Chrome's affordances.
- No changes to tab semantics, overflow scrolling, drag regions, or the new-tab control's behavior.

**Non-Goals:**

- Changing the 44px band height, traffic-light reserve, or main-process layout (omnibox overlay, docked chat, capture panel).
- Restyling non-Home title bands (sections keep `--panel` plus the bottom border).
- Adding favicons, tab reordering, drag-to-reorder, or tab shrink-below-min-width behavior.
- Reworking the new-tab control beyond a vertical offset; its circular hover is already specified.

## Decisions

### D1: Add a dedicated frame surface token instead of reusing `--surface-app`

Add `SurfaceFrame` to `ThemePalette` and `CSS_VAR_MAP`, and declare `--surface-frame` in `global.css` in three places: the light `:root` block, the explicit dark block, and the `prefers-color-scheme` fallback block.

Values: light `#E9E8E4` (warm gray, ~9% darker than the white toolbar surface), dark `#171717` (darker than the `#1F1F1F` panel surface).

`--surface-app` cannot express this: in dark mode it aliases to the same value as `--surface-card`/`--panel`, which would erase the active tab's edge. A dedicated token also keeps the Chrome rule literal — frame surface for the strip, panel surface for the active tab and toolbar — and the existing theme-consistency test picks up the light/dark/fallback sync automatically because it iterates `CSS_VAR_MAP`.

### D2: Scope the frame surface to the Home band

`body.section-home #titleband` switches to `--surface-frame` and removes the 1px bottom border. The `section-*` body class already exists (`Shell.tsx`), and section bands keep today's panel surface and border, so library/settings chrome is untouched. Removing the border on Home is what makes the active tab's bottom edge meet the toolbar row without a seam; the toolbar keeps its own bottom border toward the content.

### D3: Chrome tab geometry in CSS only

`.tab-strip`/`.tab-list` go back to `align-items: flex-end`; tabs become 34px tall (10px headroom in the 44px band), `border-radius: 10px 10px 0 0`, no border, no shadow. `.tab-list` drops its 4px gap so tabs sit flush; `.tab.active` uses `background: var(--panel)` with `color: var(--fg)`. `.tab:hover:not(.active)` uses `--interactive-hover` with the same top-rounded shape.

This is a pure renderer styling change: tab HTML, `-webkit-app-region`, activation, closing, and overflow scrolling are unchanged.

### D4: Hairline separators via a pseudo-element

Each tab after the first draws a 1px divider on its leading edge (`position: relative` on `.tab`, `::before` at the left edge, ~16px tall, vertically centered, `background: var(--line)`). The divider is hidden on the active tab, on the hovered tab, and on the tab immediately after an active or hovered tab, so the highlight always reads as one shape, like Chrome.

Rejected alternative: keep small gaps between tabs — simpler, but it preserves the segmented-pill look this change removes.

### D5: Close affordance on active, hover, and focus

`.tab-close` stays in the DOM and keeps its layout width; inactive tabs hide it with `opacity: 0` and `pointer-events: none` unless the tab is hovered or contains focus (`.tab:focus-within`). The active tab always shows it. This matches Chrome, keeps truncation stable (no text jump on hover), and preserves keyboard access; middle-click close on the tab itself is unaffected.

Rejected alternatives: always showing the close control (not Chrome); removing it from inactive tabs entirely (breaks keyboard discoverability).

### D6: Keep the new-tab control, offset it to the tab-row center

`#tab-new` keeps its position immediately after the last tab and its borderless circular hover. Since the strip is bottom-anchored, the 26px button gets a 4px bottom margin so its center aligns with the 34px tab row's center.

## Risks / Trade-offs

- [Light frame surface is subtle on low-contrast displays] → the token is the single tuning point; `#E9E8E4` gives a visible edge against `#FFFFFF` and can be darkened without touching rules.
- [Removing the Home band border could read as a missing separator at the band's trailing area] → the frame-to-panel contrast and the active tab's fill already delineate the rows; section bands keep their border.
- [Hiding close controls on inactive tabs reduces discoverability] → hover and `:focus-within` reveal it, middle-click still closes, and the active tab always shows it.
- [Separators drawn inside tabs could intercept drag/click] → they are pseudo-elements of `.tab`, which is already `no-drag`; they carry no pointer semantics of their own.
- [Pixel drift between 34px tabs and the 44px band] → geometry is fixed in CSS and verified visually in both themes; the band height itself does not change.
