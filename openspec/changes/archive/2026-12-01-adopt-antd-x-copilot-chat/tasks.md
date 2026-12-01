## 1. Build and Dependencies

- [x] 1.1 Add `react`, `react-dom`, `antd`, and `@ant-design/x` to the desktop package with pinned compatible versions; add Vite/React plugin dev dependencies.
- [x] 1.2 Add a renderer Vite config and `renderer/chat/main.tsx` entry that builds stable `renderer/dist/copilot.js`/`.css` assets.
- [x] 1.3 Wire the desktop `build`/dev/check scripts to run the renderer build before checks and packaging.
- [x] 1.4 Add the module bundle plus a static fallback/error container to the trusted `index.html`.
- [x] 1.5 Confirm electron-builder includes `renderer/dist` and that the packaged app loads local assets only.

## 2. React Island Foundation

- [x] 2.1 Replace the plain Copilot DOM with `#copilot-root` and a React mount entry.
- [x] 2.2 Define a typed renderer-side desktop API/view-model adapter using the existing contract types.
- [x] 2.3 Implement initial state load, `onCopilot` subscription, cleanup, and local error state in the island.
- [x] 2.4 Implement send, interrupt, pause, resume, takeover, and stop control flows through existing IPC.
- [x] 2.5 Implement legacy-run loading/detail display through the existing run APIs.

## 3. Ant Design X UI

- [x] 3.1 Render user/assistant messages with `Bubble.List` and tested data-testid hooks.
- [x] 3.2 Render compact tool activity with `ThoughtChain`/custom content, including status, decision, reason, confidence, URL, and expandable payload details.
- [x] 3.3 Implement `Sender` with submit-on-Enter, loading/disabled state, interrupt toggle, and cleared draft after send.
- [x] 3.4 Implement the run status strip with queued count and pause/resume/takeover/stop controls.
- [x] 3.5 Implement empty-state `Welcome`/`Prompts` guidance and provider/context display.
- [x] 3.6 Implement legacy-run history in a modal/drawer/list without dominating the conversation.
- [x] 3.7 Keep failed/empty states visible and actionable.

## 4. Theme, CSP, and Isolation

- [x] 4.1 Wrap the island in `ConfigProvider` dark theme and `XProvider`; align accent/background tokens with the chrome.
- [x] 4.2 Add scoped CSS overrides so shell button/paragraph styles don't conflict with Ant Design components.
- [x] 4.3 Update the trusted chrome CSP to allow Ant Design inline styles while keeping scripts self-only.
- [x] 4.4 Verify the island remains context-isolated and cannot access Node or remote assets.

## 5. Remove Plain-DOM Copilot

- [x] 5.1 Remove Copilot refs/functions/listeners from `app.js` (state, render, send, controls, legacy, error, tool cards).
- [x] 5.2 Keep shell behavior (tabs, panels, app menu, capture, overlays) independent of the React island.
- [x] 5.3 Remove obsolete Copilot-only CSS/DOM that the island replaces.

## 6. Verification

- [x] 6.1 Add a static/build check that the Copilot bundle exists and the fallback appears if it does not.
- [x] 6.2 Update the renderer check to use data-testid/roles for messages, tool activity, sender, status, legacy runs, app tabs, and panels.
- [x] 6.3 Add unit tests for the view-model mapping (messages, tool status, queue, context) where practical.
- [x] 6.4 Run desktop/full build, lint, format, tests, renderer/app-tab/tab/dock checks, and OpenSpec validation.
- [x] 6.5 Package and smoke-launch the unsigned app; verify chat renders offline, sends/controls work, and no remote requests/blank panel occur.
- [x] 6.6 Update desktop README/manual checklist/build docs for the React island and renderer build.
