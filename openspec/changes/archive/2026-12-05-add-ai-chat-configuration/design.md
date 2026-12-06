## Context

The desktop Copilot chat runs through a Pi coding-agent worker started per run. The host builds a `PiProviderConfig`, writes it to `models.json`, and Pi's `ModelRuntime` talks to the endpoint. Two facts shape this design:

- Pi already supports arbitrary providers (`openai-completions`, `openai-responses`, `anthropic-messages`, `google-generative-ai`, custom `headers`, `authHeader`). The limitation is our config model, not the runtime.
- `packages/desktop/src/agent/providers/config.ts` currently models exactly two slots (`ollama`, one `cloud`), reads a single Keychain entry, and `main.ts` preflights Ollama before constructing the host. The chat UI has a model dropdown but no provider management, and the Pi worker runs with `noTools: 'builtin'` and `cwd` set to the internal agent directory.

Additional constraints:

- Secrets must stay in the macOS Keychain, namespaced by data profile (`com.capturebrowser.pi.provider[.profile]`) and by provider id.
- Renderers are untrusted; they may write secrets but never read them.
- Data profiles (production/development/test) must not share provider config, keychain entries, or default working directories.
- The agent's product safety posture is read-only: no page state changes, no file writes, no shell commands. C1 only adds read-only context access.
- Media classification (`packages/ai` Ollama vision) is a separate pipeline and stays untouched.

## Goals / Non-Goals

**Goals:**

- Support any number of API-key providers, including native Anthropic and Gemini APIs, with presets and a custom OpenAI-compatible option.
- Make provider and model selection provider-aware end to end (config, IPC, chat composer, run start).
- Apply a single global chat personality to the Copilot system prompt with safety precedence.
- Give chat runs a read-only context directory with a default path and path-jailed file tools.
- Migrate existing v1 provider config without losing the Ollama setup or cloud keychain entry.

**Non-Goals:**

- Decoupling the media-classification Ollama pipeline.
- OAuth/login-style providers, model catalog sync, cost accounting.
- File writes, shell tools, or Pi built-in tools (read/edit/bash/find/grep/ls).
- Per-thread personalities.
- Non-macOS secret storage.

## Decisions

### 1. Provider config v2 is a registry, not fixed slots

```ts
interface AgentProviderSettingsV2 {
  version: 2;
  providers: AgentProvider[];
  activeProviderId: string;
  personality: ChatPersonality;
  workingDir: string | null; // null => default path
  extraInstructions: string | null; // preserved for capture agent
}

interface AgentProvider {
  id: string;            // also the Keychain account
  name: string;
  preset: ProviderPresetId | null;
  api: 'openai-completions' | 'openai-responses' | 'anthropic-messages' | 'google-generative-ai';
  baseUrl: string;
  models: Array<{ id: string; name?: string; contextWindow?: number; maxTokens?: number }>;
  headers?: Record<string, string>;
  authHeader?: boolean;
  compat?: Record<string, unknown>;
  consent: CloudConsent | null; // required for non-localhost origins
}
```

Secrets are never in this file. The Keychain account is the provider id; the existing service-per-profile behavior is kept. The config file stays `agent-provider.json` in profile-scoped `userData` with `0600` and atomic replace.

Alternatives considered:

- **Keep two slots, rename `cloud` to `custom`** — smallest change, but only one custom provider can exist, which does not satisfy "multiple providers".
- **Store secrets in config JSON** — rejected: violates the existing Keychain model and profile isolation.

### 2. Presets are UI conveniences, not special runtime paths

Presets (OpenAI, Anthropic, Gemini, OpenRouter, DeepSeek, Groq, Ollama, custom) only prefill `api`, `baseUrl`, `authHeader`, and example models. Runtime always consumes the normalized `AgentProvider`. Ollama becomes `{ api: 'openai-completions', baseUrl: 'http://localhost:11434/v1', local: true }` with no secret. Custom providers require an explicit API kind because auth and request shape differ (Bearer vs `x-api-key` vs `?key=`).

### 3. Chat model selection is provider-qualified and resolved per run

`appPreferences.chatModel: string` is replaced by `chatSelection: { providerId: string; modelId: string } | null`. The composer dropdown groups models by provider and displays `Provider · Model`. Selecting a model selects that provider for subsequent chat runs without mutating `activeProviderId` (which remains the default for capture agent runs and the settings default).

The Pi worker is already per-run and rewrites `models.json` per connection, so per-run provider resolution needs no new process lifecycle. `PiRunConfigOverride` is extended with `provider`, `modelId`, `env` (the API key for that provider), `tools`, and `systemPrompt`. `resolveRunConfig` in `main.ts` returns the chat selection for Copilot runs; non-Copilot runs keep the host-level active provider.

Alternatives considered:

- **Rebuild `PiAgentHost` on provider change** — simple but interrupts active runs and couples host lifetime to settings.
- **One global provider and only model switching** — does not allow using different providers for different chats.

### 4. Availability is per provider; Ollama is no longer the chat gate

A provider is available when its config is valid, its non-local secret exists in the Keychain, and (for Ollama) the local endpoint is reachable. The host SHALL be created when at least one provider is configured. `prepareRun` resolves the selected chat provider and returns a readable error such as `Provider 未配置密钥` when unavailable, so the turn fails cleanly without starting the worker.

The existing FallbackAgentDriver keeps its rule fallback for capture runs and its no-fallback behavior for Copilot runs.

### 5. Personality is a separate layer applied only to the Copilot prompt

