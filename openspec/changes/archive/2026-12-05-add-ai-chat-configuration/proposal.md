## Why

The Copilot chat provider layer is effectively hard-locked to Ollama: the config file has exactly one hard-coded `ollama` slot and one `cloud` slot, there is no UI to add providers, and the packaged runtime treats Ollama reachability as the prerequisite for chatting. Users who want to chat through OpenAI, Anthropic, Gemini, OpenRouter, or any OpenAI-compatible endpoint cannot do so without hand-editing JSON. The chat also has no personality configuration and no user-owned context directory, so every conversation behaves identically and the assistant cannot read local reference material.

## What Changes

- Replace the two-slot provider config with a multi-provider registry: any number of providers, each with an API kind (`openai-completions`, `openai-responses`, `anthropic-messages`, `google-generative-ai`), base URL, models, optional headers/compat, and a key stored in the macOS Keychain under the provider id. Ship presets (OpenAI, Anthropic, Gemini, OpenRouter, DeepSeek, Groq, Ollama, custom) and allow a fully custom OpenAI-compatible provider.
- Add provider management to the desktop Settings page: add, edit, remove, and test a provider; mark the active provider; show status and consent for non-local endpoints. Provider secrets never appear in renderer-visible data or in the config file.
- Make chat model selection provider-aware. The composer dropdown lists models grouped by provider and displays the provider name; the persisted chat preference records both provider and model, and switching providers validates or resets the selected model.
- Remove the Ollama-specific chat prerequisite: chat runs SHALL be gated by the active provider's availability, not by Ollama. Ollama remains available as one preset and as the media-classification dependency, which is unchanged.
- Add a global chat personality: built-in presets plus free-form instructions (capped), applied to the Copilot system prompt with a fixed precedence where safety and tool rules always override personality text.
- Add a read-only context workspace: a user-configurable directory with a default path, exposed to chat runs through read-only file tools (`list_dir`, `read_file`) that are path-jailed to that directory. File writes, shell commands, and Pi built-in tools remain disabled.
- **BREAKING**: `agent-provider.json` moves from version 1 (`activeProvider: ollama | cloud`) to version 2 (`providers[]` + `activeProviderId` + `personality` + `workingDir`). An existing v1 file SHALL be migrated in place without losing the configured Ollama endpoint/model or the cloud provider/keychain entry.

## Capabilities

### New Capabilities

- `desktop-agent-providers`: multi-provider registry, provider/secret management, provider status and consent, provider-aware model selection, and removal of the Ollama-only chat prerequisite.
- `desktop-chat-personality`: a global chat personality (presets plus custom instructions) applied to the Copilot system prompt with safety precedence.
- `desktop-agent-workspace`: a configurable read-only context directory with a default path, path-jailed read-only file tools, and no write/shell access.

### Modified Capabilities

- `desktop-copilot-execution`: chat model selection becomes provider-aware and provider availability (rather than Ollama availability) determines whether a chat run can start.
- `desktop-chat-surface`: the composer model dropdown lists models grouped by provider and shows the provider name; disabled-composer explanation covers provider configuration.
- `desktop-app-runtime`: provider credentials are namespaced per provider id (not a single cloud slot), and the packaged Copilot runtime scenario no longer requires Ollama to be reachable.

## Impact

- `packages/desktop/src/agent/providers/` — new registry model, v1→v2 migration, keychain usage per provider, generic availability probe.
- `packages/desktop/src/main.ts` — provider bootstrap, IPC handlers (list/save/remove/test provider, personality, working directory), chat model preference shape.
- `packages/desktop/src/agent/pi/` — prompt composition with personality; worker init receives `workingDir`; built-in tools stay disabled.
- `packages/desktop/pi-worker/agent-worker.mjs` — accept `workingDir` for context loading without enabling Pi built-in tools.
- `packages/desktop/src/ipc/contract.ts` / `preload.ts` and `packages/ui/src/bridge/types.ts` — provider/personality/workspace IPC shapes.
- `packages/ui/src/sections/settings/SettingsPage.tsx` — new AI provider, personality, and working-directory cards.
- `packages/ui/src/chat/` — provider-grouped model dropdown and provider status text.
- OpenSpec specs: `desktop-agent-providers`, `desktop-chat-personality`, `desktop-agent-workspace` (new); `desktop-copilot-execution`, `desktop-chat-surface`, `desktop-app-runtime` (modified).
- Media classification (`packages/ai`, Ollama vision model) is explicitly out of scope and unchanged.
