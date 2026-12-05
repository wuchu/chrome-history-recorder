## Context

The chat shell added in `add-chat-sidecar-shell` renders messages, a tool timeline, an approval card, and a permission-mode control, but its send path is `PiChatService`: a tools-disabled conversation worker whose system prompt explicitly refuses tools. The orchestration stack that can actually run tools already exists and is used by the capture agent:

```
IPC copilotSend ──▶ PiChatService (tools: [])        ← current chat path
AgentRunManager ──▶ PiAgentHost (tools + toolGuard)  ← capture agent only
CopilotManager (queue, turn↔run mapping)             ← constructed but unused
```

`run-store.getChatSnapshot` already converts an `AgentRun`'s steps into `ChatToolCard[]` whenever a chat turn has a `runId`; `PendingApproval` is hardcoded `null`; `copilotControl` returns `execution-disabled` for everything except stop; `queuedCount` is hardcoded `0`; and `chatPermissionMode` is persisted but never read. This change connects the producer to the shell.

Constraints: development/test profiles only (per repo data-safety rules); navigation-only tool surface must not expand; one blocking run at a time; the capture agent's behavior must not regress.

## Goals / Non-Goals

**Goals:**

- Chat messages execute real browser/tab/media tools through `CopilotManager` → `AgentRunManager` → `PiAgentHost`.
- Chat turns bind to runs so step data becomes the tool timeline; assistant text and run outcomes become the reply.
- Implement permission modes (`auto` / `ask` / `full`) as real gating, with an allow/deny approval broker surfaced through `CopilotState.pendingApproval`.
- Make pause, resume, stop, takeover, queueing, interrupt-and-send, and restart recovery real for chat runs.
- Keep the approved UI shell unchanged except for wiring the approval card actions and live status display.

**Non-Goals:**

- Expanding the tool surface or allowing clicks/typing/form submission (navigation-only safety stays).
- Persisting pending approvals across restarts or resuming an interrupted run automatically.
- Streaming token-by-token assistant text into the message list (thinking + live timeline is enough for this change).
- Multi-run concurrency; the single blocking run invariant remains.
- Changing the capture agent's prompt, approval behavior, or run semantics.

## Decisions

### D1: `CopilotManager` becomes the chat send path; `PiChatService` is removed

`copilotSend` calls `copilotManager.sendMessage(content, { interrupt })`. `CopilotManager` already owns turn creation, queueing, and run-event → turn-status mapping, so the chat inherits the same lifecycle as the capture agent. `PiChatService` and `createChatService` are deleted: two engines with different tool policies would drift, and when no Pi provider is configured chat is unavailable either way. `CopilotState.available` becomes "agent host resolved" rather than "chat service constructed".

Alternative rejected: adding tools to `PiChatService` — duplicates queue/approval/turn mapping and creates a second run path.

### D2: Per-run execution profile in `PiAgentHost` instead of a second host

`AgentRunManager` has a single driver, so chat and capture cannot use two hosts. `PiAgentHost` gains an optional resolver used at `start`/`resume`:

```
resolveRunConfig?: (run) => { systemPrompt?: string; modelId?: string; agentDirSuffix?: string }
```

Runs carrying `metadata.origin === 'copilot'` get a new conversation-first system prompt (`buildCopilotPrompt`), the chat model preference as `modelId`, and a separate agent dir (`agent/copilot`) so session files never mix with capture runs. Capture runs keep `CAPTURE_AGENT_SYSTEM_PROMPT` and the provider model exactly as today.

### D3: Approval is an async gate inside the tool invocation; run status stays `running`

`PiAgentHost` gains `toolApproval?: (req) => Promise<'allow' | 'deny'>`, invoked after `toolGuard` and before the handler. Because `pause()`/`takeover()` close the worker connection (dropping in-flight tool calls) and `resume()` re-prompts the session, reusing `waiting_for_user` + `resume` would restart the turn and duplicate work. Keeping the run `running` and waiting inline is correct for a single blocking run.

- Stop/takeover/dispose abort the pending tool's `AbortController`; the gate resolves `deny` and the broker clears.
- The pending step stays `started`; on deny the step is patched `failed` with reason `用户拒绝执行`.
- Denial is returned to the agent as a structured tool error (`ok:false`), so it can adapt and continue rather than failing the turn.
- Trade-off: approval wait time counts toward `maxDurationMs`. Accepted for now — waiting for a human is still "active"; runs remain bounded.

### D4: In-memory approval broker, answered through a new IPC channel

Main creates a `CopilotApprovalBroker`:

