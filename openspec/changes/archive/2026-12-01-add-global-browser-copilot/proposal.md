## Why

The current desktop app puts the AI in a dedicated, non-closable Agent tab and exposes only a goal form plus an event stream. That separates the AI from the browser the user is actually working in and makes the assistant feel like a side tool rather than a copilot. Users expect a global, conversational assistant on the right that can act on the browser in front of them.

## What Changes

- **BREAKING**: Remove the fixed Agent tab and the `agent` content view. The browser has page tabs only; AI operates the active page tab or a tab it explicitly targets.
- Add a global right-side copilot chat: conversation history, composer, assistant replies, tool-activity cards, and run controls (pause/resume/stop/takeover). One global conversation thread initially, with chat turns linked to agent runs.
- AI browser tools move from the agent view to the active tab: `navigate`, `scroll`, `wait`, `observe`, back/forward/reload, and media candidate/save/library tools use the active tab unless a tab ID is supplied.
- Add navigation-scope tab tools: list tabs, open a page tab, activate a tab, and close an AI-owned tab. Closing a user-owned tab requires explicit confirmation; user tabs cannot be closed silently.
- Keep shared `persist:web` login. Manual and AI interaction happen in the same tab; sign-in/verification and user input pause the run for takeover, then resume in the same tab.
- **Out of scope for this change**: `click`, `type`, form submission, arbitrary JavaScript, and other state-changing page actions. The tool surface remains navigation/observation/media only.
- **BREAKING**: Remove the “view agent” / `viewSwitch('agent')` product concept and UI; existing runs, steps, and events remain readable in chat/history.
- Persist chat threads and turns in SQLite, with tool steps/events rendered as part of each turn. Browser session restore no longer stores an “agent active” flag.

## Capabilities

### New Capabilities

- `desktop-browser-copilot`: Global right-side chat, message/turn lifecycle, assistant replies, tool-activity cards, active-tab context, tab ownership, and navigation-scope browser/tab tools.

### Modified Capabilities

- `desktop-capture-agent`: Agent runs operate the active/selected page tab instead of a dedicated agent view; chat messages initiate or steer turns; progress is shown in the copilot chat.
- `desktop-browser-shell`: Content composition drops the agent view; page tabs gain AI ownership/control indicators and protected close rules; `viewSwitch('agent')` is removed.
- `desktop-login-session`: Shared login applies to the same active tab used by user and AI; takeover pauses AI in place instead of switching to an agent view.

## Impact

- **Main process**: remove `agentView`/agent tab runtime; bind browser/media/sign-in tools and capture to the active tab; add chat/turn manager, tab ownership, active-tab targeting, and chat IPC.
- **Pi/agent runtime**: keep the Pi session and tool bridge; add chat-turn prompts, queued/steering messages, and linkage between turns, runs, steps, and events.
- **Renderer**: replace the goal form/event-first Agent panel with a global chat panel and composer; remove Agent tab and view controls; add tool cards and takeover state.
- **Persistence**: add chat thread/message tables (SQLite migration), retain run/step/event history; update browser session schema.
- **Tests/checks**: rewrite desktop agent/tab checks for active-tab tools and chat; update mock renderer, packaged smoke expectations, and docs.
- **No changes** to `vfs`, `ai`, the extension, or the backend transport beyond the existing desktop IPC surface.
