# Chrome Media Recorder - Architecture Documentation

本文档说明 Chrome Media Recorder 当前的技术架构、设计决策和主要数据流。

## 两个产品面

仓库现在同时服务两个入口，共用 `vfs` / `ai` / `app`：

| 入口                                   | 状态       | 说明                                                                                         |
| -------------------------------------- | ---------- | -------------------------------------------------------------------------------------------- |
| **Capture Browser（Electron，macOS）** | 当前主目标 | 自带浏览器壳、捕获宿主、Agent、内置后端；用户安装后无需手动启动服务                          |
| **Chrome Extension**                   | 兼容保留   | 独立扩展形态；迁移完成后按 [扩展退役标准](packages/desktop/EXTENSION-RETIREMENT.md) 评估退役 |

### Capture Browser 桌面架构

```
┌──────────────────── Electron BaseWindow ────────────────────┐
│ chromeView（trusted renderer，覆盖全窗口）                   │
│   title band（交通灯预留 + 标签/分区标题 + Chat 开关）        │
│   left navigation rail · top bar/地址栏 · global Chat · modal│
├────────┬──────────────────────────────────┬─────────────────┤
│ 导航   │ 首页: page WebContentsView ×N    │ global Chat     │
│ rail   │ 标签条/地址栏/底部 Capture(仅首页)│ 工具卡片        │
│ 首页   ├──────────────────────────────────┤                 │
│ 媒体库 │ 媒体库/标签/任务/设置:           │                 │
│ 标签   │ singleton section WebContentsView│                 │
│ 任务   │                                  │                 │
│ 设置   │                                  │                 │
├────────┴──────────────────────────────────┴─────────────────┤
│ main process                                                │
│   BrowserTabModel（page-only） · section views              │
│   capture host (CDP) · CopilotManager · ChatStore            │
│   AgentRunManager · PiAgentHost · permissions                │
│   find · zoom · context menus · media:// · session restore  │
├─────────────────────────────────────────────────────────────┤
│ Backend utilityProcess（pnpm-deployed packages/app）         │
│   VFSAPI · scheduler · Ollama · WS 127.0.0.1:18765          │
│   HTTP 127.0.0.1:18766（内部上传/健康；UI 媒体走 media://）  │
└─────────────────────────────────────────────────────────────┘
```

关键决策：

- **UI 独立成包**：所有桌面 UI HTML、React/TypeScript 组件与样式位于 `packages/ui`，由 Vite 多页构建到 `packages/desktop/renderer/ui/`；`packages/desktop` 只保留主进程与 preload。开发期 `dev:desktop:ui` 让 Electron 加载本地 Vite dev server，获得 Fast Refresh；打包运行只加载 `file://` 产物。
- **单窗口 + 全局导航**：左侧 rail 是唯一的应用级导航（首页/媒体库/标签/任务/设置）。`BrowserTabModel` 只管理 page tabs；媒体库/标签/任务/设置是 singleton section views，不再创建 BrowserWindow 或 tab-strip app tab；只挂载 active 的 `WebContentsView`。
- **自定义标题栏**：macOS 窗口使用 `titleBarStyle: 'hiddenInset'` 保留原生交通灯；顶部 44px 全宽 title band 左侧预留 80px 交通灯区，Home 标签条、非 Home 分区标题和 Chat 开关都在 band 内。rail、Chat 列与内容区从 band 下沿开始，全屏时预留区收起。
- **macOS 毛玻璃**：`window/glass.ts` 选择材质后端——macOS 26+ 使用 `window_order` 原生插件里的 `NSGlassEffectView` 分区玻璃（title band、Home 地址行、rail、dock 的 Chat 列；浮动 Chat 是整窗 16px 圆角区域）；插件缺失或系统较旧时退回 Electron `vibrancy: 'under-window'`。窗口透明、渲染器画布透明，玻璃区域位于 `contentView` 最底层且不参与命中测试。全屏、Reduce Transparency、`BMR_DISABLE_GLASS=1` 与非 macOS 平台退回不透明表面；主题切换通过 `nativeTheme.themeSource` + 原生 tint + CSS `--glass-*` 变量（含 `prefers-reduced-transparency` 兜底）同步。
- **首页拥有浏览器**：page-tab strip、地址栏、active page 视图和底部 Capture 面板只在首页出现；浏览器标签仅用于浏览外部网页。
- **地址栏是 omnibox**：用户输入先经 `resolveOmniboxInput` 判定为 URL 或搜索（默认 Google；`localhost`/IP 使用 http；`Cmd/Ctrl+Enter` 强制 URL，`Alt+Enter` 新标签）。候选来自已打开的用户标签与本地 SQLite 历史，由独立的 trusted overlay `WebContentsView` 渲染在地址栏正下方，只覆盖自身矩形，页面不缩放、不重排。
- **本地浏览历史**：`userData/omnibox-history.db` 记录用户页面标签的主框架 http(s) 导航、标题和输入次数，上限 5000 条，仅保存在本机；历史用于地址栏排序与内联补全，可在设置中清除。
- **可折叠 rail + 全局 Chat**：rail 可折叠（56px ↔ 200px）；右侧 Chat 是全局栏，由 title band 尾部开关控制，跨分区可用；底部 Capture 面板仅首页显示，切换分区时后台捕获不中断。
- **共享登录**：AI 默认操作 active tab 的 `persist:web`；独立运行使用 AI-owned 隔离标签并清理分区。
- **全局 Copilot**：右侧聊天面板全局控制；`CopilotManager` 将消息转成 turn/run，工具步骤以卡片展示；支持排队、中断并发送、暂停/恢复/接管/停止。
- **Agent 工具**：默认操作 active page tab，支持 tabId；section views 对 AI 不可见，用户标签关闭需确认；仅导航/观察/媒体，不含 click/type/JS。
- **可观察/可接管**：AgentRunManager 持久化 run/step/event，ChatStore 持久化 thread/message/turn；Dock/Tray 反映进度；登录/验证码或用户输入触发等待接管。
- **权限/对话框**：App 级全页提示使用 trusted chrome overlay（置于内容 view 之上）；系统文件选择/保存仍用原生对话框。
- **媒体**：UI 通过 privileged `media://vfs/files/...` 读取文件/缩略图（Range/ETag/HEAD）；本地 HTTP 只服务内部与独立扩展兼容。
- **打包**：electron-builder 生成 arm64 dmg/zip；后端通过 `pnpm deploy` 放入 `Resources/backend`，Electron 以 utilityProcess 启动。
- **更新**：打包版通过 `CAPTURE_BROWSER_UPDATE_URL` 指向的 generic feed 使用 electron-updater；开发态不联网。

