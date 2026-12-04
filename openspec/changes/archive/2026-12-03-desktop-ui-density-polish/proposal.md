## Why

自定义 titlebar 已经把当前分区标题显示在窗口顶部，但每个分区页面内部又渲染了一套 title/subtitle header，造成重复占高；分区页的内边距也不一致（媒体库 0、下载 16/20px、其余 24/32/48px），在标题栏已经回收高度的前提下仍浪费纵向空间。首页标签栏的「+」按钮因为标签列表被 `flex: 1` 撑满而被推到标题栏最右侧，远离最后一个标签，也不符合 Chrome 的紧凑交互习惯。

## What Changes

- 移除分区页面自身的标题/副标题 header，分区标题只保留在 title band：
  - 标签、任务、设置：删除 `ConsoleSectionHeader`；标签页的「刷新标签」按钮移到「AI 标签词表」卡片 `extra`。
  - 下载：删除页面 `<header>`；下载数量与「清除已完成」改为列表上方的一行。
  - 媒体库：去掉标题与副标题，保留右侧控件（媒体库/回收站切换、计数、VFS 状态、回收站批量操作）为一条无标题工具条。
  - 后续调整：媒体库/回收站切换、总数、回收站占用和 VFS 连接状态改为显示在 title band 右侧（Chat 开关之前）；回收站批量操作仍留在页面内。
  - 删除不再使用的 `ConsoleSectionHeader` 组件与 `.console-section-header` 样式。
- 首页标签栏的「+」按钮改为紧贴最后一个标签：
  - `.tab-list` 不再 `flex: 1`，改为随标签内容收缩；标签不足时「+」紧跟最后一个标签，剩余空白仍是窗口拖动区。
  - 「+」按钮去掉描边和背景，改为 Chrome 风格的圆形 hover 区（28px、`border: 0`、transparent、hover 背景色）。
  - 标签溢出时标签列表滚动，「+」保持在标签条尾部可见。
- 统一分区页面内边距为 6px：
  - `.console-page`（标签/任务/设置）、`.console-pageBleed`（媒体库）、下载页 `main` 统一 6px。
  - 下载页 `.list` 的 `max-height: calc(100vh - 140px)` 改为 flex 布局，避免依赖已删除的 header 高度。
  - 卡片、搜索行等内容控件自身的内部 padding 保持不变。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `desktop-window-chrome`: 新增「+」按钮紧贴标签条、无描边圆形 hover 区的窗口 chrome 要求；新增媒体库状态控件显示在 title band 右侧的要求。
- `desktop-global-navigation`: 新增分区页面不重复渲染 title band 标题、统一 6px 内边距的要求；媒体库状态控件改为 title band 承载。
- `desktop-app-tabs`: 媒体库由「full-bleed」改为使用统一分区内边距，仍填满内容区。

## Impact

- `packages/ui/src/shell/Shell.tsx`、`packages/ui/src/styles/shell.css`：`#tab-new` 结构与样式、`.tab-list` flex 行为。
- `packages/ui/src/console/ConsolePage.tsx`、`packages/ui/src/styles/console.css`：删除 `ConsoleSectionHeader` 与 `.console-section-header`；`.console-page` / `.console-pageBleed` padding。
- `packages/ui/src/sections/tags/TagsPage.tsx`：移除 header，刷新按钮移到卡片 `extra`。
- `packages/ui/src/sections/tasks/TasksPage.tsx`、`packages/ui/src/sections/settings/SettingsPage.tsx`：移除 header。
- `packages/ui/src/sections/downloads/DownloadsPage.tsx`、`packages/ui/src/styles/pages.css`：移除 header、顶部操作行、6px padding、列表改 flex。
- `packages/ui/src/console/media/MediaLibrary.tsx`、`MediaLibrary.module.css`：去掉标题/副标题，header 改无标题工具条。
- 无后端、IPC、持久化或数据迁移变更；纯桌面 UI 布局调整。
