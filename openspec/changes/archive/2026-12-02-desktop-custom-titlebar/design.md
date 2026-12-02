## Context

桌面主进程在 `packages/desktop/src/main.ts` 用单个 `BaseWindow` 承载全部 UI：一个铺满窗口的受信任 `chromeView`（导航 rail、顶栏、右侧 Chat 列、模态层），以及按 `computeLayout()` 计算出的 rect 叠加的页面 view、分区 view 和底部捕获浮层。

当前窗口使用 `BaseWindow` 默认的 macOS frame：

- 原生标题栏约 28px，只显示窗口标题和交通灯，不能承载应用 UI；chrome 从标题栏下方开始。
- Home 顶栏 96px = 34px 标签条 + 62px 地址行；非 Home section header 44px。
- Chat 列实际规则是 `top: 0; padding-top: 44px`，顶部 44px 是空的；Chat 开关是 `top: 8 / right: 12` 的悬浮按钮，叠在内容之上。
- `chromeView` 覆盖整个窗口，页面/分区 view 是后添加的原生子 view，只占据 `content` rect；因此自定义标题栏只能画在 chrome view 的裸露区域，不能覆盖网页。
- 当前打包目标只有 macOS arm64（`packages/desktop/electron-builder.yml`）。

约束：

- 交通灯约 52px 宽，需要约 80px 的预留宽度；折叠导航只有 56px，交通灯不可能只放进 rail。
- 页面 view 的 bounds 由 `computeLayout()` 统一下发，任何顶部高度变化必须同步到常量与单测。
- 标签行为、分区路由、Chat 内容、捕获面板行为在本变更中保持不变。

## Goals / Non-Goals

**Goals:**

- macOS 窗口使用自定义标题栏（`hiddenInset`），保留原生交通灯和窗口行为。
- 一条 44px 全宽 title band 横跨窗口顶部，左侧预留约 80px 交通灯区域。
- Home 的标签条、非 Home 的分区标题、全局 Chat 开关都进入 title band。
- 导航 rail、Chat 列、内容区从 band 下沿开始，回收原生标题栏约 28px 高度。
- band 可拖拽窗口；所有交互控件明确 `no-drag`。
- 原生全屏时收缩交通灯预留；退出全屏恢复。
- 保持布局公式可预测、可单测。

**Non-Goals:**

- 不改变标签模型、分区路由、Chat 内容、捕获面板、下载或 agent 行为。
- 不为 Windows/Linux 设计自定义 chrome；它们继续使用标准 frame。
- 不做多窗口、标签拖拽排序、窗口透明或圆角定制。
- 不调整主题、配色或 Chat 列宽度。

## Decisions

### D1. 使用 `titleBarStyle: 'hiddenInset'`，而不是 `frame: false`

`BaseWindow` 构造时在 macOS 上设置：

```ts
{
  titleBarStyle: 'hiddenInset',
  trafficLightPosition: { x: 16, y: 16 },
  backgroundColor: '#181818',
}
```

理由：`hiddenInset` 保留原生交通灯、窗口阴影、缩放边缘、圆角与原生全屏行为；`frame: false` 会失去原生窗口控件，需要自己实现红黄绿按钮；`titleBarOverlay` 只适用于 Windows/Linux。

44px band 内，交通灯 12px 高、`y: 16` 恰好垂直居中；`x: 16` 起，灯组约 52px 宽，右边缘到 68px，预留 80px 留下约 12px 呼吸空间。定义为 `TRAFFIC_LIGHT_RESERVE_WIDTH = 80`。

*需要实测：* 不同 macOS 版本的交通灯尺寸可能略有差异；`hiddenInset` 下 `getContentSize()` 是否等于整个窗口也需要确认（见 Risks）。

### D2. 一条全宽 `TitleBand`，而不是给现有标签条加左内边距

选择全宽 band 的理由：

- 交通灯需要 80px，而折叠 rail 只有 56px；只要 band 横跨全窗，预留区就不必和 rail 宽度绑定。
- band 可以直接使用原先不可用的原生标题栏高度，右侧标签/标题/开关获得完整宽度。
- 统一 Home 标签条（34px）与非 Home section header（44px）为同一条 44px chrome 顶栏，减少两套顶部结构。

被否掉的备选：

- 把交通灯塞进 rail 顶部：折叠 rail 必须加宽到约 80px，横向内容损失 24px，且标签条、地址行、rail 需要重新对齐。
- 保留原生标题栏，只给标签条加 padding：没有回收 28px，交通灯仍在系统栏里，右侧可用面积不增加。
- band 38px + 地址行 58px：多拿 6px，但与非 Home 现有 44px 高度不一致，视觉对齐更差。

### D3. 布局常量与各区域起点

新增/调整：

```ts
export const TITLEBAR_HEIGHT = 44;
export const TRAFFIC_LIGHT_RESERVE_WIDTH = 80;
export const TOOLBAR_HEIGHT = 96; // Home: 44 band + 52 address row
export const SECTION_HEADER_HEIGHT = TITLEBAR_HEIGHT; // 兼容别名
```

- Home `contentTop = 96`：band 44 + 地址行 52。
- 非 Home `contentTop = 44`：band 即 section header。
- CSS：`--titlebar-height: 44px`、`--traffic-light-reserve: 80px`；`#nav-rail` 和 `#sidebar` 的 `top: 44px`；`#sidebar` 删除 `padding-top: 44px`；`#toolbar` 变为 `top: 44px; height: 52px`，只保留地址行。
- Chat 列从 band 下沿开始，Chat 内容从 44px 起（原来绝对位置约 72px），页面/分区内容也各上移约 28px。
- 捕获浮层仍锚定内容区底部，`availableHeight = height - TOOLBAR_HEIGHT` 不变。

