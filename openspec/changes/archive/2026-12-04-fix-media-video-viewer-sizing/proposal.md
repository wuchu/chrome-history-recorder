# 修复媒体详情弹窗视频播放器初始尺寸过小

## Why

桌面媒体库（`packages/ui`）的详情弹窗打开视频时，播放器在用户按下播放前只显示为缩略图大小（约 200×270），远小于查看区域，观感上像"坏掉了"。

根因已在 Electron 43.8.13（与项目所用 Chromium 版本一致）中复现：当 `<video>` 带有 `poster` 且没有显式尺寸时，Chromium 以 poster 的固有尺寸（这里是 medium 缩略图，200px 宽）作为元素布局盒，`loadedmetadata` 之后**不会**按视频固有宽高比重排；只有真正播放并绘制出首帧后才跳变为正确尺寸。关闭再打开会再次回到小尺寸。extension 的 media-browser 详情组件是同一份代码的拷贝，存在完全相同的问题。

## What Changes

- 媒体详情弹窗的视频播放器改为由 `videoWidth`/`videoHeight` 显式驱动布局尺寸：在 `onLoadedMetadata` 后按"视频固有宽高比 + 查看区可用尺寸"计算适配尺寸，不再让 poster 决定布局盒。
- 保留 poster 作为未播放状态下的预览图，并在修复后以播放器实际尺寸显示（与图片查看器的"自然尺寸、受查看区约束"一致）。
- 详情弹窗的 poster 改用 `large`（400px）缩略图，减少放大显示后的模糊；`thumbnail-generation` 已保证该尺寸可按需生成。
- 同步修复 extension 的 `media-browser` 详情组件（与 desktop UI 各自维护一份，不共享代码）。
- 不修改图片查看器、缩略图网格或任何存储/传输行为；不新增运行时依赖。
- 验证与调试严格限定在 `development` / `test` profile 与临时 `BMR_HOME`，使用合成媒体样本，不读取、不修改任何真实数据（`~/.vfs-workspace`、`<home>/production`、legacy Electron userData）。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `video-preview-player`: 明确视频播放器的布局要求——元数据可用后立即按视频固有尺寸与查看区约束排布，即使尚未开始播放；poster 只作为视觉预览，不得决定播放器布局盒；缩略图预览需按播放器尺寸等比展示。

## Impact

- 代码：`packages/ui/src/console/media/components/MediaDetail.tsx`、`MediaDetail.module.css`；`packages/extension/src/entrypoints/media-browser/components/MediaDetail.tsx`、`MediaDetail.module.css`（extension Options 与 media-browser 共用该组件，一并覆盖）。
- 无 API、协议、数据库或配置变更；无数据迁移。
- 验证：`pnpm test`（Node 环境单测）；手动 UI 验证使用 `BMR_PROFILE=development`（或 `test`）与临时 `BMR_HOME` 搭建的合成媒体库，截图对比修复前后首屏尺寸。
