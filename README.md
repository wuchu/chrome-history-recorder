# Trove

**Trove** 是一个 macOS 桌面浏览器：应用内浏览网页的同时捕获媒体，入库到本地媒体库，并由 Copilot 与自动任务完成分类、重命名和整理。

一个 Electron 进程就是全部入口——浏览器壳、捕获宿主、Agent 运行时、内嵌后端与存储层都在同一个应用里；桌面是唯一写入工作区的进程。

界面支持简体中文与 English，可在「设置 → 外观 → 界面语言」实时切换：菜单、窗口标题与日期格式同步更新，无需重启。分类与重命名提示词与界面语言无关。

## 快速开始

```bash
pnpm install

pnpm dev                # development profile + app 构建 + UI HMR + Electron
pnpm dev:debug          # 同上，额外开启 main 9229 / renderer 9444 调试端口
pnpm dev:desktop:ui     # 只启动桌面（UI HMR + Electron）
pnpm dev:desktop        # 构建 app + UI 后用产物启动 Electron

# 打包（arm64，dmg + zip）
pnpm --filter desktop dist:mac
```

## 能力

- **单窗口 + 全局导航**：左侧 rail 是唯一的应用级导航（首页 / 媒体库 / 标签 / 自动任务 / 设置），分区以 `WebContentsView` 形式挂载在同一窗口内，不再弹独立控制台。
- **多标签浏览**：omnibox 地址栏（URL/搜索判定 + 本地历史补全）、页内查找、缩放、右键菜单、崩溃与会话恢复、自定义标题栏与 macOS 液态玻璃。
- **按标签捕获**：每个页面标签拥有独立的捕获会话，可并发进行；底部捕获面板跟随当前标签实时切换。支持图片、视频 re-download、buffer-only 区间组装与音视频 mux。
- **Copilot**：Chat 是独立的 macOS sidecar 窗口（空间不足或全屏时退回右栏 dock），跨分区可用；支持工具调用卡片、审批/暂停/恢复/接管/停止、排队与流式中插话。
- **自动任务**：把一段自然语言 prompt 绑定到定时（间隔/每日）或 `file:captured` 事件触发器，每次运行落到任务自己的会话线程；内置不可删除的「自动打标签」「自动重命名」两个默认任务。
- **AI 提供方**：Agent 走 OpenAI Completions/Responses、Anthropic、Google 兼容接口；媒体视觉走本地 loopback 的 OpenAI 兼容 `/v1`，按任务选择 provider 与模型。
- **工具与技能**：预设工具按 5 个分类目录管理，可逐个启停；AI 工作区 `skills/` 目录下的 Agent Skills 会被自动索引进 Copilot 提示。
- **媒体库**：统一搜索框、标签治理、回收站、批量重处理、zip + `metadata.json` 导出。
- **媒体读取**：UI 通过特权 `media://` 协议读取原图/缩略图（Range/ETag/HEAD）；本地 HTTP 仅内部使用并绑定 `127.0.0.1`。
- **内嵌后端**：`packages/app` 通过 `pnpm deploy` 打进 `Resources/backend`，由 Electron 以 utilityProcess 启动、健康轮询与自动重启。

## 项目结构

```
trove/
├── packages/
│   ├── desktop/            # Electron 宿主：主进程、窗口/视图、preload、捕获宿主、
│   │                       # Agent 运行时、自动任务、打包
│   ├── ui/                 # 桌面 UI：React + TypeScript + Ant Design（Vite 多页构建）
│   ├── app/                # 长驻后端组合根：配置真源、事件总线、媒体处理与视觉模块
│   └── vfs/                # 存储与传输：VFSAPI、SQLite/blob/缩略图、WS/HTTP
├── openspec/               # 规格（specs/）与变更（changes/）
├── scripts/                # 图标生成、dev profile 工具、数据迁移
├── package.json            # Monorepo 根配置
└── pnpm-workspace.yaml     # pnpm 工作区配置
```

- `ui` 只消费 `window.desktop`，不 import `electron`；preload 实现与全部主进程代码留在 `packages/desktop`。
- `app` 只做编排，不直接读写磁盘；存储、去重、缩略图与传输协议都在 `vfs`。
- 捕获、mux、入库、Agent 与自动任务都在桌面进程内发起；`app` 是被调用的一侧。

