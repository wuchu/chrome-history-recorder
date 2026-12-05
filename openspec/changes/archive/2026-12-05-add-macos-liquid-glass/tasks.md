## 1. Spike and de-risk

- [x] 1.1 Create a throwaway spike (not committed) that makes the main `BaseWindow` transparent with `vibrancy: 'under-window'` and translucent title band / nav / chat canvases; verify window shadow, rounded corners, resize edges, traffic lights, drag region, and double-click zoom on macOS 26.
- [x] 1.2 In the same spike, verify native fullscreen, maximize, multi-display move, and sleeping/waking; record what happens to the transparent backdrop and window shape.
- [x] 1.3 Verify the material follows the app-forced theme (light while the OS is dark and vice versa), not just the system appearance.
- [x] 1.4 Measure GPU cost of the vibrancy baseline near playing video and confirm region-scoped glass is required; record findings in the change notes.
- [x] 1.5 Confirm the floating chat window stays visually correct when its `WebContentsView` canvas is transparent and it sits below the main window with the 28px tuck.

## 2. Phase 1: transparent renderer pipeline and vibrancy backend

- [x] 2.1 Add `packages/desktop/src/window/glass.ts` with `resolveGlassState()` covering platform, `NSGlassEffectView`/OS availability, Reduce Transparency, fullscreen, and `BMR_DISABLE_GLASS`; return `{ enabled, backend, reason }`.
- [x] 2.2 Extend `WindowChromeState` (or add a sibling `GlassState`) in `packages/desktop/src/ipc/contract.ts` and broadcast it to the chrome, chat, sections, capture, and omnibox renderers.
- [x] 2.3 Add the glass state getter and event to `packages/desktop/src/preload.ts` and the shared bridge types.
- [x] 2.4 Update `createWindow` in `packages/desktop/src/main.ts` to use `transparent: true` and `backgroundColor: '#00000000'` only in macOS glass mode; keep the current opaque background otherwise.
- [x] 2.5 Update `applyWindowTheme` so glass mode pushes a resolved tint instead of repainting the window background; restore the opaque background when glass is unavailable.
- [x] 2.6 Apply `vibrancy: 'under-window'` and `visualEffectState: 'followWindow'` in the vibrancy backend, with `BMR_DISABLE_GLASS` and Reduce Transparency bypasses.
- [x] 2.7 Update `packages/desktop/src/chat-host/chat-window.ts`: transparent floating window and cleared `WebContentsView` background in glass mode, with opaque fallback and theme-driven background handling.
- [x] 2.8 Toggle a `window-glass` body class from the chrome `WindowChromeState` in `packages/ui/src/shell/Shell.tsx`.
- [x] 2.9 Toggle the chat page glass class from the shared glass state in `packages/ui/src/chat/CopilotApp.tsx` (or its provider).
- [x] 2.10 Add `GlassChromeTint`, `GlassChatTint`, `GlassEdge`, and `GlassHighlight` to `packages/ui/src/theme/tokens.ts`, `CSS_VAR_MAP`, and both theme blocks in `global.css`.
- [x] 2.11 Update `theme-tokens.test.ts` to assert the new glass variables in both themes and the opaque fallback values.
- [x] 2.12 Convert `#titleband`, `#toolbar`, and `#nav-rail` in `packages/ui/src/styles/shell.css` to glass tints under `body.window-glass`, keeping opaque defaults and the tab-strip/toolbar distinction.
- [x] 2.13 Convert `body.chat-page` and `--chat-canvas` to transparent in glass mode; add translucent header, message, approval, tool timeline, and composer content surfaces that stay at 82–92% opacity.
- [x] 2.14 Add the `prefers-reduced-transparency: reduce` fallback branch that forces opaque surfaces even when the glass class is present.
- [x] 2.15 Add unit tests for `resolveGlassState` (non-macOS, unsupported OS, Reduce Transparency, fullscreen, env switch) and for the chrome/chat glass class application.

## 3. Region layout model

- [x] 3.1 Add `computeGlassRegions(layout, options)` (titlebar, Home toolbar, nav, docked chat, floating full-window) as a pure helper with unit tests for non-overlap and Home-only toolbar presence.
- [x] 3.2 Call the region helper from `layout()` in `packages/desktop/src/main.ts` and push frames to the active glass backend.
- [x] 3.3 Add/remove the docked chat region when the chat presentation changes between `off`, `floating`, and `docked`.
- [x] 3.4 Remove all main-window regions on `enter-full-screen` and restore them on `leave-full-screen`; re-evaluate on display metrics changes.
- [x] 3.5 Push the full-window floating chat region from `ChatWindowHost` on creation and resize.

## 4. Phase 2: native region glass in the `window_order` addon

- [x] 4.1 Add glass region functions to `packages/desktop/native/window-order/src/window_order.mm`: `isGlassSupported`, `isReduceTransparencyEnabled`, `addRegion`, `setRegionFrame`, `setRegionOptions`, `removeRegion`, `removeAllRegions`.
- [x] 4.2 Create `NSGlassEffectView` behind the content view with `@available(macOS 26.0, *)` and a runtime `NSClassFromString` check; fall back to `NSVisualEffectView` (`under-window`, behind-window, follows-window-active-state) when unavailable.
- [x] 4.3 Convert top-left content rectangles to Cocoa coordinates, apply corner radius, tint, and style, and re-lay-out every region on window resize.
- [x] 4.4 Keep the region views out of the hit-test chain so pointer input always reaches the web views.
- [x] 4.5 Replace the Phase 1 vibrancy call site with the native region backend while keeping vibrancy as the reported fallback when the addon or class is unavailable.
- [x] 4.6 Push theme tint updates to all regions on theme change and every chat window presentation change.
- [x] 4.7 Handle inactive-window appearance and window/shape edge cases found in the spike; document any behavior that cannot match the vibrancy baseline.
- [x] 4.8 Extend the native check script (or add `check:glass`) to load the addon, report support/backend, and exercise region add/update/remove on macOS.
- [x] 4.9 Verify no packaging change is needed: `native/**/*.node` unpacked, `disable-library-validation` present, and `pnpm build:native` succeeds on arm64.

## 5. Visual polish, verification, and documentation

- [x] 5.1 Tune tab pills, toolbar controls, nav hover/active states, and chat content surfaces for both themes over glass.
- [x] 5.2 Run a readability pass on a busy wallpaper in light and dark themes; adjust tint, rim highlight, and content opacity where contrast is insufficient.
- [x] 5.3 Extend `packages/desktop/MANUAL-CHECKLIST.md` with glass checks: both themes, runtime system-theme switch, forced theme, fullscreen, rail collapse, docked/floating chat, moving windows between displays, Reduce Transparency, and the env kill switch.
- [x] 5.4 Run `pnpm build:native`, `pnpm test`, `pnpm lint`, `pnpm build`, and the existing `check:window-order` / `check:dock` scripts.
- [x] 5.5 Capture before/after screenshots or a short screen recording for the PR and verify no regressions on non-macOS rendering paths.
- [x] 5.6 Update `ARCHITECTURE.md` (and the window chrome docs if needed) with the glass backend, region model, and fallback matrix.
