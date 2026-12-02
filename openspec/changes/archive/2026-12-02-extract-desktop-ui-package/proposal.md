## Why

桌面端的 UI 目前散落在三处：`packages/desktop/renderer` 下的 5 个无类型 vanilla JS 页面、一个已经 React 化的 Copilot 岛，以及通过 `options://` 嵌入的 extension Options 页面。它们共享两套 preload 桥、各自的 CSP 和一份 1000+ 行的全局 CSS，却没有统一的类型、构建和组件边界。这导致桌面 UI 难以测试、无法复用，并且让桌面继续依赖 extension 才能提供媒体库/设置等核心界面。

现在需要把桌面 UI 收敛成独立的 `packages/ui` 包：React + TypeScript + Ant Design，统一承载所有桌面 UI HTML 与前端代码。完成拆包后，媒体库瀑布流和 extension Options 的去嵌入才有干净的落点。

## What Changes

- 新增 workspace 包 `ui`：React 18 + TypeScript + Ant Design，使用 Vite 多页/多入口构建。
- 把 `packages/desktop` 中所有 UI HTML 迁入 `packages/ui`：
  - 信任壳：`index.html` + `app.js` + `styles.css`
  - 分区页：`library.html`、`downloads.html`、`desktop-settings.html`
  - 捕获面板：`capture.html`
  - 静态页：`static/start.html`、`static/error.html`
  - Copilot React 岛：`renderer/chat/*`
- 现有 vanilla 页面按阶段迁移为 React + TS；迁移顺序为：下载 → 设置 → 捕获面板 → 信任壳 → Copilot 目录归并。每个阶段保持用户可见行为不变。
- 定义 `packages/ui` 与 Electron 主进程之间的边界：
  - `ui` 拥有渲染层 HTML、组件、样式、typed IPC client 和浏览器侧适配层（包括嵌入式 `chrome.*` shim）。
  - `packages/desktop` 只保留 Electron 主进程、preload 实现、窗口/视图编排、backend、capture host、agent 与 `media://` 协议。
- 统一构建接线：`ui` 的 Vite 构建产物落到 `packages/desktop/renderer/ui/`，使 electron-builder 现有 `renderer/**/*` 打包规则继续生效。
- 开发模式支持 UI 热更新：`ui` 启动 Vite dev server，Electron 在显式开发开关下加载 `http://127.0.0.1:<port>/pages/*.html`，React 组件使用 Fast Refresh/HMR。生产/打包运行仍只加载 `renderer/ui` 静态产物。
- **BREAKING**（内部）：桌面 UI 资源路径和构建脚本变化；`packages/desktop/renderer` 中的 HTML/JS/CSS 将被移除或仅保留构建产物目录。

本轮不做：媒体库瀑布流接入、extension Options 的完整去嵌入、extension 包退役。

## Capabilities

### New Capabilities

- `desktop-ui-package`: 定义 `packages/ui` 的职责边界、HTML 所有权、React + TS + antd 技术栈、typed IPC client、Vite 构建与 Electron 打包集成，以及分阶段迁移必须保持的行为不变量。

### Modified Capabilities

- `architecture-consistency`: 架构文档与包元数据必须描述新增的 `ui` 包和桌面 UI 构建产物位置。
- `desktop-copilot-react-island`: Copilot 岛改为由 `packages/ui` 构建和提供，仍必须在本地打包、离线可用。

## Impact

- 新增：`packages/ui`（package.json、tsconfig、vite config、src、pages、tests）。
- 修改：`packages/desktop/package.json`（build/start/dev 脚本）、`packages/desktop/tsconfig.json`（若类型共享）、`packages/desktop/src/main.ts`（HTML 路径与开发期 dev-server URL 解析）、`packages/desktop/src/browser/app-routes.ts`（localFile / dev URL）、`packages/desktop/electron-builder.yml`（如需调整）、`packages/desktop/renderer/chat`（移除）。
- 开发脚本：新增 `dev:ui`（Vite dev server）与 `dev:desktop:ui`（dev server + Electron），保留生产语义的 `dev:desktop`。
- 根级：`pnpm-workspace.yaml` 无需改动（已匹配 `packages/*`），但 `AGENTS.md`、`ARCHITECTURE.md`、`README.md` 需更新为五个包。
- API：IPC contract 的行为不变，但类型定义可能移动到 `ui` 或被 `ui` 引用；preload 继续实现同一 bridge。
- 依赖：`ui` 新增 `react`、`react-dom`、`antd`、`@ant-design/x`、`vite`；`desktop` 的对应 devDependencies 迁移。
- 测试：新增 `ui` 的 vitest + jsdom 单元测试；现有 Electron 集成检查脚本（`check-app-tabs.mjs`、`check-renderer-build.mjs`、`check-tabs.cjs` 等）需适配新路径。
