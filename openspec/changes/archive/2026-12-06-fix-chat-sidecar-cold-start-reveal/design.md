## Context

Cold start currently races two reveals. `createWindow` calls `evaluateChatPresentation({ animate: false, focus: false })` at [main.ts:4587](../../../packages/desktop/src/main.ts) before the main window is shown, and that call fire-and-forgets `chatSidecar.apply(...)`. The floating branch of `apply` only awaits the chat document load ([chat-window.ts:219](../../../packages/desktop/src/chat-host/chat-window.ts)), then calls `showInactive()` and snaps to the open frame. The main window is shown later, after the chrome view's first paint or the 1.5s reveal timeout ([main.ts:4589-4593](../../../packages/desktop/src/main.ts)).

Because the chat document is much lighter than the full chrome UI, the sidecar usually wins the race and appears as a lone 400px panel where the main window is about to pop in. A fresh profile makes this worse: `app-preferences.json` is absent, so `chatOpen` defaults to true.

Constraints: the main window must keep `show: false` until its first committed frame (content-view flash fix); the docked presentation is a child view of the main window and must not gain a separate reveal; the sidecar's z-order, animation duration, and geometry are unchanged.

## Goals / Non-Goals

**Goals:**

- The floating sidecar is never visible while the main window is hidden.
- Cold start reveals the main window first, then opens the sidecar with the existing ~380ms slide from the covered closed position.
- The chat renderer is not exposed before its first committed frame, with a bounded fallback.
- The docked presentation keeps its current behavior (laid out with the hidden main window, revealed together).
- All entry points into chat presentation (startup, `activate` rebuild, presentation re-evaluation) inherit the ordering.

**Non-Goals:**

- Changing the default `chatOpen` preference or first-run onboarding.
- Changing sidecar width, overlap, geometry math, animation duration, or z-order strategy.
- Changing the main window reveal mechanism or its timeout.
- Reworking docked/fullscreen transitions.

## Decisions

### Gate visibility inside `ChatWindowHost`, not at the call site

`ChatWindowHost.apply` will make its floating reveal wait for the main window: while `main.isVisible()` is false it polls visibility every 16ms (resolving early on `closed`/destruction), then re-checks `destroyed` / `presentation === 'floating'` / `chatWindow` before proceeding. This mirrors the existing post-`loadPromise` re-checks.

Rationale: `apply` is reachable from startup, window resize/move, panel toggles, and the `activate` rebuild path. A call-site-only ordering fix in `createWindow` would silently regress the moment another caller shows the chat early. Alternatives considered: the `show` event (rejected: observed `BaseWindow.show()` does not emit it in Electron 43), and deferring the whole presentation evaluation in `main.ts` (rejected: also defers docked layout, causing a visible content reflow after reveal).

### Initial presentation stays in its current position, but opens animated

`createWindow` keeps calling `evaluateChatPresentation` before `win.show()` so the docked layout and presentation state are primed while the window is hidden, but passes `{ animate: true, focus: false }`. The floating branch's new visibility wait defers the actual reveal; once the main window's `show` event fires, the pending apply resumes and runs the standard closed-to-open slide. Docked ignores `animate` and is unaffected.

Rationale: reuses the spec's existing "Open" animation instead of adding a second reveal mode. The sidecar becomes visible roughly one animation length after the main window, which is the requested ordering. Alternative: a same-frame no-animation reveal (rejected: no motion, and still needs the same gating work).

### Reveal the sidecar covered, then slide with a guaranteed final frame

After the main window is visible, the floating branch will: compute geometry, snap to the closed frame (`mainRight - 400`, fully covered by the main window), `showInactive()`, attach below the main window, wait a short bounded settle (~50ms) so the just-shown window can commit a first frame, and then start the slide. The animation's completion timer pins the target frame with a plain `setFrame`, because the AppKit animator is best-effort and is skipped for an inactive app, reduced motion, or a fully occluded window.

Rationale: an rAF-based paint probe is unreliable here — a sidecar that is fully covered by the main window is treated as occluded and its `requestAnimationFrame` callbacks are throttled (observed: the probe always hit its timeout). The settle plus the guaranteed final frame keeps the reveal bounded and ensures the chat can never remain parked behind the main window. The probe stays local to `chat-window.ts`; the existing `waitForFirstPaint` in `main.ts` is registered before the document load and is not the same shape, so it is not extracted.

### Docked path untouched

The docked branch already reparents the chat view into the hidden main window and lays out `chatRect` via the normal layout pass. No reveal gating is added there.

## Risks / Trade-offs

- [Sidecar appears ~380ms after the main window] → This is the intended ordering; the main window is interactive immediately and the slide is the only added latency.
- [One-frame flash above the main window between `showInactive()` and `attachBelowMain()`] → Both calls stay in the same synchronous tick, as they already are for manual opens; if observed, reorder attach-before-show inside the host.
- [Renderer never paints while covered] → The window is shown covered and gets a bounded settle; the slide start is not gated on an unobservable paint signal, and the final frame is pinned.
- [Animator skipped (inactive app, reduced motion, occluded window)] → The animation timer pins the target frame so the chat still ends open.
- [`show` never fires for a recreated/destroyed main window] → Visibility polling resolves on `isVisible()` and on `closed`; the post-wait re-checks abort the apply.
- [Splash/blank main window] → Main reveal logic is untouched (`show: false` until first paint, 1.5s timeout).

## Migration Plan

Single desktop build; no data or config migration. Verify with `pnpm dev:desktop:ui` (or `pnpm dev`): cold start with a fresh development profile, warm start, chat-closed start, docked (fullscreen / insufficient right space), and Dock-activate window recreation. Rollback is reverting the two source files; the preference and session stores are unchanged.
