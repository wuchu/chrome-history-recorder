## Context

`process_media` is automation-only: the manifest is injected per automation run in `resolveRunConfig` (`packages/desktop/src/main.ts`), and the handler forwards the batch to the app backend over the local transport. Today the backend uses one `OllamaClient` constructed at startup from `AppConfig` (`ollamaEndpoint`, `visionModel`, `language`, `ollamaMaxConcurrency`, `promptTemplates`), so the provider/model selected on the automation task never reaches tagging or renaming.

The desktop AI settings are moving to five sub-tabs (提供商, 助手, 工具, 技能, Ollama 视觉) via `add-ai-settings-hub`. That change is not archived yet, so `desktop-options-console` still describes the older AI card stack; this design assumes `add-ai-settings-hub` archives first.

Constraints:

- Media classification must stay local: the cloud consent scope covers prompt text, page observations, and media metadata, but not images.
- The Chrome extension shares `AppConfig` and its Options Ollama card; extension work is explicitly deferred.
- Provider credentials stay in desktop (Keychain / in-memory cache); the app backend never receives API keys.

## Goals / Non-Goals

**Goals:**

- The provider and model selected on the invoking automation task drive classification and rename.
- Only loopback providers may process media; cloud targets fail fast with an actionable reason.
- The desktop has one Ollama configuration surface: AI providers. The Ollama 视觉 sub-tab is removed.
- Existing tasks that point at non-vision models produce explainable warnings and run failures.

**Non-Goals:**

- Sending media to cloud providers, new consent scopes, or cloud vision implementations.
- Changing the Chrome extension, its Options page, or `extension-options-config`.
- Removing legacy `AppConfig` fields, the app-side Ollama singleton, health checks, or model listing (extension compatibility).
- OpenAI-compatible `/v1/chat/completions` vision requests; only native `/api/chat` is used.
- An explicit per-model `supportsVision` flag; this change uses an advisory name heuristic.

## Decisions

### Resolve the vision target at the tool boundary

The `process_media` handler resolves `runId → run.metadata.taskId → AutomationTask → AgentProvider` using the same stores as `resolveRunConfig`, then sends `vision: { endpoint, model }` with the backend request.

- Why: the tool context already carries `runId`, and the desktop owns provider settings and secrets. The app backend has no provider config.
- Alternative rejected: resolving in the backend from a shared config file. It would require the app to read desktop-owned provider state and would still need the same local-only guard.

### Enforce local-only in both processes

- Desktop checks `isLocalBaseUrl(provider.baseUrl)` and rejects cloud providers before the request, with a message that media processing requires a local model.
- The app validates that the supplied endpoint is `http(s)` and resolves to `localhost`, `127.0.0.1`, or `::1` before constructing a request.

Why both: the desktop owns policy, but the backend boundary is a cheap defense-in-depth check against malformed or untrusted callers. Cloud consent is intentionally not extended: images are not in scope.

### Derive the native endpoint from the provider base URL

Given `http://localhost:11434/v1`, strip the trailing slash and then a trailing `/v1` to obtain `http://localhost:11434`. If no `/v1` suffix exists, use the base URL unchanged. The existing native `/api/chat` vision path is reused.

- Why: the provider preset and agent transport use the OpenAI-compatible `/v1` endpoint, while the media client already speaks native Ollama. Stripping one suffix is the smallest change and keeps prompt/response parsing intact.
- Trade-off: non-Ollama local gateways that only expose OpenAI-compatible endpoints (for example LM Studio) cannot process media in this change; they fail with the `/api/chat` error. Supporting them is deferred.

### Ask the AI client for a per-call target

`processMedia` params gain an optional `vision` target. `processMediaBatch` passes it to `classifyTagsByHash(hash, target)` and `renameByHash(hash, target)`. `OllamaClient.callVision` uses `target.endpoint` / `target.model` when present and otherwise keeps the configured defaults. Targeted calls use a dedicated capacity-1 semaphore; batch processing is already sequential.

- Why: preserves the singleton for extension-facing health checks and model listing while removing any dependency on `visionModel`.
- Alternative rejected: rebuilding the client per request. It duplicates the media reader and lifecycle for no benefit; a target override keeps the diff small.

### Remove only the desktop surface

`AiSettingsPane` drops `ollama-visual`; the AI tab returns to four sub-tabs. `SettingsPage` removes the Ollama card, endpoint/model/language/concurrency state, saving handlers, health/model refresh, and the `configuredModelAvailable` memo. Ollama status/model plumbing in `useConsoleData` is removed when it has no remaining desktop consumer.

`AppConfig` keeps `ollamaEndpoint`, `visionModel`, `language`, and `ollamaMaxConcurrency`, and the app keeps the singleton, periodic health check, and `listOllamaModels`/`checkOllamaHealth` handlers. The desktop simply stops reading and writing these fields. This keeps the extension working and leaves a deliberate follow-up for shared-config cleanup.

### Warn about image support with a normalized heuristic

Reuse the existing vision-name heuristic, but normalize both the model name and the keyword list by removing non-alphanumeric characters so `Gemma-4` matches `gemma4` (the default Ollama model currently misses the check). The task editor shows an advisory warning; run results append a hint when classification fails for a model the heuristic considers text-only.

- Why: no provider-model schema change and no hard gate; the request is still attempted, so a falsely flagged multimodal model can still succeed.
- Alternative deferred: an explicit `supportsVision` capability on provider models.

### Sequencing

Implement and archive this change after `add-ai-settings-hub`. That change introduces the five-sub-tab layout this delta removes one sub-tab from; archiving in the reverse order would conflict with the modified requirement header.

## Risks / Trade-offs

- [Existing tasks bound to text-only models start failing] → Task editor warning, an actionable `process_media` failure reason, and a release note; no silent model rewrite.
- [Name heuristic misclassifies a model] → Advisory only; the vision request is still attempted. Normalization fixes the known `Gemma-4` case.
- [Native endpoint derivation breaks custom gateways] → Clear `/api/chat` failure; documented as a non-goal for this change.
- [Extension and desktop diverge on Ollama config] → Accepted temporarily; the extension remains on legacy fields and is a follow-up change.
- [Spec conflict with the unarchived AI settings change] → Archive order is enforced in the migration plan.
- [Backend accepts an unexpected endpoint] → Loopback validation in both processes.

## Migration Plan

- No data migration. `AppConfig` is unchanged; legacy values remain but no longer affect desktop media processing. Desktop saves never write them again.
- Existing automation tasks keep their provider/model. If the model lacks image input, the UI warns and runs fail with a readable reason.
- Rollback is code-only: reverting restores the old settings card and the shared vision model; no stored data needs reversing.
- Verification uses an isolated `BMR_HOME`/test profile: seed 自动打标签 and 自动重命名, bind a local vision model, run against captured media, confirm tags/filenames, confirm a cloud-bound task is rejected, and confirm a text-model task warns.

## Open Questions

None blocking. Extension cleanup, cloud media with an explicit consent scope, OpenAI-compatible local gateways, and an explicit `supportsVision` flag are deliberate follow-ups.
