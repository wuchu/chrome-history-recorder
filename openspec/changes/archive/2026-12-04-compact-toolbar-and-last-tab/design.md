## Context

The Home toolbar uses one shared button rule (32px, 1px border, filled soft surface) for every control, so back/forward/reload read as heavy form buttons, and `.nav` spaces them with a 4px gap. The row also ends with a dedicated submit control (`#go`) even though Enter already submits the address field. In the tab strip, `BrowserTabModel.canClose` returns false whenever only one record remains, so the last tab never shows its × regardless of what it displays; `createPageTab(null)` already knows how to open the start page.

## Goals / Non-Goals

**Goals:**
- Make the navigation cluster borderless, transparent at rest, softly hovered, and tighter.
- Remove the separate submit control and keep Enter/Alt+Enter as the submission path.
- Allow closing a sole content tab and guarantee a start-page tab replaces it.
- Keep the sole start-page tab non-closable and keep ×/middle-click/⌘W behavior consistent.

**Non-Goals:**
- Changing the address field, suggestion overlay, tools menu, or find bar.
- Resizing navigation buttons or changing the 96px content offset.
- Changing agent-tab confirmation, capture shutdown, or section-tab rules.

## Decisions

### D1 — Override the shared button chrome only for the navigation cluster

Add explicit rules for `#back`, `#forward`, `#reload`: transparent background, transparent border, muted icon, soft `--interactive-hover` fill with `--fg` icon on hover, and a transparent border in the disabled state (the shared rule otherwise paints `--border-secondary`). Keep the 32px hit area and change `.nav` gap from 4px to 2px. `.toolbar-row`'s 8px gap between groups is unchanged.

Alternatives: removing the border globally would restyle the address row's other controls and find bar, which was not requested.

### D2 — Delete the submit control

Remove the `#go` button and the `EnterOutlined` import, plus the `#go` selectors from `shell.css`. Submission stays on Enter, Alt+Enter (new tab), and Tab (inline completion). The `polish-home-toolbar` delta previously required an icon-only 打开 control; that change is unarchived, so its delta was updated to drop the control rather than leaving a requirement the final UI cannot satisfy.

### D3 — Compute blankness and closability from page state in main

Add a pure rule in `tab-model.ts`:

`canCloseTab(record, pageCount, blank)` returns false for a missing/non-closable record, true when `pageCount > 1`, and otherwise `!blank`.

`BrowserTabModel.canClose` delegates to it with `blank: true` so existing model behavior (and tests) keep the last tab protected by default. Main computes blankness as `!tab.loadingErrorPage && displayUrl(contents) === 'about:blank'`, which treats the production start page, the Vite dev start page, and empty pages as blank while error pages keep the failed URL. `tabState`/`publishTabs` report this as `closable`, so the ×, middle-click, and the renderer's ⌘W handler all follow the same state without UI changes.

### D4 — Create the replacement before removing the sole content tab

In `closeTab`, the guard becomes the main-side `tabClosable(tab)`. After confirmation and capture shutdown, if `pageCount === 1`, call `createPageTab(null, 'user')` (start page) and abort the close if it fails. The old tab is then destroyed and removed through the existing `tabModel.remove` path while two tabs exist, so the model's nearest-tab selection and publish logic stay untouched.

Alternatives: teaching `remove` to accept an empty result would leave a transient zero-tab state and require special-casing `activeId: null` across the tab strip, capture, and session save.

### D5 — Keep the rule uniform across tab owners

The blankness rule applies to any tab record, including an agent-owned tab: a sole agent tab showing content becomes closable and would be replaced by a start page. This matches the user-visible rule ("last tab that is not blank can be closed") and leaves agent-initiated close confirmations unchanged.

## Risks / Trade-offs

- [Borderless disabled buttons can look like plain icons] → The disabled muted color plus the existing disabled cursor/opacity behavior still distinguishes them, and the hover fill is suppressed when disabled.
- [Closing the last tab now performs async work before removal] → If `createPageTab` fails the close is aborted and the original tab stays; the error surfaces through the existing `TabActionResult` path.
- [Blank detection depends on the display URL helper] → It is the same helper that feeds the address field, so the × and the `about:blank` label always agree; error pages are excluded via `loadingErrorPage`.
- [Removing the submit button reduces pointer-only submission] → The address field still opens the suggestion overlay and Enter is the documented path; no other control depended on `#go`.

## Migration Plan

No data or protocol changes. Revert the commit to restore the bordered buttons, submit control, and pinned last tab.

## Open Questions

None.
