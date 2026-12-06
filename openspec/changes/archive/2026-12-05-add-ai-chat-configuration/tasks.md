## 1. Provider config v2 and migration

- [x] 1.1 Define v2 types (`AgentProvider`, `ChatPersonality`, `AgentProviderSettingsV2`) and normalization/validation in `packages/desktop/src/agent/providers/config.ts`, including unique ids, http(s) base URLs, non-empty model catalogs, and API-kind allowlist.
- [x] 1.2 Implement v1→v2 migration: map `ollama` and `cloud` slots to providers, preserve consent and `extraInstructions`, choose `activeProviderId`, and write a `agent-provider.v1.json` backup once.
- [x] 1.3 Make config load tolerant of invalid provider entries (skip with warning) and keep atomic `0600` writes.
- [x] 1.4 Replace `resolve()` with provider-id resolution that reports local/remote, consent state, and secret presence without reading the secret value.
- [x] 1.5 Extend `packages/desktop/test/agent-providers.test.ts` with migration, duplicate-id, invalid-entry, and consent cases.

## 2. Per-run provider resolution in the Pi host

- [x] 2.1 Extend `PiRunConfigOverride` and `PiAgentInitConfig` (`packages/desktop/src/agent/pi/protocol.ts`) with per-run `provider`, `modelId`, `env`, and `tools`; update `agent-worker.mjs` to accept them per init.
- [x] 2.2 Update `PiAgentHost` (`packages/desktop/src/agent/pi/host.ts`) to merge runtime overrides into transport env, `models.json` provider config, and the tool manifest per run.
- [x] 2.3 In `packages/desktop/src/main.ts`, resolve the Copilot chat selection (`providerId` + `modelId`) per run, read its Keychain secret from the main-process cache, and pass the provider/model/env override for Copilot runs only.
- [x] 2.4 Remove the Ollama startup gate: create `PiAgentHost` when at least one provider is configured, gate chat on the selected provider, and return readable `prepareRun` errors for missing config/secret/consent.
- [x] 2.5 Add host tests covering per-run provider/model override and default provider use for capture runs.

## 3. Global chat personality

- [x] 3.1 Add personality defaults and normalization (preset allowlist, 2000-character cap) to the v2 config.
- [x] 3.2 Refactor `packages/desktop/src/agent/pi/prompt.ts` to compose the Copilot prompt in the fixed order: safety/tool rules, product identity, personality, user request.
- [x] 3.3 Apply the configured personality only to Copilot runs; leave the capture agent prompt and `extraInstructions` behavior unchanged.
- [x] 3.4 Add tests asserting personality cannot remove the read-only/tool-safety clauses and that changes apply to the next run.

## 4. Read-only context workspace

- [x] 4.1 Add `workingDir` resolution with a profile-scoped default (`<userData>/ai-workspace`), absolute-path validation, and owner-only directory creation.
- [x] 4.2 Implement a path-jail utility using `realpath` containment that rejects traversal, symlink escapes, and non-existent targets, with unit tests.
- [x] 4.3 Implement `list_dir` and `read_file` host tool handlers with the 200-entry, 256 KiB, and binary-content limits.
- [x] 4.4 Register workspace tools for Copilot runs only, add their names to `READ_ONLY_AGENT_TOOL_NAMES`, and ensure capture runs are rejected by the tool guard.
- [x] 4.5 Inject the first 8 KiB of workspace `AGENTS.md` into the Copilot prompt as a delimited untrusted-context block.
- [x] 4.6 Update the Copilot system prompt to describe read-only workspace tools, the untrusted-content rule, and the continued prohibition on writes and shell commands.

## 5. IPC, preload, and bridge

- [x] 5.1 Add IPC contract types and channels for provider get/save/remove/set-secret/set-active/test, chat config set (personality + working directory), and directory picking.
- [x] 5.2 Implement trusted main-process handlers with input validation, secret redaction, Keychain deletion on provider removal, and in-memory secret caching.
- [x] 5.3 Expose the new handlers through `packages/desktop/src/preload.ts` and `packages/ui/src/bridge/types.ts` with typed results.

## 6. Settings and chat UI

- [x] 6.1 Add an "AI 对话" settings card listing providers with status, active marker, add/edit modal (preset, API kind, base URL, write-only key, models, consent), test, remove, and set-active actions.
- [x] 6.2 Add a personality card (preset select + instructions textarea with length validation).
- [x] 6.3 Add a working-directory card showing the resolved default, a path input, a native directory picker, and the read-only explanation.
- [x] 6.4 Update the chat composer model dropdown to group models by provider, show `Provider · Model`, and explain missing provider configuration when disabled.
- [x] 6.5 Update the chat status line to show the active chat provider and add stable test identifiers for new controls.

## 7. Preferences and model catalog

- [x] 7.1 Replace `chatModel: string` with provider-qualified `chatSelection` in `AppPreferences`, including legacy migration and validation.
- [x] 7.2 Update `copilotListModels`/model selection handlers to return provider-grouped models and reset invalid selections with a visible reason.
- [x] 7.3 Update `copilotState` provider/status fields and UI view-model text for arbitrary providers.

## 8. Verification

- [x] 8.1 Run `pnpm test`, `pnpm lint`, and `pnpm format:check`; fix regressions.
- [x] 8.2 Manually verify in `pnpm dev`: add an OpenAI-compatible provider without Ollama, chat through it, change personality, read a workspace file, and confirm capture runs still use the active provider.
- [x] 8.3 Verify a v1 `agent-provider.json` migrates correctly and an Ollama-only setup still chats.
- [x] 8.4 Confirm the packaged/internal build still bundles the Pi worker with no new runtime dependencies.
