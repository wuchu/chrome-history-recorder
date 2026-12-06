## 1. Prerequisites

- [x] 1.1 Archive `add-ai-settings-hub` (its remaining task 6.5) and confirm `openspec/specs/desktop-options-console` now contains the five-sub-tab AI requirement this change modifies.
- [x] 1.2 Confirm the working tree has no uncommitted edits in the files this change touches, or stash/tag them before implementation.

## 2. Desktop vision target

- [x] 2.1 Extend the media tool options so `process_media` resolves `runId → run.metadata.taskId → automation task → provider` using the existing stores, and builds a `{ endpoint, model }` target with the task's model.
- [x] 2.2 Derive the native endpoint by stripping a trailing slash and a trailing `/v1` from the provider base URL; leave URLs without `/v1` unchanged.
- [x] 2.3 Reject non-loopback providers before the backend request with an actionable "media processing requires a local model" error.
- [x] 2.4 Send the vision target in the `processMedia` backend request without changing the tool manifest schema.
- [x] 2.5 Add tests for task resolution, `/v1` stripping, non-loopback rejection, and legacy `visionModel` being ignored.

## 3. Backend per-request vision

- [x] 3.1 Extend `ProcessMediaParams` with the optional vision target and validate that the endpoint is HTTP(S) and loopback before use.
- [x] 3.2 Pass the target from `processMediaBatch` into `classifyTagsByHash` and `renameByHash`.
- [x] 3.3 Add per-call target support to the AI client so `callVision` uses the target endpoint/model, with a dedicated capacity-1 semaphore; keep the singleton config for extension health and model listing.
- [x] 3.4 Add tests for task-model use, native endpoint calls, non-loopback rejection, text-only model failures continuing the batch, and unchanged behavior when no target is supplied.

## 4. Desktop settings removal

- [x] 4.1 Remove `ollama-visual` from `AI_SETTINGS_TAB_KEYS`, labels, and `AiSettingsPane`; the AI tab renders 提供商, 助手, 工具, and 技能 with 提供商 selected by default.
- [x] 4.2 Remove the Ollama card, endpoint/model/language/concurrency state and save handlers, health/model refresh actions, and `configuredModelAvailable` from `SettingsPage`.
- [x] 4.3 Remove Ollama model/health status plumbing from `useConsoleData` where the desktop no longer consumes it; keep the app handlers and singleton for the extension.
- [x] 4.4 Update UI tests for four sub-tabs, absence of Ollama controls, default sub-tab selection, and draft preservation.

## 5. Capability warning

- [x] 5.1 Normalize model names and vision markers by removing non-alphanumeric characters in the vision heuristic, and add tests covering `Gemma-4`, `gemma4`, `qwen2.5-vl`, and a plain text model.
- [x] 5.2 Show an advisory warning in the automation task editor when the selected model appears text-only, without blocking save or run.
- [x] 5.3 Append an actionable hint to `process_media` failure output when the task model appears text-only.
- [x] 5.4 Add tests for the editor warning, non-blocking save, and the run-time hint.

## 6. Verification

- [x] 6.1 Run the filtered Vitest suites from the repository root.
- [x] 6.2 Run `pnpm --filter ui build` and the desktop TypeScript check.
- [x] 6.3 Run ESLint and Prettier on changed files.
- [x] 6.4 In an isolated `BMR_HOME`/test profile, seed 自动打标签 and 自动重命名, bind a local vision model, run against captured media, and confirm tags and filenames use the task model.
- [x] 6.5 Verify a cloud-bound task is rejected with the local-only reason and a text-model task warns and fails per hash.
- [x] 6.6 Confirm the desktop AI settings show four sub-tabs and no Ollama visual controls, then archive this change.
