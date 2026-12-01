# P6.0 Pi Harness Spike — Results

Date: 2026-12-01

Environment:

- `@earendil-works/pi-coding-agent` 1.7.0 (ESM)
- Electron 43.8.13, Electron Node 24.22.3
- Ollama `fredrezones55/Gemma-4-Uncensored-HauhauCS-Aggressive:e4b`
  (capabilities: completion, vision, audio, tools, thinking)

## Verified under Electron utilityProcess

| Check                                              | Result                                                                                                                    |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Pi SDK loads in `utilityProcess`                   | ✅ no ABI/ESM issues                                                                                                      |
| `noTools: 'builtin'` disables bash/read/write/edit | ✅ system prompt shows `<tools>(none)`                                                                                    |
| Custom tool registered                             | ✅ `echo_probe` visible to the model                                                                                      |
| Model calls the custom tool                        | ✅ `tool_execution_start` / `tool_execution_end`                                                                          |
| Tool executes in the host and returns a result     | ✅ `echo: hello from pi`                                                                                                  |
| Streaming text events                              | ✅ `message_update` + `text_delta`                                                                                        |
| Ollama via OpenAI-compatible endpoint              | ✅ `http://localhost:11434/v1`                                                                                            |
| Session persistence                                | ✅ JSONL under app-owned `sessions/`, reopen lists 1                                                                      |
| Session restore without auto-run                   | ✅ reopen only lists; no prompt is replayed                                                                               |
| System prompt override                             | ✅ `DefaultResourceLoader({ systemPrompt })`; prompt starts with the capture-agent text, not "You are a coding assistant" |
| Image content in a custom-tool result              | ✅ `vision_probe` returns a 32×32 red PNG as `{ type:'image', data, mimeType }`                                           |
| Vision decision path                               | ✅ model called `vision_probe` and answered `Red` (Node and Electron)                                                     |

## Measurements (warm model, second Electron run)

| Metric                            | Value                              |
| --------------------------------- | ---------------------------------- |
| Runtime create + model discovery  | 7 ms                               |
| Session create                    | 20 ms                              |
| First custom tool call            | ~4.8 s                             |
| Final assistant text              | ~6.5 s                             |
| Vision probe call (second prompt) | ~10.4 s (Node), ~12.9 s (Electron) |
| Vision answer                     | ~11.0 s (Node), ~16.1 s (Electron) |
| Worker RSS                        | 110–154 MB                         |
| Worker heap used                  | 38–59 MB                           |
| Pi package size (unpacked)        | 27 MB                              |
| Keychain write + read-back        | ~56 ms                             |
| Keychain read                     | ~17 ms                             |
| Mock cloud round trip             | ~90–130 ms                         |

## Cloud provider spike (6.0.8)

Commands:

- `pnpm --filter desktop spike:pi:cloud:denied` — must exit 5 without touching Keychain.
- `pnpm --filter desktop spike:pi:cloud` — consent + Keychain + local mock cloud.
- `pnpm --filter desktop spike:pi:cloud:electron` — same under `utilityProcess`.
- `pnpm --filter desktop spike:pi:cloud:electron:denied` — consent gate under Electron.

| Check                  | Result                                                                                                      |
| ---------------------- | ----------------------------------------------------------------------------------------------------------- |
| Consent gate           | ✅ without `PI_SPIKE_CLOUD_CONSENT=1`: exit 5, `keychainRead: false`, no Keychain item created              |
| Keychain write         | ✅ `security -i` through stdin; secret never in argv (`ps` cannot see it)                                   |
| Keychain read-back     | ✅ same secret returned; key length 32 (mock) / 17 (external test)                                          |
| Keychain cleanup       | ✅ mock-generated key deleted on exit; no item left behind                                                  |
| Consent record         | ✅ `cloud-consent.json` records provider, destination, scope, timestamp, no secret                          |
| Provider key reference | ✅ `models.json` uses `apiKey: "$PI_CLOUD_API_KEY"`, not the secret                                         |
| Secret not on disk     | ✅ checked `models.json`, `auth.json`, session JSONL, and consent record                                    |
| Mock cloud request     | ✅ `POST /v1/chat/completions`, `Authorization: Bearer <key>`, `stream: true`, 1 request                    |
| Request body           | ✅ does not contain the key (key only in the header)                                                        |
| Cloud response         | ✅ streamed `cloud-ok`; model `cloud-probe`                                                                 |
| External provider path | ✅ pre-seeded Keychain key + `PI_SPIKE_CLOUD_BASE_URL` / `PI_SPIKE_CLOUD_MODEL`; read-only, key not deleted |
| Node and Electron      | ✅ both runtimes pass the granted and denied paths                                                          |

