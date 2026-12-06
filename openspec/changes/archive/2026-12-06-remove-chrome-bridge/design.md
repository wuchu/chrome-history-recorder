## Context

`replace-extension-with-chrome-bridge` (archived 2026-12-06) reduced the extension to a loopback CDP bridge and made Chrome tabs a desktop capture target. That left a two-side wire protocol, a bridge host in the desktop main process, a remote target adapter, six `chrome_*` agent tools, a browser target picker, a settings bridge card, a bridge port in the profile model, and an extension build in the dev workflow.

The bridge's only unique value is reaching the user's daily Chrome profile. The desktop already captures its own content views end-to-end (session, ledger, gap fill, mux, ingest, AI). The bridge therefore carries all of the extension-era friction — unpacked loading, MV3 worker suspension, the Chrome debugging infobar, DevTools attach conflicts, protocol drift between two packages — without a required capability. This change reverts that direction and makes the desktop the only browser surface.

Constraints:

- Local content-view capture behavior must not regress.
- Production and development user data must not be deleted; only creation and references stop.
- Archived OpenSpec changes remain the historical record and are not edited.
- `chrome-bridge` is a capability that ceases to exist; OpenSpec has no capability-removal delta, so its spec folder is deleted during implementation, matching the precedent from the previous change.

## Goals / Non-Goals

**Goals:**

- Remove external Chrome capture and every artifact that exists only to support it.
- Collapse the capture target surface to the active desktop content view.
- Remove the extension from the workspace, dev workflow, profile model, tool catalog, settings UI, specs, and docs.
- Keep the internal `CaptureTarget` / `DebuggerChannel` / `PageFetcher` seam used by local capture, deleting only the Chrome adapters.
- Leave existing on-disk extension profiles untouched.

**Non-Goals:**

- Replacing the extension with a desktop-managed Chrome launched with `--remote-debugging-port`. That path needs a separate Chrome profile (Chrome 136+ blocks the debugging port on the default profile), an installed Chrome, and process-lifecycle management; it does not restore daily-profile identity either. Revisit in a separate change only if real-Chrome capture becomes a requirement.
- Migrating or deleting existing extension profile directories.
- Reworking the local capture pipeline or the capture panel's non-target controls.
- Changes to capture-session counter/event-log semantics beyond target identity and lifecycle wording.

## Decisions

### D1: Full removal rather than a managed-Chrome replacement

The product decision is to capture only what the desktop browses. A managed-Chrome launcher would remove the extension package but keep most of the bridge's operational complexity (browser discovery, dedicated profile, DevToolsActivePort handling, process supervision) and still would not provide the user's existing login state. The expected value does not justify that new subsystem, so the external-Chrome path is removed outright.

### D2: Collapse target selection to the active content view

`CaptureTargetDescriptor` exists to choose between local and Chrome targets. With one target, the picker, `captureListTargets`, and the optional target parameters on `captureStart`, `captureScan`, and `captureSaveCandidates` are dead surface. They are removed, and those operations resolve the active content view (the behavior the local branch already uses). The snapshot keeps its local `tabId` for the capture panel.

Alternatives: keep a one-member `{ kind: 'local' }` union — rejected because it preserves IPC and UI branches with no behavior behind them.

### D3: Keep the internal target seam

`CaptureTarget`, `DebuggerChannel`, and `PageFetcher` are already the abstraction that `PageSession` uses, and `local-target.ts` implements them over `webContents`. Removing the seam would refactor the capture engine for no user-visible benefit. Only `remote-target.ts` and the bridge transport are deleted; the local adapter and `target.ts` stay.

### D4: Delete bridge transport, IPC, and presentation together

The bridge is one feature with several visible dependencies: `ChromeBridgeHost`/protocol, `BridgeHostState`/`ChromeTabInfo` types, `bridgeGetState` and `bridgeState` IPC, the preload subscription, the UI bridge types, the settings "Chrome 桥接" card, and the capture panel's Chrome option. All are removed in the same change so no half-connected surface remains.

### D5: Profile and dev cleanup without data deletion

Remove the `bridge` port from `DefaultPorts`, `extensionProfilePath` from the profile paths, and the extension lines from dev setup/doctor. Existing `<BMR_HOME>/<profile>/extension-profile` directories are left in place; the app simply stops creating, printing, or depending on them. Tests that assert creation are updated.

### D6: Stale disabled-tool names need no migration

`chrome_*` names may exist in persisted `disabledTools`. Both `sanitizeDisabledTools` and the load-time normalizer filter names against `PRESET_TOOL_NAMES`, so stale names are dropped when preferences load or update. A regression test will pin this instead of writing a migration.

### D7: Retire the capability spec; modify the rest

`openspec/specs/chrome-bridge/` is deleted during implementation (the capability ceases to exist). Affected capabilities receive delta specs. `packages/desktop/EXTENSION-RETIREMENT.md`, `packages/extension/README.md`, and the committed extension icon set are deleted; `AGENTS.md`, `ARCHITECTURE.md`, and `README.md` are rewritten around the desktop-only surface. The archived `replace-extension-with-chrome-bridge` change stays intact as history.

### D8: Icon generation produces desktop icons only

`scripts/generate-app-icons.mjs` stops writing `packages/extension/public/icon/*`; the master SVG and desktop raster outputs remain. `icons:check` is updated to match.

## Risks / Trade-offs

- **Broad deletion touches many modules** → sequence the work (transport, then IPC/UI, then profile/dev, then docs/specs) and keep the local capture test suite green after each phase.
- **Capture panel regressions when the picker disappears** → the panel keeps its active-tab/app-tab disabling rules; verify start, scan, and one-shot save against a normal tab and an app section tab.
- **Persisted preferences reference removed tools** → the existing unknown-name normalization handles it; add an explicit test with `chrome_capture_start` in the disabled set.
- **Users with the unpacked extension installed** → the extension can no longer connect; this is internal tooling, and the README states the desktop-only workflow. No migration is attempted.
- **`pnpm dev` no longer launches Chrome** → remove the `ext` process from `concurrently` and update the dev-command tests and docs together, so the documented command surface matches the scripts.
- **Lockfile drift after deleting the package** → run the workspace install and commit the refreshed `pnpm-lock.yaml`.
- **Decision reversal shortly after the bridge change** → the design and retirement notes state why the bridge's retained value did not hold up; archived changes remain the audit trail.

## Migration Plan

1. Remove `packages/extension`, extension-only root scripts, wxt references, and refresh the lockfile.
2. Delete the desktop bridge transport, remote target adapter, chrome tools, catalog/policy entries, and bridge IPC/preload/types.
3. Collapse the capture target API and UI to the active content view; remove the settings bridge card.
4. Remove the profile `bridge` port and `extensionProfilePath`; update dev setup/doctor and tests.
5. Update icon generation; delete extension assets.
6. Retire `chrome-bridge`, write the affected spec deltas, rewrite docs, and delete extension-specific docs.

Rollback: `git revert` of the change restores the bridge-only extension from history. No data migration is involved, so rollback is code-only. Existing extension profile directories were never modified, so a reverted build could reuse them if desired.