## 数据目录与 Profile

数据统一放在 `<BMR_HOME>`（默认 `~/.capture-browser`）下，按 profile 分治：

```text
${BMR_HOME:-~/.capture-browser}/
├── layout.json
├── production/
│   ├── profile.json
│   ├── launcher.json
│   ├── user-data/              # Electron userData（含 agent-runs.db、omnibox-history.db）
│   └── workspace/              # vfs.db + blobs/ + thumbnails/ + config.json
└── development/
    ├── profile.json
    ├── launcher.json
    ├── user-data/
    ├── workspace/
    └── archive/                # 遗留开发归档目录
```

- `production` 是真实数据；`development` 用于日常调试；`test` 只用于测试，工作区必须位于 `$TMPDIR` 且端口为 0。
- 每个工作区带 `.workspace-profile.json` 标记；启动时校验标记与所在 profile 一致（realpath 跟随符号链接），不一致直接拒绝启动。
- 开发进程不能读取生产数据：未打包运行时，production 需要 `BMR_PROFILE=production` 与 `BMR_ALLOW_REAL_DATA=1` 双重显式开启。
- 品牌已更名为 Trove，但存储与凭据命名空间保持不变：`~/.capture-browser`、`BMR_*` 环境变量、工作区标记、keychain 服务名 `com.capturebrowser.*` 都未重命名，升级无需迁移数据或重填凭据。

**端口按 profile 与产品面隔离**：

| profile     | 独立后端 WS/HTTP | 桌面内嵌后端 WS/HTTP |
| ----------- | ---------------- | -------------------- |
| production  | 8765 / 8766      | 18765 / 18766        |
| development | 9765 / 9766      | 18775 / 18776        |
| test        | 0 / 0            | 0 / 0                |

## 架构概览

```
Trove（Electron main）
├─ BrowserTabModel · section views · omnibox · history · media:// · glass · tray
├─ CaptureManager（每标签一个 runner，PageSession over CDP）
├─ PiAgentHost（utilityProcess）· Copilot · AgentRunManager
├─ AutomationScheduler / AutomationService（触发器 → 无人值守 run）
└─ utilityProcess
   └─ packages/app（配置真源 · 事件总线 · processMedia · vision）
      └─ packages/vfs（VFSAPI + SQLite/blob/thumbnail + WS/HTTP）
                     ↓
        本地视觉服务（OpenAI 兼容 /v1，仅 loopback）
```

- **捕获目标**：`CaptureTarget` 抽象出 `DebuggerChannel` 与 `PageFetcher` 两个接口，由 `createLocalCaptureTarget` 包装 `WebContents`。会话与标签生命周期一致，可并发；切换标签不结束会话。
- **视频模式**：`off` / `re-download` / `buffer-only`。优先级为「会话中面板显式选择 > `videoCaptureModeByHost` 最长后缀匹配 > 全局 `videoCaptureMode`」。
- **AI 处理**：分类与重命名不再是后端自主队列，而由自动任务或 Copilot 调用 `processMedia` RPC 按需批量处理（单次上限 50 个 hash）；任务表保留为处理记录与状态真源。
- **配置**：`app` 为真源，桌面在启动与后端就绪时同步 `captureVideos`、`enabledVideoTypes`、`videoCaptureMode`、`videoCaptureModeByHost`、`videoAssemblyFillGaps`、大小限制与 `mediaStoragePath`。

## 常用命令

```bash
pnpm test                 # Vitest 全量
pnpm test:watch
pnpm test:coverage
pnpm lint
pnpm lint:fix
pnpm format
pnpm format:check
pnpm build                # icons → vfs → app → ui → desktop
pnpm dev:setup            # 幂等准备 development 子树
pnpm dev:seed             # 通过真实 VFSAPI 写入确定性测试媒体
pnpm dev:doctor           # 校验布局/标记/launcher/端口
pnpm dev:reset            # 只删除通过安全校验的 development 目录
pnpm data:migrate         # 旧数据 → <home>/production
pnpm dev:app              # 只启动 app 后端（勿与桌面同时写同一 workspace）
pnpm dev:vfs              # 只启动 vfs
```