The external path was validated against a local OpenAI-compatible server, not a
third-party cloud account. Use a user-supplied key for a real provider:

```bash
read -rs CLOUD_KEY
printf 'add-generic-password -U -s com.capturebrowser.pi.spike.cloud -a cloudprobe -w %s\n' "$CLOUD_KEY" | security -i
unset CLOUD_KEY

PI_SPIKE_CLOUD_CONSENT=1 \
PI_SPIKE_CLOUD_BASE_URL=https://api.example.com/v1 \
PI_SPIKE_CLOUD_MODEL=<model-id> \
pnpm --filter desktop spike:pi:cloud

security delete-generic-password -s com.capturebrowser.pi.spike.cloud -a cloudprobe
```

## P6.3 host integration (real Ollama, Electron utilityProcess)

`PiAgentHost` + `pi-worker/agent-worker.mjs` were verified end to end:

| Check               | Result                                                                           |
| ------------------- | -------------------------------------------------------------------------------- |
| Worker init / ready | ✅ Pi session created under the app-owned agent dir                              |
| Tool bridge         | ✅ `report_step` called by the model, executed by the main-process handler       |
| Step mapping        | ✅ one `observe` step recorded `started` → `completed`                           |
| Run completion      | ✅ `run-completed`, `terminalReason: goal-reached`                               |
| Session file        | ✅ JSONL path persisted on the run and reused                                    |
| Pause               | ✅ aborted at ~1.1 s active time, worker closed, run `paused`                    |
| Resume              | ✅ session reopened, continuation prompted, run completed at ~11.1 s active time |
| Pause gap           | ✅ excluded from `activeMs` (~11.1–11.3 s active, ~11.2 s wall)                  |
| Worker RSS          | 73–111 MB (simple), 107–112 MB (pause/resume)                                    |
| Active time         | ~10.7–16.5 s (simple), ~11.1–11.3 s (resume)                                     |

Commands: `pnpm --filter desktop check:pi-host` and
`pnpm --filter desktop check:pi-host:resume`.

## P6.4 browser tools (real Ollama, Electron agent view)

The check serves a local HTTP page with one image, one video element, and a link,
then asks the model to navigate and observe.

| Check                  | Result                                                                         |
| ---------------------- | ------------------------------------------------------------------------------ |
| Read-only tool set     | ✅ navigate, scroll, wait, observe; no click/type/submit/eval tool             |
| URL boundary           | ✅ non-http(s) and credential-bearing URLs rejected                            |
| Navigate               | ✅ local page loaded; title returned                                           |
| Observe DOM            | ✅ text, 1 image, 1 video, 1 link                                              |
| Observe network        | ✅ performance resource entries available when requested                       |
| Screenshot             | ✅ 1280×996 PNG returned as tool image content                                 |
| Screenshot reliability | ✅ `capturePage` first attempt can fail with `UnknownVizError`; retry succeeds |
| Hidden/CDP fallback    | ✅ code path present; hidden-window capture remained non-null                  |
| Run completion         | ✅ `navigate` + `observe` steps completed, run `goal-reached`                  |

Command: `pnpm --filter desktop check:pi-host:browser`.

## P6.5 media and library tools

| Check                 | Result                                                                   |
| --------------------- | ------------------------------------------------------------------------ |
| Candidate scan        | ✅ image + video (with poster) candidates returned                       |
| Thumbnails            | ✅ 2 thumbnails attached as image content                                |
| Save via sink         | ✅ `cat.png` saved to the file sink (870 B, SHA-256 hash returned)       |
| Candidate ID boundary | ✅ save accepts only IDs from the latest list                            |
| Run counters          | ✅ saved/skipped/failed counters updated through `onSaved`               |
| Library search        | ✅ stub backend `listFiles` returned one item with thumbnail/file URLs   |
| Model flow            | ✅ navigate → list_candidates → save_candidates → completed              |
| MSE-only video        | ⏳ not saved by the one-shot path; capture-session wiring is a follow-up |

Command: `pnpm --filter desktop check:pi-host:media`.

## P6.6 provider configuration and rule fallback

