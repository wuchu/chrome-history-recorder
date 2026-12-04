## Why

桌面「下载」分区只追踪内嵌浏览器 `will-download` 触发的文件下载，而这与产品主流程是脱节的：媒体库单条下载和批量 zip 导出都不经过它，页面常年为空；同时它又占用一个 rail 目的地、一套 IPC/preload/bridge、一个 WebContentsView 和一组规范与验收脚本。继续维护的成本明显高于收益。

## What Changes

- 删除「下载」rail 分区、`DownloadsPage`、`downloads.html` 入口和配套样式/测试。
- 删除桌面主进程的下载管理器（`downloadStates`、`beginDownload`、`installDownloadHandler`）及其 IPC handler、`EVENTS.downloads`、preload/bridge 方法。
- **BREAKING**（仅内部契约）：`SectionId` 去掉 `downloads`；`⌘/Ctrl+1..6` 分区快捷键改为 `1..5`。
- 删除 `will-download` 拦截。为保持浏览器行为可预期，网页触发的下载（下载链接、右键「保存图片/保存媒体」、`downloadURL`）改由 Electron 默认的平台保存对话框处理，不再记录到应用状态。
- 保留 `IPC.download` 与 `downloadMedia()`：媒体库单条下载继续走 `media://` + 原生保存对话框；批量 zip 导出保持不变。
- 保留页面右键「保存图片/保存媒体」入口，只改变其落盘方式。
- 更新规范：`desktop-global-navigation`、`desktop-app-tabs`、`desktop-iconography`、`desktop-ui-package` 去掉下载目的地；`desktop-browser-shell` 新增「网页下载使用平台保存对话框」要求。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `desktop-global-navigation`: 导航 rail 从六个目的地减为五个；删除下载分区的渲染、无标题页和内边距场景。
- `desktop-app-tabs`: trusted application sections 列表去掉「下载」。
- `desktop-iconography`: 导航 rail 的图标映射去掉 `DownloadOutlined`（媒体库下载按钮的图标保持不变）。
- `desktop-ui-package`: UI 文档清单去掉 `downloads.html`。
- `desktop-browser-copilot`: copilot 面板可用目的地列表去掉「下载」。
- `desktop-options-console`: 主题「Home shell remains dark」场景去掉下载分区。
- `desktop-capture-agent`: 非 Home 目的地列表去掉「下载」。
- `desktop-browser-shell`: 新增网页下载使用平台保存对话框、且不由应用记录下载状态的要求。

## Impact

- `packages/ui`：删除 `src/sections/downloads/`、`pages/downloads.html`、`test/downloads.test.ts`；修改 `vite.config.mts`、`src/shell/Shell.tsx`、`src/bridge/types.ts`、`src/styles/pages.css`。
- `packages/desktop`：修改 `src/window/layout.ts`、`src/browser/app-routes.ts`、`src/ipc/contract.ts`、`src/preload.ts`、`src/main.ts`。
- 验收脚本/测试：`scripts/check-renderer-build.mjs`、`scripts/check-app-tabs.mjs`、`scripts/check-console-acceptance.mjs`、`test/app-routes.test.ts`。
- 文档：`README.md`、`ARCHITECTURE.md`、`packages/desktop/README.md`。
- 不变：媒体库下载/导出、捕获侧 `re-download`、`IPC.download`。
