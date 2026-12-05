# Align Home Page Tabs with Chrome's Anatomy

## Why

The Home title band currently renders page tabs as floating pills: fully rounded corners, a 1px outline, a soft-card fill, and a drop shadow, vertically centered in the 44px band with 4px gaps. The result reads as an arc/VSCode-style segmented control, not as browser tabs, and the band's panel surface plus its 1px bottom border separate the tabs from the toolbar row instead of joining them.

Chrome's tabs are recognizable because the active tab melds into the toolbar: the tab strip sits on a dedicated frame surface, tabs are bottom-anchored with rounded top corners and square bottoms, the active tab uses the toolbar surface with no outline, inactive tabs are transparent with hairline separators, and the close control appears only on the active or hovered tab. The app already adopts Chrome-style chrome elsewhere (circular new-tab hover, custom title band), so the tab strip should follow the same anatomy.

## What Changes

- Introduce a dedicated tab-strip frame surface token (`--surface-frame`, mirrored in the theme palette) that is distinct from the toolbar surface in both light and dark themes; `--surface-app` cannot serve this role because dark mode aliases it to the same value as the panel surface.
- On Home, render the title band on the frame surface and drop its bottom separator so the active tab and the toolbar row read as one continuous surface; non-Home sections keep the existing band treatment.
- Restyle page tabs to Chrome anatomy: bottom-anchored 34px tabs, 10px rounded top corners with square bottoms, no border or shadow; active tab uses the toolbar surface; inactive tabs are transparent with a translucent hover fill; adjacent tabs sit flush with hairline separators that hide next to the active or hovered tab.
- Show the close control only when its tab is active, hovered, or focused, preserving layout width and middle-click close.
- Keep the new-tab control's existing position and borderless circular hover, offset so it stays aligned with the tab row's center.

## Capabilities

### New Capabilities

<!-- none -->

### Modified Capabilities

- `desktop-window-chrome`: adds a "Chrome-style page tabs" requirement covering the frame surface, attached active tab, inactive/hover/separator treatment, close affordance, and the unchanged band treatment on non-Home destinations.

## Impact

- `packages/ui/src/theme/tokens.ts`: add the `SurfaceFrame` palette field and its `CSS_VAR_MAP` entry.
- `packages/ui/src/styles/global.css`: declare `--surface-frame` in the light block, the dark block, and the first-paint fallback block.
- `packages/ui/src/styles/shell.css`: Home band surface and border, tab strip alignment, tab shape/fill/hover, hairline separators, close-affordance visibility, new-tab vertical offset.
- `packages/desktop/MANUAL-CHECKLIST.md`: manual item for the Home tab strip appearance in both themes.
- No main-process layout, IPC, storage, or tab-model changes; tab behavior (activation, close, reorder-free overflow scrolling) stays as today.