| Check             | Result                                                                     |
| ----------------- | -------------------------------------------------------------------------- |
| Default provider  | ✅ `agent-provider.json` selects Ollama with the configured model          |
| Cloud consent     | ✅ cloud resolution fails without `consent.granted`                        |
| Keychain          | ✅ provider key written/read/deleted via `security -i` (stdin, no argv)    |
| Prompt config     | ✅ extra instructions append; read-only base cannot be replaced            |
| Ollama preflight  | ✅ `/api/tags` exact/tag matching; offline returns false                   |
| Rule fallback     | ✅ model-unavailable primary → navigate, observe, capture, `rule-fallback` |
| Real fallback run | ✅ 2 candidates found, 1 saved, 1 skipped (unavailable video), 1 file      |
| Host init failure | ✅ start error leaves the run available to `FallbackAgentDriver`           |

Command: `pnpm --filter desktop check:pi-host:fallback`.

Known limitation: a cloud provider that fails after a successful start is not
retried with the rule fallback; that run records the provider error.

## P6.7 sign-in and verification takeover

| Check                  | Result                                                                  |
| ---------------------- | ----------------------------------------------------------------------- |
| Login detection        | ✅ password input + form + login URL/text, score 8                      |
| Verification detection | ✅ captcha element + verification text, score 8                         |
| Takeover status        | ✅ `waiting_for_user` with `sign-in-required` / `verification-required` |
| No bypass              | ✅ monitor only pauses; it never fills or submits the form              |
| De-duplication         | ✅ one request per running run; re-armed after resume                   |
| Real Chromium check    | ✅ `/login` and `/verify` both triggered takeover                       |

Command: `pnpm --filter desktop check:agent-signin`.

## P6.8 read-only policy and pacing

| Check                     | Result                                              |
| ------------------------- | --------------------------------------------------- |
| Allowed-domain navigation | ✅ local allowed page loaded                        |
| Disallowed domain         | ✅ rejected: not in the allowed domain list         |
| State-changing path       | ✅ `/logout` rejected                               |
| Per-domain pacing         | ✅ two observations at 300 ms interval took ~581 ms |
| Current-page/media checks | ✅ scroll/observe/list blocked on a disallowed page |
| Tool allowlist            | ✅ host guard rejects non-allowlisted tools         |
| Rule fallback policy      | ✅ page/candidate filters share the policy          |

Command: `pnpm --filter desktop check:agent-policy`.

## P6.9 bounded retries and terminal errors

| Check                   | Result                                                                   |
| ----------------------- | ------------------------------------------------------------------------ |
| Backoff attempts        | ✅ retries transient errors with bounded attempts                        |
| Non-retryable errors    | ✅ aborts/policy/permanent errors return immediately                     |
| Page failure limit      | ✅ first bad navigation `1/2 page failures`, second `page-failure-limit` |
| Success clears failures | ✅ successful navigation resets the page counter                         |
| Terminal tool error     | ✅ run failed, worker closed, failed `system` step recorded              |
| Candidate retries       | ✅ per-candidate fetch/save attempts bounded at 2                        |
| Worker/runtime errors   | ✅ terminal with lastError/terminalReason (Pi provider retries remain)   |

Command: `pnpm --filter desktop check:agent-policy`.

## P6.10 persistence and restart recovery

| Check                     | Result                                                                       |
| ------------------------- | ---------------------------------------------------------------------------- |
| Schema v3 events          | ✅ per-run monotonic seq, type, step id, message, JSON data, cascade         |
| Manager event persistence | ✅ run/step events written before listeners                                  |
| Event data redaction      | ✅ URLs/credentials redacted before storage                                  |
| Migration                 | ✅ v1→v3 upgrades on open; user_version 3                                    |
| Restart recovery          | ✅ running → interrupted, started steps interrupted, `run-interrupted` event |
| No auto-resume            | ✅ interrupted runs require explicit resume                                  |
| Pi session retention      | ✅ session file path remains on the run for resume                           |
| Electron ABI              | ✅ store creates/reads a run and step                                        |

## P6.11 transition, policy, and mapping tests

| Check                 | Result                                                                              |
| --------------------- | ----------------------------------------------------------------------------------- |
| Transition matrix     | ✅ every status pair matches `AGENT_RUN_TRANSITIONS`; terminal immutable            |
| Tool allowlist        | ✅ registered tools equal the allowlist; click/type/submit/eval/bash/write rejected |
| Pi kind/title mapping | ✅ tool name/manifest/args → step kind, title, URL, candidate                       |
| Pi result mapping     | ✅ status/decision/confidence/reason, image bytes excluded                          |
| Oversized details     | ✅ truncated at 4000 characters                                                     |
| Result normalization  | ✅ invalid image/content entries dropped; fallback text                             |
| Full suite            | ✅ 784 passed / 1 skipped                                                           |

