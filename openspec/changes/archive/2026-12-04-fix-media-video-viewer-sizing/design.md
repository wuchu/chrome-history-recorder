# 设计：媒体详情视频播放器尺寸修复

## Context

桌面媒体库详情弹窗（`packages/ui/.../MediaDetail.tsx`）的视频分支当前写法：

```tsx
<video
  src={imageUrl}
  poster={item.thumbnailUrl || buildVfsThumbnailUrl(item.hash, 'large')}
  className={`${styles.video} ${imageLoaded ? styles.loaded : ''}`}
  controls
  preload="metadata"
  ...
/>
```

CSS 仅给 `.video` 设置了 `max-width/max-height: 100%`，没有显式尺寸。

在项目所用的 Electron 43.8.13（Chromium 146）中，用同一份 CSS 做的隔离复现（合成媒体、临时目录）结论：

| 场景 | `loadedmetadata` 后尺寸 | 开始播放后 |
| --- | --- | --- |
| 带 `poster`（现状） | 200×270（缩略图固有尺寸） | 1199×788 |
| 无 `poster` | 1321×868（按视频尺寸正确适配） | 保持 |
| `loadedmetadata` 时移除 `poster` | 立即 1321×868 | 保持 |
| 强制 reflow / 重新挂载元素 | 无效 | — |

即：**poster 的固有尺寸决定了 `<video>` 的布局盒，且 Chromium 在元数据到达后不会重排，直到播放绘制首帧才更新**。这就是"打开（未播放）时很小、播放后突然变大"的原因；重新打开会再次变小。`packages/extension` 的 media-browser 详情组件是同一份代码的拷贝，问题相同，Options 页面也复用它。

查看区在细节上需要同时满足：桌面布局（`.viewerStage` 100%×100%，padding 56/24/24）与窄屏布局（`.content` 纵向排列、`.viewerStage` `flex: 1 1 0`、padding 56/12/10）。缩略图尺寸档位为 small/medium/large = 100/200/400px，medium 用于网格，`large` 由 VFS 按需生成并缓存。

数据安全约束（AGENTS.md）：调试与验证只能使用 `development` / `test` profile 与临时 `BMR_HOME`，不得读取或修改 `~/.vfs-workspace`、`<home>/production` 或 legacy Electron userData。

## Goals / Non-Goals

**Goals:**

- 未播放（暂停）状态下，播放器立即按视频固有宽高比和查看区可用尺寸显示为正确大小。
- 保留缩略图作为未播放预览，且预览按播放器实际尺寸等比展示。
- 行为与图片查看器一致：不超过查看区、保持宽高比、不放大到超过查看区。
- desktop `packages/ui` 与 extension `media-browser` 两份组件行为一致。
- 修复过程不接触任何真实用户数据。

**Non-Goals:**

- 不改缩略图网格、VFS 服务、HTTP/`media://` 协议。
- 不引入自定义播放器控件、转码或流媒体能力。
- 不为 Chromium 行为写 workaround 的长期兼容层；显式尺寸本身就是稳定行为。
- 不处理与本 bug 无关的图片查看器行为。

## Decisions

### 1. 用视频固有比例驱动布局，而不是让 poster 决定尺寸（方案 A，采用）

在 `MediaDetail` 中：

- `onLoadedMetadata` 读取 `videoWidth`/`videoHeight`，两者均 > 0 时记录宽高比（React state），并在元素上应用"已定尺寸"样式类。
- `.viewerStage` 设 `container-type: size`；视频尺寸规则：

  ```css
  .video {
    max-width: 100%;
    max-height: 100%;
  }

  .videoSized {
    width: min(100cqw, calc(100cqh * var(--video-ar)));
    aspect-ratio: var(--video-ar);
  }
  ```

- `--video-ar` 以 `"<w> / <h>"` 形式内联；容器查询单位取 `.viewerStage` 内容盒，与 `max-*` 的百分比基准一致。
- 元数据未就绪或 `videoWidth` 为 0 时不应用 `.videoSized`，由 `max-width/max-height` 兜底；元素在 `loadeddata` 前保持 `opacity: 0`，不会闪现错误尺寸。
- 窗口缩放、侧栏开合、窄屏布局切换由 CSS 自动重算，无需 resize 监听。

验证数据（同环境）：查看区内容盒 1352×788，视频 1440×946 → `min(1352, 788×1.522)` = 1199×788，与 `aspect-ratio` 组合后盒体精确适配。

备选方案与取舍：

- **B. `loadedmetadata` 后移除 poster**：尺寸立即正确，但实测暂停画面变为全黑，失去"第一帧前的可视预览"；若要保留预览仍需 JS/额外图层，复杂度与 A 相当而体验更差。不采用。
- **C. 去掉 poster + 独立 `<img>` 缩略图层**：隔离测试中 wrapper 布局盒为 1352 宽而视频内容为 1199 宽（盒子与内容不重合），需要额外处理尺寸继承，复杂度更高。不采用。
- **D. `width:100%; height:100%; object-fit: contain`**：元素盒铺满整个查看区，原生控制条贴查看区底部、圆角与阴影覆盖整块区域，与图片查看器"自然尺寸、受约束"的一致性原则不符。不采用。
- **E. JS 测量适配尺寸 + `ResizeObserver`**：隔离测试同样正确（1199×788），但需要额外 resize 监听、清理与边界处理。**保留作为回退方案**：若 `container-type: size` 的 size containment 对窄屏（≤720px，`.viewerStage` 为 `flex: 1 1 0`）造成塌陷或回归，则切换为 E。

