## Context

The trusted chrome (`packages/ui`) draws two fixed bands at the top of the window: `#titleband` spans the full width at 44px, and `#nav-rail` starts at `top: var(--titlebar-height)` with a 1px `border-right`. Both paint `var(--panel)` (or `var(--glass-chrome-tint)` under `body.window-glass`), so their left column is already one surface — except the title band's full-width `border-bottom` (shell.css:44), which lays a hairline directly above the rail and stops the two surfaces from reading as one piece.

`#nav-toggle` (rail bottom, shell.css:1092-1108) and `#global-controls button` / `#toggle-chat` (band trailing edge, shell.css:1133-1155) are bordered, inset-filled pills. The Home toolbar navigation controls already follow a borderless icon-button treatment (spec `desktop-window-chrome` → "Borderless Home navigation controls"), and the rail's nav items use `--interactive-hover` / `--selection-bg` (shell.css:1065-1073).

## Goals / Non-Goals

**Goals:**

- Merge the rail column and the title band into one continuous surface with a clean corner at the rail's trailing edge.
- Make the rail collapse toggle and the global Chat toggle borderless, hover-highlighted icon buttons consistent with existing chrome controls.
- Keep the open state of the Chat toggle legible after removing its accent border.
- Preserve glass (`--glass-edge`) and reduced-transparency fallbacks.

**Non-Goals:**

- No change to rail width, collapse behavior, persistence, hit areas, or the toggle's position.
- No change to the Home full-width band (it already has no separator) or to the tab strip.
- No desktop main-process, preload, IPC, or data-profile changes.

## Decisions

### Draw the separator as an inset pseudo-element

Replace `#titleband { border-bottom: ... }` with `border-bottom: 0` plus `#titleband::after` positioned `left: var(--rail-width); right: 0; bottom: 0; height: 1px`. A border cannot be partially suppressed, and `linear-gradient` borders cannot follow the rail width variable cleanly; the absolutely positioned 1px element tracks `--rail-width` (56px collapsed, 200px expanded) without JS.

Alternative considered: extend `#nav-rail` to `top: 0` behind the band. Rejected — the band (z-index 30) paints over it anyway, so the border still needs clipping.

### Cut at the rail width, not the traffic-light reserve

`--traffic-light-reserve` (80px) exceeds the collapsed rail (56px), so cutting at 80px would leave the horizontal line starting at x=80 while the rail's vertical border sits at x=56 — a 24px corner mismatch. Cutting at `--rail-width` makes the separator and the rail's `border-right` meet exactly at the corner (x=rail-width, y=44). Trade-off: a 24px line stub remains under the right end of the traffic-light area. This is accepted; it is visible only in the narrow band between x=56 and x=80 and keeps the corner geometry correct.

### Reuse existing tokens for button states

Both toggles use `border: 0`, `background: transparent` at rest; hover applies `--interactive-hover` and `--fg` (same as `.nav-item:hover`); the Chat toggle's open state uses `--selection-bg` with `--fg` (same as `.nav-item.active`). The `.active` rule is declared after the `:hover` rule in the same specificity class so an open toggle keeps its selected fill while hovered.

### Route glass overrides to the new surfaces

The existing glass rules that re-add `--glass-edge` borders and `--glass-highlight` fills to `#global-controls button` and `#nav-toggle` (shell.css:1274-1278 and the reduced-transparency mirror at 1305-1309) are removed; the buttons stay transparent over the chrome tint at rest. The glass separator color moves from `#titleband { border-bottom-color: var(--glass-edge) }` to `#titleband::after { background: var(--glass-edge) }`, with the reduced-transparency block falling back to `var(--line)`. The Home glass band (no separator, inset glow) is untouched.

## Risks / Trade-offs

- [24px separator stub under the traffic lights] → Accepted for correct corner geometry; validate in the running app. If it reads poorly, the fallback is to cut at `max(rail-width, reserve)` and accept the 24px corner offset.
- [Chat open state becomes subtle after losing the accent border] → Selected fill matches the active nav item, an established pattern; verify contrast in light and dark themes.
- [Pseudo-element forgotten in a future band restyle] → The spec now states the separator geometry for non-Home bands; the Home rule stays a separate explicit override.

## Migration Plan

Not applicable — CSS-only visual change inside `packages/ui`; no persisted state or data migration. Rollback is reverting `shell.css`.