## P7.1 agent panel

| Check          | Result                                                           |
| -------------- | ---------------------------------------------------------------- |
| Panel present  | ✅ goal/target inputs and controls render in the trusted sidebar |
| Start          | ✅ panel shows 运行中, goal/target, step counter, active time    |
| Pause/resume   | ✅ status transitions to 已暂停 and back to 运行中               |
| Takeover       | ✅ status becomes 等待接管                                       |
| Stop           | ✅ status becomes 已停止                                         |
| Completion     | ✅ status 已完成, counters 步骤 2 / 保存 1, Start re-enabled     |
| Screenshot     | ✅ renderer screenshot written to a temp path                    |
| Renderer check | ✅ mock `window.desktop`; `ok: true`                             |

Command: `pnpm --filter desktop check:agent-panel`.

## P7.2 live event stream

| Check              | Result                                                                      |
| ------------------ | --------------------------------------------------------------------------- |
| Event IPC          | ✅ `agentGetEvents(runId, limit)` returns persisted events                  |
| Incremental sync   | ✅ per-run seq dedupe, 100-row cap, auto-scroll                             |
| Event rows         | ✅ native `<details>` with type label and summary                           |
| Decision expansion | ✅ decision `save`, reason `matches goal`, confidence `0.9`, candidate      |
| Run details        | ✅ status/terminal reason/counts/error/limit and redacted JSON              |
| XSS safety         | ✅ DOM nodes use `textContent`                                              |
| Renderer check     | ✅ start → step-updated → completed; expanded decision verified; screenshot |

## P7.3 agent view attach/detach

| Check             | Result                                                               |
| ----------------- | -------------------------------------------------------------------- |
| Attach            | ✅ 查看 Agent switches the content view and label becomes 收起 Agent |
| Detach            | ✅ label returns to 查看 Agent and the page view is active           |
| Background run    | ✅ completion status remains unchanged across attach/detach          |
| Auto-switch label | ✅ takeover simulation switches the label to 收起 Agent              |

## P7.4 control refinement

| Check           | Result                                                         |
| --------------- | -------------------------------------------------------------- |
| Pending start   | ✅ button shows 启动中… while awaiting the start IPC           |
| Pending pause   | ✅ button shows 暂停中… while awaiting the pause IPC           |
| Running hint    | ✅ explains pause/takeover/stop                                |
| Paused hint     | ✅ explains resume/stop                                        |
| Takeover hint   | ✅ instructs login/verification in the agent view, then Resume |
| Stopped hint    | ✅ run stopped; new run allowed                                |
| Completed hint  | ✅ run complete; Start re-enabled                              |
| Friendly errors | ✅ conflict/no-active/invalid-transition/unavailable mappings  |

## P7.5 run history and detail

| Check          | Result                                                            |
| -------------- | ----------------------------------------------------------------- |
| History IPC    | ✅ `agentListRuns`/`agentGetRunDetail` return persisted data      |
| History list   | ✅ two runs with status, goal, time, and counters                 |
| Detail view    | ✅ goal/target, status/terminal reasons, counts, limits, session  |
| Steps          | ✅ `#1 [capture] Saved cat image` with decision/reason/confidence |
| Events         | ✅ three persisted events rendered with expandable details        |
| Navigation     | ✅ Back returns to the history list                               |
| Renderer check | ✅ completed-run detail verified; screenshot captured             |

## P7.6 provider status and degraded banner

| Check            | Result                                                                   |
| ---------------- | ------------------------------------------------------------------------ |
| Provider status  | ✅ active provider, model/base URL, Ollama availability, degraded/reason |
| Normal banner    | ✅ `Ollama · mock-model` with no warning styling                         |
| Degraded banner  | ✅ `AI 降级：Ollama 模型不可用。当前使用规则抓取。` warning style        |
| Startup statuses | ✅ Ollama/cloud/rule + consent/key/preflight reasons                     |
| Runtime fallback | ✅ FallbackAgentDriver updates status to rule/degraded                   |
| Screenshot       | ✅ provider banner screenshot captured                                   |