## 数据隔离（Profile）

真实数据、开发数据与测试数据通过 profile 全链路隔离，调试进程不能读写 production 数据。

| 层         | 隔离手段                                                                                                                                    |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 磁盘       | `<home>/<profile>/{profile.json,launcher.json,user-data/,workspace/}`；development 额外拥有 `archive/` 与 `extension-profile/`              |
| 准入       | 工作区 `.workspace-profile.json` + realpath containment；development 必须位于 `<home>/development`，test 必须位于 `$TMPDIR`，违反即启动失败 |
| 传输       | WS 连接必须带匹配的 `?profile=`（否则 `4403`，且不处理 RPC）；HTTP `POST /upload` 必须带匹配的 `X-BMR-Profile`（否则 `403`，不落临时文件）  |
| 扩展       | 构建期 `__BMR_PROFILE__` 决定端点与 `bmr.<profile>.*` 存储前缀；4403 为终态，需手动重试                                                     |
| 桌面       | `app.setPath('userData', <home>/<profile>/user-data)`；per-profile 端口与 keychain service；单实例锁互不干扰                                |
| 未打包限制 | production 需要 `BMR_PROFILE=production` + `BMR_ALLOW_REAL_DATA=1` 双重显式开启                                                             |

**端口**：

| 场景                   | WS    | HTTP  |
| ---------------------- | ----- | ----- |
| standalone production  | 8765  | 8766  |
| standalone development | 9765  | 9766  |
| desktop production     | 18765 | 18766 |
| desktop development    | 18775 | 18776 |
| test                   | 0     | 0     |

**开发工具**：`pnpm dev:setup` 幂等准备 development 子树；`pnpm dev:seed` 通过真实 `VFSAPI.saveFile` 写入确定性媒体与代表性状态（重复执行不新增行/blob）；`pnpm dev:seed --ai` 只入队分类；`pnpm dev:seed --reset` 复用受保护的 reset；`pnpm dev:doctor` 校验布局/标记/launcher/端口；`pnpm dev:reset` 仅在 realpath、目录名、父目录、标记与嵌套工作区检查全部通过后删除 development。测试统一使用 `BMR_PROFILE=test` 与 `$TMPDIR` 下的一次性工作区。

## 架构概览

Chrome Media Recorder 使用 **四层**架构：薄 extension UX 层、长驻 app 编排层、ai 域包、vfs 存储与传输层。

```
┌──────────────────── Chrome Extension（薄 UX）─────────────────────┐
│  Side Panel / Options / Offscreen                                  │
│        ▲ chrome.runtime messaging                                  │
│  Background SW                                                     │
│   ├─ DebuggerCaptureController（CDP 捕获）                          │
│   ├─ VideoDownloadManager（offscreen 下载）                         │
│   ├─ VideoAssemblyController（完整缓冲区间组装）                    │
│   ├─ 薄 VFSWebSocketClient（RPC + 事件中继）                        │
│   └─ 配置镜像（app 为真源）                                         │
└──────────────┬────────────────────────────────────┬───────────────┘
               │ HTTP files / thumbnails / upload   │ WebSocket RPC + events
               ▼                                    ▼
┌──────────────────────── packages/app（长驻 Node 进程）──────────────┐
│  bootstrap · 任务调度器 · 配置真源 · 事件总线                        │
│    ├─ packages/ai：Ollama 分类 / 重命名 / 健康 / 模型          │
│    └─ packages/vfs：VFSAPI + SQLite/blob/thumbnail + WS/HTTP 服务    │
└──────────────────────────────┬──────────────────────────────────────┘
                               ▼
                    Ollama（http://localhost:11434）
```

## 组件职责

### 0. UI（`packages/ui`）

- **职责**：桌面渲染层的唯一来源——信任壳、媒体库/标签/任务/设置分区页、捕获面板、Copilot 聊天、静态 start/error 页，以及 typed preload bridge。桌面控制台（含媒体库与 AI 设置）完全由 `ui` 实现，不加载扩展 Options 构建产物。
- **技术**：React 18、TypeScript、Ant Design、Vite 多页构建；信任页允许 antd 的 CSS-in-JS 内联样式，脚本仍限制为本地来源。
- **边界**：不 import `electron`；preload 实现（`packages/desktop/src/preload.ts`）仍留在 desktop，所有分区页只消费 `window.desktop`。`ui` 与 `extension` 互不 import，各自维护控制台实现。
- **产物**：`packages/desktop/renderer/ui/pages/*.html` + `assets/*`，由 electron-builder 的 `renderer/**/*` 规则打进应用。
- **开发**：`pnpm dev:desktop:ui` 启动 Vite dev server（127.0.0.1:5173），Electron 通过 `CAPTURE_UI_DEV_SERVER` 加载并启用 HMR；主进程/preload 改动仍需重启。

