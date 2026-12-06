## Why

Saving a provider from 设置 › AI › 提供商 never succeeds: the preload bridge invokes `desktop:agent-provider-save` with a `{ provider }` envelope, while the main-process handler calls `parseProviderDraft(raw)` on the envelope itself. Every required field reads as `undefined`, so the handler always returns `invalid-provider`. The provider registry can only change through the config file or the v1→v2 migration, which makes the provider management shipped by `add-ai-settings-hub` unusable from the UI.

The mismatch was found during the isolated-profile E2E of `move-media-vision-to-task-model` (providers had to be seeded by editing `agent-provider.json`). An audit of every wrapped `ipcRenderer.invoke(IPC.*, { ... })` call against its main-process handler found this to be the only broken envelope: `agentProviderRemove`, `agentProviderSetActive`, `agentProviderTest`, `agentProviderSetSecret`, automations, tools/skills, and `copilotSend` all unwrap consistently.

## What Changes

- Fix `IPC.agentProviderSave` in the main process to read the provider draft from the preload envelope (`raw.provider`), matching the sibling provider handlers, instead of parsing the envelope as a draft.
- Extract the envelope unwrap and draft validation into a small pure module so it can be unit-tested; the IPC handler delegates to it. The preload signature, the renderer bridge types, and the UI form remain unchanged.
- Add regression tests that pin the envelope shape: wrapped `{ provider }` yields the draft, and a missing/malformed envelope is rejected. Existing tests could not catch this because UI tests mock `window.desktop` and no desktop test exercised the handler.
- Manually verify the `desktop-agent-providers` scenarios in the development instance: add a provider, edit it, save a duplicate id (update), and reject invalid input without changing the registry.

Not in scope: the renderer surfaces raw error codes such as `invalid-provider` as toasts; mapping error codes to readable Chinese copy is a separate UX concern. The pre-existing uncommitted tree (media-archive/scheduler removal) is untouched.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. `desktop-agent-providers` already requires that saving a provider persists it and rejects invalid input with a readable error; the implementation violated those requirements. This change restores compliance without changing any requirement text, so no delta spec is needed.

## Impact

- `packages/desktop/src/main.ts` — `agentProviderSave` handler unwraps the envelope; `parseProviderDraft` moves out of `main.ts`.
- `packages/desktop/src/agent/providers/` — new pure parser module (envelope + draft validation).
- `packages/desktop/test/` — new unit tests for the parser.
- `packages/desktop/src/preload.ts`, `packages/ui` bridge types, and UI components — unchanged.
- No protocol, storage format, dependency, or spec changes.
- Verification requires a desktop rebuild (`tsc` → `dist`) and an app restart, since the change is in the main process.
