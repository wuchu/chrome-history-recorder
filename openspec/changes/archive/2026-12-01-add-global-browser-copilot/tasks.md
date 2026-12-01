## 1. Chat Persistence

- [x] 1.1 Add SQLite schema v4 with `chat_threads`, `chat_messages`, and `chat_turns`; migrate v3 without touching run/step/event tables.
- [x] 1.2 Implement a `ChatStore` for the single `main` thread: append user/assistant messages, create/end turns, link run IDs, paginate messages, and update titles.
- [x] 1.3 Add chat store tests for ordered messages, turn status, pagination, run linkage, restart persistence, and malformed/missing rows.
- [x] 1.4 Add an on-demand legacy-run view model so existing runs/steps/events can appear as historical cards without destructive backfill.

## 2. Tab Ownership and Targeting

- [x] 2.1 Add `owner: 'user' | 'agent'` to tab runtime/snapshots; mark tabs created by `tabs_open` as agent-owned and expose ownership in the tab strip.
- [x] 2.2 Add tool-facing tab list/open/activate/close helpers with structured errors for missing/closed tabs.
- [x] 2.3 Add a target-tab resolver: explicit `tabId` when supplied, otherwise the active page tab; resolve at tool-call time and reject a tab that closed mid-run.
- [x] 2.4 Implement close protection and a trusted confirmation path for user-owned tabs; deny by default and return a tool error when denied.
- [x] 2.5 Add `browser_back`, `browser_forward`, and `browser_reload` tools using the same target resolver.
- [x] 2.6 Route navigation, scroll, wait, observe, screenshots, media candidate/save, and library tools through the resolved target tab instead of `agentView`.
- [x] 2.7 Ensure capture start/stop, sign-in monitoring, and profile handling use the target/active page tab.

## 3. Remove the Agent View

- [x] 3.1 Stop creating the agent tab/`agentView`; remove `viewSwitch('agent')`, `agentActive` session state, and the “查看/收起 Agent” UI path.
- [x] 3.2 Remove the agent tab from tab snapshots and session restore; keep page tabs only with a V2 session schema.
- [x] 3.3 Make isolated runs create/use an agent-owned page tab with the isolated partition, and clear that tab/partition when the run/profile ends.
- [x] 3.4 Update agent start target resolution and fallback to the active/selected page tab.
- [x] 3.5 Remove page/agent session view controls and update `SessionInfo` to a page-only shape.
- [x] 3.6 Keep legacy run history readable after the view removal; no auto-resume.

## 4. Global Copilot Chat Manager

- [x] 4.1 Implement a `CopilotManager` that accepts user messages, creates persisted turns, and decides whether a turn is conversational or starts a Pi run.
- [x] 4.2 Link Pi runs to chat turns; append a final assistant message for completed, failed, stopped, and interrupted outcomes.
- [x] 4.3 Queue messages while a run is active and deliver them as steering after the current tool; add an explicit interrupt/redirect action.
- [x] 4.4 Mirror pause/resume/stop/takeover state into the chat turn and expose a single active-run state to the renderer.
- [x] 4.5 Translate run/step/event updates into chat tool-activity cards (navigate, scroll, wait, observe, tab, save, library) while keeping existing redacted details.
- [x] 4.6 On restart, restore chat history and mark any running turn interrupted; require explicit resume.

## 5. IPC and Preload

- [x] 5.1 Add typed IPC for chat snapshot/messages, send message, interrupt/redirect, chat controls, and tab ownership/confirmation events.
- [x] 5.2 Expose preload methods for chat state, send, controls, and live chat/tool events without exposing Node or arbitrary IPC.
- [x] 5.3 Validate all chat/tab inputs in the main process, enforce trusted renderers, and bound message/query sizes.
- [x] 5.4 Broadcast chat and ownership updates so multiple trusted windows (shell/media library) stay consistent.

## 6. Chat-First Renderer

- [x] 6.1 Restructure the right sidebar into Chat (primary) plus secondary 捕获/下载/设置 tabs; remove goal form/event-first layout.
- [x] 6.2 Build the conversation list, user/assistant messages, expandable tool cards, loading/streaming state, and composer with send/stop.
- [x] 6.3 Show run status, pause/resume/takeover/stop, queued messages, and an interrupt/redirect action in the chat panel.
- [x] 6.4 Show tab ownership and AI-control indicators in the tab strip; remove the Agent tab and view controls.
- [x] 6.5 Add the trusted user-tab close confirmation overlay and wire confirm/deny to the tab owner flow.
- [x] 6.6 Show takeover prompts for sign-in/verification and for detected user input; resume in the same tab.
- [x] 6.7 Render legacy runs/history as readable chat cards and keep decision/reason/confidence details expandable.

## 7. Safety and Politeness

- [x] 7.1 Restrict the tool allowlist to navigation/observation/tab/media tools; explicitly reject click, type, form submit, eval, and unregistered tools.
- [x] 7.2 Apply domain policy and pacing to the resolved target tab and each tab tool operation.
- [x] 7.3 Pause on user keyboard input (`before-input-event`) and on the injected pointer-input signal; never treat the signal as a privileged command.
- [x] 7.4 Ensure the AI activates a tab before any visible interaction and never silently closes/overwrites user tabs.

## 8. Compatibility and Migration

- [x] 8.1 Bump browser session storage, drop `agentActive`, and restore user page tabs while excluding stale agent-owned tabs.
- [x] 8.2 Keep existing run/step/event data and APIs; remove only agent-view-specific fields and update contract types coherently.
- [x] 8.3 Update `ARCHITECTURE.md`, `README.md`, `packages/desktop/README.md`, and the manual checklist to the copilot model.
- [x] 8.4 Document the rollback path (`CAPTURE_COPILOT_LEGACY` if implemented) and the migration of existing users/history.

## 9. Verification

- [x] 9.1 Unit-test `CopilotManager` turn creation, conversational replies, run linkage, queued steering, interrupt, and restart recovery.
- [x] 9.2 Unit-test tab owner/close-confirmation rules and target-tab resolution.
- [x] 9.3 Unit-test chat rendering inputs and ownership snapshots (no HTML injection; textContent only).
- [x] 9.4 Update the mock renderer check to send chat messages, render tool cards, switch tabs, and exercise pause/takeover.
- [x] 9.5 Update Pi host browser/media/sign-in/fallback checks for active-tab tool targeting.
  - Browser/media/sign-in/fallback checks pass; browser tools gained a unit test
    proving an explicit `tabId` is passed to the target resolver, while no-ID
    calls use the active tab.
- [x] 9.6 Run full `pnpm build`, lint, format, tests, renderer/tab/dock checks, and OpenSpec validation.
  - `pnpm build`, lint (0 errors), format check, 1374 tests, tabs/dock/copilot
    renderer checks, and `openspec validate --strict` pass.
- [x] 9.7 Build and smoke-launch the unsigned packaged app with chat + backend, and update release notes/manual checklist results.
  - arm64 dmg+zip rebuilt; packaged app launched with backend ready and no
    `MODULE_NOT_FOUND`. Copilot UI screenshot is produced by the renderer check;
    signing/notarization remain credential-gated.