```
gate({runId, toolName, args, signal}) → Promise<'allow'|'deny'>
resolve(id, decision) → boolean
pendingForThread(threadId) → ChatApprovalState | null
dropAll(reason)
```

Approval records live in memory only. `CopilotState.pendingApproval` is **thread-scoped**: it is populated only when the pending approval's chat thread equals the snapshot's thread, so switching threads hides and later restores the card. New IPC `copilotResolveApproval { id, decision }` (validated, trusted-sender only) resolves the promise and broadcasts state. On app exit or run stop, every pending approval resolves `deny`; nothing is persisted, so a restart can never replay a stale approval.

### D5: Permission mode is read per tool call, not snapshotted per turn

The broker consults `appPreferences.chatPermissionMode` at gate time, so a mid-run change applies to the next tool call. Mapping:

| Mode | Behavior |
| --- | --- |
| `auto` | Allow tools in `READ_ONLY_AGENT_TOOL_NAMES` without asking; deny anything outside it (currently nothing) |
| `ask` | Ask before every tool call except `report_step` (progress reporting is not an action) |
| `full` | Allow every registered tool without asking |

All modes still run `toolGuard` (domain policy, navigation-only enforcement) before the mode check. `full` suppresses prompts only; it does not add tools or bypass policy.

### D6: Thread-scoped queue count; controls stay global

The queue remains single and global in `CopilotManager`. `CopilotState.queuedCount` is computed as the number of turns with status `queued` in the active thread, matching the existing thread-scoped snapshot requirement. Pause/resume/stop/takeover target the single active run regardless of which thread is displayed. Switching threads never moves or stops a run.

### D7: Assistant reply comes from accumulated run text

`PiAgentHost.onText` deltas are forwarded to the existing `copilotDelta` channel and accumulated through `CopilotManager.handleAssistantText`. On `run-completed`, `CopilotManager` appends the accumulated text as the assistant message; `CopilotManager`'s capture-specific fallback summary (`已完成：保存 N…`) is replaced with a neutral copilot summary (`已完成。`) used only when the agent produced no text. Failure/stop/limit events keep mapping to `failed` / `stopped` / `completed` exactly as today.

### D8: Turn↔run binding reuses existing persistence

`CopilotManager.startTurn` already passes `metadata: { turnId, chatThreadId }`; `AgentRunManager` persists it and `run-store` resolves steps by `turn.runId`. No schema change is needed. `origin: 'copilot'` is added to that metadata for D2 and for broker scoping (capture runs never prompt). Tool results already persist in `step.payload.text`; the timeline's existing result reader shows them.

### D9: Restart recovery is explicit

After constructing `CopilotManager` at startup, call `recoverInterrupted()` once before the first broadcast. It marks non-terminal turns without a blocking run as `interrupted` and clears the in-memory queue. Pending approvals are empty by construction (D4).

### D10: Approval card becomes operative; no layout changes

`ApprovalCard` receives `onResolve(id, decision)`, calls the new bridge method, disables both buttons while resolving, and lets the next state broadcast remove or replace the card. All markup, test ids, colors, and the closed-by-default arguments disclosure stay as shipped.

## Risks / Trade-offs

- [Approval wait counts toward the duration limit] → Runs are bounded; if this proves disruptive, a later change can suspend the limit timer while an approval is pending.
- [Denied tool errors may make the agent retry] → The error text states the user denied it; repeated denials are visible in the timeline and the user can stop the run.
- [Deleting `PiChatService` changes availability when Pi fails at startup] → Availability was already gated on a resolved provider; `available` now reflects the agent host so the composer correctly disables instead of sending to a dead chat worker.
- [Copilot and capture share one provider/model config] → Chat model preference is applied per run (D2); changing the chat model no longer restarts a worker between turns.
- [In-place approval wait holds the worker connection] → The gate is abortable and stop/takeover releases it; there is still only one blocking run.

## Migration Plan

No data migration. Existing threads/turns remain valid; turns that previously ended as `answered` stay readable. On first launch after upgrade, stale non-terminal turns recover as `interrupted`. Rollback is restoring the previous build; no schema or preference changes need reversing (`origin` metadata is additive).

## Open Questions

- Should `ask` mode offer "allow for this run" to reduce repeated prompts? Deferred; single-call decisions keep the model simple.
- Should approval wait pause the duration timer? Deferred to a follow-up if real usage shows false timeouts.
- Should assistant deltas render progressively? Deferred; the thinking indicator plus live tool timeline covers progress for now.
