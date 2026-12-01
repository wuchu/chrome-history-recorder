## Why

The Copilot chat is currently hand-built with plain DOM: message bubbles, tool `<details>`, status controls, composer, and legacy-run cards are maintained separately from the React/Ant Design UI used by the Options console. Adopting `@ant-design/x` gives a maintained chat surface (bubbles, sender, thought chain, welcome/prompts) with consistent interaction and accessibility, while keeping the existing Copilot backend and the rest of the browser shell unchanged.

## What Changes

- Add a **React island** inside the trusted chrome renderer for the Copilot panel only. Toolbar, tab strip, app tabs, bottom Capture panel, permission/confirm overlays, and other plain-DOM shell pieces stay as they are.
- Introduce a Vite renderer build for the chat island and add `react`, `react-dom`, `antd`, and `@ant-design/x` to the desktop package. The island is bundled locally into the packaged app (no CDN).
- Replace the plain-DOM Copilot UI with `@ant-design/x` components:
  - `Bubble.List` for user/assistant messages
  - `Sender` for the composer/send/loading state
  - `ThoughtChain`/custom bubble content for compact tool activity
  - `Welcome`/`Prompts` for the empty state
  - Ant Design controls for run status, pause/resume/takeover/stop, queued messages, and legacy runs
- Move Copilot state subscription (`onCopilot`), send/control IPC, legacy-run loading, and error display into the React island. The old plain-JS Copilot chat/listeners are removed to avoid duplicate state.
- Keep `@ant-design/x` dark theme aligned with the current palette through `ConfigProvider`/`XProvider`.
- Allow Ant Design CSS-in-JS in the trusted chrome by adding `style-src 'unsafe-inline'` (or a nonce strategy); `script-src 'self'` remains.
- Add stable `data-testid`/role hooks and update renderer checks/screenshots for the new component DOM.
- **Non-goals**: rewrite the whole shell in React, change chat backend/IPC/tools, add new chat capabilities, or change app tabs/layout.

## Capabilities

### New Capabilities

- `desktop-copilot-react-island`: A locally bundled React island that renders the Copilot chat with Ant Design X, owns Copilot UI state/event subscriptions, uses the existing IPC, fits the dark chrome theme, works offline, and exposes stable test hooks.

### Modified Capabilities

- `desktop-browser-copilot`: Chat presentation changes to a component-based conversation with message bubbles, a sender composer, compact thought/tool activity, and an empty-state/welcome experience. Conversation/turn/queue/run semantics remain unchanged.

## Impact

- **Desktop package**: add React/Vite/Ant Design X dependencies and renderer build scripts; declare `renderer/dist/copilot` build output.
- **Renderer**: replace the `#copilot` plain DOM/logic with a React root; remove old Copilot functions/listeners from `app.js`; keep shell events (tabs/panels/app menu/overlays) intact.
- **CSP**: allow inline styles for antd CSS-in-JS in the trusted chrome; scripts remain self-only.
- **Testing**: update `check-agent-panel` selectors and screenshots; add React island build/load checks; keep chat IPC behavior tests unchanged.
- **Docs/packaging**: update desktop README/build commands, ensure Vite output is included in electron-builder `files`, and verify the packaged chat loads.
- **No changes** to `vfs`, `ai`, `app`, the backend transport, agent runtime, or chat database schema.
