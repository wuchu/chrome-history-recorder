## 1. Toolbar

- [x] 1.1 Remove the `#go` submit button and the `EnterOutlined` import from `packages/ui/src/shell/Shell.tsx`.
- [x] 1.2 Update `packages/ui/src/styles/shell.css`: drop `#go` selectors, make `#back`/`#forward`/`#reload` borderless and transparent with a soft hover fill (including disabled state), and set the `.nav` gap to 2px.

## 2. Last-tab closing

- [x] 2.1 Add the exported `canCloseTab(record, pageCount, blank)` rule in `packages/desktop/src/browser/tab-model.ts` and delegate `BrowserTabModel.canClose` to it with `blank: true`.
- [x] 2.2 In `packages/desktop/src/main.ts`, add `isBlankTab` (not error page and `displayUrl` is `about:blank`), use a `tabClosable` helper for the published `closable` flags and the `closeTab` guard, and create a start-page tab before removing the sole content tab.
- [x] 2.3 Cover the new rule in `packages/desktop/test/tab-model.test.ts`: last non-blank tab closable, last blank tab not, non-closable record never, multiple tabs unchanged.

## 3. Docs and verification

- [x] 3.1 Update `packages/desktop/MANUAL-CHECKLIST.md`: no 打开 control (Enter submits), borderless compact navigation, and last-tab × / auto blank behavior.
- [x] 3.2 Run `pnpm lint`, `pnpm test`, `pnpm format:check`, and `pnpm build:ui`.
- [x] 3.3 Runtime check in an isolated profile: navigation buttons have no border with a 2px gap; `#go` is gone and Enter still navigates; the sole start-page tab has no ×; after navigating that tab to a real page the × appears, and closing it opens a blank start page.