### 1. Chrome Extension（薄 UX 层）

Extension 只保留浏览器专属能力与界面，不再包含业务调度或 AI 调用。

#### Side Panel / Options / Offscreen (UI Layer)

- **Side Panel（捕获驾驶舱）**: 当前标签页身份、单会话捕获控制、抓取本页（一次性页面扫描/预览/批量保存）、会话指标、实时捕获流、可展开事件日志、会话总结。
- **Options（控制台）**: `概览 / 媒体库 / 标签 / 任务 / 设置` 五个 Tab；全局媒体库从 Side Panel 迁移到 Options，回收站作为媒体库内的视图存在，配置和标签治理在此分组。
- **Offscreen**: 视频下载执行上下文。
- **技术**: React 18, TypeScript, Ant Design (Options), CSS Modules, 扩展 offscreen document
- **主要功能**:
  - 通过 HTTP URL 加载文件和缩略图
  - 通过 `chrome.runtime` messaging 接收 Background 中继的事件和会话快照
  - 通过 Background RPC 读写 app 配置、调度器状态与 Ollama 模型

#### Background Service Worker（薄层）

- **职责**: CDP 捕获、视频下载编排、WebSocket 中继、配置镜像、UI 消息转发
- **技术**: Manifest V3 Service Worker
- **主要模块**:
  - `VFSWebSocketClient`: 薄 RPC/事件客户端，不再持有调度或 Ollama 逻辑
  - `FileManager`: 捕获入库（图片与视频统一走 `POST /upload` 流式上传）
  - `DebuggerCaptureController`: tab-scoped CDP 捕获与视频候选识别
  - `CaptureSessionStore`: 单捕获会话、计数器、200 条事件日志、`chrome.storage.session` 快照
  - `VideoDownloadManager`: offscreen 下载队列、并发与取消
  - `VideoAssemblyController`: `buffer-only` 模式的区间账本、body 读取与完整覆盖判定
  - `OneShotCapture`: 右键图片保存、页面扫描、data/blob 字节解析；不 attach debugger，不进入捕获会话
  - 配置镜像: 启动/重连时从 app 拉取，`config:updated` 时更新；真源在 app

#### Background Debugger / CDP Capture Layer

- **职责**: 拦截网络请求，捕获媒体数据
- **技术**: `chrome.debugger` + Chrome DevTools Protocol Network domain
- **主要功能**:
  - 按标签页 attach debugger 会话
  - 启用 `Network.enable`
  - 监听 `Network.responseReceived` 和 `Network.loadingFinished`
  - 过滤 MIME type 和文件大小
  - 调用 `Network.getResponseBody` 获取图片响应体
  - 将捕获的 buffer 交给 `FileManager.handleCaptureMedia`
  - 识别全局资源视频响应，交给 `VideoDownloadManager`
  - 跳过过大文件和不支持格式

#### 视频捕获模式

视频响应按页面主机的配置进入两条互斥链路：

```
re-download（默认）
  responseReceived(video/*) → evaluateVideoResponse → 下载候选
      → offscreen 重新请求完整 URL → POST /upload

buffer-only（抖音相关域名默认）
  responseReceived(video/*, 200/206)
      → 解析 Content-Range / Content-Length → 区间账本
      → loadingFinished: getResponseBody / streamResourceContent
      → PUT /assemblies/:id/chunks?offset=N
      → 区间并集覆盖 [0,total) → POST /assemblies/:id/complete → VFS
      → 有洞 → 默认开启 videoAssemblyFillGaps，只对缺失区间在页面上下文发起带凭证的 Range 请求
      → 关闭补洞时丢弃并记录 video:skipped（不补洞、不重试、不二次下载）
```

- 模式配置：全局 `videoCaptureMode` + `videoCaptureModeByHost` 后缀覆盖；Options 中可编辑。
- 来源验证：`206 + Content-Range` 或重复 Range 直接放行；否则用页面 video source、`__vid` / `aweme_id` / 路径尾段匹配。HLS/DASH 清单、`.ts` / `.m4s` 分片，以及没有任何 Range 证据的全 blob 来源仍跳过。
- 页面聚焦：页面 URL 暴露 `modal_id` / `aweme_id` / `/video/<id>` 时，只组装 `__vid` 匹配的主视频，并中止不匹配页面标识的活跃 job。
- 服务端 `AssemblyManager` 持有临时文件和权威区间账本；`complete` 时再次校验覆盖，扩展侧账本只用于进度展示。

### 2. App（`packages/app`）

长驻 Node 进程与组合根：

- `bootstrap`: 构造 `VFSAPI`、`ai` 客户端、配置存储、调度器，启动 WS/HTTP transport
- `Scheduler`: claim → handler → 写回、全局并发、退避、stale recovery、paused/running 意图
- `ConfigStore`: 配置真源（`workspace/config.json`），一次性迁移 chrome.storage，推送镜像
- `EventBus`: 聚合 vfs/scheduler/ai 事件，经 transport 推送给 extension；`queue:updated`、`*:scheduler`、`media-archive:status`、`tags:updated` 按 250ms 窗口合并为最新快照
- 入库钩子: `POST /upload`（兼容 `saveFile`）成功后自动 enqueue `classify` + `rename`

### 3. AI（`packages/ai`）

- `OllamaClient`: 分类、重命名、健康检查、模型列表
- 通过注入的 `MediaReader` 直接读取 `VFSAPI` 的缩略图/原图，不再经 WebSocket 传输图片字节
- 分块 base64 编码，避免阻塞 app 事件循环

