## Why

A freshly opened Home tab shows an empty address field, so there is no stable identity for the blank page, and pressing Enter on that field is a no-op. The toolbar also spends three slots on zoom controls while the text-labelled 打开 button is wider than the icon-only controls around it.

## What Changes

- Blank Home tabs (the built-in start page, any `file://` UI page, or no committed URL) display `about:blank` in the address field instead of an empty string.
- Submitting `about:blank` from the omnibox opens the new-tab start page (navigating the active tab in place, or creating a tab when the disposition requires one) instead of failing with `blocked-scheme`.
- The inline zoom trio (`缩小`, percentage, `放大`) is replaced by one `MoreOutlined` toolbar button whose menu contains 页内查找 (⌘F), 缩小 (⌘−), 重置缩放 with the current percentage (⌘0), and 放大 (⌘+). The find bar itself is unchanged.
- The manual verification checklist is updated to describe the new toolbar and address-bar behavior.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-browser-shell`: the address bar identity requirement now defines `about:blank` as the displayed URL for blank/start pages and defines submitting `about:blank` as opening the new-tab start page.
- `desktop-iconography`: the browser toolbar icon requirement now covers the `MoreOutlined` tool menu, with find/zoom icons and the reset percentage moving into that menu.

## Impact

- `packages/desktop/src/main.ts` — `displayUrl`, initial navigation state, and the omnibox execution path for the new start-page target.
- `packages/desktop/src/browser/omnibox.ts` — recognize `about:blank` as a start-page target.
- `packages/desktop/src/browser/omnibox-suggestions.ts` — ignore the start-page target when ranking suggestions.
- `packages/ui/src/shell/Shell.tsx` — tool menu and address display.
- `packages/ui/src/styles/shell.css` — tool-menu trigger sizing; remove the inline zoom-reset sizing.
- Tests under `packages/desktop/test/` and `packages/ui/test/` plus `packages/desktop/MANUAL-CHECKLIST.md`.
