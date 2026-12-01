## Why

当前产品的核心价值是网络级媒体捕获，但 Chrome 扩展形态要求用户侧载未上架扩展、手动启动配套 Node 服务，且无法安静常驻、无法在已登录状态下自主浏览抓取。把捕获引擎、后端和 AI Agent 收敛进一个 macOS 桌面 app，可以同时解决"开箱即用"、登录态共享、以及"AI 自动抓取 + 人可随时接管"三个目标。

## What Changes

- 新增 `packages/desktop`：macOS 专属 Electron 桌面应用，作为第一阶段的产品主表面；现有 Chrome 扩展在过渡期继续可用。
- 桌面应用内嵌浏览器视图：`BaseWindow` + `WebContentsView` 组合 chrome UI、用户页面和 Agent 页面；v1 只做单窗口。
- 把扩展 background 的捕获能力移植到 Electron 主进程（`webContents.debugger`，同一套 CDP），**不**在 Electron 中加载现有 MV3 扩展。
- 复用 `packages/vfs`、`packages/ai`、`packages/app` 和 React UI；`chrome.runtime` 消息改为 IPC；媒体传输由 HTTP 逐步收敛到 `media://` 协议。
- 用户手动标签页与 Agent 页面共享 `persist:main` 持久化 session：登录一次，AI 直接继承；不导入 Chrome profile 或 cookie。
- 新增 AI 抓取 Agent：可自主导航/滚动/识别/入库；进度可见、可暂停/恢复，遇到登录墙或验证码时暂停并交还用户接管；只执行只读采集动作。
- 支持 MSE 音视频轨配对：同一视频的独立音轨与视频轨在入库前用 ffmpeg 合并为一个可播放文件；合并失败时保留独立轨并记录原因。
- 单次安装即可运行：后端随 app 启动，无需手动起服务；Ollama 作为外部依赖，app 内检测并引导配置。
- 实施从独立临时仓库的 Phase 0 spike 开始，通过 go/no-go 后再落 `packages/desktop`。
- 本变更对现有 Chrome 扩展无破坏性改动；扩展的退役或降级留待后续变更。

## Capabilities

### New Capabilities

- `desktop-browser-shell`: Electron 窗口与视图模型、最小浏览器外壳、导航生命周期、不可信页面与可信 UI 的安全边界。
- `desktop-capture-host`: 桌面宿主中的 CDP 捕获能力，覆盖图片、直链视频重下载、buffer-only 视频组装、一次性抓取与 VFS 入库，保持与扩展捕获行为对等。
- `desktop-login-session`: 持久化共享 session、登录态保留、partition 策略、站点隔离与 User-Agent 一致性。
- `desktop-capture-agent`: AI 自动抓取循环、AI 判定、暂停/恢复/人工接管、运行记录持久化、只读安全边界，以及进度与事件可观测性。
- `desktop-app-runtime`: 单次安装的开箱即用生命周期、内嵌后端、无手动服务、`media://` 协议、Ollama 外部依赖检测、打包与更新。

### Modified Capabilities

- `architecture-consistency`: 架构文档与包元数据需要同时描述 Chrome 扩展传输和桌面宿主，而不只是 WebSocket + HTTP 双通道。

## Impact

- 新增包 `packages/desktop`（Electron main、preload、React renderer），新增根脚本 `dev:desktop`、`build:desktop`、`package:desktop`。
- 复用 `packages/vfs`、`packages/ai`、`packages/app`；可能需要小幅调整 bootstrap/transport 以脱离"独立进程 + 端口"假设。
- 移植约 5 个扩展模块：`debugger-capture.ts`、`video-download.ts`、`video-assembly-controller.ts`、`one-shot-*`、`video-source-probe.ts`。
- 新增依赖：`electron`、`electron-builder`（或 forge）、`electron-rebuild`，以及原生模块 `better-sqlite3`、`sharp`、`ffmpeg-static` 的 Electron ABI 适配。
- 新增 IPC 契约、`media://` 协议处理器、Agent 运行表与事件流。
- 文档：更新 `ARCHITECTURE.md`、`README.md`，新增桌面包说明；OpenSpec 增加上述能力规范。
- 测试：为宿主无关的服务和 IPC 契约补充 Vitest 覆盖；目标站点的捕获与 Agent 流程需要人工验证清单。
- 不改变现有 Chrome 扩展的对外行为；扩展在过渡期仍是可用入口。
