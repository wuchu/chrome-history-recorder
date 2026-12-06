# Chrome Media Recorder / Capture Browser

一个以 **Capture Browser（Electron，macOS）** 为主入口的网页媒体捕获系统：桌面应用内置浏览器壳、捕获宿主、AI Agent 和存储后端；Chrome 扩展已被精简为一条本机 CDP 桥，只负责把 Chrome 标签页的调试能力交给桌面应用。

## Capture Browser（桌面版，主入口）

```bash
pnpm install
pnpm dev                # 构建 app，启动 UI HMR + Electron + 扩展 dev + Chrome
pnpm dev:debug          # 同 dev，额外开启 main 9229 / renderer 9444 调试端口
pnpm dev:desktop        # 构建 app + UI，用构建产物启动 Electron
pnpm dev:desktop:ui     # 只启动 UI HMR + Electron（不拉扩展）

# 打包（arm64，dmg/zip）
pnpm --filter desktop dist:mac
```

- **单窗口**：首页、媒体库、标签、自动任务、设置以全局 rail 的 trusted section views 打开，不再弹独立控制台窗口。
- **多标签浏览**：地址栏（omnibox）、页内查找、缩放、右键菜单、崩溃/会话恢复、Dock/Tray 进度。
- **捕获面板**：目标可选桌面页面或已连接的 Chrome 标签页；支持图片、视频 re-download、buffer-only 区间组装与音视频 mux。
- **Copilot**：右侧全局聊天，工具调用、暂停/恢复/接管/停止、排队与中断。
- **AI 工作区**：Pi utilityProcess + 只读/写入工具；run/step/event 与 chat thread/message/turn 持久化。
- **媒体 UI**：通过 privileged `media://` 读取文件/缩略图（Range/ETag/HEAD）；本地 HTTP 仅内部使用并绑定 `127.0.0.1`。
- **内嵌后端**：位于 `Resources/backend`，由 Electron 以 utilityProcess 启动。

## Chrome 扩展（桥）

`packages/extension` 现在只包含：

- 一个 MV3 service worker，连接桌面桥（`127.0.0.1:18768` 生产，`18778` 开发/测试）。
- 固定命令集：`tabs.list`、`tabs.activate`、`debugger.attach/detach`、`events.subscribe`、`cdp.send`、`page.eval`、`body.open`。
- 只转发元数据事件，响应体通过二进制帧传回桌面。
- 一个只读 popup，显示连接状态、profile、端口、活动会话和 Chrome 版本。
- 权限只有 `debugger`、`scripting` 与 `<all_urls>`；没有 Side Panel、Options、右键菜单、下载或 offscreen。

扩展不连接 app 后端，也不写工作区；所有入库、去重、mux、AI 与导出都在桌面应用完成。详见 [扩展说明](packages/extension/README.md) 与 [退役边界](packages/desktop/EXTENSION-RETIREMENT.md)。

```bash
# 完整开发栈：桌面后端 + 桥 + 扩展 + Chrome
pnpm dev

# 只构建扩展
pnpm --filter extension build
pnpm zip
```

加载扩展：打开 `chrome://extensions/` → 开发者模式 →「加载已解压的扩展程序」→ 选择 `packages/extension/.wxt/chrome-mv3/`。

## 项目结构

```
chrome-history-recorder/
├── packages/
│   ├── desktop/            # Electron 宿主：主进程、窗口/视图、preload、桥、捕获宿主、Agent、打包
│   ├── ui/                 # 桌面 UI：React + TypeScript + Ant Design（Vite 多页构建）
│   ├── extension/          # Chrome 仅桥扩展 → [详细说明](packages/extension/README.md)
│   ├── app/                # 长驻后端：启动、调度、配置、事件总线
│   ├── ai/                 # Ollama 分类 / 重命名 / 健康 / 模型
│   └── vfs/                # 存储与传输（VFSAPI、SQLite/blob、WS/HTTP）
├── openspec/               # 项目规划与规范
├── package.json            # Monorepo 根配置
└── pnpm-workspace.yaml     # pnpm 工作区配置
```

`ui` 与 `extension` 互不 import；桌面控制台完全由 `ui` 实现。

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
    ├── archive/                # 遗留开发目录（不再承担媒体归档）
    └── extension-profile/      # 开发扩展专用 Chromium profile