### 2. 详情弹窗 poster 使用 large 缩略图

- 现在 `item.thumbnailUrl` 是 `normalizeMediaItem` 生成的 medium（200px）地址，放大到播放器尺寸后偏糊。
- 详情弹窗改用 `buildVfsThumbnailUrl(item.hash, 'large')`（400px）。VFS 的缩略图端点按需生成并落盘缓存，300/400 档位无需预生成。
- 网格与列表继续使用 medium，避免额外解码开销。
- 若 large 生成失败（如极端损坏文件），poster 缺失只影响预览观感，不影响布局（尺寸由元数据驱动）。

### 3. 每个媒体项使用独立 `<video>` 元素

给 `<video>` 加 `key={item.hash}`：上一项/下一项导航时强制重建媒体元素，避免旧 `src` 的固有尺寸、比例变量和播放状态残留；同时保留现有 `item` 变化时重置 `imageLoaded/videoError/detailsOpen` 的 effect，并新增比例 state 的重置。

### 4. 两份组件同步修复

- `packages/ui/src/console/media/components/MediaDetail.{tsx,module.css}`
- `packages/extension/src/entrypoints/media-browser/components/MediaDetail.{tsx,module.css}`

仓库约定两个包不得互相引用，各自维护实现；改动保持相同语义。

### 5. 不引入数据风险

- 新增单测只覆盖可抽离的纯函数（如"按固有尺寸与查看区计算适配尺寸/比例"），运行在既有 Vitest Node 环境，使用合成数据。
- 手动验证：用临时 `BMR_HOME` 启动 `BMR_PROFILE=development`，通过 UI 导入/生成合成测试视频（如 ffmpeg 生成的色块视频），不使用任何真实捕获内容；验证完成后删除临时目录。
- 不将任何真实媒体截图或文件提交到仓库或 OpenSpec 工件。

## Risks / Trade-offs

- [Chromium 未来修复 poster 行为，显式尺寸多余] → 无副作用，保持确定性布局，不依赖浏览器缺陷是否存续。
- [`container-type: size` 的 size containment 可能影响窄屏布局] → 任务中明确验证 ≤720px 布局；若回归，改用方案 E（已隔离验证可工作）。
- [large 缩略图首次请求触发服务端帧提取，略有延迟] → 视频元素在 `loadeddata` 前不显示，且仅详情弹窗使用；可接受。
- [带旋转元数据的视频：`videoWidth/Height` 与存储分辨率不同] → Chromium 返回的是展示尺寸，按此计算比例即为用户看到的方向，行为正确。
- [poster 缺失时暂停画面为黑色] → 仅出现在缩略图生成失败等边缘情况；尺寸仍正确，不阻塞播放。
- [窄屏下视频与元数据面板的纵向空间分配] → 现在视频高度按比例参与布局，需确认不把元数据面板挤出；任务中纳入手动检查。

## Migration Plan

纯前端改动，无需数据迁移。随下一次桌面端构建发布；回滚即还原对应组件与 CSS 提交。

## Open Questions

- 无。若实现阶段发现容器查询方案在窄屏下不稳定，按既定回退方案切换为 JS 适配尺寸。

## Verification Results

验证环境：Electron 43.8.13（与桌面端一致），临时 `BMR_HOME`、`BMR_PROFILE=development`，VFS 后端 workspace 位于临时目录（启动日志确认 `[DEVELOPMENT]`），素材为 ffmpeg 合成的 testsrc 视频（1440×946、720×1280、160×90、MPEG-2/640×360）与 1200×800 JPEG。真实 media 组件（`packages/ui` 的 `MediaDetail`）与真实 CSS 模块在隔离窗口中渲染，后端为真实本地 VFS 实例。

| 场景 | 查看区内容盒 | 播放器（暂停、未播放首帧） | 结论 |
| --- | --- | --- | --- |
| 横屏 1440×946（1440×900 窗口） | 1392×820 | 1248.2×820 | 首次打开即为正确大小；播放中/暂停后尺寸不变 |
| 竖屏 720×1280 | 1392×820 | 461.25×820 | 上一项/下一项切换立即更新比例，无残留 |
| 极小 160×90 | 1392×820 | 1392×783 | 按比例适配，无溢出 |
| 窄屏 600×800（横屏） | 576×624.8 | 576×378.4 | 未塌陷；元数据面板完整位于视口内（y=690.8，高 97.2） |
| 窄屏 600×800（竖屏） | 576×624.8 | 351.4×624.8 | 同上；未触发 JS 回退方案 |
| 图片 1200×800 | 1392×820 | — | 图片查看器行为与改动前一致 |
| MPEG-2 视频（Chromium 不支持） | 1392×820 | — | 显示“该视频格式暂不支持”，无溢出 |

- poster 请求均为 `?size=large`，播放前以播放器尺寸等比展示，播放后首帧原地接替，无尺寸跳变。
- 窗口缩放后播放器按查看区重算（宽屏 ↔ 窄屏往复验证）；`container-type: size` 未引发窄屏回归，无需启用方案 E。
- 自动化：`pnpm test` 137 个文件 / 1557 项通过（3 项跳过）；`pnpm lint` 0 error（8 个既存 warning，均不在本次改动文件）；`pnpm format:check` 通过；`ui` 与 `extension` 构建通过。
