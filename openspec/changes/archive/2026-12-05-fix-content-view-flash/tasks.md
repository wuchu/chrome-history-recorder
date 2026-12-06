## 1. Opaque content backdrop

- [x] 1.1 Extend `computeLayout` with a backdrop rectangle: `x = navWidth`, `y = contentTop`, right edge `= width - chatWidth`, bottom `= window height` (so the Capture panel area is covered and the docked chat column is excluded)
- [x] 1.2 In `createWindow`, create a plain Electron `View`, set its background to `THEME_WINDOW_BACKGROUNDS[bootThemeResolved]`, and insert it at index 0 of `win.contentView` before the chrome view
- [x] 1.3 Position the backdrop from the backdrop rectangle in `layout()` on every resize, rail toggle, section change, chat presentation change, and capture toggle
- [x] 1.4 Update the backdrop color in the existing theme broadcast path so light/dark/system changes never leave a stale surface color
- [x] 1.5 Dispose the backdrop reference on `closed` alongside `chromeView`

## 2. Visibility-based content switching

- [x] 2.1 Attach page and section views the first time they are displayed; track attachment (or inspect `win.contentView.children`) and never remove an already attached view just because another destination is activated
- [x] 2.2 Reimplement `attachActiveContent` as: ensure target attached, `setVisible(true)` for the target and `setVisible(false)` for every other page/section view, then run `layout()`
- [x] 2.3 Re-raise overlays after a switch: capture overlay while Home is active, omnibox overlay when attached, and the docked chat view when docked
- [x] 2.4 Keep `bringChromeToFront` for popovers, permission dialogs, and confirmations; on popover close, restore content visibility and overlay stacking without re-adding the content view
- [x] 2.5 Apply the same attach-once/visibility rule in `recoverTab` and `closeTab` (destroyed views are removed; replacements start invisible until activated)
- [x] 2.6 Confirm keyboard focus still moves to the revealed content view on tab/section activation (verified: section view `isFocused` on activation, tab view focused on return)

## 3. Transparent content view backgrounds

- [x] 3.1 Set `setBackgroundColor('#00000000')` on every page tab view at creation and on recovery replacements
- [x] 3.2 Set `setBackgroundColor('#00000000')` on every section view at creation
- [x] 3.3 Verify a page/section view that has not painted shows the backdrop, not a white or transparent desktop surface (verified via window-server capture with the content view hidden: backdrop color, not desktop)

## 4. Flash-free window reveal

- [x] 4.1 Create the main `BaseWindow` with `show: false`, keeping the remembered maximize and fullscreen restore before reveal
- [x] 4.2 Reveal the window after the chrome view's `did-finish-load` plus a double-`requestAnimationFrame` probe (`executeJavaScript`), with a bounded timeout fallback
- [x] 4.3 Ensure the tray show item, `showMainWindow`, and the `activate` handler still show/focus the existing window without repeating the gate
- [x] 4.4 Ensure a chrome-view load failure or timeout still reveals the window with the backdrop covering the content rectangle

## 5. Verification

- [x] 5.1 Run `pnpm build:ui` and the desktop type check/build used by the repo; fix compile or type errors
- [x] 5.2 Cold start with glass active: no desktop-visible frame and no full-transparent frame before the chrome paints (window first visible 1.4-1.9s after launch, only after the chrome first frame)
- [x] 5.3 Switch between existing page tabs, a new loading tab, and the start page: no transparent or surface-colored flash (visibility toggles only; view ids and stack indices unchanged)
- [x] 5.4 Switch to each section for the first time and revisit them: backdrop only, no desktop exposure, no view recreation (same webContents id and index on revisit)
- [x] 5.5 Toggle light/dark/system theme while a section is active: backdrop color follows the theme (window capture: #1F1F1F dark -> #EFEFEE light)
- [x] 5.6 Chat docked and floating, Capture panel open, omnibox suggestions open, tools menu and permission dialog: overlays stay above content and the docked chat glass is not covered (docked chat and capture topmost, omnibox above content, chrome raised for the tools menu then lowered back to index 1)
- [x] 5.7 Repeat the startup and switching checks with `BMR_DISABLE_GLASS=1` and in native fullscreen (opaque backend keeps window background #1F1F1F with the backdrop; fullscreen docks chat and excludes it from the backdrop)
- [x] 5.8 If `setVisible` still presents one late frame, record it as a follow-up instead of widening this change (no late frame observed in any switch capture; no follow-up opened)