测试约定：`packages/**/test/**/*.test.ts`，Node 环境；开发/测试只能使用 `development` / `test` profile（测试使用 `BMR_PROFILE=test` 和临时 `BMR_HOME`）。

## 媒体库、AI 与自动任务

- **搜索**：统一搜索框支持自由词 AND、`tag:` / `site:` / `type:` / `status:` / `date:` / `starred` 维度、`tag:a|b` OR、`-排除`，并提供建议词；英文与短词走 FTS5，中文子串回退 `LIKE`。
- **整理**：批量移入回收站、恢复、永久删除、星标与备注、标签增删与词表合并治理，导出 zip + `metadata.json`。
- **AI 设置**：在桌面设置的「AI」标签配置 provider（含云端凭据，存 macOS keychain）、模型、聊天人格、工作目录与附加指令；同一标签内的「工具」与「技能」卡片分别管理预设工具启停与工作区 `skills/` 索引。
- **自动任务**：在「自动任务」分区创建/编辑任务，选择触发器、provider 与模型，查看最近运行状态，手动立即运行或打开其绑定会话。选中疑似纯文本模型时给出非阻断提示。
- **存储**：「存储与数据」标签修改工作区路径与 `mediaStoragePath`（blob 直接存放目录），重启后端后生效；切换路径不搬运旧数据。

## 打包与签名

打包配置在 `packages/desktop/electron-builder.yml`：`appId: com.trove.desktop`、`productName: Trove`，输出 `release/`，arm64 的 dmg + zip，`asar: true`（`pi-worker/**`、原生 `.node` 与 `node_modules/**` 解包）。后端由 `scripts/prepare-package.mjs` 通过 `pnpm --filter app deploy --prod` 放进 `build/backend`，最终落到 `Resources/backend`（`dist/` + `deps/` + `package.json`）。

```bash
pnpm icons:generate       # build/icon.svg → icon.png（electron-builder 派生 .icns）
pnpm icons:check          # 校验图标尺寸

pnpm --filter desktop dist:mac        # 未签名 dmg + zip
pnpm --filter desktop dist:mac:dir    # 只产出 app 目录，冒烟最快
pnpm --filter desktop dist:mac:notarize # 开启公证
```

- **图标唯一真源**是 `packages/desktop/build/icon.svg`；不要手工改 `icon.png`，`pnpm build` 会先重新生成图标。
- **签名**使用 electron-builder 标准的 `CSC_*` 环境变量（identity / link / passphrase）；`mac.hardenedRuntime: true` 配合 `build/entitlements.mac.plist` 与 `entitlementsInherit`。
- **公证**默认关闭（`mac.notarize: false`），只有 `dist:mac:notarize` 显式打开，需要 `APPLE_ID` / `APPLE_APP_SPECIFIC_PASSWORD` / `APPLE_TEAM_ID`。
- **自动更新**只在打包版生效：`CAPTURE_BROWSER_UPDATE_URL` 指向 generic feed，启动 10s 后首查、之后每 6h 检查、退出时安装；开发态不联网。
- **首启注意**：`appId` 变更后新构建与旧版本是两个独立安装，需先卸载旧 app 并重新授予 macOS 权限；媒体库与 keychain 凭据因命名空间未变而继续可用。
- 发布前的手工验收见 `packages/desktop/MANUAL-CHECKLIST.md`，内部未签名测试包的安装与已知限制见 `packages/desktop/INTERNAL-TEST-BUILD.md`。

## 文档

- [ARCHITECTURE.md](ARCHITECTURE.md)：桌面/后端分层、捕获流程、自动任务、数据模型与关键设计决策。
- `packages/desktop/MANUAL-CHECKLIST.md`：目标站点与发布手工验收。
- `packages/desktop/INTERNAL-TEST-BUILD.md`：内部测试包的安装、数据位置、更新与回滚。
- `packages/desktop/CAPTURE-CHECKLIST.md`：捕获场景验收清单。
- `openspec/specs/`：当前能力规范；`openspec/changes/`：进行中的变更，已完成的归档在 `openspec/changes/archive/`。
