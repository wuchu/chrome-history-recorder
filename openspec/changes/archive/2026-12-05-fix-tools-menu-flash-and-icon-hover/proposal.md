## Why

Opening the Home tools (更多) menu makes the whole window flash once: the chrome renderer toggles its background to transparent and asks the main process to raise the chrome view in the same tick, so the first composited frame of the raised chrome is still opaque. Separately, the 更多 trigger still renders with a border and fill, and the borderless toolbar icon buttons (back, forward, reload/stop, 更多, capture dot) give only a faint or no hover highlight, so the compact toolbar looks inconsistent.

## What Changes

- Make the trusted chrome document transparent at all times instead of only while the tools menu is open: `html`/`body` stop painting a background, while the title band, Home toolbar, and navigation rail keep painting their own. Opening the menu becomes a pure z-order change, so no full-window flash frame is possible.
- Remove the `chrome-popover-open` document class and its add/remove logic from the shell renderer; the main-process layering IPC stays as is.
- Give the full-window dialog layer (permission/confirmation) an opaque panel-colored base under its scrim so dialogs keep obscuring the page exactly as today.
- Restyle the 更多 trigger as a borderless transparent icon button, matching back/forward/reload.
- Introduce a dedicated, stronger hover fill token and apply one shared hover treatment to back, forward, reload/stop, 更多, and the capture toggle: rounded highlight background plus primary foreground icon color; disabled controls stay flat.
- Preserve hit areas, accessible names, capture-dot behavior, and the trailing toolbar order.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-browser-shell`: adds a requirement that the chrome surface composes transparently at all times, that opening the tools menu never produces a full-window flash, and that modal dialogs keep an opaque backdrop.
- `desktop-iconography`: adds a requirement that the five borderless toolbar icon controls share a visible hover highlight and that 更多 carries no border or resting fill.

## Impact

- `packages/ui/src/shell/Shell.tsx` — drop the `chrome-popover-open` class handling from the tools popover open/close path.
- `packages/ui/src/styles/shell.css` — transparent `html`/`body`, borderless 更多, shared icon-button hover, opaque modal base; remove the `chrome-popover-open` rule.
- `packages/ui/src/styles/global.css` — add an `--icon-hover` token for both themes (including the prefers-color-scheme fallback block).
- `packages/desktop/MANUAL-CHECKLIST.md` — flash-free menu opening and hover checks.
- No main-process or IPC contract changes. This change stacks on the unarchived `fix-tools-menu-and-capture-indicator` (popover layering) and `polish-home-toolbar` (iconography) changes; its spec deltas assume those pending requirements are in effect.
