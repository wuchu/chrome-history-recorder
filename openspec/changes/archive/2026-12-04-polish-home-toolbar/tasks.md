## 1. Address identity

- [x] 1.1 `displayUrl()` returns `about:blank` for empty URLs, `file://` pages, and dev-server UI URLs; use it in `did-navigate` and `did-navigate-in-page` publishes so the dev/file URL never flashes.
- [x] 1.2 Add the `start` kind to `OmniboxTarget` and recognize the trimmed, case-insensitive `about:blank` token in `resolveOmniboxInput` before the scheme checks.
- [x] 1.3 Execute the `start` target in `executeOmniboxTarget`: load `START_PAGE` into the active tab, or create a start-page tab for the `newTab` disposition, non-Home sections, or missing tabs.
- [x] 1.4 Ignore `start` targets in `rankOmniboxSuggestions` so no default row or inline completion is produced.
- [x] 1.5 Cover `about:blank` resolution and ranking in `packages/desktop/test/omnibox.test.ts` and `packages/desktop/test/omnibox-suggestions.test.ts`.

## 2. Toolbar controls

- [x] 2.1 Replace the text 打开 button with a 32×32 icon button (`id="go"`, `EnterOutlined`, `title`/`aria-label` 打开) that still calls `submitAddress`.
- [x] 2.2 Replace the inline zoom trio with an antd `Dropdown` trigger (`id="more"`, `MoreOutlined`, 更多工具) whose menu lists 页内查找 (⌘F), 缩小 (⌘−), 重置缩放 with the live percentage (⌘0), and 放大 (⌘+), wiring `openFindBar`, `changeZoom`, and `resetZoom`.
- [x] 2.3 Update `packages/ui/src/styles/shell.css`: square `#go`/`#more` rule, remove `#zoom-out`/`#zoom-in` sizing entries and the `#zoom-reset` rule.

## 3. Docs and verification

- [x] 3.1 Update `packages/desktop/MANUAL-CHECKLIST.md` to describe the `about:blank` address display, the tools menu, and the icon-only open button.
- [x] 3.2 Run `pnpm lint`, `pnpm test`, `pnpm format:check`, and `pnpm build:ui`.
- [x] 3.3 Manually verify: blank tab shows `about:blank`; Enter reopens the start page; the menu opens find and changes zoom/reset; the icon button has the 打开 tooltip; docked chat still clips the toolbar correctly.