## P7.7 dock progress

| Check               | Result                                                       |
| ------------------- | ------------------------------------------------------------ |
| Running             | ✅ badge `●` before first save, saved count (`3`) afterwards |
| Paused              | ✅ badge `Ⅱ`                                                 |
| Waiting             | ✅ badge `!` and one informational bounce                    |
| Resume/stop         | ✅ bounce cancelled; badge returns to run state / clears     |
| Terminal/idle       | ✅ badge cleared                                             |
| Dispose             | ✅ badge cleared and pending bounce cancelled                |
| Real Electron check | ✅ `check:dock` verifies `app.dock` badges/bounce            |
| Unit tests          | ✅ 4 tests for presentation and transitions                  |

## P8.1 multi-tab model and view lifecycle

| Check          | Result                                                                     |
| -------------- | -------------------------------------------------------------------------- |
| Tab model      | ✅ order/active state, pinned agent tab, last page pinned                  |
| Close active   | ✅ nearest remaining tab becomes active                                    |
| View lifecycle | ✅ create/attach/detach one active WebContentsView; inactive titles update |
| Close          | ✅ view removed, WebContents destroyed, next tab attached                  |
| IPC            | ✅ `tabsGetState`/`tabCreate`/`tabClose`/`tabActivate` + `tabs` event      |
| Compatibility  | ✅ `viewSwitch` page/agent and agent pinned view still work                |
| Unit tests     | ✅ 5 model tests                                                           |
| Electron check | ✅ `check:tabs` passes                                                     |

## Not yet verified

- A real third-party cloud account (no external credentials were used; the external
  code path was validated against a local OpenAI-compatible server)
- Packaging Pi inside the app (asar/asarUnpack, license notices)
- Prompt-injection attempts trying to reach disabled built-ins
- Long sessions and Pi compaction behavior
- Pi's RPC sidecar alternative (not needed for the SDK path)

## Go / No-Go

**Go** for the Pi harness direction, with guardrails:

- Pi runs in an app-owned `utilityProcess`.
- Only `noTools: 'builtin'` + `customTools`; never enable bash/read/write/edit.
- The browser/media/library tool implementations enforce read-only behavior and
  domain policy; Pi itself has no permission system.
- Ollama is the default provider; other Pi providers are opt-in and require
  explicit consent and Keychain-stored keys.
- Keep a thin `PiAgentHost` wrapper so the UI/business layer does not depend on
  Pi types directly, and so a fallback to the custom AgentRuntime remains possible.

## Implementation notes

- System prompt: build a `DefaultResourceLoader` with `cwd`, `agentDir`, the
  `noExtensions` / `noSkills` / `noPromptTemplates` / `noThemes` / `noContextFiles`
  flags, and `systemPrompt`; then `await loader.reload()` and pass `resourceLoader`
  to `createAgentSession`.
  An app-owned `SYSTEM.md` / `APPEND_SYSTEM.md` under `agentDir` works too, but the
  explicit option keeps the prompt in code and avoids user-editable prompt files.
- Tool results use `content: (TextContent | ImageContent)[]`; images are
  `{ type:'image', data: base64, mimeType: 'image/png' }`. Pi forwards them to the
  provider unchanged. Models configured with `input: ['text','image']` accept them.
- The custom prompt does not need to enumerate tools: Pi sends tool schemas
  separately. Keep the prompt focused on the role and the read-only guardrails.
- Cloud keys: store them in the macOS Keychain under
  `com.capturebrowser.pi.spike.cloud` / `cloudprobe`; `security -i` writes through
  stdin so the secret does not appear in argv. Put `apiKey: "$PI_CLOUD_API_KEY"`
  in `models.json` and set `PI_CLOUD_API_KEY` in the worker environment only.
- Consent is checked before the Keychain read. The worker refuses with exit 5
  unless `PI_SPIKE_CLOUD_CONSENT=1`; it records the grant (provider, destination,
  scope, time) in `cloud-consent.json`. Production should store consent per
  provider and show the destination and data scope in the UI.
- Mock-generated test keys are deleted on exit. Pre-existing external keys are
  never deleted by the probe.

## Next P6 revision

P6.1–P6.11 will be rewritten as "Pi harness + browser/media tools":

- Pi session = conversation + agent loop
- Custom tool set: `browser.*`, `media.*`, `library.*`, `ask_user`, `run.finish`
- Our code still owns capture, gating, takeover, progress persistence, and safety