**媒体资格（eligibility）**：AI 只能处理能产出代表性图像的媒体。`evaluateMediaEligibility` 把三类来源合并为判定：视觉模型原生格式（JPEG/PNG/WebP/GIF）、`vfs` 解码器实际能读取的格式（由 `sharp.format` 推导，经 `VFSAPI.getDecodableImageMimeTypes()` 提供）、以及视频。判定不读取媒体字节，app 在**所有入队路径**（自动 ingest、手动入队、重单、重试失败、全量重扫）上使用它。

**永久错误与 skipped**：无法产出代表性图像的媒体抛出 `UnprocessableMediaError`（`unsupported-format` / `no-representative-frame` / `invalid-media`）。调度器将其一次判定为 `skipped`（终态、不可领取、不计重试、`attempts` 不增），而不是按 `max_attempts` 重试。Ollama 不可用、超时、模型错误、模型输出不可用仍按原策略重试。采集层不变：ICO/BMP 仍会被保存、浏览和归档，只是 AI 流水线跳过它们。

### 4. VFS（`packages/vfs`）

本地存储与传输库（由 `vfs-service` 演进而来）：

- `VFSAPI`: 稳定的文件/任务/标签契约，供 app 进程内调用，也经 WS 暴露给 extension
- SQLite 元数据、content-addressable blob、ffmpeg/sharp 缩略图
- WebSocket Server（RPC + 事件）与 HTTP Server（文件/缩略图/流式上传）
- `setIngestHook` 让 app 在入库后执行自动 enqueue 与 `file:captured` 广播

#### WebSocket Server

- **地址**: production `ws://localhost:8765`、development `ws://localhost:9765`；必须带 `?profile=<kind>`，不匹配以 `4403` 拒绝
- **职责**:
  - 接收 RPC-style API 请求：`{ id, method, params }`
  - 返回统一响应：`{ id, success, data?, error? }`
  - 广播实时事件，如文件捕获、移入回收站、恢复、永久删除、任务状态变化、标签词表变化
  - 维护连接状态和心跳

#### HTTP Server

- **地址**: production `http://localhost:8766`、development `http://localhost:9766`；`POST /upload` 必须带 `X-BMR-Profile`
- **职责**:
  - `GET /files/:hash`: 流式读取原始文件，支持单段 `Range`/`206`、`ETag`/`304`；默认 inline 预览
  - `GET /files/:hash?download=1`: 以 attachment 返回，文件名取 `ai_filename` 或 hash
  - `GET /files/:hash/thumbnail?size=small|medium|large`: 获取缩略图
  - `GET /files/:hash/metadata`: 获取单个文件元数据
  - `POST /assemblies` / `PUT /assemblies/:id/chunks` / `POST /assemblies/:id/complete` / `DELETE /assemblies/:id`: 缓冲视频组装（token 保护、按偏移写入、服务端校验完整覆盖）
  - `GET /stats`: 获取统计信息
  - `GET /health`: 健康检查
  - 提供浏览器原生缓存友好的响应头

#### SQLite Metadata Management

```sql
CREATE TABLE files (
    hash            TEXT PRIMARY KEY,
    blob_ext        TEXT NOT NULL,
    mime_type       TEXT NOT NULL,
    size            INTEGER NOT NULL,
    source_url      TEXT,
    source_domain   TEXT,
    captured_at     TEXT NOT NULL,

    -- category 列保留但不再写入（标签是唯一的内容分类来源）
    category        TEXT DEFAULT 'uncategorized',
    ai_filename     TEXT,
    tags            TEXT,
    confidence      REAL DEFAULT 0,
    classified_at   TEXT,
    model_used      TEXT,

    is_starred      INTEGER DEFAULT 0,
    user_notes      TEXT,
    -- 1 = 在回收站中（仍可恢复）；与 deleted_at 成对写入
    is_deleted      INTEGER DEFAULT 0,
    deleted_at      TEXT,

    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL
);

CREATE TABLE tasks (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    task_type       TEXT NOT NULL,          -- 'classify' | 'rename' | ...
    target_hash     TEXT NOT NULL REFERENCES files(hash) ON DELETE CASCADE,
    status          TEXT NOT NULL DEFAULT 'pending',  -- pending|processing|completed|failed|skipped
    priority        INTEGER NOT NULL DEFAULT 5,
    attempts        INTEGER NOT NULL DEFAULT 0,
    max_attempts    INTEGER NOT NULL DEFAULT 3,
    next_run_at     TEXT,                   -- 失败退避的重试时间
    started_at      TEXT,
    completed_at    TEXT,
    error           TEXT,
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL,
    UNIQUE(task_type, target_hash)          -- 幂等入队
);

CREATE TABLE tags (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT NOT NULL UNIQUE,   -- 规范化标签名
    label           TEXT,
    usage_count     INTEGER NOT NULL DEFAULT 0,
    created_by      TEXT NOT NULL DEFAULT 'ai',
    is_pinned       INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL
);

CREATE TABLE tag_aliases (
    alias           TEXT PRIMARY KEY,       -- 已判定的近义/旧名
    tag_id          INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    created_at      TEXT NOT NULL
);
```

#### Search and Query

`files` 旁边维护一个 FTS5 搜索表 `files_fts`（`ai_filename`、`tags`、`source_url`、`user_notes`），由触发器保持同步；工作区首次打开时按 `PRAGMA user_version` 迁移并回填。英文和短词查询走 FTS5，中文子串与短查询回退到 `LIKE`，因此不依赖分词器也能搜到中文标签和文件名。

库查询在 `ListQuery` 上组合文本、类型、来源域名、捕获时间、收藏、分类状态、多标签 AND/OR 和排序；同时提供 offset 与 `(sortValue, hash)` 游标分页。游标与排序/筛选不匹配时会回到第一页，避免重复项。`orderBy` 通过固定列映射校验，`limit` 上限 500。

#### Blob Storage