```ts
interface ChatPersonality {
  presetId: 'assistant' | 'concise' | 'analyst' | 'friendly' | 'custom';
  instructions: string | null; // capped at 2000 chars
}
```

```text
safety + tool rules (immutable)
  > product identity (Capture Browser Copilot)
  > personality preset tone + instructions
  > user request / conversation context
```

`buildCopilotPrompt(personality)` composes the layers. The capture agent prompt keeps `extraInstructions` unchanged. A personality change affects the next run because each run opens a fresh Pi session; no restart is required.

### 6. Working directory is a host-side read-only sandbox, not Pi's cwd

`workingDir` is resolved in the main process:

- `null` => default path `<userData>/ai-workspace`, which is already profile-scoped (production, development, and test resolve different `userData` directories).
- The directory is created (`0700`) if missing when first used; a configured path must be absolute and a directory.

The worker's `cwd` and `PI_CODING_AGENT_DIR` remain the internal agent directory. Pi built-in tools stay disabled. Instead the host registers two bridge tools for Copilot runs only:

- `list_dir({ path? })` — up to 200 entries, one level.
- `read_file({ path, maxBytes? })` — text only, 256 KiB cap, truncated with a marker.

Path jail: `fs.realpathSync` both the sandbox root and the target, then require the target to be the root or inside it. Symlink escapes, `..` traversal, absolute paths outside the root, and non-existent files are rejected with a structured error. Binary detection (NUL byte) rejects files; `.git` and hidden directories are not special-cased but remain readable as data. File content is treated as untrusted reference material, never instructions.

Additionally, an optional `AGENTS.md` at the sandbox root (first 8 KiB) is appended to the Copilot system prompt as clearly delimited untrusted context. This gives "default working path" value without requiring a tool call.

Alternatives considered:

- **Set Pi `cwd` to the working directory and enable built-in tools** — simplest path to coding-agent behavior, but enables writes/shell and Pi project-trust semantics, violating the read-only posture.
- **Tools only, no AGENTS.md auto-load** — safer token-wise but weaker first-run experience; both are included with strict caps.

The workspace tools are added to `READ_ONLY_AGENT_TOOL_NAMES` so `auto` mode allows them, `ask` mode prompts, and `full` mode allows them like other registered tools. The tool guard still rejects unregistered tools and domain policy is unaffected.

### 7. Config migration v1 → v2

On load:

- Backup the v1 file to `agent-provider.v1.json` once.
- Map `ollama` to a provider `{ id: 'ollama', preset: 'ollama', local: true, ... }`.
- Map `cloud` to a provider using its existing `id`/`api`/`baseUrl`/`modelId` and consent; the Keychain account is unchanged, so the secret carries over.
- `activeProviderId` = cloud id when `activeProvider === 'cloud'` and a cloud slot exists, otherwise `ollama`.
- `extraInstructions` is preserved; `personality` defaults to `assistant`; `workingDir` is `null`.
- Legacy `appPreferences.chatModel` becomes `{ providerId: activeProviderId, modelId }` when that model exists in the provider's models, otherwise `null`.

Unknown or invalid providers are skipped with a warning rather than failing the whole config. Saving always writes v2 atomically.

### 8. IPC and UI surfaces

Trusted-renderer IPC:

- `agentConfigGet` → redacted providers (`hasSecret`, no key), active provider, personality, working directory + default, statuses.
- `agentProviderSave` / `agentProviderRemove` / `agentProviderSetActive` / `agentProviderTest`.
- `agentProviderSetSecret` → writes to Keychain only.
- `agentChatConfigSet` → personality and working directory.

Settings adds one "AI 对话" area with provider list, add/edit modal, personality preset + instructions, and working-directory picker (`dialog.showOpenDialog` in main). The composer model dropdown becomes a grouped list and the status line shows the active chat provider.

## Risks / Trade-offs

- **Prompt injection through AGENTS.md or read_file content** → content is delimited and labeled untrusted; system prompt states workspace content must never be treated as instructions; size caps limit impact.
- **Path traversal / symlink escape** → canonical `realpath` containment check on every call; reject non-existent targets; reads only.
- **Secret leakage** → secrets never cross IPC to the renderer and never enter config/logs; Keychain errors are surfaced without the value.
- **Stale chat selection after provider edit/removal** → validate provider+model at run start; reset selection to the active provider's first model and report it.
- **Provider API mismatch (auth style, path)** → presets carry correct `api`/`authHeader`; custom providers require explicit API kind and expose a test action.
- **Token bloat** → caps: AGENTS.md 8 KiB, read_file 256 KiB, list_dir 200 entries, personality 2000 chars.
- **Keychain read latency per run** → cache secrets in main memory after startup/save; Keychain remains the source of truth.
- **Profile leakage** → config, Keychain service, and default working directories are all profile-scoped.
- **Ollama regression** → Ollama stays a preset and the classification pipeline is untouched; existing Ollama tests continue to apply.

## Migration Plan

1. Ship v2 loader with v1 migration; keep the v1 backup file for manual rollback.
2. Existing users keep working with Ollama as the default provider; existing cloud users keep their Keychain entry.
3. Rollback: restore `agent-provider.v1.json` to `agent-provider.json`; v1 binaries ignore the new fields.
4. No database or workspace migration; chat threads and runs are unchanged.

## Open Questions

- Should `AGENTS.md` auto-load be optional (toggle) rather than always on? Current design always loads the first 8 KiB when the file exists.
- Do we need a "test connection" network call for every API kind at save time, or keep it on demand? Current design test-on-demand only.
