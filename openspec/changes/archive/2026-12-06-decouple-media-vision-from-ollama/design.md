## Context

`process_media` is the only producer of media AI work. The chain today is: desktop automation → agent calls the `process_media` tool → app `processMedia` batch → `OllamaClient` from `packages/ai` → native Ollama `/api/chat` → VFS apply. The `ai` package has exactly one consumer (`packages/app`) and its declared `vfs` dependency is unused. Ollama is also baked into the app composition root (global client, 30s health polling, startup model discovery) and exposed through RPCs and events that no current code consumes; the settings UI already states that the AI tab must not expose Ollama endpoint/model/concurrency controls (`desktop-options-console`).

Constraints:

- Media bytes and thumbnails live in the app process; vision requests must be prepared there.
- Tasks are bound to a provider and model chosen in desktop provider settings; only loopback providers may receive media bytes.
- Ollama supports an OpenAI-compatible `/v1/chat/completions` API with base64 image parts, so one transport can cover Ollama and other local OpenAI-compatible servers.

## Goals / Non-Goals

**Goals:**

- Make media classification/renaming work against any loopback OpenAI-compatible vision server; no vendor-specific transport.
- Make `process_media` the only conceptual entry point for media AI; the app composition root holds no Ollama client, health polling, model discovery, or model configuration.
- Fold the reusable logic of `packages/ai` into the app and delete the package.
- Keep eligibility gating, thumbnail-first images, chunked base64, tolerant parsing, permanent-vs-transient errors, and bounded concurrency unchanged.

**Non-Goals:**

- Cloud vision providers, API-key forwarding to the app process, and Anthropic/Gemini native image protocols.
- Changing automation task orchestration, triggers, or the `process_media` tool policy.
- Cleaning up other retired queue-era config fields (`classifyConcurrency`, `classifyPaused`, …).
- Renaming remaining incidental Ollama references in historical specs and comments beyond the capabilities listed in the proposal.

## Decisions

### D1. Fold `packages/ai` into `packages/app/src/vision/`

Move `ollama-client.ts`, `eligibility.ts`, `errors.ts`, `prompt-templates.ts`, `base64.ts`, and `semaphore.ts` into `packages/app/src/vision/`. `ollama-client.ts` becomes `client.ts` exporting `VisionClient`.

Rationale: the package has a single consumer, adds a build step and workspace dependency for no isolation benefit, and declares an unused `vfs` dependency. Tests move to `packages/app/test/vision-*.test.ts`.

Alternatives considered:

- Keep the package and only rename its transport → still two packages for one consumer.
- Move the logic into `packages/desktop` → media bytes would cross the transport boundary per request, and eligibility/batch logic would duplicate.

### D2. Use an OpenAI-compatible transport for vision requests

`VisionClient` sends `POST {base}/chat/completions` with:

```json
{
  "model": "<task model>",
  "messages": [{
    "role": "user",
    "content": [
      { "type": "text", "text": "<rendered prompt>" },
      { "type": "image_url", "image_url": { "url": "data:<mime>;base64,<chunked base64>" } }
    ]
  }],
  "stream": false
}
```

and reads `choices[0].message.content`. Base URL normalization: trim whitespace and trailing slashes; if the path does not end with `/v1`, append `/v1`; then append `/chat/completions`.

Rationale: one protocol covers Ollama, LM Studio, llama.cpp, and vLLM. HTTP 400 remains mapped to "model may not support images"; 404 to "model not installed".

Alternatives considered:

- Keep native `/api/chat` only → no decoupling.
- A driver interface with native-Ollama and OpenAI-compatible implementations → extra code and tests for behavior a single OpenAI-compatible endpoint already provides.

### D3. Task-scoped vision target carries `{ baseUrl, model }`

Desktop `resolveTaskVisionTarget(modelId, provider)` requires:

- a non-empty model id,
- `provider.api === 'openai-completions'`,
- `isLocalBaseUrl(provider.baseUrl)` (loopback only).

It passes the provider's base URL through unchanged (no `/v1` stripping) plus the task model. `process_media` posts `vision: { baseUrl, model }`; the app re-validates that `baseUrl` is HTTP(S) loopback before any request.

Rationale: defense in depth (desktop and app both reject non-loopback), and the task's existing provider/model selection is the single source of truth. Rejecting other API kinds keeps the scope to the reviewed protocol; the task editor already warns about non-vision models.

### D4. Delete the app-global Ollama pipeline

Remove from the app composition root and handlers:

- `new OllamaClient(...)` construction and `ai.updateConfig(...)`,
- startup `checkHealth()` and periodic health checks,
- startup model discovery and `selectAvailableModel()`,
- `listOllamaModels`, `checkOllamaHealth`, `isOllamaAvailable` RPCs,
- `ollama:status` and `ollama:models` events.

Remove `ollamaEndpoint`, `visionModel`, and `ollamaMaxConcurrency` from `AppConfig` and the UI config type; `ConfigStore` ignores these legacy keys when loading or importing. Keep `promptTemplates`, `language`, and `mediaStoragePath`.

Rationale: no consumer reads these RPCs or events; model selection already lives in provider settings. Leaving them would keep a dead Ollama dependency in the app.

### D5. Keep concurrency bounded at one in-flight vision request

The client keeps a single FIFO semaphore with capacity 1 for vision calls; the request timeout starts only after a slot is acquired. Remove the configurable `ollamaMaxConcurrency` because the automation path always passed a task target and therefore already used the single-capacity target semaphore.

## Risks / Trade-offs

- [Ollama OpenAI-compatibility differs across versions] → Map 400/404 to actionable messages, add an integration check against a local Ollama in the `development` profile, and document the expected endpoint form.
- [A local provider configured with a non-`openai-completions` API can no longer run media tasks] → Reject with a message naming the supported protocol; Ollama preset already uses `openai-completions`.
- [Persisted configs still contain removed keys] → Normalization drops unknown keys; add a test that legacy keys are ignored without failing startup.
- [Deleting a workspace package affects packaging] → Run `pnpm build`, `pnpm test`, and a desktop packaging smoke build; keep the app's `vision` module in the existing dependency graph.
- [Concurrency becomes fixed at 1] → This matches the current automation path; revisit only if a future change needs parallel vision requests.

## Migration Plan

1. Land the code move and transport change together; the desktop and app ship in one build, so the `vision` payload shape changes in lockstep.
2. Existing automation tasks keep their provider/model; tasks bound to the Ollama preset continue to work through `/v1`.
3. No data migration is required. Legacy config keys are silently ignored.
4. Rollback is a revert of the change; the `ai` package and native transport are restored.

## Open Questions

- Whether cloud vision providers or Anthropic/Gemini image formats should be added later.
- Whether the remaining retired queue-era config fields should be removed in a follow-up change.