### D4. 拖拽区域与 `no-drag`

- `.title-band` 设置 `-webkit-app-region: drag; user-select: none;`。
- band 内的标签、标签关闭按钮、新建标签、Chat 开关、分区标题中的可交互元素全部 `-webkit-app-region: no-drag`。
- 交通灯预留区只用于拖拽，不放任何控件。
- 地址行（`#toolbar`）保持原样，不设为拖拽区，避免扩大 `no-drag` 审计面。
- 实测 Electron 43 的 drag 区域不会把双击传给原生窗口 zoom，因此由 renderer 在 band 上显式处理 `dblclick`：调用 `desktop:window-toggle-zoom`，主进程执行 `isMaximized() ? unmaximize() : maximize()`。双击落在 `.tab`、按钮、输入框或 Chat 开关上时必须忽略。

风险：drag 区域会吞掉子元素的点击与文本选择；必须逐个检查 band 内控件。

### D5. Chat 开关进入 band

把 `#global-controls` 从固定悬浮层移到 title band 右端，保持“窗口右上角固定控件”的语义：

- Chat 打开或关闭时位置不变，始终在 band 最右侧。
- 标签条预留右侧空间，避免标签滚动到开关下方。
- Chat 列从 band 下沿开始，删除原来的 44px 顶部空白；ChatPanel 自己的 12px 内边距保留。

### D6. 原生全屏时收缩预留区

主进程监听 `enter-full-screen` / `leave-full-screen`，向 chrome view 广播窗口 chrome 状态：

```ts
type WindowChromeState = {
  fullscreen: boolean;
  customTitlebar: boolean; // macOS hiddenInset 时为 true
};
```

新增 `EVENTS.windowChrome`（例如 `desktop:window-chrome`）和 preload 订阅方法。Shell 根据状态切换 `body.window-fullscreen` 与 `body.custom-titlebar`；全屏时 `--traffic-light-reserve: 0px`，band 从窗口左缘开始。首次加载时主动发送一次当前状态，避免初始类名缺失。

备选：始终保留 80px。被否：全屏下交通灯隐藏，80px 成为死区。

### D7. 平台回退与首屏背景

- `process.platform === 'darwin'` 时启用 `hiddenInset`；其他平台保留标准 frame，`customTitlebar` 为 false，band 仍作为应用顶栏渲染，只是不启用交通灯预留。
- 当前只打包 macOS；非 macOS 仅用于开发，不承诺视觉收益。
- `BaseWindow` 的 `backgroundColor` 设为 `#181818`（与 `--panel` 一致），避免内容未绘制时顶部出现白闪。

### D8. 移除独立 section header

- 删除 `#section-header`，把分区标题渲染进 band；Home 标签条也从 `#toolbar` 移入 band。
- `#toolbar` 只剩下地址行（52px）；`TOOLBAR_HEIGHT = 96` 作为 Home 的总顶部高度保留。
- `SECTION_HEADER_HEIGHT` 保留为 `TITLEBAR_HEIGHT` 的别名，减少对现有 import 的破坏。

## Risks / Trade-offs

- **`getContentSize()` 语义不确定** → 实现前先做一个最小 spike：在 `hiddenInset` 下确认内容区是否覆盖整个窗口；若不是，改用 `getContentBounds()` / `getBounds()` 并相应调整 `layout()`。
- **drag 区域吞点击** → 对 band 内每个控件加 `no-drag`，并手动验证标签切换、关闭、新建、Chat 开关、地址输入。
- **交通灯尺寸随 macOS 版本变化** → 使用显式 `trafficLightPosition`，按 80px 预留并在目标 macOS 版本上目检；必要时把预留提高到 84px。
- **全屏状态初始值缺失** → 页面加载后主动拉取一次 `windowChrome` 状态；监听事件后再切换类名。
- **首屏白闪** → 设置 `BaseWindow` 背景色，并确认 chromeView 默认背景与 `--panel` 一致。
- **非 macOS 出现“原生栏 + band”双层顶栏** → 明确不在本变更解决；非 macOS 不是发布目标。
- **失去系统标题文本** → 窗口的 `BaseWindow` title 仍保留，Mission Control/辅助功能仍能识别；不在 UI 中显示。
- **布局单测失效** → 更新 `packages/desktop/test/layout.test.ts` 的 section 顶部断言，并补充 Home 顶部仍为 96 的断言。

## Migration Plan

- 无数据迁移，无持久化状态变化。
- 实现顺序：窗口选项与状态广播 → 布局常量 → title band 结构 → CSS 偏移与拖拽 → 全屏与平台回退 → 单测与文档。
- 回滚：恢复 `BaseWindow` 构造选项、`layout.ts` 常量与 `shell.css` 的顶部规则即可；不涉及存储或协议版本。
- 手动验证清单：标签切换/关闭/新建、Chat 开合、rail 折叠/展开、四个分区切换、窗口拖拽、双击缩放、原生全屏进出、地址输入焦点、捕获面板开合。

## Open Questions

- band 内的标签是底部对齐还是垂直居中？倾向 32px 标签底部对齐，由 band 的底边作为分隔线；视觉验证后定。
- 全屏时预留区收缩到 0 还是保留 12px 左侧拖拽边距？先按 0 实现，再目检。
- Chat 列顶部是否需要在 band 中显示 “Chat” 文案？当前不要求，band 右端只放开关。
