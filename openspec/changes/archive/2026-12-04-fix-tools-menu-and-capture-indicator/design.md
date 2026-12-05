## Context

The desktop window composes the chrome `WebContentsView` (full window, painted
below) with page, section, capture-panel, and docked-chat views attached above
it. The Home tools menu is an antd `Dropdown` rendered inside the chrome page,
so over an opaque web page its popup is covered by the page view even though the
DOM reports it open. This was reproduced by opening the menu over example.com
and comparing the open DOM state with compositor screenshots.

The existing permission/confirm modal path already raises the chrome view above
content (`bringChromeToFront()`) and restores layering with
`attachActiveContent(false)` afterwards. A previous change rejected raising the
chrome view for the docked-chat overlap because the chrome page is opaque; a
scoped transparency approach removes that blocker. A live Electron spike (a
BaseWindow with an opaque red page view below a transparent top view containing
a translucent UI) confirmed that a transparent `WebContentsView` composites the
lower page through transparent regions.

Capture state is broadcast from main (`EVENTS.captureState`) to the chrome,
capture panel, and section views, but `CaptureSessionSnapshot` carries no tab
identity. Main tracks `captureTabId`, assigned only after
`captureService.start()` resolves, while the chrome renderer already tracks
`tabs.activeTabId`.

## Goals / Non-Goals

**Goals:**

- The tools menu renders fully above opaque page content, the Capture panel, and
  a docked Chat column; the covered content stays visible around it.
- Any dismissal restores normal content-above-chrome layering and page input.
- The tools trigger is the toolbar's trailing-most control, after the Capture
  activity dot.
- The Capture toggle is a red dot: blinking while the active tab is being
  captured, static otherwise, with its panel-toggle click unchanged.
- Capture association survives a chrome renderer reload.

**Non-Goals:**

- Replacing the antd menu with a native menu, or changing menu items/shortcuts.
- Changing capture behavior, snapshot fields other than the UI-facing `tabId`,
  panel geometry, or dock widths.
- Restyling the title band or moving any other toolbar control.
- Persisting the menu-open state or adding a global "always on top" chrome mode.

## Decisions

### D1: Raise the existing chrome view while the menu is open

Keep the themed antd `Dropdown` and control its open state. On open, add a
scoped transparency class to the chrome document, then ask main to raise the
chrome view with the existing `bringChromeToFront()` path (which also hides the
omnibox overlay). On close, ask main to restore layering first, then remove the
transparency class.

Alternatives rejected:

- Native `Menu.popup`: loses the themed menu and its shortcut styling, and
  BaseWindow popup behavior is uncertain.
- A dedicated menu overlay `WebContentsView`: duplicates positioning,
  dismissal, and focus handling for one menu.
- Rendering the menu inside the toolbar row: the 52px toolbar clips it.

### D2: Scope chrome transparency to the open menu

- Set `chromeView.setBackgroundColor('#00000000')` once at creation, matching
  the omnibox overlay. This is invisible while chrome sits beneath the page.
- Toggle a `chrome-popover-open` class on `document.documentElement`; CSS makes
  `html` and `body` transparent only under that class. The fixed title band,
  rail, and toolbar keep their own panel backgrounds, so the page shows through
  only around the floating menu.
- Add the class before raising and remove it after lowering, so the page is
  never covered by an opaque raised chrome frame.

### D3: Chrome-only popover IPC

Add `IPC.chromePopover = 'desktop:chrome-popover'`. The handler accepts only the
chrome view's `webContents`, validates a boolean, and requires Home to be
active. It runs synchronously so open/close order matches renderer invokes:

- open: set a `chromePopoverOpen` flag and call `bringChromeToFront()`;
- close: clear the flag and call `attachActiveContent(false)` unless a
  permission or confirm modal is pending (those own the stacking and restore it
  on resolve).

If the chrome renderer starts loading while raised (dev reload, crash reload),
main clears the flag and restores content layering so a raised transparent
chrome cannot get stuck.

The preload/bridge surface adds `setChromePopover(open: boolean): Promise<IpcResult>`;
the existing bridge-contract test keeps preload and `DesktopApi` aligned.

### D4: Toolbar trailing order

Swap the JSX order so the Capture control (`#toggle-capture`) precedes the tools
`Dropdown`. The address field already flexes, and the toolbar's trailing edge
already follows the docked Chat inset via `--chat-dock-width`, so the trigger
ends up at the row's trailing edge without new layout math. Menu placement stays
`bottomRight`.

### D5: Capture tab association in the snapshot

Introduce `CaptureStateSnapshot extends CaptureSessionSnapshot { tabId: string | null }`
in the IPC contract, and use it for the `captureState` broadcast,
`captureGetState`, and the `captureStart`/`captureStop` results.

- The `onState` callback already clears `captureTabId` for non-active snapshots;
  it broadcasts `{ ...snapshot, tabId: captureTabId }`.
- `captureStart` re-broadcasts once after assigning `captureTabId`, because the
  first `active` broadcast from `captureService.start()` precedes that
  assignment.
- `captureStop` rebroadcasts with a null tab id after clearing it.
- The chrome seeds from `captureGetState()` on mount and then subscribes to
  `captureState`, so a reload mid-capture recovers the state.

The blink condition is `snapshot.status === 'active' && snapshot.tabId === tabs.activeTabId`.
Deriving "active tab is capturing" in the renderer keeps a single source of tab
truth; main does not grow presentation state.

### D6: Red dot rendering

The button keeps its id, hit area, accessible name, and panel-toggle handler,
but contains `<span className="capture-dot" aria-hidden="true" />` instead of an
icon. `aria-pressed` reflects the panel state, and the title becomes
"正在捕获 · 显示/收起捕获面板" while capturing. CSS renders a 9px `var(--danger)`
dot, borderless 32px button with the standard `--interactive-hover` fill, a
~1.1s opacity/ring pulse when capturing, and a reduced-motion variant that stops
the animation but keeps a steady ring so the active state stays distinguishable.
The `active` class is kept for the open panel; the id selector suppresses the
old accent-border styling.

### D7: Keep unarchived spec deltas consistent

`openspec/changes/polish-home-toolbar/specs/desktop-iconography/spec.md` still
asserts `VideoCameraOutlined` for the capture toggle. Update that delta to the
same final rule as this change, so archiving either change first cannot
reintroduce the icon requirement.

## Risks / Trade-offs

- [The first click outside the open menu is consumed to dismiss it] → Standard
  popover behavior; no mitigation.
- [Chrome raised with a transparent background while the app loses focus]
  → The page stays visible; the next click dismisses the menu first. Matches
  browser menus.
- [Chrome renderer reload while raised leaves chrome above content]
  → Main restores content layering on `did-start-loading` when the popover flag
  is set.
- [A permission/confirm modal appears while the menu is open] → Closing the menu
  must not lower chrome below the modal; the close path skips lowering while
  modals are pending, and the modal resolve path restores layering.
- [Two code paths now raise chrome] → Both use the same
  `bringChromeToFront()`/`attachActiveContent()` primitives; modal resolution
  remains the final authority.
- [Light-theme window background differs from `--panel`] → Transparency is
  scoped to the chrome document, not the window, and only while raised over an
  attached page, so the window tint is never exposed.

## Migration Plan

No persisted data or protocol migration. Rollback is reverting the UI class and
IPC handler; the capture dot can fall back to the previous icon without storage
changes.

## Open Questions

None.
