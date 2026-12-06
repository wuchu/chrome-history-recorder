## 1. Remove the extension package and root tooling

- [x] 1.1 Delete `packages/extension/` (src, test, public icons, `wxt.config.ts`, README, `package.json`) and any local `.wxt/` build output.
- [x] 1.2 Update the root `package.json`: remove `ext` from the `dev` concurrently set, delete `dev:extension`, `build:extension`, and `zip`, drop the extension step from `build`, and update the description/keywords that still name the extension or WXT.
- [x] 1.3 Run the workspace install and confirm `pnpm-lock.yaml` no longer contains wxt or the extension importer.
- [x] 1.4 Update `scripts/generate-app-icons.mjs` and `scripts/check-app-icons.mjs` to stop writing and checking extension icons; delete the committed `packages/extension/public/icon` rasters with the package.
- [x] 1.5 Remove extension references from `packages/desktop/package.json` or packaging scripts if any remain, including prepare-package inputs.

## 2. Remove the desktop bridge transport and tools

- [x] 2.1 Delete `packages/desktop/src/chrome-bridge/host.ts`, `packages/desktop/src/chrome-bridge/protocol.ts`, and `packages/desktop/src/capture/remote-target.ts`.
- [x] 2.2 Delete `packages/desktop/src/agent/tools/chrome-tools.ts`; remove its import, the `chrome` category, the six `chrome_*` names, and the read/write classifications from `agent/tools/catalog.ts` and `agent/policy.ts`.
- [x] 2.3 Delete `packages/desktop/test/chrome-bridge-host.test.ts` and `packages/desktop/test/chrome-tools.test.ts`; update `packages/desktop/test/tool-catalog.test.ts` for the shrunken category list.
- [x] 2.4 Remove the bridge wiring in `packages/desktop/src/main.ts`: the bridge import and state variable, `startChromeBridge`, `bridgeStateForUi`, `bridgeAllowedExtensionIds`, the chrome branch of `resolveCaptureTarget`, bridge state broadcasts, bridge session-detach handling, and the shutdown stop. Confirm config sync still runs from the backend `running` state.
- [x] 2.5 Remove bridge types, channels, and re-exports from `packages/desktop/src/ipc/contract.ts` (`BridgeHostState`, `ChromeTabInfo`, `captureListTargets`, `bridgeGetState`, the `bridgeState` event) and the matching methods/events from `packages/desktop/src/preload.ts`.
- [x] 2.6 Remove bridge types and `onBridgeState` from `packages/ui/src/bridge/types.ts`, and remove the bridge display from `ToolsSettingsCard` if it renders one.

## 3. Collapse capture to the active content view

- [x] 3.1 Remove `CaptureTargetDescriptor`, `CaptureTargetList`, and `captureListTargets`; make `captureStart`, `captureScan`, and `captureSaveCandidates` resolve the active content view without a target parameter.
- [x] 3.2 Remove `captureTargetSelection` and the `chrome:` tab-id mapping in `main.ts`; derive the capture snapshot `tabId` from the active view.
- [x] 3.3 Remove the `chrome` branches in `packages/desktop/src/capture/page-session.ts` (metadata-only streaming path, `finishRemoteStream`, the remote coverage constant) and collapse `CaptureTargetKind` to local-only; keep the local `readBody` fallback.
- [x] 3.4 Update `packages/ui/src/capture/CapturePanel.tsx`: delete the target picker, `currentTarget`, `refreshTargets`, and `targetValue`; call start/scan/save without a target and keep the app-section-tab disable rules.
- [x] 3.5 Remove the settings "Chrome 桥接" card, its bridge state fetch/subscription, and the `onBridgeState`/`captureListTargets` calls from the settings and capture surfaces.

## 4. Profile and dev workflow cleanup

- [x] 4.1 Remove the `bridge` port from the `vfs` desktop port set and update every caller; drop the `CAPTURE_BRIDGE_PORT` and `CAPTURE_BRIDGE_EXTENSION_IDS` inputs.
- [x] 4.2 Remove `extensionProfilePath` from the profile paths and from `scripts/data/dev-setup.ts` and `dev-doctor.ts`; leave existing directories on disk untouched.
- [x] 4.3 Update `packages/app/test/dev-command-surface.test.ts` for the desktop-only dev flow and the absent extension commands.
- [x] 4.4 Update `packages/app/test/workspace-config.test.ts` to stop expecting an extension profile directory.
- [x] 4.5 Add a regression test proving persisted `chrome_*` names in `disabledTools` are dropped on load and update.

## 5. Docs and specs

- [x] 5.1 Delete `openspec/specs/chrome-bridge/` as the retired capability.
- [x] 5.2 Delete `packages/desktop/EXTENSION-RETIREMENT.md`.
- [x] 5.3 Rewrite `AGENTS.md`, `ARCHITECTURE.md`, and `README.md` for the desktop-only package set, command surface, capture flow, and data-safety rules.
- [x] 5.4 Update stale Purpose/description text in active specs that still name the extension or bridge (`architecture-consistency`, `desktop-options-console`, and any remaining references).
- [x] 5.5 Clean extension-era comments in `packages/ui/src/console/types.ts` and `runtime.ts` that describe importing from `packages/extension`.

## 6. Verification

- [x] 6.1 Run `openspec validate remove-chrome-bridge --type change`.
- [x] 6.2 Run `pnpm lint` and `pnpm test`; fix regressions in capture, tool catalog, and dev-command tests.
- [x] 6.3 Run `pnpm build` and confirm the chain no longer builds an extension.
- [x] 6.4 Run `pnpm dev` and verify no extension build or separate Chrome launches, the UI and Electron start, and the backend config sync still loads capture settings.
- [x] 6.5 In the running app, verify local capture start/stop, page scan, and one-shot save on a normal tab; verify the capture panel has no target picker and the settings page has no Chrome bridge card.
- [x] 6.6 Verify the tools settings surface has no Chrome 桥 category and stale disabled tool names cause no errors.
- [x] 6.7 Search the repo for `chrome-bridge`, `packages/extension`, `chrome_`, `bridgeGetState`, `onBridgeState`, and `CAPTURE_BRIDGE` and confirm only archived OpenSpec records still match.
