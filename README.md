# Capture Browser

一个以 **Capture Browser（Electron，macOS）** 为唯一入口的网页媒体捕获系统：桌面应用内置浏览器壳、捕获宿主、AI Agent 和存储后端，直接捕获应用内浏览的网页媒体。

## Capture Browser

```bash
pnpm install
pnpm dev                # 构建 app，启动 UI HMR + Electron
pnpm dev:debug          # 同 dev，额外开启 main 9229 / renderer 9444 调试端口
pnpm dev:desktop        # 构建 app + UI，用构建产物启动 Electron
pnpm dev:desktop:ui     # 只启动 UI HMR + Electron

# 打包（arm64，dmg/zip）
pnpm --filter desktop dist:mac
```

- **单窗口**：首页、媒体库、标签、自动任务、设置以全局 rail 的 trusted section views 打开，不再弹独立控制台窗口。
- **多标签浏览**：地址栏（omnibox）、页内查找、缩放、右键菜单、崩溃/会话恢复、Dock/Tray 进度。
- **捕获面板**：每个标签独立捕获、可同时进行；右侧面板跟随当前标签实时切换，支持图片、视频 re-download、buffer-only 区间组装与音视频 mux。
- **Copilot**：右侧全局聊天，工具调用、暂停/恢复/接管/停止、排队与中断。
- **AI 工作区**：Pi utilityProcess + 只读/写入工具；run/step/event 与 chat thread/message/turn 持久化。
- **媒体 UI**：通过 privileged `media://` 读取文件/缩略图（Range/ETag/HEAD）；本地 HTTP 仅内部使用并绑定 `127.0.0.1`。
- **内嵌后端**：位于 `Resources/backend`，由 Electron 以 utilityProcess 启动。

所有入库、去重、mux、AI 与导出都在桌面应用完成；桌面是唯一写入工作区的进程。

## 项目结构

```
chrome-history-recorder/
├── packages/
│   ├── desktop/            # Electron 宿主：主进程、窗口/视图、preload、捕获宿主、Agent、打包
│   ├── ui/                 # 桌面 UI：React + TypeScript + Ant Design（Vite 多页构建）
│   ├── app/                # 长驻后端：启动、调度、配置、事件总线
│   ├── ai/                 # Ollama 分类 / 重命名 / 健康 / 模型
│   └── vfs/                # 存储与传输（VFSAPI、SQLite/blob、WS/HTTP）
├── openspec/               # 项目规划与规范
├── package.json            # Monorepo 根配置
└── pnpm-workspace.yaml     # pnpm 工作区配置
```

`ui` 只消费 `window.desktop`；主进程与 preload 全部留在 `packages/desktop`。

## 数据目录与 Profile

数据统一放在 `<BMR_HOME>`（默认 `~/.capture-browser`）下，按 profile 分治：

```text
${BMR_HOME:-~/.capture-browser}/
├── production/
│   ├── profile.json
│   ├── launcher.json
│   ├── user-data/              # Electron userData
│   └── workspace/              # SQLite + blobs + thumbnails
└── development/
    ├── profile.json
    ├── launcher.json
    ├── user-data/
    ├── workspace/
    └── archive/                # 遗留开发目录（不再承担媒体归档）
```

- `production` 是真实数据；`development` 用于日常调试；`test` 只用于测试，工作区必须位于 `$TMPDIR` 且端口为 0。
- 每个工作区带 `.workspace-profile.json` 标记；启动时校验标记与所在 profile 一致，不一致直接拒绝启动。
- 开发进程不能读取生产数据：未打包运行时，production 需要 `BMR_PROFILE=production` 与 `BMR_ALLOW_REAL_DATA=1` 双重显式开启。
- 端口按 profile 隔离：

| profile     | 独立后端 WS/HTTP | 桌面内嵌后端 WS/HTTP |
| ----------- | ---------------- | -------------------- |
| production  | 8765 / 8766      | 18765 / 18766        |
| development | 9765 / 9766      | 18775 / 18776        |
| test        | 0 / 0            | 0 / 0                |

## 架构概览

```
┌──────────────── Capture Browser（Electron）────────────────┐
│ main process                                               │
│  ├─ BrowserTabModel（page tabs）· section views            │
│  ├─ CaptureManager（每标签一个 runner + CDP）               │
│  ├─ Agent（Pi utilityProcess + 工具网关注入）                 │
│  └─ 内嵌 app 后端（utilityProcess）                          │
└───────────────────────┬────────────────────────────────────┘
                        ▼
          packages/vfs（SQLite/blob/thumbnail）+ packages/ai（Ollama）
```

- **捕获目标**：每个页面标签的内容视图；`CaptureTarget` 抽象出 `DebuggerChannel` 与 `PageFetcher`，包 `WebContents`。会话与标签生命周期一致，可并发。
- **视频模式**：re-download 读取完整 URL；buffer-only 维护区间账本并补齐缺口；音视频分离时由桌面 muxer 合并。
- **工具面**：浏览器/CDP、媒体库、AI 工作区、媒体捕获、运行辅助。
- **配置**：app 为真源，桌面启动时同步 `captureVideos`、`enabledVideoTypes`、`videoCaptureMode`、`videoCaptureModeByHost`、`videoAssemblyFillGaps` 与大小限制；会话中显式选择的视频模式优先于按站点默认值。
- **去重与格式**：SHA-256 内容哈希去重；图片 JPEG/PNG/WebP/GIF/BMP，视频 MP4/WebM/MOV/AVI。

## 常用命令

```bash
pnpm test                 # Vitest 全量
pnpm test:watch
pnpm test:coverage
pnpm lint                 # ESLint
pnpm lint:fix
pnpm format               # Prettier
pnpm format:check
pnpm build                # vfs → ai → app → ui → desktop
pnpm dev:app              # 只启动 app 后端（勿与桌面同时写同一 workspace）
pnpm dev:vfs              # 只启动 vfs
```

测试约定：`packages/**/test/**/*.test.ts`，Node 环境；开发/测试只能使用 `development` / `test` profile（测试使用 `BMR_PROFILE=test` 和临时 `BMR_HOME`）。

## 媒体库与 AI

- 媒体库使用统一搜索框：自由词 AND、`tag:` / `site:` / `type:` / `status:` / `date:` / `starred` 维度、`tag:a|b` OR、`-排除`，并提供建议词。
- 支持批量移入回收站、恢复、永久删除、重新入队 AI 分类/命名，以及导出 zip + `metadata.json`。
- AI 分类通过本地 Ollama 视觉模型完成；模型、并发、暂停/恢复在桌面设置的「AI」标签配置。
- 工作区/媒体存储路径在桌面设置的「存储」标签修改，重启后端后生效。

## 文档

- [ARCHITECTURE.md](ARCHITECTURE.md)：桌面架构、捕获流程与数据流。
- [packages/desktop/README.md](packages/desktop/README.md)：打包、签名、公证与自动更新。
- `openspec/specs/`：当前能力规范；`openspec/changes/`：进行中的变更，已完成的变更归档在 `openspec/changes/archive/`。
