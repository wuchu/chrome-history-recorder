## 1. Payload parsing module

- [x] 1.1 Create `packages/desktop/src/agent/providers/draft.ts`: move `parseProviderDraft` out of `main.ts` and add `parseProviderSavePayload(raw)` that reads `raw.provider` from the preload envelope, then validates the draft
- [x] 1.2 Update the `agentProviderSave` handler in `main.ts` to call `parseProviderSavePayload(raw)`; delete the old local `parseProviderDraft` and fix imports

## 2. Regression tests

- [x] 2.1 Add `packages/desktop/test/provider-draft.test.ts` covering: wrapped `{ provider }` returns the draft, a bare draft is rejected, missing/null envelope is rejected, and missing `id`/`name`/`api`/`baseUrl`/`models` are rejected
- [x] 2.2 Run the desktop package tests and typecheck from the repo root

## 3. Manual verification in the development instance

- [x] 3.1 Rebuild the desktop main-process dist and restart the dev Electron instance
- [x] 3.2 Add a provider in 设置 › AI › 提供商: save returns success and the provider appears in the list and chat model catalog without a restart
- [x] 3.3 Save a duplicate id: the existing provider is updated instead of duplicated; editing an existing provider also saves successfully
- [x] 3.4 Submit invalid input (non-http base URL, empty model catalog, unsupported id characters): readable rejection, registry unchanged
- [x] 3.5 Confirm providers can now be added through the UI, so the config-file seeding workaround used during the media-vision E2E is no longer required

## 4. Validation

- [x] 4.1 Run `openspec validate fix-provider-save-envelope` and the workspace lint/format checks
