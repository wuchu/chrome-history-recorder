## 1. Shell navigation and Home chrome

- [x] 1.1 In `packages/ui/src/shell/Shell.tsx`, import the Ant Design icons and change `NAV_ITEMS` to hold React nodes; replace the six rail emoji with `HomeOutlined`, `PictureOutlined`, `DownloadOutlined`, `TagsOutlined`, `ThunderboltOutlined`, and `SettingOutlined`.
- [x] 1.2 Replace the rail collapse/expand glyphs (`»` / `«`) with `MenuUnfoldOutlined` / `MenuFoldOutlined`.
- [x] 1.3 Replace the tab strip's new-tab and close-tab glyphs with `PlusOutlined` and `CloseOutlined`, and restructure the agent tab marker from the `◆` string prefix to an inline `RobotOutlined` using the existing `.tab-agent` class.
- [x] 1.4 Replace toolbar glyphs: back/forward with `ArrowLeftOutlined` / `ArrowRightOutlined`, reload/stop with `ReloadOutlined` / `StopOutlined`, find previous/next/close with `UpOutlined` / `DownOutlined` / `CloseOutlined`, zoom out/in with `ZoomOutOutlined` / `ZoomInOutlined`, and the capture toggle with `VideoCameraOutlined`.
- [x] 1.5 Replace the global chat toggle glyph (`💬`) with `MessageOutlined`.
- [x] 1.6 Hide decorative icons with `aria-hidden` and add `aria-label` to icon-only buttons that lack one (new tab, back, forward, reload/stop, find previous/next, zoom out/in), preserving existing `title` tooltips.

## 2. Media controls

- [x] 2.1 In `packages/ui/src/console/media/components/MediaDetail.tsx`, replace previous/next (`‹` / `›`), favorite (`⭐` / `☆`), download (`⬇️`), more (`…`), delete (`🗑️`), and close (`×`) glyphs with `LeftOutlined`, `RightOutlined`, `StarFilled`/`StarOutlined`, `DownloadOutlined`, `MoreOutlined`, `DeleteOutlined`, and `CloseOutlined`.
- [x] 2.2 In `packages/ui/src/console/media/components/MasonryItem.tsx`, replace the video placeholder (`🎬`), selection check (`✓`), starred badge (`⭐`), and delete (`×`) glyphs with `VideoCameraOutlined`, `CheckOutlined`, `StarFilled`, and `DeleteOutlined`.
- [x] 2.3 In `packages/ui/src/console/media/MediaLibrary.tsx`, replace only the search-chip remove glyph (` ×`) with `CloseOutlined`; leave `suggestionLabel()` emoji, the keyboard hint text, and all placeholder strings unchanged.

## 3. CSS optical alignment

- [x] 3.1 In `packages/ui/src/styles/shell.css`, center icons with `inline-flex` on `.nav-icon`, `#nav-toggle`, and `#tab-new`, add inline-end spacing to `.tab-agent`, and tune toolbar/find/zoom icon font sizes without changing any heights, widths, or paddings.
- [x] 3.2 In `packages/ui/src/console/media/components/MediaDetail.module.css`, reduce `.closeButton` font size so `CloseOutlined` matches the previous `×` weight; keep the 34px/30px hit areas.
- [x] 3.3 In `packages/ui/src/console/media/components/MasonryItem.module.css`, reduce `.deleteButton` font size so `DeleteOutlined` fits the 28px hit area; keep the `.videoIcon` size.

## 4. Verification

- [x] 4.1 Run `pnpm --filter ui build` and `pnpm lint`; fix any TypeScript or lint issues introduced by the icon imports.
- [x] 4.2 Run `pnpm dev:desktop:ui` and verify the rail collapsed/expanded, active/hover colors, tab strip, back/forward disabled states, reload vs stop, find bar, zoom controls, and capture/chat toggles.
- [x] 4.3 Verify media detail controls, masonry overlays (video placeholder, selection, starred), search-chip removal, and a long agent tab title's ellipsis behavior.
- [x] 4.4 Confirm tag emoji, the pinned marker, search-suggestion emoji, and placeholder hints are unchanged, and review `git diff` to ensure no `packages/extension` or `packages/desktop` main-process files were touched.
