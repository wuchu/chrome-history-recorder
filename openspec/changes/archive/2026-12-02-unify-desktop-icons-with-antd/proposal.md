## Why

The desktop shell renders navigation and button icons as emoji or Unicode glyphs (`🏠`, `⬇`, `←`, `×`, `⏺`, …). Their appearance varies across platforms, they ignore theme colors, and they diverge from the extension Options console, which already uses Ant Design icons. `@ant-design/icons` is already a dependency of `packages/ui` but is never imported.

## What Changes

- Replace the existing emoji/Unicode icons in the desktop UI with `@ant-design/icons` components:
  - Global navigation rail: six destinations plus the collapse/expand control.
  - Home tab strip: new-tab, close-tab, and agent-owned tab marker.
  - Browser toolbar: back, forward, reload/stop, find previous/next/close, zoom out/in, capture-panel toggle.
  - Global chat toggle.
  - Media detail toolbar: previous/next, favorite, download, more, delete, close.
  - Masonry item: video placeholder, selection check, starred badge, delete.
  - Media search chips: remove control.
- Align the icon vocabulary with the Options console (`MenuFoldOutlined`/`MenuUnfoldOutlined`, `PictureOutlined`, `TagsOutlined`, `ThunderboltOutlined`, `SettingOutlined`).
- Adjust CSS sizing/alignment where SVG icon metrics differ from the replaced glyphs.
- Mark decorative icons as `aria-hidden` and ensure icon-only buttons retain accessible names.
- Keep non-icon emoji and text unchanged: tag labels, the pinned marker, search-suggestion prefixes, placeholder hints, and the zoom reset percentage label.
- Add no dependencies and change no shell structure, IPC, or runtime behavior.

## Capabilities

### New Capabilities

- `desktop-iconography`: Defines the desktop UI's icon vocabulary and rendering rules — Ant Design icons for navigation and action controls, consistent sizing/alignment, accessible icon-only buttons, and preservation of non-icon emoji content.

### Modified Capabilities

None. Existing navigation requirements already describe the rail as showing icons but do not specify the icon set, so no existing requirement changes.

## Impact

- `packages/ui/src/shell/Shell.tsx`
- `packages/ui/src/console/media/components/MediaDetail.tsx`
- `packages/ui/src/console/media/components/MasonryItem.tsx`
- `packages/ui/src/console/media/MediaLibrary.tsx`
- `packages/ui/src/styles/shell.css`
- `packages/ui/src/console/media/components/MediaDetail.module.css`
- `packages/ui/src/console/media/components/MasonryItem.module.css`
- `@ant-design/icons` (already declared in `packages/ui/package.json`; no lockfile change)
- No changes to `packages/extension`, `packages/desktop` main process, IPC contracts, or OpenSpec requirements.
