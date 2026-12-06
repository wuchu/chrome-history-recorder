## Context

The main window is a transparent `BaseWindow` when native glass is active (`packages/desktop/src/main.ts:3431`). The trusted chrome view spans the window but only paints the title band, Home toolbar, navigation rail, and modal layers; its document is `background: transparent` (`packages/ui/src/styles/shell.css:6`). Glass regions cover exactly those chrome rectangles plus the docked chat column (`packages/desktop/src/window/glass-regions.ts:34`), so the content rectangle has no material and no surface of its own.

Content is therefore visible only while a child `WebContentsView` is composited there. Three paths break that assumption today:

- `createWindow` never passes `show: false`, so the transparent window appears before the chrome view or the first content view paints.
- Sections are created lazily and attached immediately after `loadURL` starts (`ensureSectionView` / `activateSection`, `main.ts:2222-2268`), so the first visit shows an empty view.
- `attachActiveContent` removes every content view and re-adds the target on every tab or section switch (`main.ts:1530-1563`), invalidating the target's compositor surface for at least one frame.

User confirmation (2026-12-05): the flash happens on every page-tab switch and every section switch, not only on cold start or first visits. That pins the primary cause on the re-parenting step; lazy section creation is a secondary contributor limited to first visits, and the missing window reveal gate only affects launch.

The extension of "Transparent chrome surface without repaint flashes" currently assumes transparent chrome is always covered by content views; that is what breaks.

## Goals / Non-Goals

**Goals:**

- No path may expose the desktop through the content rectangle: cold start, page-tab switch, first and repeated section switch.
- Content switches present the target immediately, without tearing down its compositor surface.
- Preserve glass: chrome bands stay translucent over native material, the docked chat column keeps its material, and opaque fallbacks behave as before.
- Keep view lifetimes, focus behavior, persistence, and the IPC contract unchanged.

**Non-Goals:**

- No eager creation of all section views at launch (lazy creation stays).
- No change to tab ownership, section definitions, glass geometry, layout constants, or theme tokens.
- No animated transition or cross-fade between content views.

## Decisions

### Paint a native backdrop view under all content

Create a plain Electron `View` (no `webContents`), set its background to the resolved theme surface (`THEME_WINDOW_BACKGROUNDS[resolved]`, which equals the console `BgBase`), and insert it at index 0 of `win.contentView`, below the chrome view and every content view. Its bounds follow `computeLayout`: `x = navWidth`, `y = contentTop`, right edge `= width - chatWidth`, bottom `= window height`. The right edge deliberately includes the Capture panel area and excludes only the docked chat column.

Alternatives considered:

- **Opaque chrome-view background** — rejected: the chrome view must stay transparent for the glass tint to show native material, and `bringChromeToFront` would then occlude the page during popovers and dialogs.
- **Opaque DOM backdrop inside the chrome shell** — rejected: it depends on React/CSS paint (the exact latency being fixed) and would be covered or uncovered incorrectly whenever the chrome view is raised for a popover, a permission dialog, or the tools menu.
- **Extra native glass/material region in the content area** — rejected: glass is intentionally limited to chrome and canvas; the content area must read as an app surface, not material.

The backdrop is native, so it is present from the first frame, independent of renderer load, and never participates in chrome-view z-order changes. Theme changes update it in the existing theme broadcast path.

### Switch content by visibility, not re-parenting

A page or section view is attached the first time it is displayed and then stays attached. Switching sets `setVisible(false)` on the previous view and `setVisible(true)` on the target; it never removes and re-adds the target. `addChildView` is used only for the first attach (and explicit overlay raising). This preserves the target's compositor surface, so switching between existing tabs and previously visited sections presents the destination in a single frame.

Stacking rules:

1. Backdrop at index 0.
2. Chrome view above the backdrop; `bringChromeToFront` keeps its current reorder behavior for popovers, permission dialogs, and confirmations. Because the chrome view is transparent outside its painted regions, keeping it above content is visually inert.
3. Content views above the chrome view or below it as the reorder leaves them; only one is visible, so order between them does not matter.
4. Capture overlay, omnibox overlay, and the docked chat view remain above the active content; the existing raise helpers (`raiseCapturePanel`, `raiseOmniboxOverlay`, chat dock) are invoked after a switch.

`attachActiveContent` keeps its call sites but reimplements them as: ensure target attached, enforce single visible content view, re-raise overlays, apply focus. Closing a chrome popover no longer needs to re-attach content; the same routine only restores visibility and overlay order.

Alternative considered: keep detach/attach but skip detaching the target. Rejected — the target still has to be added after the previous view was removed on every switch, which is the surface-invalidating step.

### Make content views transparent until they paint

Page and section views get `setBackgroundColor('#00000000')` at creation, matching the chat and omnibox views. Before the first committed frame the backdrop shows through; once the document paints, its own background covers the backdrop. This avoids a white native flash on first section visits and on loading page tabs, and avoids hard-coding a theme color into each view (which would go stale on theme changes).

### Reveal the main window after the chrome view paints

Create the `BaseWindow` with `show: false`, keep the existing maximize/fullscreen restore, and reveal it only after the chrome view's first frame. Since `BaseWindow` has no `ready-to-show`, use the chrome `webContents` `did-finish-load` event followed by a double `requestAnimationFrame` round-trip (`executeJavaScript`, not affected by the page CSP) and then `win.show()`/`win.focus()`. A bounded timeout (about 1.5s) reveals the window regardless, so a load failure cannot leave the app invisible. The tray "显示" item and the `activate` handler already call `win.show()` and need no change.

The native backdrop already makes the content rectangle opaque at reveal time; this gate exists for the title band and rail, which only exist after the chrome view paints.

### Keep first section visits lazy, with the backdrop as the placeholder

`ensureSectionView` still creates and loads on first navigation and `activateSection` still attaches immediately. Because the view is transparent until its document paints and the native backdrop is already underneath, a first visit shows the app surface instead of the desktop. No eager preload is added.

## Risks / Trade-offs

- [Hidden views retain GPU resources] → Content views were already kept alive while detached; visibility toggling still releases their drawing when hidden. Memory impact is bounded by open tabs/sections, which is the existing model.
- [`setVisible(true)` may still present one frame late on some GPU configurations] → The backdrop guarantees the gap is the theme surface, never the desktop; the visibility change removes the systematic surface rebuild.
- [Popover/dialog stacking regressions] → The chrome view stays where `bringChromeToFront` puts it and remains transparent outside painted regions; all existing raise helpers run after each switch. Verify the tools menu, permission dialog, capture panel, omnibox, and docked chat scenarios.
- [Backdrop color mismatch with the active theme] → Use `THEME_WINDOW_BACKGROUNDS` (same value as console `BgBase`) and update it in the existing theme broadcast path; verify light, dark, and system-follow.
- [Reveal never happens if the double-rAF probe hangs] → Bounded timeout fallback shows the window; the backdrop keeps the content area opaque meanwhile.
- [Docked chat glass covered by the backdrop] → The backdrop's right edge stops at `width - chatWidth`, coordinated with `computeLayout`; verify docked chat with glass on and off.

## Open Questions

None blocking. Manual verification must confirm the `setVisible` switch is flash-free on this Electron build; if a residual frame remains, the backdrop already downgrades it to a surface-color blink, which is acceptable but would be recorded as a follow-up.
