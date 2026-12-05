## Why

The chat shell currently sends messages to a tools-disabled conversation service (`PiChatService` with `tools: []`), while the execution stack that already runs browser/media tools (`CopilotManager` → `AgentRunManager` → `PiAgentHost`) is never instantiated. As a result the tool timeline and approval card render only as empty shells, `pendingApproval` is hardcoded to `null`, permission mode is persisted but ignored, and every run control except stop returns `execution-disabled`. This change wires the producer so chat turns actually execute tools, surface real progress, and honor the approved permission mode.

## What Changes

- Route `copilotSend` through `CopilotManager.sendMessage` instead of the tools-disabled chat service, binding each chat turn to an `AgentRun` (`turn.runId`) so run steps become the turn's tool timeline.
- Stream assistant output from the running agent into the turn (`onText`), append the completion summary from run counts, and map failure/stop/limit events onto turn statuses.
- Enforce permission modes against tool calls: `auto` runs read-only tools without prompting, `ask` requests approval before each tool call, `full` skips prompts. Domain policy and navigation-only tool guarding still apply in every mode.
- Implement the approval request/resume backend: an async approval gate inside the run's tool path, allow/deny IPC channels, approval state included in `CopilotState.pendingApproval`, denied calls fed back to the agent as structured tool errors without killing the run, and pending approvals cleared on stop, takeover, or app exit.
- Wire `pause` / `resume` / `stop` / `takeover` controls to the real run, expose a live `queuedCount`, run queued turns in order after the active run, and support interrupt-and-send.
- Keep the tools-disabled conversation service only as the no-provider fallback, or remove it when the agent host is available.
- Recover honestly on restart: turns whose runs cannot be resumed become `interrupted`, queued messages are dropped, and stale approvals never replay.

## Capabilities

### New Capabilities

- `desktop-copilot-execution`: chat turn → agent run binding, assistant streaming, tool activity projection from run steps, permission-mode enforcement, approval request/allow/deny lifecycle, queueing, run controls, and restart recovery for chat-initiated runs.

### Modified Capabilities

- `desktop-browser-copilot`: chat turns now actually execute the existing browser/media tool surface; the approval requirement gains a producer and resume semantics; the lifecycle requirement gains live queue count and control behavior; a new requirement defines permission-mode enforcement while preserving navigation-only safety.
- `desktop-chat-surface`: the approval card's allow/deny actions become operative (pending state, resolution, dismissal) and the timeline renders live run statuses and results.

## Impact

- `packages/desktop/src/main.ts`: instantiate `CopilotManager`, wire send/control/approval IPC, feed agent text and run events, replace the chat-service-only send path.
- `packages/desktop/src/copilot/*`: `CopilotManager` becomes the send path; `chat-service` demoted to fallback.
- `packages/desktop/src/agent/*`: async approval gate in `PiAgentHost`/`AgentRunDriver` tool interception, approval broker alongside `AgentRunManager`, run metadata marks chat-originated runs.
- `packages/desktop/src/ipc/contract.ts` + `preload.ts` + `packages/ui/src/bridge/*`: approval resolve channel, live `pendingApproval`/`queuedCount` payloads.
- `packages/ui/src/chat/*`: `ApprovalCard` actions call the bridge; view model reflects pending/denied states and live tool statuses.
- Tests: copilot orchestration, approval gate decisions, permission-mode behavior, IPC validation, and UI approval interactions.
