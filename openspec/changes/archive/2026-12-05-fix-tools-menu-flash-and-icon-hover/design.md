## Context

`fix-tools-menu-and-capture-indicator` (unarchived, complete) raised the chrome `WebContentsView` above the page while the tools menu is open. To keep the page visible around the menu, the renderer adds `html.chrome-popover-open` (making `html`/`body` transparent) and then calls `IPC.chromePopover` in the same tick. The main process re-attaches the chrome view synchronously, but the renderer's transparent frame is only painted on a later frame, so the first composited frame of the raised chrome still paints `--panel` over the whole window — the whole-page flash the user reports. Closing the menu does not flash because the page regains the top layer immediately.

Layout facts that matter: the chrome view is full-window; the trusted content/section views plus the Capture and docked Chat columns cover everything except the title band, Home toolbar, and navigation rail, all of which already paint their own backgrounds. A page tab always exists (closing the last page tab creates a blank replacement), so the area below the toolbar is never left uncovered in the rest state.

## Goals / Non-Goals

**Goals:**

- Opening/closing the tools menu must never repaint the window with the chrome surface background.
- Keep the menu above the page, Capture panel, and docked Chat exactly as today.
- Keep permission/confirmation dialogs obscuring the page as today.
- Make 更多 borderless and give back, forward, reload/stop, 更多, and the capture toggle one shared, clearly visible hover highlight.
- Leave hit areas, accessible names, capture-dot behavior, and toolbar order untouched.

**Non-Goals:**

- Replacing the antd dropdown with a native menu or a dedicated popover view.
- Changing the main-process layering IPC or the capture-dot state machine.
- Restyling other controls (find bar, tabs, nav rail) or changing global hover tokens.

## Decisions

**1. Make the shell document transparent at all times, not just while the popover is open**

- `packages/ui/src/styles/shell.css`: change the base `html, body` rule to `background: transparent`; delete the `html.chrome-popover-open` rule.
- `packages/ui/src/shell/Shell.tsx`: drop the class add/remove from `setChromePopover`; keep the controlled `toolsOpen` state and the `IPC.chromePopover` call so layering (and its `did-start-loading` reset) still works. Failure paths still close the menu.
- The visible shell regions already paint their own backgrounds (`#titleband`, `#toolbar`, `#nav-rail`), and the remaining chrome pixels are covered by trusted views at rest, so rest-state rendering is unchanged. Opening the menu becomes a pure stacking change with no opacity transition, so no opaque frame can be composited.
- Alternatives considered:
  - Pre-warm the class on `pointerenter`/`focus` of 更多, keep the class while open. Works, but keeps a timing-based state machine and needs a double-`requestAnimationFrame` fallback for keyboard opens.
  - Delay the raise by one or two animation frames after adding the class. Still a heuristic across the renderer/GPU commit boundary.
  - Dedicated popover `WebContentsView` or `Menu.popup`. Robust but introduces a new UI surface or changes the menu's look; out of proportion for a flash fix.
- Permanent transparency is deterministic, removes state, and is visually identical at rest because the transparent pixels are always behind opaque trusted views.

**2. Keep the dialog backdrop opaque**

`.modal-layer` currently relies on the opaque `html`/`body` background; with permanent transparency the page would show through the 38% scrim. Give `.modal-layer` an opaque base under the scrim (`background-color: var(--panel)` + the scrim as a background image layer) so permission/confirmation dialogs look exactly as before. The Capture panel page is unaffected: it sets `body.capture-panel-page { background: var(--panel); }` in the same stylesheet.

**3. Shared borderless icon-button treatment with a stronger hover token**

- `packages/ui/src/styles/global.css`: add `--icon-hover` (light `rgb(52 50 46 / 10%)`, dark `rgb(255 255 255 / 14%)`), declared next to `--interactive-hover` in the light block and both dark declarations (dark theme block and prefers-color-scheme fallback).
- `packages/ui/src/styles/shell.css`: add `#more` to the existing borderless group (`#back, #forward, #reload`), extend that group with a transparent resting background, and replace the separate hover rules with one shared hover rule for `#back`, `#forward`, `#reload`, `#more`, and `#toggle-capture`: transparent border, `background: var(--icon-hover)`, `color: var(--fg)`. The capture dot keeps its own `--danger` background, so the icon-color shift does not affect it. Disabled rules stay as today.
- `--icon-hover` stays scoped to toolbar icon buttons rather than raising `--interactive-hover` globally, which would also change tabs, menus, and console controls the user did not ask about.

## Risks / Trade-offs

- [Chrome pixels that are neither painted nor covered now expose the BaseWindow background (#EFEFEE light / #1F1F1F dark) instead of `--panel`] → The title band, toolbar, and rail paint themselves and all remaining regions are covered by trusted views in every section/panel combination; verify boot, blank tab, section views, docked Chat, and Capture panel in both themes.
- [The flash might also come from the compositor recreating the chrome surface on re-add, not only from the opacity race] → If a flash frame survives this change, fall back to hiding the chrome view during the reorder and showing it after the next frame; verify with a 60fps screen recording in an isolated profile.
- [A dialog path that does not use `.modal-layer` could show the page through its backdrop] → Audit dialog markup before implementing; extend the opaque base to any other full-window scrim.
- [`capture.html` imports `shell.css`, so `html` becomes transparent there too] → `body.capture-panel-page` already paints `--panel`; verify the panel's background in both themes.
- [Hover contrast token is theme-sensitive] → Check both themes and disabled states in the manual checklist.
