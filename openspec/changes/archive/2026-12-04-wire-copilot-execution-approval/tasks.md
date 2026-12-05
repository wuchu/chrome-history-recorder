## 1. Execution plumbing

- [x] 1.1 Add a `resolveRunConfig` option to `PiAgentHost` and apply it at `start`/`resume` for `systemPrompt`, `modelId`, and agent-dir suffix; default to the capture prompt/model when absent.
- [x] 1.2 Add `buildCopilotPrompt` in `packages/desktop/src/agent/pi/prompt.ts`: conversation-first, may use browser/media tools, no capture-save imperative, tools still navigation-only.
- [x] 1.3 Add an async `toolApproval` option to `PiAgentHost`; invoke it after `toolGuard` and before the handler, resolve `deny` on abort, send a structured denial result to the agent, and patch the step failed with a denial reason.
- [x] 1.4 Tag chat runs with `metadata.origin = 'copilot'` in `CopilotManager.startTurn`; keep `turnId`/`chatThreadId`.
- [x] 1.5 Replace `CopilotManager`'s capture-specific fallback summary with a neutral completion message while keeping failed/stopped/limit mappings.

## 2. Main-process wiring

- [x] 2.1 Construct `CopilotManager` after the agent host/driver is set: pass `chatStore`, `agentRunManager`, a `prepareRun` returning the current `agentProfile` and active page URL, `onUpdate` → `broadcastCopilot`, and an error logger.
- [x] 2.2 Rewrite the `copilotSend` handler to call `copilotManager.sendMessage(content, { interrupt })`; keep validation and error mapping.
- [x] 2.3 Rewrite the `copilotControl` handler to route pause/resume/stop/takeover through `CopilotManager`; remove the `execution-disabled` response.
- [x] 2.4 Update `copilotState()`: `available` from the resolved agent host, `queuedCount` from queued turns in the active thread, `pendingApproval` from the approval broker scoped to the snapshot thread.
- [x] 2.5 Delete `PiChatService`/`createChatService`/`pendingChatModel`; make `copilotSetModel` persist the preference and pass the chat model through run metadata.
- [x] 2.6 Pass the live `chatPermissionMode` and chat model into the broker/run resolver so mode changes and model changes apply to subsequent calls/runs.

## 3. Approval broker and IPC

- [x] 3.1 Add `copilot-approval-broker.ts`: `gate`, `resolve`, `pendingForThread`, `dropAll`, read-only/ask/full policy, and `report_step` exemption in ask mode.
- [x] 3.2 Add `IPC.copilotResolveApproval` with `{ id, decision: 'allow' | 'deny' }`, trusted-sender validation, and a typed result; register the handler in `main.ts`.
- [x] 3.3 Expose `copilotResolveApproval` in `preload.ts` and `packages/ui/src/bridge/types.ts` + `api.ts`.
- [x] 3.4 Resolve every pending approval as denied on stop, takeover, run disposal, and app exit; ensure abort signals release gate promises.

## 4. Chat renderer

- [x] 4.1 Update `ApprovalCard` to accept `onResolve(id, decision)`, call the bridge, and disable both actions while a resolution is in flight; keep markup, colors, test ids, and closed-by-default arguments.
- [x] 4.2 Pass the resolver from `CopilotApp`/`ChatPanel` when rendering `pendingApproval`.
- [x] 4.3 Confirm timeline cards render live statuses and persisted result text from `step.payload`; adjust the view model only if a field is missing.
- [x] 4.4 Update any renderer check or fixture that assumed a null `pendingApproval` or `queuedCount: 0`.

## 5. Lifecycle and recovery

- [x] 5.1 Call `copilotManager.recoverInterrupted()` once at startup before the first broadcast so stale turns become interrupted.
- [x] 5.2 Verify queued turns start in order after the active run ends, interrupt-and-send marks queued turns stopped, and switching threads neither stops nor moves a run.
- [x] 5.3 Verify assistant text is appended once on completion and never duplicated when deltas also arrived.

## 6. Tests and verification

- [x] 6.1 Unit-test the approval broker: auto/ask/full decisions, `report_step` exemption, thread scoping, deny/allow, drop-all.
- [x] 6.2 Unit-test the host gate: allow proceeds, deny returns a tool error, abort resolves deny, no gate for capture runs.
- [x] 6.3 Unit-test `CopilotManager` mapping: run events → turn statuses, neutral completion text, queue drain.
- [x] 6.4 Add IPC validation tests for `copilotResolveApproval` (untrusted, invalid id, invalid decision).
- [x] 6.5 Update UI tests for pending, allow, deny, resolving, and cleared approval states.
- [ ] 6.6 Run `pnpm lint`, `pnpm test`, and `pnpm build`; manually exercise chat tool calls in `pnpm dev` (development profile) with each permission mode and an approval denial.
