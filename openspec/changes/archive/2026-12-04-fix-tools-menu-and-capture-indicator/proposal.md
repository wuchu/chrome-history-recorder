# Fix the Home Tools Menu Occlusion and Add a Capture Activity Dot

## Why

The Home toolbar tools menu (更多) is painted by the chrome view below the page
view, so over an opaque web page its popup is hidden even though the DOM reports
it open; only the start page's mostly empty background makes it look visible.
Separately, the Capture toggle is an always-identical camera icon, so users
cannot tell from the toolbar whether the active tab is being captured.

## What Changes

- Keep the themed tools menu, but raise the chrome view above content views
  while the menu is open (transparent chrome background, page stays visible
  around the menu) and restore the normal stacking when it closes.
- Move the tools menu trigger to the toolbar's trailing edge, after the Capture
  control.
- Replace the Capture toggle's camera icon with a red status dot: a pulsing
  (blinking) red dot while the active tab is being captured, a static red dot
  otherwise; clicking the dot still toggles the Capture panel.
- Include the owning tab id in the capture-state broadcast (and in
  `captureGetState`) so the chrome can decide whether the active tab is the one
  being captured, including after a chrome renderer reload.

## Capabilities

### New Capabilities

<!-- none -->

### Modified Capabilities

- `desktop-browser-shell`: adds requirements for the tools menu rendering above
  content views, the toolbar's trailing control order, and the Capture activity
  indicator's blinking/static behavior.
- `desktop-iconography`: the "Desktop action buttons use Ant Design icons"
  requirement no longer mandates `VideoCameraOutlined` for the Capture toggle;
  that control becomes a status dot.

## Impact

- `packages/ui/src/shell/Shell.tsx`: controlled tools-menu open state, raise/
  lower IPC calls, capture-state subscription and red-dot rendering; remove the
  camera icon import.
- `packages/ui/src/styles/shell.css`: scoped transparent chrome background while
  the menu is open, blinking dot animation (with reduced-motion handling), and
  borderless capture-toggle styling.
- `packages/desktop/src/main.ts`: transparent chrome view background, a
  chrome-only popover raise/lower IPC handler, and `tabId` in capture
  snapshots/broadcasts.
- `packages/desktop/src/ipc/contract.ts`, `packages/desktop/src/preload.ts`,
  `packages/ui/src/bridge/types.ts`: `CaptureStateSnapshot` type and the new
  popover IPC.
- `openspec/changes/polish-home-toolbar/specs/desktop-iconography/spec.md`:
  keep the unarchived delta consistent with the red-dot requirement.
- `packages/desktop/MANUAL-CHECKLIST.md`: manual checks for the menu over an
  opaque page and the dot's two states.
