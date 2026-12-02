## Why

桌面窗口目前使用 macOS 原生标题栏：约 28px 的高度只承载系统标题和交通灯，无法被应用 UI 使用；同时右侧 Chat 列顶部还留着 44px 空白，Chat 开关以悬浮按钮形式压在内容之上。顶栏右侧、内容区和 Chat 列都没有用满窗口空间。

把窗口改为自定义 titlebar（保留原生交通灯），在窗口顶部用一条全宽 title band 预留交通灯位置并承载标签条 / 分区标题 / Chat 开关，可以让 chrome 一直延伸到窗口顶边，右侧区域获得完整的宽度和高度。

## What Changes

- macOS `BaseWindow` 改为自定义标题栏：`titleBarStyle: 'hiddenInset'` + `trafficLightPosition`，保留系统交通灯及其红灯/黄灯/绿灯行为。
- 新增全宽 title band（44px），横跨整个窗口：
  - 左侧约 80px 为交通灯预留区，仅用于拖拽窗口，不放置可交互控件。
  - 首页：band 承载现有页面标签条与新建标签按钮。
  - 非首页：band 承载当前分区标题，替代现有独立 section header。
  - band 最右侧承载全局 Chat 开关，替代当前 `top: 8 / right: 12` 的悬浮按钮。
  - band 背景为窗口拖拽区（`-webkit-app-region: drag`）；所有标签、按钮、输入框必须 `no-drag`。
- 布局整体上移：导航 rail 与 Chat 列从 band 下沿开始；移除 Chat 列现有的 44px 顶部空白；Home 内容 top 保持 96px（band 44 + 地址行 52），非 Home 内容 top 由 44px 的原 section header 改为 44px 的 band；页面、分区与 Chat 相对原生标题栏时代整体多出约 28px 高度。
- 原生全屏时交通灯隐藏，band 收缩交通灯预留区并从窗口左缘开始；退出全屏恢复预留。
- 设置 `BaseWindow` 背景色，避免自定义 chrome 首屏白闪。
- 自定义 chrome 仅针对 macOS（当前唯一打包目标）；其他平台保留标准 frame，不启用交通灯预留。
- 更新 layout 常量、单元测试和桌面架构文档。

**BREAKING**（窗口外观，用户可见）：窗口不再显示原生标题栏与系统标题文本；页面、分区和 Chat 的顶部起点整体上移。标签行为、分区路由、Chat 内容和捕获面板行为不变。

## Capabilities

### New Capabilities

- `desktop-window-chrome`: 定义桌面窗口的自定义标题栏、交通灯预留区、全宽 title band、拖拽/非拖拽区域、布局上移和全屏行为。

### Modified Capabilities

- `desktop-browser-shell`: top bar 改为窗口级 title band；Chat 开关从悬浮控件移入 band；Chat 列与内容区顶部起点随标题栏上移。

## Impact

- `packages/desktop/src/main.ts`：`BaseWindow` 构造选项（`titleBarStyle`、`trafficLightPosition`、背景色）、全屏事件、可选的窗口 chrome 广播。
- `packages/desktop/src/window/layout.ts`：新增 `TITLEBAR_HEIGHT`，非 Home `contentTop` 改为 44；Home 顶部预算保持 96。
- `packages/desktop/src/ipc/contract.ts` / `preload.ts`：若做全屏预留收缩，需要新增 fullscreen 状态事件。
- `packages/ui/src/shell/Shell.tsx` / `packages/ui/src/styles/shell.css`：title band 组件、标签条/分区标题/Chat 开关迁移、drag/no-drag、rail 与 Chat 顶部偏移。
- `packages/desktop/test/layout.test.ts`：更新 section 顶部常量断言。
- 文档：`ARCHITECTURE.md`、`packages/desktop/README.md` 的窗口组成说明。
