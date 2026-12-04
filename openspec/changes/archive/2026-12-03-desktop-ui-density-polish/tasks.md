## 1. Remove duplicated page headers

- [x] 1.1 Delete `ConsoleSectionHeader` and its `.console-section-header` styles from `packages/ui/src/console/ConsolePage.tsx` and `packages/ui/src/styles/console.css`
- [x] 1.2 Remove the header from `packages/ui/src/sections/tags/TagsPage.tsx` and move the refresh-tag action into the AI tag vocabulary `Card` `extra`
- [x] 1.3 Remove the header from `packages/ui/src/sections/tasks/TasksPage.tsx`
- [x] 1.4 Remove the header from `packages/ui/src/sections/settings/SettingsPage.tsx`
- [x] 1.5 Replace the page `<header>` in `packages/ui/src/sections/downloads/DownloadsPage.tsx` with a top action row containing the count and the clear-completed button
- [x] 1.6 Remove the `<Title>`/subtitle block from `packages/ui/src/console/media/MediaLibrary.tsx` and keep the right-side controls as a headerless toolbar

## 2. Tab strip and new-tab control

- [x] 2.1 Change `.tab-list` in `packages/ui/src/styles/shell.css` to `flex: 0 1 auto` with `min-width: 0` so the tab strip shrinks to its tabs
- [x] 2.2 Restyle `#tab-new` as a borderless 28px circular control (transparent background, muted icon, hover background and bright icon, no border in any state)
- [x] 2.3 Verify the new-tab control sits immediately after the last tab when tabs fit, and stays visible at the tab strip's trailing edge when tabs overflow and scroll

## 3. Uniform 6px page inset

- [x] 3.1 Set `.console-page` padding to `6px` in `packages/ui/src/styles/console.css`
- [x] 3.2 Set `.console-pageBleed` padding to `6px` while keeping the media library's overflow behavior
- [x] 3.3 Rework `packages/ui/src/styles/pages.css` so `#root` fills `100vh`, `main` uses flex with 6px padding, and `.list` scrolls with `flex: 1` instead of `max-height: calc(100vh - 140px)`
- [x] 3.4 Align the new downloads top action row with the 6px inset

## 4. Media library toolbar

- [x] 4.1 Update `MediaLibrary.module.css` so the former header lays out as a headerless toolbar (right-aligned controls, wrapping on narrow widths)
- [x] 4.2 Confirm the 媒体库 / 回收站 switch, item total, trash size, and VFS state are published to the title band, and the trash bulk actions remain reachable inside the page

## 5. Verification and documentation

- [x] 5.1 Manually check all five section pages in light and dark themes: no duplicate title, controls reachable, 6px inset consistent
- [x] 5.2 Manually check the media library search suggestions, active/trash switching, and the downloads list in empty and long states (single scroll region)
- [x] 5.3 Manually check the new-tab control with 1, 3, and 15 tabs, plus window drag and double-click zoom on the remaining title band space
- [x] 5.4 Run `pnpm test`, `pnpm lint`, and `pnpm format:check`; fix any failures
- [x] 5.5 Capture screenshots of Home and all five sections for the PR

## 6. Media library status controls in the title band

- [x] 6.1 Add `LibraryToolbarState` / `LibraryToolbarCommand` and sanitizers to the IPC contract
- [x] 6.2 Add main-process get/publish/command handlers with sender validation and a cached toolbar state
- [x] 6.3 Expose `libraryToolbarGet` / `libraryToolbarPublish` / `libraryToolbarCommand` and the matching events through the preload and UI bridge types
- [x] 6.4 Publish library toolbar state from `MediaLibrary` and handle `set-view` commands through `onViewChange`
- [x] 6.5 Render the view switch, total, trash size, and VFS state in the title band; hide them until the library publishes ready state
- [x] 6.6 Style the title band controls for the dark chrome and keep the trash bulk actions inside the page
- [x] 6.7 Add contract sanitizer tests for toolbar state and commands
- [x] 6.8 Verify in the running app: title band controls, view switching, count/VFS updates, and layout with Chat open and closed