- **存储方式**: Hash 平铺存储（Content-addressable）
- **目录结构**: `workspace/blobs/{hash}.{ext}`
- **优势**: 自动去重、无冲突、可恢复

#### Thumbnail Generation

- **图片**: Sharp（resize, format conversion）
- **视频**: FFmpeg（frame extraction）
- **缓存**: `workspace/thumbnails/{hash}-{size}.{ext}`
- **尺寸**: small, medium, large

### 5. Ollama Service

Ollama 提供本地视觉模型 API。app 的 `ai` 包直接调用它进行分类与重命名：

```typescript
POST http://localhost:11434/api/chat
{
  "model": "llava:7b",
  "messages": [{
    "role": "user",
    "content": "...",
    "images": ["<base64_image>"]
  }],
  "stream": false
}
```

- **分类（省调用模式）**：一次视觉调用同时生成标签并完成词表归并。Prompt 注入 top-N 高频标签，允许以 `NEW:` 标记新标签；响应为 JSON，如 `{ "tags": [...], "aliases": { "kitten": "cat" }, "confidence": 0.9 }`。
- **重命名**：独立的视觉调用，只返回展示用文件名；写入 `files.ai_filename`，不重命名物理 blob。
- **标签归并**：AI 返回的规范化标签经 `tag_aliases` 命中已有词表；未命中的标签创建为新词条，`system:*` 标签始终保留。

## 设计决策

### Decision 1: WebSocket + HTTP 双通道

**选择**: WebSocket 用于 API 调用和实时事件，HTTP 用于文件和缩略图传输。

**理由**:

- WebSocket 支持双向通信和事件推送，适合连接状态、队列状态和捕获事件。
- HTTP 更适合大文件、缩略图、浏览器缓存和直接 URL 加载。
- VFS Service 可以独立启动、调试和测试，不依赖 Chrome 生命周期。
- Extension 无需 `nativeMessaging` 权限和 Native Host manifest 注册。

**替代方案**:

- 单纯 WebSocket: 可以统一协议，但文件/缩略图传输无法利用浏览器原生缓存和 URL 加载。
- 单纯 HTTP REST: 请求响应简单，但实时事件需要轮询或额外 SSE/WebSocket。
- Chrome Native Messaging: 无端口绑定问题，但安装复杂、调试困难、连接状态不透明，且无法自然支持多客户端实时事件。

### Decision 2: SQLite Schema Design

**选择**: 核心表 `files` + `tasks`（统一任务队列）+ `tags` / `tag_aliases`（AI 自生长词表）。

**理由**:

- Hash 作为主键，实现内容寻址存储（Content-addressable）。
- Immutable/Mutable 字段分离，明确数据所有权。
- `tasks` 以 `(task_type, target_hash)` 唯一约束实现幂等入队；`classify` 与 `rename` 可针对同一文件并存。
- 失败任务通过 `attempts` / `next_run_at` / `max_attempts` 退避，并由扩展在唤醒时恢复残留 `processing`。
- 标签词表独立于文件存在，支持 pinned、usage、别名缓存与合并治理；`files.tags` 作为展示与筛选的兼容缓存。

### Decision 3: Workspace Configuration

**选择**: 数据主目录 `<home>`（`BMR_HOME`，默认 `~/.capture-browser`）下按 profile 分治；每个 profile 拥有独立 launcher、userData 与 workspace。工作区路径仍按 `--workspace` / `-w` ＞ `VFS_WORKSPACE` ＞ `<home>/<profile>/launcher.json` ＞ `<home>/<profile>/workspace` 的顺序解析，但每个来源都要通过 profile 准入校验。Options 可修改，重启生效。

**目录结构**:

```
<home>/
├── layout.json
├── production/
│   ├── profile.json
│   ├── launcher.json
│   ├── user-data/
│   └── workspace/
│       ├── vfs.db
│       ├── blobs/
│       └── thumbnails/
└── development/
    ├── profile.json
    ├── launcher.json
    ├── user-data/
    ├── workspace/
    ├── archive/
    └── extension-profile/
```

**launcher 配置**（每个 profile 独立，不能放 `workspace/config.json`）:

```
<home>/<profile>/launcher.json
{ "version": 1, "workspacePath": "/absolute/path", "profile": "production" }
```

**行为**:

- 启动时先解析 profile（打包版固定 production；未打包默认 development，production 需 `BMR_PROFILE=production` 且 `BMR_ALLOW_REAL_DATA=1`），再初始化 `<home>/layout.json` 与 `<home>/<profile>/profile.json`。
- 工作区标记 `.workspace-profile.json` 决定准入：production 接受 production/none 且可在任意位置；development 必须标记 development 且位于 `<home>/development` 内；test 必须标记 test 且位于 `$TMPDIR`。realpath 会跟随符号链接，逃逸即拒绝。
- 校验失败时进程非零退出并打印单一可读错误，不回退到默认或其他 profile 路径，也不启动调度器或传输服务。
- `getWorkspaceConfig` 由 app 覆盖为 `{ path, defaultPath, source, profile, dataHomePath, pendingPath? }`；`setWorkspacePath` 校验后原子写入该 profile 的 launcher 配置并返回 `restartRequired`。
- 保存时与启动时各校验一次：绝对路径、父目录存在且可写、外置卷已挂载、目标为空目录或包含 `vfs.db` 的已有工作区；非空普通目录、根目录、home、当前工作区及其内部路径一律拒绝。
- 运行期不热切换；`pendingPath` 实时读取 launcher 配置，重启后生效。
- 切换路径不移动、复制或删除旧工作区数据；`workspace/config.json` 随工作区走。
- development 的媒体归档目标被强制限制在 `<home>/development/archive`；配置越界时忽略配置并在归档状态中报错，production 行为不变。

**理由**:

