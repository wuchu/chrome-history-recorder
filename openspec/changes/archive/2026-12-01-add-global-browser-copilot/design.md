## Context

The archived `add-capture-browser` change delivered a stable multi-tab shell, capture host, Pi agent, policy/takeover, history, media protocol, and packaging. The agent currently owns a dedicated, non-closable Agent tab: browser/media/sign-in tools and the capture host all point at `agentView`, while the right sidebar is a goal form plus an event stream. That deliberately isolated AI work, but it conflicts with the intended product: a global chat copilot that operates the browser the user is using.

The existing tab model (`BrowserTabModel`, per-tab `WebContentsView`, `tabsGetState`/`tabCreate`/`tabActivate`/`tabClose`) and `AgentRunManager`/Pi host are reusable. This design changes the ownership model and adds a chat layer rather than rewriting capture or Pi.

## Goals / Non-Goals

**Goals:**

- A right-side global chat panel available on every tab, with persisted messages, assistant replies, tool cards, and run controls.
- AI operates the active page tab by default; it can list/open/activate/close AI-owned tabs and target a tab by ID.
- Shared login and takeover happen in the same visible page tab.
- Navigation-scope capability only: navigate, history, scroll, wait, observe, media candidates/save, library search, tab control.
- Keep one blocking run, Pi session, policy, history, and capture behavior intact.

**Non-Goals:**

- `click`, `type`, form submission, arbitrary JavaScript, or site state changes.
- Multiple concurrent blocking runs or autonomous background browsing.
- Per-task chat threads, multi-user chat, or a separate chat window.
- Replacing Pi or the existing run store.

## Decisions

### D1: Remove the dedicated Agent view/tab

The agent tab runtime, `agentView` alias, `viewSwitch('agent')`, “查看 Agent”, and `agentActive` session flag are removed. AI tools resolve a target tab (active by default, or an explicit `tabId`) and operate its `WebContentsView`. Capture, sign-in monitoring, screenshots, and media save use the same target.

Rationale: the user expectation is that AI is the browser operator, not a guest in a hidden tab. Keeping both surfaces would duplicate context, login views, and takeover logic.

Alternative considered: keep the agent tab as a private sandbox and let chat control the active tab too. Rejected for this change because two AI contexts confuse the model and the user; isolated runs can be represented by AI-owned tabs instead.

### D2: One global conversation with turns and tool cards

A single persisted `chat_threads` row backs the sidebar. `chat_messages` stores user/assistant text; `chat_turns` links a user message to an optional run, status, and timestamps. Tool steps/events already persisted in `agent_runs`/`agent_steps`/`agent_events` are rendered as cards under the turn. The renderer shows compact activity cards (expandable to the existing redacted details) and an assistant final reply.

Rationale: a global thread matches “copilot”; per-run threads would make the sidebar feel like a task list. The existing event model already has the detail needed for cards.

Alternative: each run is a chat thread. Rejected for v1; can be added later without changing the tools.

### D3: User message → turn → optional run; one blocking run

Submitting text creates a user message/turn. The assistant may answer conversationally without tools, or start a Pi run. While a run is active, new messages are queued until the active run reaches a terminal state; the composer exposes “中断并发送” to stop the active run and start the new direction immediately. True mid-tool steering is a later enhancement; the queued contract lets the UI promise delivery without pretending to interrupt in-flight tools. Pause/resume/stop/takeover remain `AgentRunManager` operations. The assistant final text is generated from the run outcome (goal reached, stopped, failure) and appended to the turn.

Rationale: Pi sessions already support prompt/resume, and the manager already enforces one blocking run. This adds a durable chat contract without changing run limits.

### D4: Tool target resolution and tab tools

Every browser/media tool accepts an optional `tabId`. If absent, it resolves the active page tab at call time. New tool names:

- `tabs_list` → IDs, title, URL, owner, active, loading, error, closable
- `tabs_open` → creates and activates an AI-owned page tab
- `tabs_activate` → activates a tab and returns its snapshot
- `tabs_close` → AI-owned only; user-owned requires confirmation
- `browser_back`, `browser_forward`, `browser_reload` alongside existing navigate/scroll/wait/observe

The tool host rejects missing/closed tab IDs and returns structured errors so the model can re-list and retry. Navigation/observation never implicitly close or replace user tabs.

### D5: Ownership, user interaction, and takeover

`TabRuntime` gains `owner: 'user' | 'agent'`. New tabs created by `tabs_open` are agent-owned; user tabs are user-owned. Agent-owned tabs can be closed by AI; user-owned tabs require a trusted overlay confirmation (same mechanism as permissions) and default to deny. The tab strip shows an AI-control marker. The copilot panel shows “AI 控制中”.

