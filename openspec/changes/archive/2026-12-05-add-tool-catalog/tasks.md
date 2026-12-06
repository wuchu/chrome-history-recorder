## 1. Tool registry

- [x] 1.1 Export the browser, tab, and media manifest constants needed by a registry.
- [x] 1.2 Add `agent/tools/catalog.ts` with categories, `PRESET_TOOL_GROUPS`, `PRESET_TOOL_NAMES`, `isPresetToolName`, and `filterEnabledTools`.
- [x] 1.3 Add `READ_ONLY_WORKSPACE_TOOL_MANIFESTS` so automation runs can select read-only workspace tools explicitly.
- [x] 1.4 Add registry tests: every preset appears once, category order, known-name checks, filtering.

## 2. Enable/disable preferences and enforcement

- [x] 2.1 Add `disabledTools` to `AppPreferences`, defaults, load sanitization, and persistence round-trip.
- [x] 2.2 Expand `AgentPolicy` to admit the full preset surface and reject disabled names at guard time.
- [x] 2.3 Filter disabled tools in the capture default run, the copilot run, and the automation run (which keeps only read-only workspace tools).
- [x] 2.4 Add tests for preference sanitization, guard rejection, and per-run filtering.

## 3. Media metadata tools

- [x] 3.1 Add `rename_media`, `tag_media`, `star_media`, and `note_media` manifests.
- [x] 3.2 Implement handlers over `LibraryBackend.request` with input validation, tag normalization, caps, and structured errors.
- [x] 3.3 Add handler tests with a fake library backend covering success, unknown hash, invalid input, and partial tag updates.

## 4. Workspace write tools

- [x] 4.1 Add `write_file` and `make_dir` manifests and handlers with canonical-parent containment.
- [x] 4.2 Enforce the 256 KiB cap, NUL rejection, no-overwrite default, directory refusal, and single-level mkdir.
- [x] 4.3 Include the four tools in `WORKSPACE_TOOL_MANIFESTS`; keep the read-only subset exported for automation.
- [x] 4.4 Add tests for create, overwrite, refusal, cap, traversal, symlink escape, and mkdir semantics.

## 5. IPC and bridge

- [x] 5.1 Add catalog types, IPC channels, and the `tools` event to `ipc/contract.ts`.
- [x] 5.2 Add a testable `createToolCatalogIpcHandlers` factory with trusted-check, list, update, and broadcast.
- [x] 5.3 Register the handlers in `main.ts` and broadcast on successful updates.
- [x] 5.4 Expose `toolsList`, `toolsUpdate`, and `onTools` in the preload and UI bridge types.
- [x] 5.5 Add IPC handler tests: untrusted, invalid payload, sanitized names, persistence, broadcast.

## 6. UI ownership

> The 工具 surface and its rail plumbing are intentionally out of scope. `add-ai-settings-hub` embeds the catalog in 设置 › AI › 工具 and removes any provisional rail entry. This change ends at the catalog snapshot and update IPC.

## 7. Verification

- [x] 7.1 Run the filtered Vitest suites from the repository root.
- [x] 7.2 Run `pnpm --filter ui build` and the desktop TypeScript check.
- [x] 7.3 Run ESLint and Prettier on changed files.
- [x] 7.4 Launch the development app and verify `toolsList`/`toolsUpdate` persistence across restart through the provisional UI harness (app-window-only screenshots, deleted after).
- [x] 7.5 Confirm `add-automation-tasks` is archived before archiving this change so the completed changes archive in sequence.