- 一个数据主目录让开发数据、真实数据和测试数据有清晰边界，备份/迁移/删除都以 profile 为单位。
- 标记 + 准入矩阵把"误连生产库"变成启动期硬失败，而不是运行期隐患。
- 路径是"打开工作区之前"就需要的信息，只能存放在工作区之外；per-profile launcher 同时满足隔离与用户自定义。
- CLI/env 保持最高优先级，便于开发与排障；Options 提供普通用户的图形入口。

**迁移（旧数据 → production）**:

`pnpm data:migrate` 把旧的 `~/.vfs-workspace`、旧 launcher 配置和旧 Electron userData 迁入 `<home>/production`。迁移在锁、后端健康探测、WAL 活跃检查和磁盘空间检查通过后执行；同卷 rename、跨卷 copy，复制 Electron userData 时保留源；验证 blob 数量/字节数、抽样 SHA-256、`PRAGMA integrity_check`/`quick_check` 通过后才写入 production 标记与 launcher。旧 launcher 保存为 `config.json.legacy` 并在原路径写入兼容指针；状态记录在 `<home>/migration-state.json`，支持 `--resume`，源目录保留用于回滚。

### Decision 4: VFS API Design

**选择**: RPC-style WebSocket API + HTTP file endpoints。

**WebSocket API Methods**:

- `saveFile(buffer, mimeType, sourceUrl?, capturedAt?)` → `{ hash, duplicate, size }`
- `getFile(hash)` → `{ buffer, mimeType, size, metadata }`
- `trashFile(hash)` → `{ success }`
- `restoreFile(hash)` → `{ success }`
- `restoreAll()` → `{ success, count }`
- `purgeFile(hash)` → `{ success }`
- `emptyTrash()` → `{ success, count }`
- `listFiles(query)` → `{ items, total, hasMore }`（`status`: `active` / `trashed` / `all`）
- `updateMetadata(hash, updates)` → `{ success, updatedMetadata }`
- `getMetadata(hash)` → `metadata`
- `getThumbnail(hash, size)` → `{ buffer, mimeType }`
- `getStats()` → `{ totalFiles, totalSize, byCategory, trashFiles, trashSize }`
- `getWorkspaceConfig()` → `{ path }`
- `setWorkspaceConfig(config)` → `{ success }`
- `enqueueTask({ taskType, hash, priority?, maxAttempts?, requeue? })` → `{ success }`
- `recordSkippedTask({ taskType, hash, error, priority?, maxAttempts? })` → `{ success }`（终态跳过；新建或转换 pending/failed，保留 completed）
- `claimTasks(limit)` → `[ { id, task_type, target_hash, status, attempts, ... } ]`
- `updateTaskStatus({ taskType, hash, status, error?, retryDelayMs? })` → `{ success }`
- `requeueTask(taskType, hash)` / `requeueAll({ taskType?, ineligibleMimeTypes?, skipError? })` → `{ count }`
- `recoverStaleProcessingTasks()` → `{ count }`
- `skipIneligibleTasks({ ineligibleMimeTypes, error, taskTypes? })` → `{ count }`（启动对账）
- `getTasksByHash(hash)` → `[ task ]`
- `getQueueStatus()` → `{ pending, processing, completed, failed, skipped, total, byType }`
- `retryFailedTasks({ taskType?, ineligibleMimeTypes?, skipError? })` → `{ count }`
- `getDecodableImageMimeTypes()` / `getDistinctMimeTypes()` → 资格判定所需的解码能力与索引内 MIME 集合
- `clearQueue(taskType?)` → `{ success }`
- `applyClassification({ hash, tags, aliases?, confidence?, modelUsed? })` → `{ tags }`
- `setFileStarred(hash, starred)` / `updateFileNotes(hash, notes)` → 更新后的元数据
- `addFileTags(hash, tags[])` / `removeFileTags(hash, tags[])` → `{ tags }`（事务合并，保留 `system:*`，用户新标签以 `created_by='user'` 建词条）
- `getSourceDomains(limit?)` → `{ domain, count }[]`
- `getTagVocabulary(limit?)` / `resolveTagName(name)` / `listTags(options)` → 标签词表
- `renameTag({ id, name, label? })` / `mergeTags(sourceId, targetId)` / `deleteTag(id)` / `setTagPinned(id, pinned)` → 标签治理

**理由**:

- RPC 风格便于 Extension 调用和错误处理。
- 每个方法职责单一，便于实现和测试。
- 文件展示和下载通过 HTTP 端点直接完成，减少 Background 转发负担。

### Decision 5: App 作为中央协调器

**架构**:

```
packages/app（长驻 Node 进程）:
├── bootstrap            # 构造 VFSAPI / ai / config / scheduler，启动 transport
├── Scheduler            # claim → handler → 回写，全局并发、退避、stale recovery
├── ConfigStore          # 配置真源 + chrome.storage 一次性迁移 + 镜像推送
├── EventBus             # 聚合 vfs/scheduler/ai 事件 → transport → extension
└── VFSAPI（packages/vfs）+ OllamaClient（packages/ai）

Chrome Extension（薄层）:
├── DebuggerCaptureController  # CDP 捕获
├── VideoDownloadManager       # offscreen 下载（re-download）
├── VideoAssemblyController    # 完整缓冲区间组装（buffer-only）
├── 薄 VFSWebSocketClient      # RPC + 事件中继
├── 配置镜像                   # app 推送，capture 使用
└── Side Panel / Options / Offscreen UI
```

**理由**:

