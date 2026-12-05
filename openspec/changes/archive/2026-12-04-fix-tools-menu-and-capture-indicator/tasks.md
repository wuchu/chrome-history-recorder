## 1. IPC contract and bridge

- [x] 1.1 In `packages/desktop/src/ipc/contract.ts`, add `chromePopover: 'desktop:chrome-popover'` to `IPC` and export `CaptureStateSnapshot extends CaptureSessionSnapshot` with `tabId: string | null`.
- [x] 1.2 In `packages/desktop/src/preload.ts`, add `setChromePopover(open: boolean): Promise<IpcResult>` using `IPC.chromePopover`, and type `captureGetState` and `onCaptureState` with `CaptureStateSnapshot`.
- [x] 1.3 In `packages/ui/src/bridge/types.ts`, re-export `CaptureStateSnapshot`, add `setChromePopover(open: boolean): Promise<IpcResult>` to `DesktopApi`, and use the new type for `captureGetState` / `onCaptureState`.

## 2. Main process layering and capture state

- [x] 2.1 In `packages/desktop/src/main.ts`, set `chromeView.setBackgroundColor('#00000000')` when the chrome view is created so the scoped transparent chrome can composite over content.
- [x] 2.2 Add a `chromePopoverOpen` flag and an `IPC.chromePopover` handler in `registerIpc`: accept only the chrome view's webContents, validate a boolean, require Home, raise with `bringChromeToFront()` on open, and restore with `attachActiveContent(false)` on close unless a permission or confirmation is pending.
- [x] 2.3 Reset a raised chrome popover when the chrome renderer starts loading (`did-start-loading`): clear the flag and restore content layering unless modals are pending, so a reload cannot leave chrome stuck above the page.
- [x] 2.4 Add a `captureSnapshotForUi()` helper returning `{ ...snapshot, tabId: captureTabId }`; use it in `IPC.captureGetState`, `IPC.captureStop`, and the `onState` broadcast, and re-broadcast once in `IPC.captureStart` after assigning `captureTabId`.

## 3. Chrome UI

- [x] 3.1 In `packages/ui/src/shell/Shell.tsx`, make the tools `Dropdown` controlled (`open` / `onOpenChange`): add the `chrome-popover-open` class to `document.documentElement` before calling `api.setChromePopover(true)`, call `api.setChromePopover(false)` and then remove the class on close, and close the menu when the address field gains focus.
- [x] 3.2 In `Shell.tsx`, seed capture state with `api.captureGetState()` on mount, subscribe with `useDesktopEvent(api.onCaptureState, ...)`, and derive `capturingActiveTab` from `status === 'active'` and `tabId === tabs.activeTabId`.
- [x] 3.3 In `Shell.tsx`, move the Capture control before the tools `Dropdown`; render `<span className="capture-dot" aria-hidden="true" />` instead of the camera icon, keep its id, accessible name, and panel-toggle click, add `aria-pressed`, a `capturing` class, and a title that mentions 正在捕获; remove the `VideoCameraOutlined` import.
- [x] 3.4 In `packages/ui/src/styles/shell.css`, add the scoped transparent `html`/`body` rule under `chrome-popover-open`, borderless 32px `#toggle-capture` styling with the standard hover fill, the 9px `var(--danger)` dot, the blink animation, and a `prefers-reduced-motion` variant that stops blinking but keeps a steady ring.

## 4. Docs and verification

- [x] 4.1 Update `packages/desktop/MANUAL-CHECKLIST.md`: tools menu fully visible over an opaque page, the Capture panel, and the docked Chat, with page visible around it and page input restored after dismissal; Capture dot blinking while the active tab is captured, static when idle/stopped/other tab, panel toggle unchanged, reduced-motion behavior, and chrome reload recovery.
- [x] 4.2 Run `pnpm test`, `pnpm lint`, `pnpm --filter desktop exec tsc -p tsconfig.json`, and `pnpm build:ui`; format touched files with Prettier.
- [x] 4.3 Runtime check in an isolated development profile (temporary `BMR_HOME` and Electron user-data dir): open the menu over an opaque web page with the Capture panel open and with the docked Chat, confirm the page stays visible and every item is clickable, then confirm the page receives clicks after dismissal; start/stop capture to verify dot blinking vs static, switch tabs, click the dot to toggle the panel, and reload the chrome renderer mid-capture to confirm the blinking state returns.
