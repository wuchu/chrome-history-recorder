## Context

The Copilot chat is the only substantial hand-rolled UI left in the trusted chrome renderer. It uses plain DOM and `app.js` for bubbles, tool `<details>`, status controls, composer, legacy runs, and the error line. Options already uses React 18 + Ant Design 6; `@ant-design/x@2.10.0` peers `antd ^6.1.1` and React 18, so the dependency versions are compatible.

The blocker is build/runtime shape: the desktop renderer is static files with `tsc` only, while Ant Design X is React + CSS-in-JS. This design adopts a contained React island rather than rewriting the shell.

## Goals / Non-Goals

**Goals:**

- Render the Copilot panel with `@ant-design/x` components inside the existing right panel.
- Keep toolbar, tabs, app tabs, bottom Capture, overlays, and shell events in the current renderer.
- Bundle React/antd/X locally for offline packaged use.
- Move all Copilot UI state and IPC subscriptions into the island; remove plain-DOM Copilot ownership.
- Preserve chat semantics: messages/turns, tool activity, queue/interrupt, pause/resume/takeover/stop, legacy runs, provider context.
- Keep tests/screenshots and packaged smoke working.

**Non-Goals:**

- Rewriting the entire chrome shell in React.
- Changing `CopilotManager`, `ChatStore`, IPC contracts, agent tools, or chat persistence.
- Adding new chat features (attachments, model picker, multi-thread chat).
- Remote/CDN assets or weakening script CSP.

## Decisions

### D1: React island, not full shell rewrite

`#copilot` keeps its outer section but its content becomes `<div id="copilot-root">`. A React root mounts the Copilot UI there. Plain shell code continues to own tab strip, address bar, app menu, panel toggles, capture panel, permission/confirm overlays, downloads/settings app tabs, etc.

Alternatives: rewrite the whole chrome renderer (too much unrelated risk), or keep hand-rolled chat (duplicates the React/AntD investment). The island gives reusable components without destabilizing the shell.

### D2: Vite renderer build

Add a small Vite entry under `renderer/chat/` (`main.tsx`) and build it into `renderer/dist/copilot.js` + `copilot.css` with stable names. Desktop build becomes:

```
tsc (main/preload/worker)
vite build renderer/chat
```

`index.html` keeps loading `app.js` for the shell and adds a module script for `dist/copilot.js`. The bundle is local; no CDN. Electron-builder already includes `renderer/**/*`.

A `dev:renderer` watch script and `check:renderer` build step are added so checks never use a stale bundle.

### D3: React owns Copilot UI state

The island owns:

- initial `copilotGetState`
- `onCopilot` subscription
- `copilotSend`, `copilotControl` (send/interrupt/pause/resume/takeover/stop)
- legacy run loading (`agentListRuns`, `agentGetRunDetail`)
- provider/context/queue display
- chat-local error state

`app.js` removes the plain Copilot refs/functions/listeners. It keeps only shell concerns; no `onCopilot` subscription remains there to avoid duplicate state.

### D4: Component mapping

| Existing behavior | React/Ant Design X |
| --- | --- |
| user/assistant messages | `Bubble.List` with role-specific bubbles |
| tool steps/decisions | `ThoughtChain` or custom bubble content; one compact item per step, detail in expansion |
| composer | `Sender` (`loading`, disabled while sending, submit on Enter) |
| interrupt/queue | sender footer switch/button + queued status |
| run status and controls | Ant Design `Button`/`Tag`/`Space` status strip |
| empty conversation | `Welcome` + `Prompts` or a compact guidance block |
| legacy runs | `Modal`/`Drawer` + `Collapse`/`List` |
| errors | Ant Design `Alert` or local error strip |

The existing `CopilotState` is converted into a view model; no backend shape changes.

### D5: Theme and CSS isolation

Wrap the island in `ConfigProvider` (`theme.darkAlgorithm` + current accent/background tokens) and `XProvider`. Do not import Ant Design's global reset; style the chat container under `#copilot-root` and add scoped overrides where the shell's bare `button`/`p` rules would otherwise affect AntD. The goal is one dark palette, not a second visual system.

### D6: CSP and trusted boundary

Ant Design CSS-in-JS injects `<style>` and inline style attributes. The trusted chrome CSP adds `style-src 'self' 'unsafe-inline'`; `script-src` remains `'self'`, `connect-src` remains local backend/WebSocket. The island has no Node access and uses only the preload bridge. No remote assets.

A nonce-based `StyleProvider` is a later hardening option if inline style CSP becomes undesirable; v1 accepts inline styles in the trusted local renderer.

### D7: Test hooks and fallback

The React island exposes stable `data-testid` attributes (`copilot-root`, `copilot-messages`, `copilot-sender`, `copilot-status`, `copilot-tool`, etc.) and semantic roles. `check-agent-panel` uses those rather than AntD internal class names. A static fallback inside `#copilot-root` shows an error if the module fails to load; the rest of the shell remains usable.

### D8: Build/packaging order

The desktop `build` script runs tsc and Vite. `pnpm build` therefore produces the chat bundle. electron-builder's `renderer/**/*` files include `renderer/dist`. Packaged smoke verifies the chat mounts, sends/controls through IPC, and no remote requests are made.

## Risks / Trade-offs

- **Bundle size/startup** → local app; measure bundle, keep the island scoped, avoid duplicate antd versions; React/antd/X are production deps.
- **CSS collisions** → scope shell button/text styles or add `#copilot-root` overrides; compare screenshot before/after.
- **CSP blocks CSS-in-JS** → allow inline styles for trusted chrome; verify packaged rendering with the production CSP.
- **Two UI stacks** → chat-only island boundary; remove old Copilot listeners to avoid duplicate state.
- **Ant Design X API churn** → pin `@ant-design/x`/antd versions and isolate mappings behind a small view-model adapter.
- **Test selector churn** → data-testid/roles; update checks and screenshots in the same change.
- **Missing/stale bundle** → build Vite as part of desktop build and checks; static fallback if load fails.
- **asar path** → Vite outputs relative assets into `renderer/dist`; index uses relative script paths.

## Migration Plan

1. Add Vite/React/antd/X dependencies and build scripts.
2. Create the React island with read-only rendering from `CopilotState`.
3. Move send/control/legacy subscriptions; remove plain-DOM Copilot code.
4. Theme/CSP/test-hook alignment; update checks.
5. Build, screenshot, package, smoke; roll back by restoring the previous renderer bundle if needed.

## Open Questions

Resolved defaults:

- React island only; shell remains plain DOM.
- `style-src 'unsafe-inline'` in trusted chrome rather than nonce plumbing for v1.
- Bubble/Sender/ThoughtChain/Welcome mapping; legacy runs in a local modal/drawer.
- No new chat features or backend/IPC changes.
