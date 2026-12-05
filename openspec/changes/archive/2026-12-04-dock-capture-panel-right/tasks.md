## 1. Layout model

- [x] 1.1 In `packages/desktop/src/window/layout.ts`, replace `CAPTURE_HEIGHT = 200` with `CAPTURE_WIDTH = 320` and update all references.
- [x] 1.2 Update `computeLayout` to subtract the capture dock width from `content.width` only when `section === 'home' && captureOpen`, using `available = width - navWidth - chatWidth` and `captureWidth = min(CAPTURE_WIDTH, available)`.
- [x] 1.3 Replace `computeCaptureOverlay` with `computeCapturePanel`, returning `null` outside Home or when closed, and otherwise `{ x: navWidth + contentWidth, y: TOOLBAR_HEIGHT, width: captureWidth, height: max(0, height - TOOLBAR_HEIGHT) }`.
- [x] 1.4 Update `packages/desktop/src/main.ts` imports and call sites; rename `layoutCaptureOverlay` / `raiseCaptureOverlay` to match the docked role, and confirm `layout()`, `attachActiveContent()`, and `setPanelOpen('capture', …)` resize the page view.

## 2. Layout tests

- [x] 2.1 Rewrite the `computeCaptureOverlay` test block in `packages/desktop/test/layout.test.ts` for the right dock: closed → `null`, non-Home → `null`, chat open → `x = 56 + 544 = 600`, `y = 96`, `320 × 764`.
- [x] 2.2 Add `computeLayout` cases asserting the Home content width is 544 with both panels open (1280 window) and 904 with Chat closed, and unchanged on non-Home sections.
- [x] 2.3 Add clamping cases for chat-closed right edge, fractional window sizes, and degenerate small windows (panel width clamped to available space, height `0` below the toolbar).
- [x] 2.4 Run `pnpm test -- packages/desktop/test/layout.test.ts` and make all layout tests pass.

## 3. Capture panel UI

- [x] 3.1 Update `body.capture-panel-page` rules in `packages/ui/src/styles/shell.css`: left border and left inset highlight instead of top, full-height column, and activity log growing into the remaining vertical space instead of `max-height: 70px`.
- [x] 3.2 Verify the panel at 320px wide: capture controls, video-mode select, counters, scan/save actions, candidates, and log wrap without horizontal overflow; adjust only CSS as needed.

## 4. Verification

- [x] 4.1 Run `pnpm lint` and `pnpm test`.
- [x] 4.2 Run `pnpm dev:desktop:ui` and verify manually: toggle Capture with Chat open and closed, leave and return to Home, start capture and toggle the panel while active, confirm the page is never covered and the panel sits left of Chat.
- [x] 4.3 Capture a screenshot for the PR showing the right-docked panel in both Chat states.
- [x] 4.4 Run `openspec validate dock-capture-panel-right --strict`.
