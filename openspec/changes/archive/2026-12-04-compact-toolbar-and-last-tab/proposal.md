## Why

The toolbar's back/forward/reload buttons carry borders and standard spacing that make the navigation cluster visually heavy, and a separate submit control duplicates the address field since Enter already submits it. Separately, the sole page tab is pinned even when it shows real content, so users cannot get back to a blank tab without opening another tab first.

## What Changes

- Back, forward, and reload render without borders or filled backgrounds, keep their 32px hit areas, gain a soft rounded hover fill, and sit in a tighter 2px cluster.
- The separate 打开 submission control is removed from the toolbar; Enter (and Alt+Enter for a new tab) in the address field remains the only submission path. This supersedes the icon-only 打开 control introduced by the still-unarchived `polish-home-toolbar` change, whose delta has been updated so it no longer requires that control.
- A sole page tab SHALL offer its close control when it shows content other than the start page; closing it opens a new start-page tab and activates it.
- A sole start-page tab remains non-closable (no × and close shortcuts are inert), so the tab strip never empties.
- The manual verification checklist is updated for the new toolbar and last-tab behavior.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-window-chrome`: adds a requirement for borderless, compact Home navigation controls.
- `desktop-browser-shell`: the view lifecycle requirement now replaces a closed sole content tab with a new start-page tab instead of protecting every last tab.

## Impact

- `packages/ui/src/shell/Shell.tsx` — remove the `#go` control and `EnterOutlined`; the tab × continues to key off `closable`.
- `packages/ui/src/styles/shell.css` — borderless navigation controls, 2px gap, remove `#go` rules.
- `packages/desktop/src/browser/tab-model.ts` — add the pure `canCloseTab` rule.
- `packages/desktop/src/main.ts` — blank-tab detection, closability reporting, and start-page replacement when closing the sole content tab.
- `packages/desktop/test/tab-model.test.ts` and `packages/desktop/MANUAL-CHECKLIST.md`.
