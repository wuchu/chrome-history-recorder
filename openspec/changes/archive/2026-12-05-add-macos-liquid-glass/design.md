## Context

The desktop shell hosts all visible chrome in one transparent `WebContentsView` (`chromeView`) over a `BaseWindow`, while browser/section content lives in sibling `WebContentsView`s that start to the right of the rail and below the title band. The Copilot renderer is a separate document hosted either in a frameless floating `BaseWindow` or re-parented as a docked `WebContentsView` at `chatRect`. Layout is computed centrally by `computeLayout` in `packages/desktop/src/window/layout.ts` and applied in `layout()` in `packages/desktop/src/main.ts`.

Two facts drive this design:

- The title band (44px), the Home toolbar row (52px, right of the rail), the navigation rail (56/200px), and the docked chat column are never covered by an opaque content view. Their rectangles are only covered by the transparent chrome canvas or the chat renderer, so a native material layer placed below all web views is visible exactly where the renderers expose transparency.
- Theme is already applied natively before window creation with `nativeTheme.themeSource` and re-applied on every theme change, so AppKit's effective appearance already follows the app's system/light/dark choice.

Electron 43 has no public Liquid Glass API. The upstream `setGlassEffectRegions` PR (electron#50415) was closed unmerged. `NSGlassEffectView` is reachable only through its runtime class, and Electron's built-in `vibrancy` exposes the older `NSVisualEffectView` material. The repository already builds and ships a hardened AppKit N-API addon (`native/window-order`), already unpacks `native/**/*.node`, and already declares `com.apple.security.cs.disable-library-validation`, so adding a region-level glass backend does not introduce new packaging or signing infrastructure.

## Goals / Non-Goals

**Goals:**

- Render the title band, Home toolbar row, navigation rail, docked chat column, and floating chat window on native macOS material while keeping their layout, hit areas, traffic lights, drag regions, and dock/floating behavior unchanged.
- Adapt the material and all chrome/chat tints to the resolved light or dark theme, including forced themes that differ from the OS appearance.
- Keep chat content readable: glass is the canvas, not the content layer.
- Provide deterministic fallbacks for non-macOS, macOS without `NSGlassEffectView`, Reduce Transparency, and fullscreen.
- Roll out in two phases so the transparency pipeline and visual design can be validated with public APIs before a private-API backend replaces it.
- Avoid a new third-party dependency.

**Non-Goals:**

- Windows/Linux material parity; those platforms keep the current opaque surfaces.
- Glass on content surfaces (media cards, message bubbles, tool timeline rows, approval cards, composer body).
- Glass on the capture panel or on Home browser content.
- Liquid Glass morphing/merge animations between regions, `effectIsInteractive`, or macOS 27-only per-corner radii.
- A user-facing appearance setting beyond the existing system/light/dark theme control.

## Decisions

### Decision 1: Two backends, one renderer contract

Phase 1 uses Electron's built-in `vibrancy: 'under-window'` with `visualEffectState: 'followWindow'`; Phase 2 swaps the material backend to region-scoped `NSGlassEffectView` behind the same renderer contract (`glass` availability plus translucent surface tokens).

Alternatives considered:

- **Built-in vibrancy only** — cheapest, public API, but not Liquid Glass: no refraction or rim, and a single full-window material cannot shape the docked chat panel.
- **Third-party `electron-liquid-glass`** — real `NSGlassEffectView`, but adds a native dependency, only supports a full-window glass view, and cannot place region frames.
- **CSS simulation (`backdrop-filter`)** — cannot sample the desktop behind a transparent Chromium view, so it cannot show wallpaper; rejected.

Phase 1 de-risks transparent windows, shadow/corner behavior, theme adaptation, readability, and the docked/floating transitions with a public API. Phase 2 is an isolated backend replacement behind the same state and CSS.

### Decision 2: Place glass behind web content, not above it

Glass regions are inserted at the bottom of the window's content view. The chrome canvas and chat canvas become transparent only in the styled areas, so the material shows through them.

Alternatives considered:

- **Overlay regions above web content** (as in electron#50415) — refracts the app's own content and requires `hitTest` pass-through; it would blur the icons/text painted in the chrome canvas and cannot show the desktop wallpaper through transparent chrome. Useful later for floating bars over scrolling content, not for window chrome.

z-order:

```
NSWindow.contentView
  z0  NSGlassEffectView regions (titlebar, toolbar, nav, chat-dock)
  z1  chromeView (transparent canvas)
  z2  tab/section views (opaque web content)
  z2  docked chat view (transparent canvas)
  z2  capture view
```

### Decision 3: Extend the existing `window_order` addon

Add glass functions to `native/window-order` rather than creating a second addon or pulling in a dependency:

- Reuses the established `windowFromHandle` parsing, N-API build script, macOS-only guard, `asarUnpack`, and entitlements.
- Keeps one native artifact to load, one `pnpm build:native` step, and one `check:*` script family.
- Makes the backend available on macOS 11+ with an `NSVisualEffectView` fallback.

Native API sketch (all no-ops and safe on unsupported systems):

```
isGlassSupported()            // macOS 26+ and NSClassFromString("NSGlassEffectView")
isReduceTransparencyEnabled() // NSWorkspace accessibility display setting
addRegion(handle, {id, x, y, width, height, cornerRadius, tint, style}) -> id
setRegionFrame(id, {x, y, width, height})
setRegionOptions(id, {cornerRadius, tint, style})
removeRegion(id)
removeAllRegions(handle)
```

`NSGlassEffectView` creation is guarded by `@available(macOS 26.0, *)` plus the runtime class check. When unavailable, create an `NSVisualEffectView` (`material = NSVisualEffectMaterialUnderWindowBackground`, `blendingMode = NSVisualEffectBlendingModeBehindWindow`, `state = NSVisualEffectStateFollowsWindowActiveState`). Frames arrive in top-left content coordinates and are converted to Cocoa bottom-left with the content view height; each region is re-laid-out on window resize.

### Decision 4: Four named regions derived from the existing layout

| Region | Frame (content coords) | Radius | Presence |
| --- | --- | --- | --- |
| `titlebar` | `0, 0, width, 44` | 0 | Always on macOS |
| `toolbar` | `navWidth, 44, width - navWidth, 52` | 0 | Home only |
| `nav` | `0, 44, navWidth, height - 44` | 0 | Always on macOS |
| `chat-dock` | `chatRect` (`width - 400, 44, 400, height - 44`) | 0 | When docked |
| `chat-float` | full window | 16 | Floating chat window only |

Titlebar and toolbar form one visually continuous top block; the nav column and the toolbar row tile below it without overlapping. The docked chat column is treated as a right sidebar: square corners against the window edge, a hairline on its leading edge, and a shared tint with the title band above. The floating chat window receives a single full-window glass region with rounded corners.

A pure `computeGlassRegions(layout, options)` helper produces the region list for unit tests; `layout()` pushes it to the backend and the floating chat host pushes the full-window rect on creation/resize.

### Decision 5: Transparency pipeline on macOS only

- Main window: macOS glass mode creates the window with `transparent: true` and `backgroundColor: '#00000000'`. Other platforms keep the current opaque theme background.
- `chromeView` already uses a transparent background; keep it and make the `#titleband`, `#toolbar`, and `#nav-rail` backgrounds transparent or tinted instead of opaque.
- Docked chat: set the `WebContentsView` background to transparent and remove the opaque `body.chat-page` / `--chat-canvas` fill.
- Floating chat: `transparent: true`, clear background color, keep `hasShadow` handling under review (spike), and add the full-window glass region.
- `applyWindowTheme` stops repainting the window background in glass mode; instead it pushes the resolved tint to the glass backend. When glass is disabled or unavailable it restores the opaque theme background.

### Decision 6: Dual-theme contract in the shared UI theme

Add glass fields to `ThemePalette` and `CSS_VAR_MAP` so both themes stay in one source of truth (`src/theme/tokens.ts`, enforced by `theme-tokens.test.ts`):

```
GlassChromeTint   // translucent surface over glass, chrome layer
GlassChatTint     // translucent canvas over glass, chat layer
GlassEdge         // hairline / rim color
GlassHighlight    // inner top highlight for the glass rim
```

CSS walks from opaque fallback to glass mode via a body class:

- Base (today): opaque `--surface-*` backgrounds.
- `body.glass-active`: chrome/chat canvases use `--glass-*` tints; chat content surfaces keep an 82–92% opaque content material.
- `body.glass-none` (or absence of `glass-active`): identical to today's opaque rendering.
- `@media (prefers-reduced-transparency: reduce)`: force the opaque branch even if `glass-active` is present.

Native tint values are derived from the resolved theme in `window/glass.ts` and pushed on every theme change. Because `nativeTheme.themeSource` already drives the window's effective appearance, the material's light/dark rendering follows the app theme even when it differs from the OS.

### Decision 7: State and fallback reporting

`WindowChromeState` (or a sibling `GlassState`) gains:

```
glass: {
  enabled: boolean;
  backend: 'liquid' | 'vibrancy' | 'none';
  reason?: 'not-macos' | 'unsupported-os' | 'reduce-transparency' | 'fullscreen' | 'disabled';
}
```

The chrome renderer and the chat renderer both receive the state (initial query plus broadcast) and set `body.glass-active` / `glass-backend-*`. A `BMR_DISABLE_GLASS=1` environment switch forces `backend: 'none'` for diagnostics and rollback without a code revert. Fullscreen removes regions and reports `glass.enabled = false` while the window stays fullscreen, restoring them on exit, because the desktop backdrop is not available in a fullscreen space.

## Risks / Trade-offs

- **Transparent BaseWindow changes shadow, corner, and resize behavior** → spike first; keep an opaque window fallback behind the same state, and do not merge Phase 1 until shadow/corners/resize pass visual review.
- **`NSGlassEffectView` is a private class that can change across OS updates** → runtime class check, `@available` guards, `NSVisualEffectView` fallback, and an env kill switch; isolate all private API in the native module.
- **Forced theme diverges from system appearance** → verify the material follows `effectiveAppearance`; if not, push an explicit appearance to the region views or fall back to `NSVisualEffectView` whose state is explicit.
- **Readability over busy wallpapers** → tinted surfaces, rim highlight, opaque content material for chat rows/composer, and manual contrast checks in both themes.
- **GPU cost of glass near video/browser content** → region-scoped glass instead of full-window material, no glass over content views, and the env kill switch; measure during the spike.
- **Fullscreen and multi-display changes** → disable regions in fullscreen, re-evaluate on display metrics changes, and re-push frames after moving between displays.
- **Existing visual requirements assume opaque frames** → the `desktop-window-chrome` delta keeps the tab-strip/toolbar distinction by mapping them to distinct tints; no-anim/no-border rules remain.
- **Test harness screenshots and manual checklists assume opaque surfaces** → add glass-specific checks to `packages/desktop/MANUAL-CHECKLIST.md` and keep opaque fallbacks for deterministic tests.

## Migration Plan

1. **Spike (throwaway, before Phase 1 merge):** transparent main window + built-in vibrancy, translucent chrome/chat CSS, verify shadow, rounded corners, resize, traffic lights, drag, fullscreen, theme switching, docked/floating transitions, and chat readability on macOS.
2. **Phase 1:** land the transparency pipeline, `GlassState`, glass tokens, opaque fallbacks, and the vibrancy backend. Default on for macOS; disabled by `BMR_DISABLE_GLASS=1` or Reduce Transparency.
3. **Phase 2:** extend the native addon with region glass, replace the vibrancy backend, keep the same renderer contract and flags. If the native backend fails at startup, report `backend: 'vibrancy'`/`'none'` and keep the app usable.
4. **Rollback:** set `BMR_DISABLE_GLASS=1` or ship the previous build; no data or layout migration is involved.

## Open Questions

- Exact tint opacities and rim colors per theme need visual review against the reference design before freezing tokens.
- Whether the Home toolbar row should share the top glass block (proposed) or remain a separate surface.
- Whether the docked chat column reads better as a square right sidebar (proposed) or as a 12–16px rounded panel detached from the window edge.
- Whether the kill switch should remain an environment variable or become a hidden settings option.

## Spike Findings (verified 2026-12-05, macOS 26, Electron 43)

Recorded while closing spike tasks 1.1–1.3 against the built app (development profile, remote debugging enabled, synthetic HID events).

- **Shadow / corners / traffic lights:** the transparent `BaseWindow` keeps the native window shadow and rounded corners; `titleBarStyle: 'hiddenInset'` traffic lights render correctly over the glass band, and the shadow falloff reads clearly against busy backdrops.
- **Drag / double-click zoom:** title-band dragging works through the web-view drag region; double-click zoom toggles (157,122,1280×860 ↔ 0,30,1920×991) with `AppleActionOnDoubleClick = Zoom`.
- **Resize:** edges stay grabbable on the transparent window; region frames re-sync on every resize (measured 1280 → 1360 → 1280) with glass still `liquid`.
- **Maximize/zoom:** glass stays `active`; region frames tile the work area.
- **Native fullscreen:** `enter-full-screen` swaps to the opaque canvas (`GlassState.active=false`, reason `fullscreen`), clears native regions, and drops `window-glass`/`glass-liquid` classes; exiting restores transparency and regions without a visible glitch.
- **Multi-display move:** dragging onto a 1080×1920 portrait display clamps the window width to that display and keeps glass active; chrome and regions track the new frame, and returning to the main display re-clamps the width.
- **Sleep/wake:** `pmset displaysleepnow` plus `caffeinate` wake keeps renderer state intact (`window-glass glass-liquid`, `getGlass()` active `liquid`, bounds unchanged). The host locks the display on sleep, so the post-wake repaint was not visually inspected; AppKit owns material repaint and no app-side handling is involved.
- **Forced theme vs system theme:** forcing light while the OS is dark flips both CSS tokens and the native tint; the light band blurs the page behind it.
- **Floating chat:** the transparent canvas and full-window 16px region render correctly with the 28px tuck; docked chat glass verified in both themes.
- **GPU cost near video (task 1.4):** sampled `AGXAccelerator` device utilization (Apple M4) with a 1280×720 test video playing full-bleed: idle glass ≈ 37%, glass + video ≈ 43%, opaque (`BMR_DISABLE_GLASS=1`) + video ≈ 41%. Machine-wide device utilization is noisy (±2 points), so the region-scoped material costs roughly +2 points versus opaque while a video plays, and the region views cover only the 44px title band, nav rail, and chat column — the content view is never glassed. A full-window vibrancy baseline is not forceable on this host (`NSGlassEffectView` is available, so the fallback path cannot be selected at runtime), which is exactly the risk the region model retires: cost scales with region area, not window area.
- **Inactive window (task 4.7):** when another app is frontmost the band keeps rendering the glass material; only the traffic lights dim (standard AppKit inactive treatment). The pixel difference measured between active and inactive bands (mean luminance 48.2 → 53.0) is explained by the different backdrop behind each capture (Chrome window vs Finder desktop), not a material change. On this host `NSGlassEffectView` handles the inactive appearance internally with no app-side work; the `NSVisualEffectView` fallback requests `NSVisualEffectStateFollowsWindowActiveState`, so it would also dim on deactivation, but that path cannot be exercised while `NSGlassEffectView` exists. Known differences from the Phase-1 vibrancy baseline: the Phase-1 `under-window` vibrancy call used a single full-window view, so it desaturated the whole frame uniformly — the region backend instead leaves content untouched and only the chrome/chat regions follow activation; and glass rendering itself varies by OS version (macOS 26 material vs older `NSVisualEffectMaterialUnderWindowBackground`), so pixel-exact matching across OS versions is not a goal.
- **Non-macOS regression check (task 5.5):** on `darwin` this host cannot exercise Win/Linux rendering. Coverage there is unit-level (`resolveGlassState` returns `backend: 'none'` for non-macOS), the `BMR_DISABLE_GLASS=1` run proves the opaque path renders identically (same chrome, same content, no glass classes), and every native/vibrancy call is behind the `isGlassSupported`/`process.platform` guards. Verification captures (opaque vs glass over playing video, both themes, docked and floating chat, fullscreen fallback, multi-display) were taken during the spike and deleted after verification at the user's request; re-capture at PR time if attachments are needed.
