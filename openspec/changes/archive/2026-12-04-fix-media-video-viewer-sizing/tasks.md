# 实施任务：媒体详情视频播放器尺寸修复

## 1. 安全准备（数据隔离）

- [x] 1.1 创建临时数据根目录并确认隔离：`export BMR_HOME="$(mktemp -d)"`，设置 `BMR_PROFILE=development`；核对启动日志中的 workspace 指向该临时目录，而非 `~/.vfs-workspace` 或任何 `production` 路径
- [x] 1.2 用 ffmpeg 生成合成测试素材（横屏、竖屏、极低分辨率各一个 MP4，使用 testsrc/色块内容），并通过开发环境的 upload 接口写入临时工作区；不使用任何真实捕获视频
- [x] 1.3 确认缩略图端点可生成 small/medium/large 三档（`/files/:hash/thumbnail?size=large` 返回 200），为后续验证做准备

## 2. Desktop UI 实现（`packages/ui`）

- [x] 2.1 在 `MediaDetail.tsx` 的视频分支新增 `videoAspect` state：`onLoadedMetadata` 读取 `videoWidth/videoHeight`，两者均大于 0 时记录比例；`item` 变化时重置（并入现有重置 effect）
- [x] 2.2 视频元素在比例可用时应用 `styles.videoSized` 类，并通过内联样式设置 `--video-ar: "<w> / <h>"`；元数据不可用时保持兜底样式
- [x] 2.3 给 `<video>` 增加 `key={item.hash}`，确保上一项/下一项导航时重建媒体元素
- [x] 2.4 详情弹窗 poster 改为 `buildVfsThumbnailUrl(item.hash, 'large')`（保留对 `item.thumbnailUrl` 的合理回退），网格/列表仍使用 medium
- [x] 2.5 在 `MediaDetail.module.css` 为 `.viewerStage` 增加 `container-type: size`；新增 `.videoSized` 规则：`width: min(100cqw, calc(100cqh * var(--video-ar))); aspect-ratio: var(--video-ar);`，并保留 `.video` 的 `max-width/max-height: 100%` 兜底
- [x] 2.6 处理 `videoWidth/Height` 为 0（仅音轨/元数据异常）的场景：不应用 `.videoSized`，不出现布局抖动或横向溢出

## 3. Extension 同步修复（`packages/extension`）

- [x] 3.1 将第 2 组等价改动应用到 `packages/extension/src/entrypoints/media-browser/components/MediaDetail.tsx`（两份实现各自维护，不互相 import）
- [x] 3.2 将对应 CSS 规则应用到同目录 `MediaDetail.module.css`
- [x] 3.3 确认 extension Options 页与 media-browser 页共用该组件后，两处行为一致（构建通过即可，不在真实浏览器数据上验证）

## 4. 自动化测试

- [x] 4.1 若抽离"按固有尺寸与查看区计算比例/适配"纯函数，则新增 Vitest 单测（Node 环境、合成数值），覆盖横屏、竖屏、小于查看区、尺寸为 0 的分支；否则记录为手动验证项
- [x] 4.2 运行 `pnpm test`，确认既有套件全绿
- [x] 4.3 运行 `pnpm lint` 与 `pnpm format:check`，保持零告警/零格式差异

## 5. 手动 UI 验证（仅临时环境、合成素材）

- [x] 5.1 启动 desktop UI（`pnpm dev:desktop:ui`，配合第 1 组的 `BMR_HOME`/`BMR_PROFILE`），打开视频详情：未播放时播放器即为正确大小（例如 1440×946 视频在常规窗口下接近查看区高度），而非 200px 缩略图大小
- [x] 5.2 验证 poster 以播放器尺寸等比展示；播放后首帧正常接替 poster，无尺寸跳变；暂停后再继续播放保持尺寸
- [x] 5.3 验证上一项/下一项在横屏与竖屏视频之间切换时，尺寸与比例立即更新，无残留
- [x] 5.4 调整窗口大小、展开/收起侧栏，验证播放器随查看区按比例重算
- [x] 5.5 在 ≤720px 窄屏布局下验证：视频不塌陷、不溢出，元数据面板不被挤出可用区域；若 `container-type: size` 导致回归，按 design.md 方案 E 切换为 JS 适配尺寸并复测
- [x] 5.6 回归图片查看器与缩略图网格：行为与改动前一致
- [x] 5.7 用不支持的编码（如本机无法播放的 HEVC 合成样本）确认降级提示仍正常显示

## 6. 收尾

- [x] 6.1 删除第 1 组的临时 `BMR_HOME` 与合成素材，确认未在 `~/.vfs-workspace`、`production` 或仓库中留下任何测试文件
- [x] 6.2 复查 git diff：仅包含两份 MediaDetail 组件/CSS 及新增单测，不含截图、真实媒体或无关改动
- [x] 6.3 在变更说明中记录验证结论（尺寸数据、窄屏与回退方案情况），供 `openspec archive` 使用
