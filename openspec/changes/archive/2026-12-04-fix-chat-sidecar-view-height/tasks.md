## 1. View sizing in the chat host

- [x] 1.1 Add a private `syncViewToWindow()` helper in `packages/desktop/src/chat-host/chat-window.ts` that reads `chatWindow.getContentSize()` and assigns the chat view bounds `{ x: 0, y: 0, width, height }`.
- [x] 1.2 Register a `resize` listener on the sidecar `BaseWindow` in `ensureWindow()` that calls the helper; skip while `docked`, when the window has no view, or when either is destroyed.
- [x] 1.3 Confirm the docked presentation still sizes only through `updateDockRect`/`dock`/`undock` (listener guarded), so `chatRect` stays authoritative while docked.

## 2. Verification

- [x] 2.1 Rebuild desktop and open the chat in the running dev app; via renderer CDP confirm `innerHeight` equals the chat window's content height and `.chat-composer`'s bottom equals the viewport bottom at a main-window height above 600px.
- [x] 2.2 Toggle close (animated) and reopen, then resize the main window taller and shorter; the composer stays flush and the renderer does not reload.
- [x] 2.3 Switch to the docked presentation (fullscreen or reduced right-side space) and back; the chat view fills the floating window again and draft/scroll state survives.
- [x] 2.4 Update the floating-chat item in `packages/desktop/MANUAL-CHECKLIST.md` to include the composer-flush check.
- [x] 2.5 Run `pnpm --filter desktop lint` and `pnpm test` from the repo root; both pass.
