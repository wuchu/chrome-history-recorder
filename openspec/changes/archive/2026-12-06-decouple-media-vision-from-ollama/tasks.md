## 1. Move the vision source into the app

- [x] 1.1 Create `packages/app/src/vision/` and move `ollama-client.ts`, `eligibility.ts`, `errors.ts`, `prompt-templates.ts`, `base64.ts`, and `semaphore.ts` from `packages/ai/src/`, renaming `ollama-client.ts` to `client.ts`.
- [x] 1.2 Update the moved modules' relative imports and replace the `OllamaClient` export with `VisionClient`; delete the `packages/ai` package directory.
- [x] 1.3 Move the four `packages/ai/test/*.test.ts` files to `packages/app/test/` as `vision-*.test.ts` and fix their imports.
- [x] 1.4 Remove the `ai` dependency from `packages/app/package.json`, delete the `build:ai` script, update `build` / `build:app` in the root `package.json`, and remove the `ai` alias from `vitest.config.ts`.
- [x] 1.5 Run `pnpm install` to refresh the lockfile, then `pnpm build` to confirm the workspace no longer references `ai`.

## 2. Replace the transport with OpenAI-compatible chat completions

- [x] 2.1 Change `VisionRequestTarget` to `{ baseUrl, model }` and implement base URL normalization: trim whitespace and trailing slashes, append `/v1` when the path does not end with it.
- [x] 2.2 Send `POST {base}/chat/completions` with a `messages[0].content` array containing the text prompt and an `image_url` data URL built from the chunked base64 payload; parse `choices[0].message.content`.
- [x] 2.3 Map HTTP 400 to a model-does-not-accept-images message and 404 to a model-not-installed message, keeping the actionable Chinese guidance.
- [x] 2.4 Remove the native Ollama transport plus `checkHealth`, the periodic health check, `listModels`, `selectAvailableModel`, and `onStatus`; keep prompt templates, timeout, and media reader configuration.
- [x] 2.5 Keep a single FIFO semaphore with capacity 1 and start the request timeout only after a slot is acquired.

## 3. Update app composition, handlers, and configuration

- [x] 3.1 In `packages/app/src/index.ts`, construct a single `VisionClient` with the media reader, prompt templates, and 180s timeout; delete the endpoint/model/concurrency arguments.
- [x] 3.2 Delete the startup health check, periodic health check, model discovery block, `ollama:status` / `ollama:models` emissions, and the shutdown guard around health polling.
- [x] 3.3 Remove the `listOllamaModels`, `checkOllamaHealth`, and `isOllamaAvailable` handlers from `packages/app/src/handlers.ts`.
- [x] 3.4 Update `packages/app/src/media-processing.ts` to validate a loopback `{ baseUrl, model }` target and call `VisionClient`.
- [x] 3.5 Remove `ollamaEndpoint`, `visionModel`, and `ollamaMaxConcurrency` from `AppConfig` and its normalization; ensure legacy persisted keys are ignored and dropped on save.
- [x] 3.6 Update `ConfigStore` change handling to refresh only prompt templates on the vision client.

## 4. Update desktop provider and tool wiring

- [x] 4.1 Rewrite `resolveTaskVisionTarget` in `packages/desktop/src/agent/providers/vision.ts` to require `provider.api === 'openai-completions'` and a loopback base URL, returning `{ baseUrl, model }`; remove `deriveNativeOllamaEndpoint`.
- [x] 4.2 Update `process_media` in `packages/desktop/src/agent/tools/media-tools.ts` to post `vision: { baseUrl, model }` and refresh rejection messages for non-loopback and non-OpenAI-compatible providers.
- [x] 4.3 Verify the `main.ts` resolve-vision wiring passes the provider object rather than a base URL string.

## 5. Clean up UI config types and docs

- [x] 5.1 Remove `ollamaEndpoint`, `visionModel`, and `ollamaMaxConcurrency` from `packages/ui/src/console/types.ts` and confirm no renderer code reads them.
- [x] 5.2 Update `ARCHITECTURE.md`: remove `packages/ai` from the package list, diagrams, and the AI section; describe the app-owned vision module and the task-scoped local provider.

## 6. Update and run the test suites

- [x] 6.1 Rewrite the moved client tests for URL normalization, OpenAI-compatible payload shape, 400/404 mapping, FIFO concurrency, and timeout-after-acquire.
- [x] 6.2 Update `packages/app/test/media-processing.test.ts` for the new loopback `{ baseUrl, model }` target validation.
- [x] 6.3 Add a config test proving legacy `ollamaEndpoint` / `visionModel` / `ollamaMaxConcurrency` keys are ignored and not persisted.
- [x] 6.4 Update desktop tests for `resolveTaskVisionTarget` (rejects cloud and non-OpenAI-compatible providers; returns `{ baseUrl, model }`).
- [x] 6.5 Run `pnpm test` and `pnpm lint` from the repo root; fix failures.

## 7. Verify behavior end to end

- [x] 7.1 In the `development` profile with a local Ollama serving `/v1`, run the 自动打标签 and 自动重命名 tasks and confirm tags and filenames are applied.
- [x] 7.2 Confirm the app emits no startup vision probe, `ollama:status`, or `ollama:models` events and starts fine with no vision service running.
- [x] 7.3 Confirm a batch with an unreachable local vision provider reports per-hash `failed` results while capture and chat keep working.
