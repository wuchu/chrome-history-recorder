## 1. Chat host reveal gating

- [x] 1.1 Add a `whenMainVisible` helper in `packages/desktop/src/chat-host/chat-window.ts` that resolves immediately when `main.isVisible()`, otherwise polls visibility (16ms) until visible/destroyed, also resolving on `closed`.
- [x] 1.2 In the floating branch of `ChatWindowHost.apply`, after `await this.loadPromise` and before showing, await main visibility and re-check `destroyed`, `presentation === 'floating'`, and `chatWindow` before continuing.
- [x] 1.3 Show the sidecar at the covered closed frame, wait a bounded ~50ms settle, then start the slide; pin the final open frame with `setFrame` when the animation timer expires so a skipped AppKit animator cannot leave the chat parked behind the main window.
- [x] 1.4 Confirm the closed frame is fully covered by the main window before the settle, so the shown-but-covered window exposes no chat pixels.

## 2. Startup sequencing

- [x] 2.1 Change the initial `evaluateChatPresentation` call in `createWindow` ([main.ts](../../../packages/desktop/src/main.ts)) from `{ animate: false, focus: false }` to `{ animate: true, focus: false }`, keeping it before `win.show()` so docked layout is primed while hidden.
- [x] 2.2 Verify the `activate` rebuild path reuses the same sequence with no additional changes (it re-enters `createWindow`).
- [x] 2.3 Leave the main-window reveal logic (`show: false` until first paint, 1.5s timeout) untouched.

## 3. Verification

- [x] 3.1 Cold start with the chat open (floating): main window visible first, no chat window visible before it; chat reaches the open position after reveal. Verified via main-process inspector polling: main visible at t, chat shown covered ~13ms later, open frame ~0.4s after that; zero poll samples with a visible chat and hidden main.
- [x] 3.2 Cold start with the persisted chat-closed state: only the main window appears; no chat window is created or visible.
- [x] 3.3 Slow main-window first paint (cold dev stack, ~1.4s to first frame): the sidecar stays hidden for the entire wait.
- [x] 3.4 Docked presentation (insufficient right space): no floating chat window; the docked view appears with the main window and is laid out while it is still hidden.
- [ ] 3.5 Dock-activate window recreation: not exercised at runtime (macOS quits on `window-all-closed` before this path is reachable in practice); the path re-enters `createWindow`, which carries the same sequencing.
- [x] 3.6 Manual chat toggle open/close, window move/resize, and floating↔docked transitions: verified by the user in an active app session (2026-12-06); the automated background run could not exercise the AppKit animation.
- [x] 3.7 Run `pnpm lint`, `pnpm test`, and a type-check build for the desktop package.
