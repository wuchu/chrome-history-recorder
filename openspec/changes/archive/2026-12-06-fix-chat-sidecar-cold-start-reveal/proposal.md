## Why

On cold start the floating Copilot sidecar appears before the main window: the chat renderer is much lighter than the full chrome UI, and the initial `evaluateChatPresentation` call runs before `win.show()`, so a lone 400px chat panel sits where the main window is about to appear, then jumps to the right when the main window pops in. The worst case is a fresh profile (no `app-preferences.json`, so `chatOpen` defaults to true) on a cold disk, where the main window can take up to 1.5s to reveal while the orphan sidecar is already visible.

## What Changes

- Gate the floating sidecar's visibility on the main window being visible. A hidden main window must never leave a visible chat window behind.
- On cold start, reveal the main window first, then open the sidecar with the existing ~380ms slide-out animation instead of an instant closed-to-open snap.
- Keep the docked presentation unchanged: the docked chat view is a child of the main window and appears together with it, so it keeps being laid out while the main window is still hidden.
- Add a bounded reveal settle for the chat renderer and pin the final open frame, so the cold-start slide never starts on an unpainted canvas and a skipped AppKit animation cannot leave the chat hidden.
- Preserve the existing main-window reveal rules (`show: false` until the chrome view's first frame, 1.5s timeout) — no regression of the content-view flash fix.

## Capabilities

### New Capabilities

<!-- None. -->

### Modified Capabilities

- `desktop-chat-sidecar`: the floating sidecar's initial reveal is ordered after the main window becomes visible (and uses the animated open path), and the sidecar renderer is not shown before its first paint.

## Impact

- `packages/desktop/src/chat-host/chat-window.ts` — floating `apply` waits for main-window visibility, settles before the slide, and pins the final frame.
- `packages/desktop/src/main.ts` — `createWindow` uses the animated open path for the initial reveal; covers the `activate`-rebuild path.
- `openspec/specs/desktop-chat-sidecar/spec.md` — new delta requirement for cold-start reveal ordering.
- No API, dependency, or data changes.
