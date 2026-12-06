## Why

The desktop shell currently draws the title band's bottom separator across the full window width, so a hairline cuts between the title band and the left navigation rail even though both paint the same surface. The rail collapse button and the global Chat toggle also render bordered, filled pills that clash with the borderless icon-button treatment already used by the Home toolbar navigation controls.

## What Changes

- The title band's bottom separator SHALL start at the navigation rail's trailing edge instead of the window's leading edge, so the rail column and the title band read as one continuous surface joined to the rail's vertical border with a clean corner.
- The separator's inset SHALL follow the rail width, in both collapsed and expanded states.
- The rail collapse toggle (`#nav-toggle`) SHALL drop its border and resting fill, keeping a hover highlight only.
- The global Chat toggle (`#toggle-chat`) SHALL drop its border and resting fill, keep a hover highlight, and express its open state with a persistent selected fill instead of an accent border.
- Glass and reduced-transparency chrome overrides SHALL follow the new separator geometry and the borderless button treatment.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-window-chrome`: adds requirements for a rail-clearing title band separator and a borderless global Chat toggle with hover/active states.
- `desktop-global-navigation`: adds a requirement for a borderless rail collapse toggle with hover highlight.

## Impact

- `packages/ui/src/styles/shell.css` — title band separator, rail toggle, global Chat toggle, and glass/reduced-transparency overrides.
- OpenSpec specs: `desktop-window-chrome`, `desktop-global-navigation`.
- No desktop main-process, IPC, transport, or data-profile changes.
