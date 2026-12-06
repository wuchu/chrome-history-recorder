## Why

After a chat message is sent, the renderer drops its activity indicator as soon as the `copilotSend` IPC call resolves (a few milliseconds), while the turn keeps running or sits queued. The conversation then shows only the user bubble until the assistant reply lands, and streaming text/reasoning is never displayed — so a slow run looks like a crash, and a restart-recovered `interrupted` run can leave users with silent, unanswered messages.

## What Changes

- Derive a single "turn activity" view from the copilot state's turns (`queued`, `running`, `paused`, `waiting_for_user`) instead of the local `sending` flag, and render it persistently for the whole turn.
- Show state-specific activity in the message list: queued ("已排队…" with queued count), running (streaming text/reasoning, otherwise "正在思考…", with tool timeline), paused ("已暂停"), waiting for takeover ("等待你接管页面…").
- Keep streaming and reasoning deltas visible for the entire run, not only during the send IPC round-trip.
- Render no activity bubble for terminal turns, including restart-recovered `interrupted` turns, and no duplicate bubble while sending.
- Keep the composer's stop control available for any live turn (running, paused, waiting) while still allowing new messages to queue.
- Cover the state derivation and the activity bubble with UI tests; verify in the running dev app.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-chat-surface`: a new requirement defines persistent turn activity feedback (queued, running, paused, waiting), and the composer stop state applies to any live turn, not only the in-flight send.

## Impact

- `packages/ui/src/chat/CopilotApp.tsx` — render activity from turn state, drop the `sending` gate.
- `packages/ui/src/chat/view-model.ts` — activity-turn derivation and label/status helpers.
- `packages/ui/src/chat/Composer.tsx` — stop control driven by a `busy`/live-turn prop.
- `packages/ui/src/chat/styles.css` — activity bubble/queued styling if needed (reuse existing `.chat-thinking` where possible).
- `packages/ui/test/` — view-model and component tests.
- No desktop main-process, IPC contract, or persistence changes: `CopilotState` already carries `turns`, `activeTurnId`, and `queuedCount`.
