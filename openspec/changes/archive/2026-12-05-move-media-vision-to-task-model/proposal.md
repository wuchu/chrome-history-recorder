## Why

Settings › AI currently exposes an independent "Ollama 视觉" stack (endpoint, vision model, output language, chat concurrency) that partially duplicates AI providers while being disconnected from the automation tasks that actually invoke `process_media`. Classification still runs with a startup-fixed vision model, so the model a task selects has no effect on tagging or renaming. Users see two Ollama configurations and cannot predict which one applies.

## What Changes

- **BREAKING** `process_media` SHALL classify and rename with the provider and model selected on the invoking automation task. Existing tasks bound to a model without image input will fail until edited; runs SHALL report an actionable reason.
- Media processing SHALL accept only loopback (local) providers. A task bound to a cloud provider SHALL fail `process_media` with a clear local-only reason instead of sending media off-device.
- The app SHALL derive the native Ollama endpoint from the task provider's base URL by stripping a trailing `/v1` (and `/`), then call the existing native `/api/chat` vision path per request.
- Remove the 设置 › AI › Ollama 视觉 sub-tab and move its surfaces out of the desktop UI. The AI tab returns to four sub-tabs: 提供商, 助手, 工具, 技能.
- The desktop settings SHALL stop reading or writing `ollamaEndpoint`, `visionModel`, `language`, and `ollamaMaxConcurrency`. Those fields, the app-side Ollama singleton, health checks, and model listing SHALL remain for the Chrome extension, which is explicitly out of scope for this change.
- Task editing and run results SHALL warn when the selected model does not appear to accept image input, using a separator-normalized version of the existing vision-name heuristic. The warning is advisory; the request is still attempted.
- `promptTemplates` SHALL be retained: classification and rename prompts continue to use their configured templates.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `media-ai-processing`: the batch operation takes the invoking task's local provider/model instead of a shared vision client, rejects non-loopback targets, and reports local-only and model-capability failures.
- `ai-auto-rename`: the rename operation uses the task-selected model rather than a separately configured Ollama vision model.
- `desktop-options-console`: the AI tab drops the Ollama 视觉 sub-tab and returns to four sub-tabs; Ollama endpoint/model/language/concurrency controls are no longer part of the desktop settings surface.
- `desktop-automation-tasks`: tasks whose model appears unable to accept images are flagged in editing and run results so classification failures are explainable.

## Impact

- `packages/desktop/src/main.ts`, `agent/tools/media-tools.ts`: resolve the run's task provider/model, enforce loopback, derive the native endpoint, and pass a vision target with `processMedia`.
- `packages/app/src/handlers.ts`, `media-processing.ts`, `packages/ai/src/ollama-client.ts`: accept a per-request vision target and use it for classification/rename while keeping the singleton for extension compatibility.
- `packages/ui/src/sections/settings/SettingsPage.tsx`, `AiSettingsPane.tsx`, `packages/ui/src/console/hooks/useConsoleData.ts`: remove the Ollama visual pane, its state, and its status/model plumbing.
- `openspec/specs/{media-ai-processing,ai-auto-rename,desktop-options-console,desktop-automation-tasks}` and their tests.
- No changes to `packages/extension`, `extension-options-config`, `app-config-store`, Keychain handling, provider storage, or tool manifests.
- Archive order: `add-ai-settings-hub` must be archived first, because this change amends the five-sub-tab AI layout it introduces.
