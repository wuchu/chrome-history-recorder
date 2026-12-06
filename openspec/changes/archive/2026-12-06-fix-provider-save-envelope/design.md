## Context

Providers are managed through a small IPC family in the desktop main process. The preload bridge wraps primitive arguments in an envelope (`{ id }`, `{ id, secret }`), and each main-process handler reads fields off that envelope. `agentProviderSave` is the single exception in the family: the preload sends `{ provider }`, but the handler passes the whole envelope to `parseProviderDraft`, which inspects `id`, `name`, `api`, `baseUrl`, and `models` at the top level. All reads return `undefined`, so a valid draft is always rejected with `invalid-provider`.

An audit of every wrapped `ipcRenderer.invoke(IPC.*, { ... })` call in the tree found this to be the only mismatch; automations, tools, skills, copilot, and the other four provider handlers all read their envelope fields correctly. The bug survived because renderer tests mock `window.desktop` (the preload never runs) and no desktop test exercises the handler; `main.ts` is a side-effectful module that Vitest cannot import directly.

## Goals / Non-Goals

**Goals:**

- Restore provider add/edit through 设置 › AI › 提供商.
- Align the save handler with the envelope convention used by its four sibling provider handlers.
- Add unit coverage that fails if the envelope and the parser drift apart again.
- Leave the preload signature, renderer bridge types, and UI form untouched.

**Non-Goals:**

- Mapping error codes such as `invalid-provider` to human-readable copy in the UI.
- Refactoring the other provider/automation/tool/skill handlers; the audit found no other mismatch.
- Moving `providerFromDraft` or extracting the full IPC handler out of `main.ts`.

## Decisions

**1. Unwrap in the main process, not in the preload.** `agentProviderRemove`, `agentProviderSetActive`, `agentProviderTest`, and `agentProviderSetSecret` all receive envelopes and read named fields; making `agentProviderSave` pass a bare draft would make it the odd one out. Unwrapping `record?.provider` in `main.ts` is a one-site fix that keeps the bridge contract uniform.

_Alternatives:_ flattening the preload ("pass the draft directly") also works but breaks local consistency; accepting both shapes (`record?.provider ?? raw`) adds a compatibility branch with no second caller.

**2. Extract the payload parse into a pure module.** Add `packages/desktop/src/agent/providers/draft.ts` exporting the moved `parseProviderDraft` plus `parseProviderSavePayload(raw)` (unwrap envelope, then validate). The handler becomes two lines; the unit test covers the wrapped envelope, a bare draft, a missing envelope, and malformed fields. This follows the existing precedent of extracting pure logic (`agent/providers/vision.ts`) so it can be tested without booting Electron.

_Alternatives:_ an inline one-liner with no test cannot catch the regression; extracting the whole handler would drag store/settings/keychain dependencies into the module for no benefit.

**3. Keep validation strict.** `parseProviderSavePayload` accepts only the envelope form the preload actually sends. No dual-shape tolerance, no deprecation path.

## Risks / Trade-offs

- [Main-process change requires a dist rebuild and app restart] → `pnpm --filter desktop build` (or the repo's tsc step) before manual verification; note that `pnpm dev` does not hot-reload `main.ts`.
- [Spec delta could accidentally rewrite the existing requirement] → copy the full `Multiple provider registry` block verbatim and add only the new scenario; run `openspec validate`.
- [The audit could have missed a similarly shaped call] → the audit covered all 40+ wrapped invoke calls in `preload.ts`; the follow-up unit test pins this handler specifically.
- [Error-code UX remains raw English] → acknowledged and out of scope; the fix turns the toasts back into success paths.

## Migration Plan

No data or config migration. Deploy with the next desktop build; rollback is reverting the handler and module. The spec delta only adds a scenario to an existing requirement, so archiving does not change any normative text.