Takeover is explicit or input-driven. Keyboard input is detected with `before-input-event`; pointer input is detected by a tiny DOM listener injected on `dom-ready` that emits a prefixed `console-message`, which the main process maps to a pause request. A page can spoof that signal, which only pauses the AI (safe). The user can also click 接管. Login/verification detection pauses in the active tab and puts a takeover prompt in chat.

### D6: Shared and isolated sessions

Default runs use the active page tab's shared `persist:web` partition. Isolated runs create/use an agent-owned page tab with an isolated partition; switching profiles closes the previous isolated AI tab and clears its site data. No Chrome profile/cookie import is introduced. The browser identity hardening remains per partition.

### D7: Persistence and migration

SQLite schema v4 adds:

- `chat_threads(id, title, created_at, updated_at)`
- `chat_messages(id, thread_id, role, content, turn_id, created_at)`
- `chat_turns(id, thread_id, user_message_id, run_id, status, created_at, ended_at)`

A single `main` thread is created lazily. Existing runs remain readable and appear in the chat history as legacy cards (backfilled on demand), so no destructive migration is needed. Browser session JSON bumps to a new version and drops `agentActive`; older files are ignored safely.

### D8: Right-side chat-first UI

The sidebar keeps its 360–400 px width but changes priority:

```
┌ Copilot ───────────────────────┐
│ conversation                   │
│  user message                  │
│  tool card (expandable)        │
│  assistant reply               │
│ ─────────────────────────────  │
│ status / pause / resume / stop │
│ [composer………………] [发送]        │
├ Tabs: 聊天 | 捕获 | 下载 | 设置 ┤
└────────────────────────────────┘
```

The tab strip loses the Agent tab. “查看/收起 Agent” and the page/agent session switch are removed. Existing capture/downloads/session sections become secondary tabs so chat is always primary. Tool cards use the existing redacted event payloads; assistant text is inserted with `textContent`.

### D9: Removal and compatibility

- `viewSwitch('agent')` is removed (or accepted as an error) and the renderer no longer calls it.
- Existing `agent_runs`/steps/events/history remain; the chat can open them as legacy turn cards.
- `SessionInfo.view` is page-only; the session UI no longer offers a page/agent view toggle.
- The `AgentPanelState` becomes `CopilotState` plus chat snapshot; agent controls keep typed IPC.
- A temporary env flag `CAPTURE_COPILOT_LEGACY=1` MAY keep the old agent-tab wiring for one release; it is not part of the product UI.

## Risks / Trade-offs

- **AI acts in a tab the user is reading** → ownership indicator, pause on input, explicit takeover, and AI activates tabs before visible interaction.
- **Chat context grows without bound** → Pi session compaction, message pagination in UI, and a history window; only recent turns are sent as prompt context.
- **Queued steering becomes confusing** → show queued messages with a “转向” action; default is queue, not interrupt.
- **User tab close confirmation disrupts automation** → AI opens its own tabs for capture; refusing close is always safe.
- **Removing the Agent tab breaks existing checks/docs** → update `check-agent-panel`, `check-pi-host` browser/media/sign-in wiring, session restore fixtures, and README/architecture in the same change.
- **Chat tables grow** → bounded retention/pagination and a purge action; keep run/event retention unchanged.
- **Pointer takeover detection via console messages can be spoofed** → only ever pauses the AI; no privilege is granted.

## Migration Plan

1. Add schema v4 chat tables additively; keep run tables unchanged.
2. Introduce `owner` on tabs and the optional `tabId` tool resolution.
3. Move capture/sign-in/tools from `agentView` to the active/AI tab; remove the agent tab creation and session flag.
4. Add chat manager/IPC and renderer chat-first sidebar; remove view controls.
5. Update mock renderer checks and Pi host checks for active-tab tools.
6. Ship; rollback by restoring the previous release artifact. The legacy flag can restore the old view for one release if needed.

## Open Questions

- Resolved for v1: queue by default, with an explicit “中断并发送” action. True mid-tool steering is deferred.
- Resolved for v1: AI-owned tabs use an icon only; legacy runs load on demand; the composer shows the active-tab context chip.
- Should AI-owned tabs be visually grouped/pinned in the tab strip, or marked only with an icon?
- Should legacy runs be fully backfilled into chat on upgrade, or shown through a “历史运行” tool card on demand?
- Do we need a per-tab chat context indicator (e.g. “上下文：Tab B”) in the composer?
