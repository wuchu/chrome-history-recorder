## Context

桌面应用是一个 Electron 浏览器壳：Home 承载 page tabs（`persist:web`），媒体库/下载/标签/任务/设置是 `persist:ui` 上的 trusted section views。下载分区是 P8.3 的浏览器壳对齐项，只消费 `SHARED_PARTITION`（以及 agent partition）上的 `will-download` 事件：

- `beginDownload()` 把文件静默写入 `app.getPath('downloads')`，生成唯一文件名，并把进度写入内存 `downloadStates`。
- DownloadsPage 通过 `onDownloads` 显示进度、取消、打开、显示和清除。
- `downloadStates` 只在内存中，重启即空。

同时，用户真正使用的下载路径不经过它：

- 媒体库单条下载：`downloadMedia()` → `IPC.download` → `media://` 分支 → `dialog.showSaveDialog` + `copyFile`。
- 批量导出：`exportMedia()` → 客户端 zip → `<a download>` → Electron 默认保存对话框（`persist:ui` 没有 `will-download` handler）。

因此该分区与产品主流程错位：它追踪的是浏览网页时的杂项文件，而不是媒体库工作流，实际使用率很低。继续保留会占用 rail 槽位、IPC 契约、preload 暴露面、一个 WebContentsView 和一组验收脚本。

## Goals / Non-Goals

**Goals:**

- 完全移除「下载」分区、下载管理器和相关 IPC/类型，不留下死代码。
- 网页触发的下载保持可预期行为：使用平台保存对话框，用户可取消。
- 保留媒体库单条下载与批量导出，行为不变。
- 更新规范、文档和验收脚本，使 `pnpm test` / 构建检查通过。

**Non-Goals:**

- 不改 `IPC.download` 的 `media://` 分支，也不改批量导出。
- 不把网页下载改存到媒体库（这是另一个产品决策）。
- 不引入下载历史持久化或下载中心替代品。

## Decisions

### D1. 直接删除，而不是改造成下载中心

**选择**: 删除分区、管理器和全部相关契约。

**理由**: 它现有的价值几乎全部来自「给网页下载一个反馈面」。如果要做下载中心，需要把媒体库下载/导出也接进来、持久化历史、加完成提示，这是新功能而不是修复；当前产品定位是捕获工具，不值得为一个低使用率的分区扩张。

**替代方案**: 保留页面并把媒体库下载收编进去（我之前评估的 Option A）。改动面更大，且会把「媒体库保存」和「浏览网页下载」两种语义混在同一个列表里。

### D2. 网页下载回到 Electron 默认保存对话框

**选择**: 删除 `installDownloadHandler` 与 `will-download` 监听。不再调用 `item.setSavePath`。

**理由**: Electron 在没有 `will-download` handler、也没有 `session.setDownloadPath` 时，默认会弹平台保存对话框。这样用户对每次下载有明确的确认和路径选择，也不会再出现「点了没反应、文件静默进了 ~/Downloads」的问题。

**注意**: 如果未来某处调用了 `session.setDownloadPath`，默认行为会变成静默保存；实现时应避免新增这类配置。

### D3. 保留 `IPC.download`，只删除下载管理器

**选择**: 保留 `desktop:download` handler 及 `downloadMedia()`。

**理由**: 媒体库单条下载依赖 `media://` 分支的保存对话框 + 文件复制，它与浏览器下载管理器无关。把二者一起删会破坏媒体库核心功能。

### D4. 快捷键从 1..6 收缩为 1..5

**选择**: `Shell.tsx` 的分区快捷键数组去掉 `downloads`。

**理由**: 数组顺序即 rail 顺序。删除后 1=首页、2=媒体库、3=标签、4=任务、5=设置；不再保留空位，避免 6 变成无效按键。

## Risks / Trade-offs

- **网页批量下载会连续弹保存对话框** → 这是浏览器默认行为，可接受；若后续发现目标站点经常触发多文件下载，再考虑轻量 toast 或重新引入管理器。
- **删除 `will-download` 后，右键「保存图片」的行为变化** → 之前静默落盘 + 下载页可见，现在弹保存对话框。需要在验收时手动确认。
- **IPC/类型删除可能遗漏调用点** → 通过 TypeScript 编译、`pnpm test` 和三个验收脚本兜底；保留 `IPC.download` 避免误删媒体库路径。
- **规范中仍有「下载」字样** → 用 delta spec 移除相关 requirement/scenario，并在归档前检查 `openspec validate`。

## Migration Plan

1. 先删 UI 分区与导航引用，再删 desktop 下载管理器与 IPC，保证 typecheck 逐步收敛。
2. 更新验收脚本和测试，删除 `downloads.html` 的期望。
3. 更新 README/ARCHITECTURE/desktop README。
4. 运行 `pnpm test`、`pnpm lint`、`pnpm format:check`、`pnpm build:ui` 及 renderer 检查脚本。
5. 手动验证：rail 五项、快捷键 1..5、网页下载弹保存对话框、媒体库单条下载与批量导出仍正常。

## Open Questions

（无）
