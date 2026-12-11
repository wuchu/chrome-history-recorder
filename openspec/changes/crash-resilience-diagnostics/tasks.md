# Tasks

## 1. Crash log foundation (desktop main)

- [ ] 1.1 Create `packages/desktop/src/diagnostics/crash-log.ts`: `CrashRecord` type, redaction via `redactText`, serial async write queue to `<userData>/logs/crash-YYYY-MM-DD[.N].jsonl`, 7-day retention prune on day rollover, 5 MB per-file cap, and a 50-entry in-memory ring. Verify with new vitest `packages/desktop/test/crash-log.test.ts` (record shape, redaction, rotation naming, retention prune, ring order) using a temp `BMR_HOME`.
- [ ] 1.2 Wire crash-log into `main.ts`: resolve logs dir from the already-profile-scoped `app.getPath('userData')`; no sync IO on startup path. Verify `pnpm build:desktop` (or root `pnpm build`) succeeds and `pnpm lint` is clean.

## 2. Main-process crash guard

- [ ] 2.1 Create `packages/desktop/src/diagnostics/crash-guard.ts`: `installMainCrashGuard()` registers `uncaughtException`/`unhandledRejection`; startup-phase or post-`will-quit` failures record + `app.exit(1)`; runtime failures record + error dialog with Copy Details (clipboard gets full redacted stack), per-signature 60 s dialog cool-down, one dialog at a time; phase tracked by module flag set in `main.ts`. Verify with `packages/desktop/test/crash-guard.test.ts` (fake timers + injected dialog/logger: keep-alive vs exit branch, cool-down suppression, record always written).
- [ ] 2.2 Install the guard in `main.ts` right after profile/userData resolution, before `app.whenReady()`. Verify manually with `pnpm dev:desktop:ui`: evaluate `Promise.reject(new Error('boom'))` in a throwaway main-process timer added temporarily — dialog appears, app survives, `logs/crash-*.jsonl` gains one line; remove the temporary trigger before commit.

## 3. Backend utility-process guard

- [ ] 3.1 Register `uncaughtException`/`unhandledRejection` in `packages/app/src/index.ts`: build a `processRole: 'backend'` record, `process.parentPort?.postMessage({ type: 'crash', record })` when available, else single-line JSON to stderr, then `process.exit(1)`. Verify with `packages/app/test/crash-handler.test.ts` (exported handler factory, mock parentPort: payload shape, exit call, fallback to stderr).
- [ ] 3.2 In `BackendManager.spawn`, handle `child.on('message')`: validate `{ type: 'crash', record.ts is number }`, `recordCrash` it, forward `backend:crash` via `onEvent` (redacted); track per-spawn "received crash report" flag so `handleExit` records `exit-without-report` when the child dies silently. Verify with `packages/desktop/test/backend-crash.test.ts` (fake child emitter: report path records once, silent exit records exit-without-report, invalid payloads ignored).

## 4. Renderer / GPU crash bounds

- [ ] 4.1 Extend `render-process-gone` handling in `main.ts`: `recordCrash` per event; per-tab crash counter (window 30 s, cap 3) — beyond cap skip `recoverTab` and keep persistent error state with reason. Verify manually in `pnpm dev:desktop:ui`: from devtools of a content view run `process.crash()` twice — tab reloads and two records appear; third crash within the window leaves the error page and no further reload attempt.
- [ ] 4.2 Add `app.on('child-process-gone')` for GPU: `recordCrash`; recurring GPU crashes inside the cooldown window show the relaunch-suggestion dialog at most once. Verify `pnpm build` passes and review the handler logic in the diff (GPU crashes are not reproducible on demand; note as manual-acceptance item in PR).

## 5. Diagnostics IPC + preload bridge

- [ ] 5.1 Add `IPC.diagnosticsGet` / `IPC.diagnosticsOpenLogs` channels, `DiagnosticsReport` + `CrashRecordView` types to `packages/desktop/src/ipc/contract.ts`; handlers in `main.ts` behind `isTrusted`, returning versions/arch/profile/paths/backendState plus ring-backed `recentCrashes`; open action calls `shell.openPath(logsDir)`. Verify with `pnpm build:desktop` typecheck + `packages/desktop/test/diagnostics-report.test.ts` for the pure aggregation function (fields present, workspacePath optional, credential-free via fixture).
- [ ] 5.2 Expose `getDiagnostics()` / `openLogsDir()` in `packages/desktop/src/preload.ts`, mirror in `packages/ui/src/bridge/types.ts`. Verify `pnpm build:ui` succeeds and bridge type is referenced by the panel task below.

## 6. Diagnostics panel UI + i18n

- [ ] 6.1 Extend the diagnostics tab in `packages/ui/src/sections/settings/SettingsPage.tsx`: versions/runtime/arch row, profile + data home + workspace + logs dir rows, recent crash entries (default 5, expandable), "复制诊断信息" (clipboard text assembled from `getDiagnostics()`) and "打开日志目录" buttons. Verify in `pnpm dev:desktop:ui`: open 设置 → 诊断, all rows render, clipboard text contains no `[redacted]`-adjacent raw tokens after triggering a fake crash from task 2.2's flow, and 打开日志目录 reveals the dev-profile logs dir.
- [ ] 6.2 Add all new strings as typed keys to `packages/i18n/src/locales/zh.ts` and `en.ts` (`settings.diagnostics.*`, `backend.crashBanner.*`). Verify `pnpm i18n:check` passes and `tsc` has no missing-key errors.

## 7. Backend crash banner

- [ ] 7.1 Mount `BackendCrashBanner` in the console shell (`packages/ui/src/console`): shows restarting state with attempt count from `backendState`, distinct limit-exceeded message with retry button calling `api().backendRestart()`, auto-dismisses on `running`. Verify in `pnpm dev:desktop:ui`: kill backend child from Activity Monitor / `kill <pid>` (pid from state) — banner appears, restarts, clears on reconnect; repeat kills past the cap show the retry action.

## 8. Lint + error-swallow sweep

- [ ] 8.1 Declare `no-empty: ['error', { allowEmptyCatch: false }]` explicitly in `eslint.config.mjs`. Verify `pnpm lint` passes unchanged (behavior already enforced by `js.configs.recommended`).
- [ ] 8.2 Add `console.warn('[scope] …', error)` or `recordCrash` to the ~10 error-sensitive comment-only catches listed in design D8 (main.ts loadURL chains, backend-client health, agent/pi host, fallback-driver, media-tools counters, i18n provider bridge branch). Verify each edited catch logs; `pnpm lint` and `pnpm test` pass.

## 9. Integration checks

- [ ] 9.1 Run full `pnpm test`, `pnpm lint`, `pnpm build` from repo root and paste results in the PR. Verify all green.
- [ ] 9.2 `openspec validate --all --json` reports the change valid; archive only after review approval.

## Workflow follow-up

- 规格四产物完成后先单独提交（proposal + specs + design + tasks）；实现另起提交。
- 收尾：`openspec status/validate` 原文贴评论；归档 `openspec archive crash-resilience-diagnostics --yes` 待批准后执行。
