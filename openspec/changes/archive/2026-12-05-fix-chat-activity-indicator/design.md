## Context

The chat renderer already receives everything needed to describe a live turn. `CopilotState` extends the chat snapshot with `turns` (each carrying the bound `run` and tool cards), `activeTurnId` (the turn whose run is currently blocking), and `queuedCount`. Assistant deltas arrive via `onCopilotDelta` / `onCopilotThinkingDelta`.

The renderer nevertheless gates its only activity bubble on a local `sending` flag that is true only while `copilotSend` is in flight. That IPC resolves as soon as the run is started or queued, so from the first moment of an actual run there is no visible indicator; deltas keep accumulating into state that nothing renders. Restart recovery marks stale running turns `interrupted`, and a helper fallback that keys off run status (rather than chat turn status) would render a permanent "thinking" bubble for those.

Constraints:

- No renderer-to-main contract change is needed; the state is sufficient.
- The chat surface spec requires a thinking/streaming state, a stop control while a turn runs, and stable test hooks.
- `desktop-chat-surface` also owns the composer requirements; both changes stay in that capability.
- UI tests run in jsdom from the repo root (`pnpm exec vitest run packages/ui/...`); no new test infrastructure.

## Goals / Non-Goals

**Goals:**

- A single, persistent activity bubble that reflects the live turn's chat status (`queued`, `running`, `paused`, `waiting_for_user`) from send until the turn reaches a terminal state.
- Streaming text and reasoning remain visible for the whole run.
- Clear queued feedback, including the queued count.
- Stop control remains available while any live turn exists; sending while live still queues.
- No stale activity after restart or thread switch.

**Non-Goals:**

- Per-turn message grouping or anchored activity bubbles under each user message.
- Cancelling individual queued turns (no API exists).
- A terminal "interrupted" notice line for turns without an assistant reply.
- Resume UI for paused turns.
- Animated loading treatments beyond the existing muted text styling unless trivial.

## Decisions

### Activity is derived from turn status, not run status

Add a pure helper in `view-model.ts`:

```ts
type TurnActivity =
  | { kind: 'live'; turn: ChatTurnView }
  | { kind: 'queued'; turn: ChatTurnView; count: number }
  | null;

function activityOf(state: CopilotState | null): TurnActivity;
```

Resolution order:

1. The turn matching `state.activeTurnId`, when its status is in `{running, paused, waiting_for_user}` → `live`.
2. Otherwise the newest turn whose status is in that same set → `live` (covers paused runs, which are not blocking and therefore have no `activeTurnId`).
3. Otherwise the newest turn with status `queued` → `queued`, with `count` = number of queued turns (prefer `state.queuedCount`, fall back to counting turns).
4. Otherwise `null`.

Whitelisting live statuses (rather than excluding terminal ones) guarantees `interrupted`, `completed`, `failed`, `stopped`, and `answered` turns never produce a bubble — including restart-recovered turns that would otherwise look active.

Alternatives considered:

- Extend `activeTurnOf`: rejected — its fallback is defined over `run.status` (treats `interrupted` as active) and is covered by existing tests with other semantics; changing it would leak this fix into unrelated callers.
- Trust `state.queuedCount` alone for queued mode: rejected — it has no turn identity, so the bubble could not show the queued turn's tools or switch to running when it starts.

### One activity bubble with an explicit precedence

`CopilotApp` renders exactly one activity element, chosen by precedence: `live` → `queued` → local `sending` (a short-lived "正在发送…" while the IPC round-trip has not yet produced a snapshot). The `sending`-gated `StreamingMessage` and the new bubble are unified so the two can never coexist.

Why not render one bubble per non-terminal turn: the message list is a flat chronological stream; adding anchors per turn would restructure message rendering for a state (multiple queued turns) that is already represented by the count. The single tail bubble matches conventional chat UIs.

### Presentation reuses existing components

The live bubble reuses `StreamingMessage`'s structure: reasoning `details`, assistant text or "正在思考…", tool timeline, plus a muted status line from `turnStatusLine(turn, queuedCount)` (currently tested but unused). State-specific labels: `queued` → "已排队，等待当前任务完成…" (append "· 排队 N" when N > 1), `paused` → "已暂停", `waiting_for_user` → "等待你接管页面…".

Test hook: keep `data-testid="chat-streaming"` on the bubble and add `data-activity` for the resolved mode, so renderer checks can assert state without depending on copy.

### Composer busy state is derived, not local

`Composer` gains a `busy` prop set to `sending || activity.kind === 'live'`. `busy` controls the stop/send slot; queued-only conversations keep the send icon because a queued turn cannot be stopped through the current API. The textarea and send affordance stay enabled while busy so new messages continue to queue.

### Auto-scroll follows bubble changes

The stick-to-bottom effect adds the activity mode/status and queued count to its dependency list so the bubble appearing, relabeling (queued → running), or receiving deltas keeps the view pinned when the user is at the bottom.

### Streaming buffers stay scoped to the rendered turn

`streamingText` / `reasoningText` are reset on send, on new thread, and on thread switch (existing behavior). They are rendered only inside the live bubble, so orphaned deltas cannot appear under a terminal conversation. No buffer replay for runs started in another thread is attempted.

## Risks / Trade-offs

- [Bubble answers an earlier turn while a newer message sits below it] → It is a tail activity indicator, not a per-message reply; the queued count and status line make the relationship legible. Per-turn anchoring is explicitly out of scope.
- [Stale `interrupted` run shows "thinking" forever] → Live modes are whitelisted by chat turn status; `interrupted` is never in the set. Covered by a unit test.
- [Paused turn missed because `activeTurnId` only reflects blocking runs] → Fallback scan over chat turn status catches `paused` / `waiting_for_user`; covered by a unit test.
- [Deltas from a run in another thread leak into the active view] → Buffers reset on switch; rendering requires a live turn in the active thread.
- [Two indicators flash during send] → Single precedence chain (`live` > `queued` > `sending`) renders one element.
- [Renamed/additional test hooks break renderer checks] → Keep the existing `chat-streaming` id; `data-activity` is additive.

## Migration Plan

UI-only change: no schema, persistence, or IPC changes. Rollback is reverting the renderer edits; persisted turns and runs are unaffected.

## Open Questions

- Should queued turns be cancellable individually? No API today; if added, the queued bubble gains a stop affordance.
- Should terminal turns without an assistant reply (`interrupted`, `stopped`) render a one-line terminal notice? Deferred; this change intentionally renders nothing for terminal turns.
- Should paused runs get a resume control in the activity bubble? Deferred; stop is required here, resume semantics are unverified in the UI.