```

- `production` 是真实数据；`development` 用于日常调试；`test` 只用于测试，工作区必须位于 `$TMPDIR` 且端口为 0。
- 每个工作区带 `.workspace-profile.json` 标记；启动时校验标记与所在 profile 一致，不一致直接拒绝启动。
- 开发进程不能读取生产数据：未打包运行时，production 需要 `BMR_PROFILE=production` 与 `BMR_ALLOW_REAL_DATA=1` 双重显式开启。
- 端口按 profile 隔离：

| profile     | 独立后端 WS/HTTP | 桌面内嵌后端 WS/HTTP | Chrome 桥 |
| ----------- | ---------------- | -------------------- | --------- |
| production  | 8765 / 8766      | 18765 / 18766        | 18768     |
| development | 9765 / 9766      | 18775 / 18776        | 18778     |
| test        | 0 / 0            | 0 / 0                | 0         |

扩展构建期通过 `__BMR_PROFILE__` 决定桥端口；`test` 和 `development` 共用 18778，但 test 模式的桌面桥使用临时端口/ephemeral 工作区。

## 架构概览

```
┌──────────────── Chrome（用户浏览器）───────────────┐
│ 扩展 service worker ── loopback WebSocket ──┐      │
└─────────────────────────────────────────────┼──────┘
                                              ▼
┌──────────────── Capture Browser（Electron）────────────────┐
│ main process                                               │
│  ├─ ChromeBridgeHost（Origin 白名单、单连接、请求相关、二进制体）│
│  ├─ CaptureService（本地 WebContentsView 或 Chromium tab）   │
│  ├─ Agent（Pi utilityProcess + 工具网关注入）                 │
│  └─ 内嵌 app 后端（utilityProcess）                          │
└───────────────────────┬────────────────────────────────────┘
                        ▼
          packages/vfs（SQLite/blob/thumbnail）+ packages/ai（Ollama）
```

- **捕获目标**：`CaptureTarget` 抽象出 `DebuggerChannel` 与 `PageFetcher`；本地目标包 `WebContents`，Chrome 目标包桥请求。
- **Chrome 目标**：图片走 `Network.getResponseBody`/桥体流；视频支持 re-download 与 buffer-only（转发字节计数 + Range 补齐），音视频分离时由桌面 muxer 合并。
- **工具面**：浏览器/CDP、Chrome 桥（`chrome_tabs_list`、`chrome_tab_activate`、`chrome_capture_start/stop`、`chrome_scan_page`、`chrome_save_media`）、媒体库、AI 工作区、媒体捕获、运行辅助；底层桥原语不注册为 Agent 工具。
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
pnpm build                # vfs → ai → app → ui → desktop → extension
pnpm zip                  # 打包扩展
pnpm dev:app              # 只启动 app 后端（勿与桌面同时写同一 workspace）
pnpm dev:extension        # 只启动扩展 dev（需桌面桥已在运行）
pnpm dev:vfs              # 只启动 vfs
```

测试约定：`packages/**/test/**/*.test.ts`，Node 环境；开发/测试只能使用 `development` / `test` profile（测试使用 `BMR_PROFILE=test` 和临时 `BMR_HOME`）。

## 媒体库与 AI

- 媒体库使用统一搜索框：自由词 AND、`tag:` / `site:` / `type:` / `status:` / `date:` / `starred` 维度、`tag:a|b` OR、`-排除`，并提供建议词。
- 支持批量移入回收站、恢复、永久删除、重新入队 AI 分类/命名，以及导出 zip + `metadata.json`。
- AI 分类通过本地 Ollama 视觉模型完成；模型、并发、暂停/恢复在桌面设置的「AI」标签配置。
- 工作区/媒体存储路径在桌面设置的「存储」标签修改，重启后端后生效。

## 文档

- [ARCHITECTURE.md](ARCHITECTURE.md)：桌面架构、捕获流程、桥协议与数据流。
- [packages/desktop/README.md](packages/desktop/README.md)：打包、签名、公证与自动更新。
- [packages/desktop/EXTENSION-RETIREMENT.md](packages/desktop/EXTENSION-RETIREMENT.md)：桥扩展的边界与退役条件。
- `openspec/specs/`：当前能力规范；`openspec/changes/`：进行中的变更，已完成的变更归档在 `openspec/changes/archive/`。
