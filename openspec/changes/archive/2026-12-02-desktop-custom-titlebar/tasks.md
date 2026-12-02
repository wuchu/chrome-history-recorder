## 1. Verification spike

- [x] 1.1 Create a throwaway Electron spike with `BaseWindow({ titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 16 } })` and confirm `win.getContentSize()` covers the full window; if not, identify the correct bounds API for `layout()`
- [x] 1.2 Verify the native traffic light group fits inside an 80px leading reserve on the target macOS version, and that the lights stay clickable above a `WebContentsView`
- [x] 1.3 Verify `-webkit-app-region: drag` works inside the chrome `WebContentsView`, that `no-drag` children receive clicks, and that double-click zoom works

## 2. Window chrome in the main process

- [x] 2.1 Set macOS `BaseWindow` options: `titleBarStyle: 'hiddenInset'`, `trafficLightPosition: { x: 16, y: 16 }`, and `backgroundColor: '#181818'`; guard non-macOS with the standard frame
- [x] 2.2 Add a `WindowChromeState` type (`{ fullscreen, customTitlebar }`) and a `desktop:window-chrome` event to `packages/desktop/src/ipc/contract.ts`
- [x] 2.3 Broadcast the current window chrome state on chrome UI load and on `enter-full-screen` / `leave-full-screen` in `main.ts`
- [x] 2.4 Expose `onWindowChrome` / `getWindowChrome` through `preload.ts` and the UI bridge types

## 3. Layout constants and content bounds

- [x] 3.1 Add `TITLEBAR_HEIGHT = 44` and `TRAFFIC_LIGHT_RESERVE_WIDTH = 80` to `packages/desktop/src/window/layout.ts`; alias `SECTION_HEADER_HEIGHT` to `TITLEBAR_HEIGHT`
- [x] 3.2 Keep Home `contentTop` at 96 (title band + 52px address row); set non-Home `contentTop` to `TITLEBAR_HEIGHT`
- [x] 3.3 Update `packages/desktop/test/layout.test.ts`: assert Home top = 96, section top = 44, and capture overlay bounds are unchanged
- [x] 3.4 Confirm `computeCaptureOverlay` still uses the 96px Home top for available height

## 4. Title band UI

- [x] 4.1 Add a fixed full-width `#titleband` (44px) in `packages/ui/src/shell/Shell.tsx`, above the rail and Chat column, with a leading traffic-light reserve
- [x] 4.2 Move the page tab strip and new-tab control from `#toolbar` into the title band for Home
- [x] 4.3 Render the active section title in the title band for non-Home destinations and remove the standalone `#section-header`
- [x] 4.4 Move the global Chat toggle (`#global-controls`) into the title band's trailing edge; remove its floating `top: 8 / right: 12` positioning
- [x] 4.5 Move `#nav-rail` and `#sidebar` to `top: 44px`; remove the sidebar's `padding-top: 44px` and the stale `top: 96px` rule
- [x] 4.6 Resize `#toolbar` to the address row only (`top: 44px`, height 52px) and keep Home content top at 96
- [x] 4.7 Add CSS tokens `--titlebar-height` / `--traffic-light-reserve`; style the band background, bottom border, and z-index
- [x] 4.8 Make the band draggable (`-webkit-app-region: drag`, `user-select: none`) and add `no-drag` to tabs, tab close, new-tab, Chat toggle, and section-title controls
- [x] 4.9 Toggle `body.window-fullscreen` and `body.custom-titlebar` from the window chrome state; collapse the reserve to zero in fullscreen
- [x] 4.10 Render a matching panel background before chrome paint to avoid a white flash at the window top
- [x] 4.11 Add a `desktop:window-toggle-zoom` IPC and preload/bridge method that zooms or unzooms the window (`isMaximized` / `maximize` / `unmaximize`)
- [x] 4.12 Handle `dblclick` on the title band, ignoring tabs, buttons, inputs, and the Chat toggle, and verify the window zooms and restores

## 5. Verification and documentation

- [x] 5.1 Manually verify window drag and double-click zoom, clicking every band control, tab switch/close/new, Chat open/close, rail collapse/expand, all sections, capture panel, and address-bar focus
- [x] 5.2 Manually verify native fullscreen enter/leave restores the traffic-light reserve, and that traffic lights are clickable with the rail collapsed and expanded
- [x] 5.3 Run `pnpm test`, `pnpm lint`, and the desktop/renderer build checks; fix any layout or contract test failures
- [x] 5.4 Update `ARCHITECTURE.md` and `packages/desktop/README.md` to describe the custom title band and window chrome state
- [x] 5.5 Capture screenshots for Home and a section with Chat open/closed for the PR