- 调度器、Ollama 客户端和配置不再受 MV3 service worker 30 秒空闲挂起影响，可真正长驻运行。
- 调度器和 AI 通过进程内 `VFSAPI` 读写存储，任务操作与媒体读取不再经 WebSocket 序列化。
- extension 只保留浏览器专属能力（CDP、offscreen、UI）与薄中继，bundle 与冷启动时间显著下降。
- 配置以 app 为真源，extension 持镜像，避免 chrome.storage 与后端状态分叉。

### Decision 6: 媒体归档采用"本地工作区 + 单向复制"

**选择**: 工作区（`vfs.db`、`blobs/`、`thumbnails/`）始终留在本地；每个新增媒体在统一任务表中生成一条 `archive` 任务，由 app 内的独立 runner 异步复制到用户指定的挂载目录（如 NAS）。

```
ingest ──▶ tasks(archive, pending)
                 │
   MediaArchiveWorker runner ── claimTasks(1, ['archive'])
                 │
                 ├─ 成功 ──▶ tasks(archive, completed)
                 └─ 失败 ──▶ tasks(archive, pending, next_run_at 退避)

本地工作区                         目标目录（SMB / 外置盘）
blobs/<hash>.<ext>  ──copy──▶  .<hash>.<ext>.part ──rename──▶ <hash>.<ext>
      ▲
      └── files(created_at, hash) 对账游标 + media-archive-state.json
```

- Options 任务页顶部有专用的「媒体归档」卡片，展示已完成/总数、进度条与处理中/待处理/失败计数；TaskConsole 的按类型卡片不重复展示 archive。
- AI `Scheduler` 只领取自己注册的任务类型，归档 runner 只领取 `archive`，互不抢占。
- 归档 runner **不复用 AI 调度器**：`classificationPaused` 默认 true，且 Ollama 不可用时 `Scheduler.tick` 会直接返回；复用会让归档一起停摆。
- 目标目录本身就是去重状态：`<hash>.<ext>` 且 size 一致即视为已归档；状态文件只保存 `activatedAt`、对账游标与换目标时的 requeue 标记。
- 只归档首次启用后新增的文件；更换目标时把游标重置到 `activatedAt`，以 `requeue: true` 重建任务并补齐缺失文件。
- 失败任务通过任务引擎的 `attempts` / `next_run_at` 无限重试（指数退避，上限 1 小时）；`max_attempts` 取极大值，任务不会被永久判失败。
- 目标路径必须已存在且可写；每轮 drain 前校验，未挂载时跳过且不创建目录。归档失败不影响 app 启动。

**为什么不做**:

- 把整个工作区放到 SMB：SQLite WAL 需要共享内存，SMB 上无法打开 WAL 模式的 `vfs.db`。
- 把 `blobs/` 软链到 SMB：HTTP 流式上传使用本地 `.tmp` → `rename` 到 `blobs/`，跨文件系统会 `EXDEV`，视频捕获全部失败。
- 把归档任务交给 AI `Scheduler` 消费：暂停语义与 Ollama 可用性会让归档停摆，大文件复制也会与 AI 推理争抢并发。

## 数据流

### 捕获流程

```
1. 用户在 Side Panel 对当前标签页点击「开始捕获」
   ↓
2. Background 检查全局单会话约束；如有其他会话先停止它
   ↓
3. DebuggerCaptureController attach 当前 tab，CaptureSessionStore 创建会话
   ↓
4. CDP Network.enable 监听网络响应
   ↓
5. Network.responseReceived 记录候选图片请求并过滤 MIME type/大小
   ↓
6. Network.loadingFinished 后调用 Network.getResponseBody
   ↓
7. 解码 base64/body → buffer
   ↓
8. Background FileManager.handleCaptureMedia()
   ↓
9. FileManager.handleCaptureMedia() → POST /upload（流式二进制，不再经 WS JSON）
   ↓
10. app: VFS 流式计算 hash、落临时文件并原子入库，自动 enqueue AI 任务
   ↓
11. Response: { hash, duplicate, size }
    ↓
12. app 广播 file:captured；extension 中继给 Options 媒体库
    ↓
13. Background 同时把 saved/duplicate/skipped/failed/video/AI 事件写入会话并广播 capture:session
    ↓
14. Side Panel 渲染当前会话的实时捕获流与会话指标；事件日志展开后显示原因
```

会话快照写入 `chrome.storage.session`，用于 Panel 关闭或 Service Worker 重启后的恢复。会话只属于当前标签页并跨页面导航保留；浏览器重启后清除。

### 一次性捕获流程

```
右键图片 ───────────────▶ Context Menu
                              │
侧栏 [抓取本页媒体] ──▶ 注入 DOM 扫描器 ──▶ 候选预览（缩略图/尺寸/类型）
                              │                       │
                              ▼                       ▼
                     http(s) / data: / blob:     用户多选
                              │                       │
                              ▼                       ▼
                     OneShotCapture.resolve ──▶ FileManager (POST /upload)
                              │                       │
                              ▼                       ▼
                     app ingest hook ──▶ AI / archive / file:captured
```

- 扫描只在用户点击时注入，不常驻页面。
- `http(s)` 由 Background 使用 host permission 拉取；`data:` 在 Background 解码；`blob:` 在页面 MAIN world 读取（受 blob 生命周期和页面 CSP 限制）。
- 默认过滤 128×128 以下、1 KB 以下和 SVG 候选；单次最多 300 个；URL 与 hash 双重去重。
- 一次性捕获**不创建、不修改、不写入**捕获会话，不 attach debugger；保存结果通过 `file:captured` 进入全局媒体库，只出现在扫描预览/结果里，不进入会话 feed 或计数器。

### AI 任务流程

