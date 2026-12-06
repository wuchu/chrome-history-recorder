## Why

Media classification and renaming are the only reason the runtime depends on Ollama, but the dependency is hard-coded at four layers: the `ai` package speaks only Ollama's native protocol, the app boots a global Ollama client with health polling and model discovery, several app RPCs/events exist solely for Ollama, and the desktop rejects any task provider that is not a local Ollama endpoint. The app-level plumbing has no consumers, and the business logic (eligibility, prompts, response parsing, batch apply) is already provider-agnostic.

## What Changes

- **BREAKING** Remove the `packages/ai` workspace package. Its provider-agnostic logic moves into the app as an internal vision module; the Ollama-specific transport, health checking, and model discovery are deleted.
- Replace the native Ollama `/api/chat` transport with an OpenAI-compatible `/v1/chat/completions` transport that sends images as data-URL `image_url` parts. Ollama, LM Studio, llama.cpp, and vLLM become interchangeable loopback endpoints; no vendor is special.
- Keep `process_media` as the single entry point for media AI work. The invoking automation task supplies the vision target as `{ baseUrl, model }`, resolved from its configured provider instead of being forced to a native Ollama endpoint.
- **BREAKING** Remove the app-global Ollama pipeline: startup health check, 30-second health polling, model discovery/auto-selection, the `listOllamaModels` / `checkOllamaHealth` / `isOllamaAvailable` RPCs, and the `ollama:status` / `ollama:models` events.
- **BREAKING** Remove the `ollamaEndpoint`, `visionModel`, and `ollamaMaxConcurrency` app configuration fields; legacy persisted values are ignored on load. Prompt templates remain.
- Preserve existing behavior: loopback-only targets, eligibility gating, thumbnail-first representative images, chunked base64 encoding, JSON/line-tolerant tag parsing, permanent-vs-transient error classification, and the advisory vision-model warning in the task editor.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `media-ai-processing`: task-scoped vision target switches from a derived native Ollama endpoint to a loopback OpenAI-compatible base URL; requests go to `/v1/chat/completions`.
- `ollama-classifier`: drop app-global Ollama integration, health checks, model configuration, and model discovery; keep content analysis, eligibility, prompt, parsing, and bounded concurrency against the generic local vision backend.
- `ai-auto-rename`: rename references the local vision backend instead of Ollama.
- `app-config-store`: remove the Ollama endpoint, vision model, and chat-concurrency configuration requirements; legacy keys are ignored.
- `desktop-app-runtime`: replace the "Ollama external dependency" requirement with task-scoped local vision providers; no app-wide detection or model configuration.
- `service-health-monitoring`: remove the Ollama health-monitoring and aggregated Ollama status requirements.
- `architecture-consistency`: package layout and build-output requirements no longer include the `ai` package; the app owns the vision module.

## Impact

- Affected packages: `packages/ai` (deleted), `packages/app` (vision module, config, handlers, media processing), `packages/desktop` (provider-to-vision-target resolution, `process_media` wiring), `packages/ui` (config type fields only).
- Build/test: root `build` / `build:app` / `build:ai` scripts, `vitest.config.ts` alias, workspace manifests, and lockfile.
- Docs: `ARCHITECTURE.md` package layout and AI section.
- Out of scope: cloud vision providers, API-key forwarding, Anthropic/Gemini native image formats, and any change to the automation agent orchestration.
