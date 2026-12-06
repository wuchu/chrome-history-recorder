## 1. Activity Derivation

- [x] 1.1 Add a `TurnActivity` union and `activityOf(state)` helper to `packages/ui/src/chat/view-model.ts`: resolve `activeTurnId` when its turn status is `running`, `paused`, or `waiting_for_user`; otherwise take the newest turn in those statuses; otherwise the newest `queued` turn with its queued count; otherwise `null`.
- [x] 1.2 Add an activity label helper covering `queued` ("已排队，等待当前任务完成…", with queued-count suffix), `paused` ("已暂停"), `waiting_for_user` ("等待你接管页面…"), and `running` ("正在思考…" when no streaming text).

## 2. Rendering

- [x] 2.1 Replace the `sending`-gated streaming bubble in `packages/ui/src/chat/CopilotApp.tsx` with one activity bubble driven by `activityOf(state)` and an explicit precedence of live > queued > sending; keep `data-testid="chat-streaming"` and add `data-activity`.
- [x] 2.2 Render streaming text and reasoning inside the live bubble for the whole turn, and show the tool timeline plus `turnStatusLine(turn, queuedCount)` status line while non-terminal.
- [x] 2.3 Extend the stick-to-bottom effect dependencies so a bubble appearing, relabeling (queued → running), or receiving deltas keeps the view pinned when the user is at the bottom.
- [x] 2.4 Add a `busy` prop to `packages/ui/src/chat/Composer.tsx` set from `sending || activity.kind === 'live'`; show stop for live turns (running/paused/waiting), keep send for queued-only conversations, and keep submitting allowed while busy.

## 3. Styling

- [x] 3.1 Reuse `.chat-thinking` and existing message classes for the activity bubble; add a muted status-line style and a queued-state treatment only if the reused classes do not already cover them.

## 4. Tests and Verification

- [x] 4.1 Extend `packages/ui/test/copilot-view-model.test.ts` with `activityOf` cases: active running turn, paused fallback without `activeTurnId`, waiting-for-user, queued turn with count, live turn with queued messages, interrupted/completed-only state returning `null`, and empty state.
- [x] 4.2 Add jsdom component tests for the activity bubble (queued copy, running "正在思考…", streaming text persists after the send call resolves, paused/waiting labels) and for the composer (stop visible while busy, send while queued-only).
- [x] 4.3 Run from the repo root: filtered UI vitest, `pnpm --filter ui build` (tsc), `pnpm lint`, and `pnpm format:check`; fix all failures.
- [x] 4.4 Verify in the running dev app: send while idle shows thinking until the reply; send while a turn is live shows the queued bubble and then switches to running; streaming text stays visible; stop control is present while live; a restart-recovered interrupted turn shows no activity bubble. Use app-window-only captures and delete them afterward.