```
1. app 在 POST /upload（或兼容的 saveFile）入库成功后触发 ingest hook
   ↓
2. app 自动 enqueue classify + rename（幂等）
   ↓
3. VFS: insert tasks (UNIQUE(task_type, target_hash), ON CONFLICT DO NOTHING)
   ↓
4. app Scheduler 每 5s tick（或由事件 kick）：
   a. 若暂停 / Ollama 不可用 → 跳过
   b. claimTasks(可用并发) —— 条件 UPDATE 保证原子认领
   ↓
5. classify handler（packages/ai）:
   a. 通过 VFSAPI 读取大缩略图（回退原图）
   b. Ollama 融合调用 → tags + aliases + confidence
   c. VFS applyClassification()：事务解析/创建标签、写别名、按文件差异增量维护 usage_count、保留 system:*、停写 category
   d. 合并窗口结束后广播一次 tags:updated（含最新 tags + counts）
   ↓
6. rename handler:
   a. Ollama 视觉调用 → 展示名
   b. VFS updateMetadata({ ai_filename })
   ↓
7. 成功：updateTaskStatus(completed)，广播 task:completed + 类型事件
   失败：updateTaskStatus(failed, retryDelayMs) —— attempts 未达上限则回到 pending 退避
   ↓
8. app 启动时 recoverStaleProcessingTasks()，按持久化运行意图决定是否启动调度器
```

两种任务只共享全局并发与队列，状态、重试与手动刷新彼此独立；单文件刷新调用
`requeueTask(taskType, hash)`，全量重扫调用 `requeueAll(taskType)`。

### 文件展示流程

```
1. Options 媒体库或 Side Panel 收到媒体事件
   ↓
2. Build HTTP URL:
   - Original: http://localhost:8766/files/{hash}
   - Thumbnail: http://localhost:8766/files/{hash}/thumbnail?size=medium
   ↓
3. Browser loads and caches HTTP response directly
   ↓
4. VFS HTTP Server reads blob/thumbnail from workspace
```

单文件下载默认使用 `Content-Disposition: inline`，供图片预览与 `<video>` 按需读取/seek；显式下载请求 `?download=1` 时返回 `attachment`，文件名优先取 `ai_filename` + 真实扩展名，缺失时回退到 `<hash>.<ext>`；文件名会清理路径分隔符、控制字符和保留名，并提供 RFC 5987 的 `filename*`。文件端点支持单段 `Range`、`ETag`/`If-None-Match` 和 `HEAD`，并以流式响应避免把大视频整体读入内存。

#### 媒体导出

Options 媒体库的多选导出在扩展侧完成：它通过 HTTP 逐个读取选中的原图，用流式 zip 写入器打包，并附带 `metadata.json`（hash、MIME、大小、捕获时间、来源、标签、备注、收藏、AI 文件名、置信度、模型）。导出上限为 500 项 / 1 GB，逐文件显示进度，读取失败的条目会跳过并在结果中报告，不会生成半成品归档。

## 风险和缓解

### Risk 1: VFS Service 未启动

**风险**: Extension 需要先连接本地 VFS Service；服务未启动时无法保存文件。

**缓解**:

- Options 概览和 Side Panel 显示 VFS 连接状态。
- WebSocket 客户端支持自动重连。
- README 明确要求先启动 VFS Service。
- 服务可独立运行和调试，启动失败更容易观察。

### Risk 2: 端口冲突或本地防火墙限制

**风险**: 默认端口 8765/8766 可能被占用或被本地安全策略阻止。

**缓解**:

- VFS Service 支持通过环境变量配置端口。
- 端口选择集中在服务入口，便于调整。
- 连接状态和错误日志帮助定位问题。

### Risk 3: 多个 UI 表面共享状态

**风险**: Side Panel、Options 概览和媒体库同时打开时，事件、会话和分类调度状态需要保持一致。

**缓解**:

- Background Service Worker 作为中央协调器，会话快照通过 `capture:session` 广播。
- VFS Service WebSocket Server 广播事件。
- 分类队列持久化在 SQLite 中，避免仅依赖 UI 状态。

### Risk 4: Ollama 服务不可用

**风险**: Ollama 服务未启动或模型不可用时，分类功能失效。

**缓解**:

- Extension 检测 Ollama 健康状态。
- Options 概览、媒体库和 Side Panel 显示 Ollama 状态提示。
- 分类失败时保留原文件，仅标记任务失败或保持未分类。
- 用户可选择不安装 Ollama，仅使用基础捕获功能。

### Risk 5: SQLite 数据丢失

**风险**: SQLite 文件损坏或误删导致元数据丢失。

**缓解**:

- blob 文件独立存储，即使 SQLite 损坏也能恢复物理文件。
- Hash 存储使物理文件无冲突。
- 未来可考虑 WAL 模式、备份或导出能力提高可靠性。

## 未来扩展

### 多语言分类支持

支持中文和英文分类提示，可通过配置面板切换或扩展：

```typescript
const PROMPTS = {
  zh: '将这张图片分类到：截图、照片、表情包、插图、证件...',
  en: 'Classify this image into: screenshot, photo, meme, illustration...',
};
```

### 文件名风格配置

支持多种文件名生成风格：

- **Hash**: `{hash}.jpg`（默认，防冲突）
- **AI Name**: `{ai_filename}.jpg`（智能命名）
- **Timestamp**: `{YYYY-MM-DD_HH-mm-ss}.jpg`（时间戳）
- **Custom**: 用户自定义模板

### 批量导出和迁移

可通过 API 导出文件和元数据，支持迁移到其他存储方案。

## 相关文档

- [README.md](README.md) - 项目概述和快速开始
- [Extension README](packages/extension/README.md) - Chrome 扩展说明
- `packages/ui/` — 桌面 UI 包（React + TS + antd，Vite 多页构建）
- `packages/vfs/` — 存储与传输库（VFSAPI、WS/HTTP）
- `packages/ai/` — Ollama 集成
- `packages/app/` — 长驻后端编排
