# Trove - Architecture Documentation

本文档说明 Trove 当前的技术架构、设计决策和主要数据流。所有描述以 `packages/` 下的实际代码为准。

## 产品面

Trove（Electron，macOS）是唯一入口：浏览器壳、捕获宿主、Agent 运行时、自动任务、内置后端与全部 UI 都在一个应用内，共用 `vfs` / `app`。历史上的 Chrome 扩展与 loopback CDP bridge 已移除，捕获只面向应用内标签。

### 桌面架构

```
主窗口（BaseWindow）
├─ chromeView — trusted renderer，覆盖全窗口
│  ├─ title band：44px 全宽，左侧预留 80px 交通灯区，含标签条/分区标题/Chat 开关
│  └─ left rail（56↔200 可折叠）· top bar/地址栏 · modal
├─ 首页：page WebContentsView ×N + omnibox overlay view + 单个共享 captureView（320）
└─ 分区：媒体库 / 标签 / 自动任务 / 设置 — singleton section WebContentsView，只挂载 active

Chat sidecar（第二个 BaseWindow）
└─ frameless、opaque、400px 宽，跟随主窗口高度/顶边/移动；floating | docked | off

main process
├─ BrowserTabModel（page-only）· HistoryStore · find · zoom · context menus · session restore
├─ CaptureManager · PageSession(CDP) · BufferLedger · TrackPairer · FfmpegMuxer · CaptureSink
├─ PiAgentHost · AgentRunManager · CopilotManager · ChatStore · AgentPolicy · SignInMonitor
├─ AutomationTaskStore · AutomationService · AutomationScheduler
├─ tool catalog · skills · media:// · BackendManager
└─ window（glass / layout / state）· tray · menu · updater

Backend utilityProcess（pnpm deploy 的 packages/app）
├─ VFSAPI · ConfigStore · EventBus · processMedia · vision
└─ WS 127.0.0.1:18765（dev 18775）· HTTP 127.0.0.1:18766（dev 18776）
```

关键决策：

- **UI 独立成包**：所有桌面 UI HTML、React/TypeScript 组件与样式位于 `packages/ui`，由 Vite 多页构建到 `packages/desktop/renderer/ui/`；`packages/desktop` 只保留主进程与 preload。开发期 `pnpm dev` 同时启动 Vite dev server 与 Electron；`pnpm dev:desktop:ui` 只保留桌面侧。Electron 加载本地 Vite dev server 获得 Fast Refresh；打包运行只加载 `file://` 产物。
- **单窗口 + 全局导航**：左侧 rail 是唯一的应用级导航（首页/媒体库/标签/自动任务/设置）。`BrowserTabModel` 只管理 page tabs；分区是 singleton section views，不再创建 BrowserWindow 或 tab-strip app tab；只挂载 active 的 `WebContentsView`（`src/browser/app-routes.ts`）。
- **Chat 是独立 sidecar**：`chat-host/chat-window.ts` 的 `ChatWindowHost` 用一个 frameless、opaque、400px 宽的 `BaseWindow` 承载聊天，跟随主窗口高度、顶边与移动；`floating` / `docked` / `off` 三态，主窗口全屏或右侧空间不足时退回 docked 右栏。窗口层级由原生插件 `window-order.ts` 维护。聊天渠道经 `ipc/sender-gate.ts` 限制只接受该窗口的调用。
- **自定义标题栏**：macOS 窗口使用 `titleBarStyle: 'hiddenInset'` 保留原生交通灯；顶部 44px 全宽 title band 左侧预留 80px 交通灯区，Home 标签条、非 Home 分区标题和 Chat 开关都在 band 内。rail、Chat 列与内容区从 band 下沿开始，全屏时预留区收起。布局常量集中在 `window/layout.ts`（titlebar 44、rail 56↔200、chat dock 400、capture panel 320）。
- **macOS 毛玻璃**：`window/glass.ts` 选择材质后端——macOS 26+ 使用 `window_order` 原生插件里的 `NSGlassEffectView` 分区玻璃（title band、Home 地址行、rail、dock 的 Chat 列；浮动 Chat 是整窗 16px 圆角区域）；插件缺失或系统较旧时退回 Electron `vibrancy: 'under-window'`。窗口透明、渲染器画布透明，玻璃区域位于 `contentView` 最底层且不参与命中测试。全屏、Reduce Transparency、`BMR_DISABLE_GLASS=1` 与非 macOS 平台退回不透明表面；主题切换通过 `nativeTheme.themeSource` + 原生 tint + CSS `--glass-*` 变量（含 `prefers-reduced-transparency` 兜底）同步。
- **窗口几何持久化**：`window/window-state.ts` 记录并恢复主窗口位置尺寸；`persist:web` 会话跨重启保留站点登录态。
- **首页拥有浏览器**：page-tab strip、地址栏、active page 视图和底部 Capture 面板只在首页出现；浏览器标签仅用于浏览外部网页。
- **地址栏是 omnibox**：用户输入先经 `resolveOmniboxInput` 判定为 URL 或搜索（默认 Google；`localhost`/IP 使用 http；`Cmd/Ctrl+Enter` 强制 URL，`Alt+Enter` 新标签）。候选来自已打开的用户标签与本地 SQLite 历史，由独立的 trusted overlay `WebContentsView` 渲染在地址栏正下方，只覆盖自身矩形，页面不缩放、不重排。
- **本地浏览历史**：`userData/omnibox-history.db` 记录用户页面标签的主框架 http(s) 导航、标题和输入次数，上限 5000 条，仅保存在本机；历史用于地址栏排序与内联补全，可在设置中清除。
- **可折叠 rail**：rail 可折叠（56px ↔ 200px）；底部 Capture 面板仅首页显示，切换分区时后台捕获不中断。
- **共享登录**：AI 默认操作 active tab 的 `persist:web`；独立运行使用 agent-owned 隔离分区 `isolated-<id>` 并在结束时清理（`session/profiles.ts`）。
- **全局 Copilot**：`CopilotManager` 将消息转成 turn/run，工具步骤以卡片展示；支持排队、中断并发送、暂停/恢复/接管/停止；权限模式 `auto | ask | full`。
- **可观察/可接管**：`AgentRunManager` + `AgentRunStore`（`userData/agent-runs.db`）持久化 run/step/event，`ChatStore` 在同一库持久化 thread/message/turn；Dock/Tray 反映进度；`SignInMonitor` 在登录/验证码或需要用户输入时触发等待接管。
- **权限/对话框**：App 级全页提示使用 trusted chrome overlay（置于内容 view 之上）；系统文件选择/保存仍用原生对话框。
- **媒体**：UI 通过 privileged `media://vfs/files/...` 读取文件/缩略图（Range/ETag/HEAD）；本地 HTTP 只服务内部与独立客户端。
- **打包**：electron-builder 生成 arm64 dmg/zip；后端通过 `pnpm deploy` 放入 `Resources/backend`，Electron 以 utilityProcess 启动。
- **更新**：打包版通过 `CAPTURE_BROWSER_UPDATE_URL` 指向的 generic feed 使用 electron-updater（启动 10s 后首查，之后每 6h，退出时安装）；开发态不联网。默认 `mac.notarize: false`，公证需显式使用 `dist:mac:notarize`。

### 启动顺序

`src/main.ts` 在模块加载时就完成 profile 解析（`resolveDesktopProfile()` → 设置 `BMR_PROFILE`/`BMR_HOME`/`BMR_ALLOW_REAL_DATA`、`app.setName`、`app.setPath('userData', …)`），`prepareDesktopUserData` 以 `0700` 创建 userData。`single-instance` 锁之后按序装配：应用偏好 → 窗口状态 → 主题 → `HistoryStore` → `AgentRunStore`/`AgentRunManager` → Dock 指示器 → `ChatStore` → `CopilotApprovalBroker` → `CopilotManager` → 浏览器/媒体/标签工具 → `AgentPolicy(Store)` → 自动任务三件套与默认任务播种 → `PiAgentHost` + `FallbackAgentDriver`（内含 `RuleBasedAgentDriver`）→ `SignInMonitor` → `hardenWebSession('persist:web')` → `BackendManager.start()` + `AutomationScheduler.start()` → 在 `persist:ui`/`persist:web` 上注册 `media://` → 建窗 → Tray → AutoUpdater。

## 数据隔离（Profile）

真实数据、开发数据与测试数据通过 profile 全链路隔离，调试进程不能读写 production 数据。profile 规则与目录布局真源在 `packages/vfs/src/profile.ts`，桌面与后端复用同一套判定。

| 层         | 隔离手段                                                                                                                                    |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 磁盘       | `<home>/<profile>/{profile.json,launcher.json,user-data/,workspace/}`；development 额外拥有 `archive/`                                      |
| 准入       | 工作区 `.workspace-profile.json` + realpath containment；development 必须位于 `<home>/development`，test 必须位于 `$TMPDIR`，违反即启动失败 |
| 传输       | WS 连接必须带匹配的 `?profile=`（否则 `4403`，且不处理 RPC）；HTTP `POST /upload` 必须带匹配的 `X-BMR-Profile`（否则 `403`，不落临时文件）  |
| 桌面       | `app.setPath('userData', <home>/<profile>/user-data)`；per-profile 端口与 keychain service；单实例锁互不干扰                                |
| 后端       | `BackendManager` 收到 profile 不匹配的 `vfs:connected` 时直接终止后端进程                                                                   |
| 未打包限制 | production 需要 `BMR_PROFILE=production` + `BMR_ALLOW_REAL_DATA=1` 双重显式开启                                                             |

**端口**（`defaultPorts(profile, face)`）：

| 场景                   | WS    | HTTP  |
| ---------------------- | ----- | ----- |
| standalone production  | 8765  | 8766  |
| standalone development | 9765  | 9766  |
| desktop production     | 18765 | 18766 |
| desktop development    | 18775 | 18776 |
| test（两种面）         | 0     | 0     |

独立后端可用 `VFS_WS_PORT` / `VFS_HTTP_PORT` 覆盖；未打包桌面可用 `CAPTURE_BACKEND_WS_PORT` / `CAPTURE_BACKEND_HTTP_PORT` 覆盖。

**开发工具**：`pnpm dev` 是完整开发栈（development profile + app 构建 + UI HMR + Electron），`pnpm dev:debug` 额外开启 main 9229 / renderer 9444；`pnpm dev:desktop:ui` 只启动桌面。`pnpm dev:setup` 幂等准备 development 子树；`pnpm dev:seed` 通过真实 `VFSAPI.saveFile` 写入确定性媒体与代表性状态（重复执行不新增行/blob）；`pnpm dev:seed --ai` 只入队分类；`pnpm dev:seed --reset` 复用受保护的 reset；`pnpm dev:doctor` 校验布局/标记/launcher/端口；`pnpm dev:reset` 仅在 realpath、目录名、父目录、标记与嵌套工作区检查全部通过后删除 development。测试统一使用 `BMR_PROFILE=test` 与 `$TMPDIR` 下的一次性工作区。

## 架构概览

系统由桌面宿主、长驻 app 编排层（含媒体视觉模块）与 vfs 存储/传输层组成。所有捕获、入库、调度与业务发起都在桌面进程内完成；`app` 是被调用的一侧，不再自行驱动任何循环。

```
Trove（Electron main）
├─ CaptureManager · Agent/Copilot · Automation · UI（packages/ui）
└─ utilityProcess
   └─ packages/app（组合根 · 配置真源 · 事件总线 · processMedia · 视觉）
      ├─ vision：本地 OpenAI 兼容分类 / 重命名
      └─ packages/vfs：VFSAPI + SQLite/blob/thumbnail + WS/HTTP
                     ↓
      本地视觉服务（OpenAI 兼容 /v1；Ollama 预置默认 http://localhost:11434/v1）
```

## 组件职责

### 0. UI（`packages/ui`）

- **职责**：桌面渲染层的唯一来源——信任壳（rail、标签条、地址栏、查找、模态）、分区页（媒体库/标签/自动任务/设置）、捕获面板、Copilot 聊天岛、omnibox 建议 overlay、静态 start/error 页，以及 typed preload bridge。
- **页面入口**：`pages/index.html`（shell）、`library.html`、`tags.html`、`automations.html`、`desktop-settings.html`、`capture.html`、`chat.html`、`omnibox.html`、`static/`。
- **设置分区**：以 Tabs 组织——通用 / AI / 捕获 / 存储与数据 / 诊断；AI 标签内含 provider 配置、聊天人格、工具目录卡片与技能卡片。
- **技术**：React 18、TypeScript、Ant Design 6 + `@ant-design/x`、Vite 多页构建；信任页允许 antd 的 CSS-in-JS 内联样式，脚本仍限制为本地来源。
- **边界**：不 import `electron`；preload 实现（`packages/desktop/src/preload.ts`）仍留在 desktop，所有分区页只消费 `window.desktop`。
- **产物**：`packages/desktop/renderer/ui/pages/*.html` + `assets/*`，由 electron-builder 的 `renderer/**/*` 规则打进应用。
- **开发**：`pnpm dev` 启动完整开发栈：Vite dev server（127.0.0.1:5173，strict port）、Electron（通过 `CAPTURE_UI_DEV_SERVER` 加载并启用 HMR）；主进程/preload 改动仍需重启。`pnpm dev:desktop:ui` 只启动桌面侧。

### 1. 桌面捕获宿主（`packages/desktop/src/capture`）

`CaptureManager` 为每个页面标签维护一个 `CaptureRunner`，runner 通过 `CaptureTarget` 接口封装该标签的 `WebContentsView`（实现见 `local-target.ts` 的 `createLocalCaptureTarget`）：

- `DebuggerChannel`：封装 `webContents.debugger`，供 `PageSession` 发送 CDP 命令与接收事件。
- `PageFetcher`：使用 `executeJavaScript` / `session.fetch` 读取响应体与补区间。
- 每个标签最多一个会话，不同标签可以并发捕获；切换标签不结束会话。
- 会话快照携带所属 tab id，记录目标 id、label、页面 URL 与错误原因。
- 目标关闭或 debugger 意外 detach 只结束该标签的会话。
- 捕获视图是全局共享的单个 `captureView`，按 active home tab 定位，而不是每标签一个 view。

#### 视频捕获模式

```
off | re-download（默认）| buffer-only

re-download
  responseReceived(video/*) → evaluateVideoResponse → PageFetcher 读取完整 URL
      → 落临时文件 / 直接入库（图片体流同路径）

buffer-only
  responseReceived(video/*, 200/206)
      → dataReceived 字节计数 → BufferLedger 区间账本
      → loadingFinished 后通过 Network.streamResourceContent / Range 读取缺失区间
      → 区间并集覆盖 [0,total) → TrackPairer / FfmpegMuxer → CaptureSink 入库
      → 有洞时按 videoAssemblyFillGaps 对缺失区间发起带页面凭证的 Range 请求
      → 关闭补洞时丢弃并记录 video-skipped
```

- 模式优先级：捕获面板显式选择（会话期 `setVideoMode`）> `videoCaptureModeByHost` 最长后缀匹配（`resolveVideoCaptureMode`，在 attach 时决定）> 全局 `videoCaptureMode`。
- 图片与视频体都通过桌面 `CaptureSink`（`VfsCaptureSink` / `FileCaptureSink`）入库；去重、大小限制、MIME 允许列表与 mux 规则统一。
- 音视频分离资源由 `TrackPairer` 配对并用 `FfmpegMuxer` 合并；mux 失败会保留单轨。

### 2. App（`packages/app`）

长驻 Node 进程与组合根，**不含任何自主循环**：

- `index.ts`（bootstrap）：解析 profile 与 data home → `defaultPorts(profile,'standalone')` → 解析/校验工作区 → `SQLiteDatabase` → `ConfigStore.load()` → `BlobStorage` / `ThumbnailStorage` → `VFSAPI` → `EventBus` → `VisionClient`（注入以 VFSAPI 为后端的 `MediaReader`，超时 180s）→ 外部 RPC handler → WS server → HTTP server → EventBus→WS 广播管道 → `api.setIngestHook` → 遗留任务清理 → 启动 banner。
- `handlers.ts`（外部 RPC）：`getConfig`、`updateConfig`、`migrateConfig`、`getWorkspaceConfig`、`setWorkspacePath`、`getMediaStorageInfo`、`setMediaStoragePath`、`trashFile`、`restoreFile`、`restoreAll`、`purgeFile`、`emptyTrash`、`processMedia`。这些方法先于 VFS 方法表命中。
- `ConfigStore`：配置真源（`<workspace>/config.json`）+ 权威标记 `.config-authoritative`；保留旧配置的一次性导入入口，导入在已权威时跳过。
- `EventBus`：同步 pub/sub，聚合 vfs 与视觉处理事件并经 transport 推送；不做时间窗口合并，每个事件即时广播。应用事件：`file:captured`、`file:restored`、`file:trashed`、`file:purged`、`trash:restored-all`、`trash:emptied`、`config:updated`、`tags:updated`；transport 侧另有 `vfs:connected` 与任务/标签变更后的 `queue:updated`、`tags:updated`。
- 入库钩子：`POST /upload` 与 `saveFile` 成功后广播 `file:captured`（恢复时 `file:restored`），事件驱动桌面自动任务。
- **已退役**：classify/rename 自主队列与 `MediaArchiveWorker` 都不再存在。启动时把未完成的 `classify`/`rename`/`archive` 任务行标记为 `skipped`（保留历史，永不再被领取）。

### 3. 自动任务（`packages/desktop/src/automation`）

桌面侧的触发式无人值守 AI 模块，与 `packages/app` 无关：

- `types.ts`：任务、触发器与常量——name ≤80、prompt ≤8000、interval 1–1440 分钟、daily `HH:mm`、事件名固定 `file:captured`、批量上限 50、事件去抖 10s、pending 批次 TTL 30min、tick 30s、工具策略 `workspace-readonly`。
- `task-store.ts`：任务定义经 `AgentRunStore` 持久化在桌面 `userData/agent-runs.db`；每个任务有稳定 id、name、prompt、providerId、modelId、`triggers[]`、`enabled`、`toolPolicy`、`seedKey`、`nextRunAt`，以及恰好一个绑定的 chat thread。provider/model 不在配置中时拒绝保存。
- `defaults.ts`：首次出现可用 provider/model 时播种两个不可删除的默认任务「自动打标签」与「自动重命名」，绑定 `file:captured` 事件并默认启用；播种标记带 seed 版本，低版本时补齐缺失默认但不覆盖用户编辑。
- `scheduler.ts`：单一 tick 循环同时处理 schedule 与 event 触发。间隔/每日触发在到期时启动并在启动后前移 `nextRunAt`；应用启动时过期计划最多补跑一次；手动运行不影响计划。事件触发按任务去抖合并成一批（按 hash 去重、上限 50，超出时说明总数与收录数），触发上下文只含事件名、批量计数与每个文件的 hash/MIME/大小/来源域名/捕获时间，不含页面 URL、标题或本地路径。
- `service.ts`：以 `origin: 'automation'` 复用 `CopilotManager` / `AgentRunManager` 启动 run，把用户消息与 turn 追加到任务自己的线程，绝不改动用户当前活动会话。
- `approval.ts`：无人值守运行的工具守卫——策略放行的（工作区只读工具 + `process_media`）自动批准且不等待用户；策略外的直接拒绝。存在阻塞中的 agent run 时触发进入 pending 重试，超 30min 记为 skipped；同一任务同时最多一个 run。
- 任务删除只移除定义与调度，保留绑定线程；默认任务的线程受保护，反过来也让任务保持存在。

### 4. Agent 与 Copilot（`packages/desktop/src/agent`、`copilot`、`tool-catalog`、`skills`）

- `PiAgentHost`（`agent/pi/host.ts`）在 app-owned **utilityProcess** 中驱动 Pi，worker 入口是 `pi-worker/agent-worker.mjs`，Electron 侧传输见 `pi/electron-transport.ts`。
- `resolveRunConfig` 按 run 来源（`automation` vs `copilot`）切换 system prompt、provider、工具集与模型。
- `FallbackAgentDriver` 用 `RuleBasedAgentDriver` 包装 Pi，Pi 不可用时保持基础可用性与明确的降级原因。
- `AgentRunManager` + `AgentRunStore`：run/step/event 生命周期、限额与持久化；`AgentPolicy`/`AgentPolicyStore`（`userData/agent-policy.json`）提供速率与工具准入。
- `copilot/`：`ChatStore`（threads/turns，`agent-runs.db`）、`CopilotManager`（消息 → turn/run、排队、中断并发送、暂停/恢复/接管/停止）、`CopilotApprovalBroker`（交互式审批）。
- `agent/providers/`：provider 配置为 version 2 结构，支持 `openai-completions` / `openai-responses` / `anthropic-messages` / `google-generative-ai` 四种 API 形态，带 `consent` 云端外发授权、per-provider 模型列表、聊天人格预设（`assistant|concise|analyst|friendly|custom`）、工作目录与附加指令；密钥存 macOS keychain（服务名 `com.capturebrowser.pi.provider`），`draft.ts` 处理未落盘编辑，`ollama.ts` 提供模型列举，`vision.ts` 从调用任务的 provider 解析媒体视觉目标并做名称启发式判定。
- `agent/tools/`：`browser-tools.ts` / `media-tools.ts` / `tab-tools.ts` 加 WebContents 页面适配器；`catalog.ts` 定义预设工具的五类目录——浏览器与 CDP、媒体库、AI 工作区、媒体捕获、运行辅助，并把 `process_media` 标为自动任务专用但需通过策略守卫。
- `tool-catalog/ipc.ts`：工具启停的 IPC 面；被禁用的预设工具既不提供给模型也不执行，禁用集合持久化在 profile 级偏好并广播给所有 UI 表面。
- `skills/`：AI 工作区 `skills/` 目录扫描（子目录含 `SKILL.md` 或直接 `.md`，不递归 skill root，跳过隐藏项与 `node_modules`，realpath 越界即忽略）；校验 name（小写字母/数字/单连字符，≤64）与 description（≤1024），正文 ≤32 KiB，最多索引 50 个、索引 ≤16 KiB，超限或非法条目带诊断跳过而不影响运行。
- 浏览器工具仅覆盖导航/观察/媒体，不含 click/type/JS 注入；section views 对 AI 不可见；关闭用户标签需要确认。

### 5. 媒体视觉（`packages/app/src/vision`）

- `VisionClient`：`classifyTagsByHash(hash, target)`、`renameByHash(hash, target)`、`getRepresentativeImage`、`updatePromptTemplates`。目标（baseUrl + model）由每次请求传入（`VisionRequestTarget`），来自调用任务所选 provider；baseUrl 必须是 http(s) 且指向 loopback 主机——与 Copilot 聊天不同，媒体视觉不接受云端 endpoint。客户端向 OpenAI 兼容 `/v1/chat/completions` 发送图文请求。
- 通过注入的 `MediaReader` 直接读取 `VFSAPI` 的缩略图/原图，不经 WebSocket 传输图片字节。
- `base64.ts`：按 24576 字节（3 的倍数）分块编码，超过 256 KiB 时在块间让出事件循环，避免阻塞 app。
- 每个客户端持有 `AsyncSemaphore(1)`，即视觉并发固定为 1；app 不持有全局 endpoint/model、健康轮询或模型发现。

**媒体资格（eligibility）**：AI 只能处理能产出代表性图像的媒体。`evaluateMediaEligibility` 把三类来源合并为判定：视觉模型原生格式（JPEG/PNG/WebP/GIF）、`vfs` 解码器实际能读取的格式（由 `sharp.format` 推导，经 `VFSAPI.getDecodableImageMimeTypes()` 提供）、以及视频。判定不读取媒体字节，`processMedia` 在批量处理前使用它。

**永久错误与 skipped**：无法产出代表性图像的媒体抛出 `UnprocessableMediaError`（`unsupported-format` / `no-representative-frame` / `invalid-media`），`processMedia` 将其记为 `skipped`（终态、不重试）；本地视觉服务不可用、超时、模型错误、模型输出不可用记为 `failed`。采集层不变：ICO/BMP 仍会被保存、浏览和归档，只是 AI 流水线跳过它们。

### 6. VFS（`packages/vfs`）

本地存储与传输库（由 `vfs-service` 演进而来）：

- `VFSAPI`: 稳定的文件/任务/标签契约，供 app 进程内调用，也经 WS 暴露给本地客户端
- SQLite 元数据、content-addressable blob、ffmpeg/sharp 缩略图
- WebSocket Server（RPC + 事件）与 HTTP Server（文件/缩略图/流式上传）
- profile 规则（`profile.ts`）：data home、目录布局、准入矩阵、`defaultPorts`
- `setIngestHook` / `setPurgeHook` / `setRestoreHook` 让 app 在入库、清除与恢复时广播事件

#### WebSocket Server

- **地址**: production `ws://localhost:8765`、development `ws://localhost:9765`（桌面内嵌面为 18765/18775）；必须带 `?profile=<kind>`，不匹配以 `4403` 拒绝
- **职责**:
  - 接收 RPC-style API 请求：`{ id, method, params }`
  - 返回统一响应：`{ id, success, data?, error? }`
  - 分发顺序：app 注入的外部 handler 先命中，未命中再查 VFS 方法表
  - 广播实时事件，如文件捕获、移入回收站、恢复、永久删除、任务状态变化、标签词表变化
  - 维护连接状态与 ping/pong 心跳

#### HTTP Server

- **地址**: production `http://localhost:8766`、development `http://localhost:9766`；绑定 `127.0.0.1`；`POST /upload` 必须带 `X-BMR-Profile`
- **职责**:
  - `GET /files/:hash`: 流式读取原始文件，支持单段 `Range`/`206`、`ETag`/`304`、`HEAD`；默认 inline 预览
  - `GET /files/:hash?download=1`: 以 attachment 返回，文件名取 `ai_filename` 或 hash
  - `GET /files/:hash/thumbnail?size=small|medium|large`: 获取缩略图
  - `GET /files/:hash/metadata`: 获取单个文件元数据
  - `POST /upload`: Content-Type 必须是 `image/*` 或 `video/*`；头 `X-Source-Url` / `X-Captured-At` / `X-BMR-Profile`；默认上限 200 MiB（`VFS_MAX_UPLOAD_SIZE` 可调）
  - `POST /assemblies` / `PUT /assemblies/:jobId/chunks?offset=N` / `POST /assemblies/:jobId/complete` / `DELETE /assemblies/:jobId`: 缓冲视频组装（`X-Assembly-Token` 保护、按偏移写入、服务端校验完整覆盖、总大小上限）
  - `GET /stats` / `GET /health`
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

任务表现存为**处理记录与状态真源**：`claimTasks` 只取 `status='pending' AND next_run_at <= now`（`idx_tasks_claim` 支撑），`updateTaskStatus` 在失败时 `attempts+1` 并把行退回 `pending` 且写入调用方给的 `retryDelayMs`，达到 `max_attempts` 才终态 `failed`；`skipped` 始终终态。领取方是 `processMedia` 的调用者（自动任务/Copilot），而不是后端循环。

#### Search and Query

`files` 旁边维护一个 FTS5 搜索表 `files_fts`（`ai_filename`、`tags`、`source_url`、`user_notes`），由触发器保持同步；工作区首次打开时按 `PRAGMA user_version` 迁移并回填（schema 版本 2，支持时启用 trigram 分词）。英文和短词查询走 FTS5，中文子串与短查询回退到 `LIKE`，因此不依赖分词器也能搜到中文标签和文件名。

库查询在 `ListQuery` 上组合文本、类型、来源域名、捕获时间、收藏、分类状态、多标签 AND/OR 和排序；同时提供 offset 与 `(sortValue, hash)` 游标分页。游标与排序/筛选不匹配时会回到第一页，避免重复项。`orderBy` 通过固定列映射校验，`limit` 上限 500。

#### Blob Storage

- **存储方式**: Hash 平铺存储（Content-addressable）
- **目录结构**: 默认 `workspace/blobs/{hash}.{ext}`；设置 `mediaStoragePath` 后 blob 直接写入该目录（不再复制进 workspace），元数据/配置/缩略图仍留在本地工作区
- **临时文件**: `workspace/.tmp/upload-<uuid>.tmp` → rename
- **优势**: 自动去重、无冲突、可恢复

#### Thumbnail Generation

- **图片**: Sharp（resize, format conversion），尺寸 small/medium/large = 100/200/400
- **视频**: FFmpeg 抽首帧（`{hash}-frame.jpg`）
- **缓存**: `workspace/thumbnails/{hash}-{size}.jpg`

### 7. 本地视觉服务

媒体视觉使用任务所选本地提供商提供的 OpenAI 兼容 API。app 的 `vision` 模块直接调用它进行分类与重命名：

```typescript
POST http://localhost:11434/v1/chat/completions
{
  "model": "llava:7b",
  "messages": [{
    "role": "user",
    "content": [
      { "type": "text", "text": "..." },
      { "type": "image_url", "image_url": { "url": "data:image/jpeg;base64,<base64_image>" } }
    ]
  }],
  "stream": false
}
```

- **分类（省调用模式）**：一次视觉调用同时生成标签并完成词表归并。Prompt 注入 top-N 高频标签，允许以 `NEW:` 标记新标签；响应为 JSON，如 `{ "tags": [...], "aliases": { "kitten": "cat" }, "confidence": 0.9 }`。
- **重命名**：独立的视觉调用，只返回展示用文件名；写入 `files.ai_filename`，不重命名物理 blob。
- **标签归并**：AI 返回的规范化标签经 `tag_aliases` 命中已有词表；未命中的标签创建为新词条，`system:*` 标签始终保留。
- **供应商无关**：Ollama 只是默认预置（`http://localhost:11434/v1`）；LM Studio、llama.cpp、vLLM 等任何本地 OpenAI 兼容服务同等可用。

## 设计决策

### Decision 1: WebSocket + HTTP 双通道

**选择**: VFS 后端以 WebSocket 提供 API 调用和实时事件、HTTP 提供文件和缩略图传输；桌面 UI 与 app 同机，媒体文件通过 `media://` 读取。

**理由**:

- WebSocket 支持双向通信和事件推送，适合连接状态、队列状态和捕获事件。
- HTTP 更适合大文件、缩略图、浏览器缓存和直接 URL 加载。
- VFS 可以独立启动、调试和测试，不依赖桌面应用生命周期。
- 桌面 UI 与 app 同机，文件读取走特权 `media://` scheme（`standard`/`secure`/`supportFetchAPI`/`stream`/`corsEnabled`），既避免把 HTTP 端口暴露给页面，也保留 Range/ETag 语义。

**替代方案**:

- 单纯 WebSocket: 可以统一协议，但文件/缩略图传输无法利用浏览器原生缓存和 URL 加载。
- 单纯 HTTP REST: 请求响应简单，但实时事件需要轮询或额外 SSE/WebSocket，且需要向渲染层开放本地端口。

### Decision 2: SQLite Schema Design

**选择**: 核心表 `files` + `tasks`（统一任务表）+ `tags` / `tag_aliases`（AI 自生长词表）+ `files_fts`。

**理由**:

- Hash 作为主键，实现内容寻址存储（Content-addressable）。
- Immutable/Mutable 字段分离，明确数据所有权。
- `tasks` 以 `(task_type, target_hash)` 唯一约束实现幂等入队；`classify` 与 `rename` 可针对同一文件并存。
- `attempts` / `next_run_at` / `max_attempts` 让重试退避与终态判定由数据承载，任何调用方（自动任务、Copilot、手动重处理）都能安全地共享同一份状态。
- 标签词表独立于文件存在，支持 pinned、usage、别名缓存与合并治理；`files.tags` 作为展示与筛选的兼容缓存。

### Decision 3: Workspace Configuration

**选择**: 数据主目录 `<home>`（`BMR_HOME`，默认 `~/.capture-browser`）下按 profile 分治；每个 profile 拥有独立 launcher、userData 与 workspace。工作区路径仍按 `--workspace` / `-w` ＞ `VFS_WORKSPACE` ＞ `<home>/<profile>/launcher.json` ＞ `<home>/<profile>/workspace` 的顺序解析，但每个来源都要通过 profile 准入校验。桌面设置页可修改，重启生效。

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
│       ├── config.json
│       ├── blobs/
│       └── thumbnails/
└── development/
    ├── profile.json
    ├── launcher.json
    ├── user-data/
    ├── workspace/
    └── archive/
```

**launcher 配置**（每个 profile 独立，不能放 `workspace/config.json`）:

```json
{ "version": 1, "workspacePath": "/absolute/path", "profile": "production" }
```

**行为**:

- 启动时先解析 profile（打包版固定 production；未打包默认 development，production 需 `BMR_PROFILE=production` 且 `BMR_ALLOW_REAL_DATA=1`），再初始化 `<home>/layout.json` 与 `<home>/<profile>/profile.json`。
- 工作区标记 `.workspace-profile.json` 决定准入：production 接受 production/none 且可在任意位置；development 必须标记 development 且位于 `<home>/development` 内；test 必须标记 test 且位于 `$TMPDIR`。realpath 会跟随符号链接，逃逸即拒绝。
- 校验失败时进程非零退出并打印单一可读错误，不回退到默认或其他 profile 路径，也不启动传输服务。
- `getWorkspaceConfig` 由 app 覆盖为 `{ path, defaultPath, source, profile, dataHomePath, pendingPath? }`；`setWorkspacePath` 校验后原子写入该 profile 的 launcher 配置并返回 `restartRequired`。
- 保存时与启动时各校验一次：绝对路径、父目录存在且可写、外置卷已挂载、目标为空目录或包含 `vfs.db` 的已有工作区；非空普通目录、根目录、home、当前工作区及其内部路径一律拒绝。
- 运行期不热切换；`pendingPath` 实时读取 launcher 配置，重启后生效。
- 切换路径不移动、复制或删除旧工作区数据；`workspace/config.json` 随工作区走。
- development 仍保留 `<home>/development/archive` 目录（profile 布局创建，历史归档数据留此）；媒体归档流水线已移除，运行期不再向该目录写入。

**理由**:

- 一个数据主目录让开发数据、真实数据和测试数据有清晰边界，备份/迁移/删除都以 profile 为单位。
- 标记 + 准入矩阵把"误连生产库"变成启动期硬失败，而不是运行期隐患。
- 路径是"打开工作区之前"就需要的信息，只能存放在工作区之外；per-profile launcher 同时满足隔离与用户自定义。
- CLI/env 保持最高优先级，便于开发与排障；桌面设置页提供普通用户的图形入口。

**迁移（旧数据 → production）**:

`pnpm data:migrate` 把旧的 `~/.vfs-workspace`、旧 launcher 配置和旧 Electron userData 迁入 `<home>/production`。迁移在锁、后端健康探测、WAL 活跃检查和磁盘空间检查通过后执行；同卷 rename、跨卷 copy，复制 Electron userData 时保留源；验证 blob 数量/字节数、抽样 SHA-256、`PRAGMA integrity_check`/`quick_check` 通过后才写入 production 标记与 launcher。旧 launcher 保存为 `config.json.legacy` 并在原路径写入兼容指针；状态记录在 `<home>/migration-state.json`，支持 `--resume`，源目录保留用于回滚。

### Decision 4: VFS API Design

**选择**: RPC-style WebSocket API + HTTP file endpoints。

**WebSocket API Methods**（`packages/vfs/src/api.ts`）:

- `saveFile(buffer, mimeType, sourceUrl?, capturedAt?)` → `{ hash, duplicate, size }`
- `saveFileFromStream(...)` → 流式入库，避免大文件整体驻留内存
- `getFile(hash)` → `{ buffer, mimeType, size, metadata }`
- `getBlobPath(hash)` / `listFilesCreatedAfter(...)` / `syncBlobsToIndex()` → blob 与索引对账
- `trashFile(hash)` / `restoreFile(hash)` / `restoreAll()` / `purgeFile(hash)` / `emptyTrash()`
- `listFiles(query)` → `{ items, total, hasMore }`（`status`: `active` / `trashed` / `all`）
- `updateMetadata(hash, updates)` / `getMetadata(hash)` / `getThumbnail(hash, size)` / `getStats()`
- `getWorkspaceConfig()` → `{ path }` / `setWorkspaceConfig()`
- `setIngestHook(fn)` / `setPurgeHook(fn)` / `setRestoreHook(fn)`
- `enqueueTask({ taskType, hash, priority?, maxAttempts?, requeue? })` / `enqueueClassification(...)`（历史别名）
- `recordSkippedTask({ taskType, hash, error, priority?, maxAttempts? })` → 终态跳过；新建或转换 pending/failed，保留 completed
- `claimTasks(limit)` / `updateTaskStatus({ taskType, hash, status, error?, retryDelayMs? })` / `getPendingTasks()`
- `requeueTask(taskType, hash)` / `requeueAll({ taskType?, ineligibleMimeTypes?, skipError? })` / `retryFailedTasks(...)`
- `recoverStaleProcessingTasks()` → 启动对账，无条件重置所有 `processing` 行
- `skipIneligibleTasks({ ineligibleMimeTypes, error, taskTypes? })` / `markTasksSkippedByType({ taskTypes, error })`
- `getTasksByHash(hash)` / `getQueueStatus()` → `{ pending, processing, completed, failed, skipped, total, byType }`
- `getDecodableImageMimeTypes()` / `getDistinctMimeTypes()` → 资格判定所需的解码能力与索引内 MIME 集合
- `clearQueue(taskType?)` / `clearIndex()` / `isSearchIndexAvailable()`
- `applyClassification({ hash, tags, aliases?, confidence?, modelUsed? })` → `{ tags }`
- `setFileStarred(hash, starred)` / `updateFileNotes(hash, notes)`
- `addFileTags(hash, tags[])` / `removeFileTags(hash, tags[])` → 事务合并，保留 `system:*`，用户新标签以 `created_by='user'` 建词条
- `getSourceDomains(limit?)` / `getTagVocabulary(limit?)` / `getTagCounts()` / `resolveTagName(name)` / `listTags(options)`
- `renameTag({ id, name, label? })` / `mergeTags(sourceId, targetId)` / `deleteTag(id)` / `setTagPinned(id, pinned)`

**理由**:

- RPC 风格便于进程内调用、独立客户端连接和错误处理。
- 每个方法职责单一，便于实现和测试。
- 文件展示和下载通过 HTTP/`media://` 端点直接完成，减少转发负担。

### Decision 5: 调度权在桌面，后端只做编排

**架构**:

```
Trove（Electron main）:
├── CaptureManager             # 每标签一个 runner：捕获、mux、入库
├── Agent / Copilot            # Pi utilityProcess、工具网关、审批、run/step 持久化
├── AutomationScheduler        # 触发器 → 无人值守 run（tick 30s）
├── ToolCatalog / Skills       # 工具启停、工作区技能索引
└── UI（packages/ui）          # 媒体库/标签/自动任务/设置/捕获面板/Copilot

packages/app（长驻 Node 进程）:
├── index.ts                   # 组合根：VFSAPI / vision / config / transport
├── handlers.ts                # 外部 RPC：配置、工作区、存储根、回收站、processMedia
├── ConfigStore                # 配置真源 + 遗留键迁移
├── EventBus                   # 聚合 vfs 事件 → transport → 桌面 UI
└── src/vision                 # VisionClient + eligibility + 分块 base64
```

**理由**:

- 触发器、审批、接管与 UI 状态都属于桌面交互层；把它们放在长驻进程会让后端反过来依赖渲染层生命周期。
- 后端进程只做"无状态编排 + 有状态存储"：给定 hash 列表就能分类/重命名，给定配置就能读写工作区，不需要知道任务从哪来。
- 退役自主队列后，`processMedia` 成为唯一的 AI 入口，重试/跳过/完成语义仍由 `tasks` 表承载，因此自动任务、Copilot 与手动重处理天然共享同一状态。

**代价**:

- 后端不再自我驱动，桌面必须负责调度与恢复；应用未运行时积压不会被处理（这正是自动任务想要的语义）。
- 遗留的队列配置项（`classifyConcurrency` / `renameConcurrency` / `classifyPaused` / `renamePaused`）仍保留在 `ConfigStore` 的类型与默认值中，历史任务行也仍可查询，但它们不再驱动任何后端循环。

### Decision 6: 媒体存储根替代归档流水线

**选择**: 元数据、配置与缩略图始终留在本地工作区（`vfs.db`、`config.json`、`thumbnails/`）；blob 的存放位置由运行时设置 `mediaStoragePath` 决定——空值即 `<workspace>/blobs`，非空即直接把 `<hash>.<ext>` 写进该目录。归档任务与 `MediaArchiveWorker` 已移除。

```
入库 ──▶ blobRoot = mediaStoragePath || <workspace>/blobs
      └▶ .tmp/upload-<uuid>.tmp ──rename──▶ blobRoot/<hash>.<ext>
```

- 空值时工作区完全自洽，行为与旧版本一致。
- 非空时新 blob 不再复制进 workspace；元数据、配置、缩略图仍在本地，因此换存储根不影响 SQLite 与搜索索引。
- 保存前校验：绝对路径、已存在、是目录、可写、不是文件系统根；**不创建目录**。
- 配置的根不可用时，依赖 blob 的操作直接报"存储不可用"，不回退本地、不缓冲写入——避免悄悄产生两份真源。
- 修改后需要重启后端才生效；清空路径即回到 `<workspace>/blobs`。

**为什么不归档到 SMB**（旧方案的退役原因，仍然成立）:

- 把整个工作区放到 SMB：SQLite WAL 需要共享内存，SMB 上无法打开 WAL 模式的 `vfs.db`。
- 把 `blobs/` 软链到 SMB：上传使用本地 `.tmp` → `rename`，跨文件系统会 `EXDEV`。
- 用异步复制维护远端副本：需要额外的游标、对账与换目标 requeue，收益不及"把写入目标直接指到外置卷"。
- 新的存储根方案把选择权交还给用户，并且不引入第二条状态机。

### Decision 7: 界面本地化（中文 / English）

**选择**: 界面文案集中在独立的 `packages/i18n` 包中，`zh-CN` 为源、`en` 为镜像；渲染进程与 Electron 主进程读取同一份目录。默认语言仍是 `zh-CN`，只有用户显式切换或全新 profile 才使用其他语言。

```
packages/i18n/src/locales/zh.ts   ← 真源，类型由它推导（MessageKey）
packages/i18n/src/locales/en.ts   ← Record<MessageKey, string>，漏译即编译错误
        │
        ├── packages/ui      Provider 注入 t()、antd locale、dayjs locale、<html lang>
        └── packages/desktop 菜单、托盘、右键菜单、弹窗、状态文字（无 React context）
```

**四类文案表面**（一个设置同时驱动全部）:

| 表面            | 位置                      | 约束                                                          |
| --------------- | ------------------------- | ------------------------------------------------------------- |
| React 渲染层    | `packages/ui/src`         | Provider 可达，文案走 `t()`                                   |
| Electron 原生层 | `packages/desktop/src`    | 无 React，同步读同一目录；语言变更后重建菜单                  |
| 跨进程错误      | `packages/app` → RPC → UI | 后端返回 `code + params`，UI 侧再本地化；`message` 保留供日志 |
| 静态页面        | `pages/static/*.html`     | 无 React，主进程以查询参数传入 locale，页面内联两份小词典     |

**为什么不是 react-i18next**: 只有两份随包发布的词典、无服务端加载、Vite 与 Node 测试都要能直接消费；一个运行时换不来这些能力，历史上的移除决定仍然成立。

**为什么不翻译**: AI 提示词（沿用单模板、与界面语言无关的既有决策）、macOS 权限用途说明（由系统在代码运行前读取）、启动期工作区恢复指引（开发者控制台输出）。

**术语表**（同一名词只允许一种英文写法）:

| 中文           | English        |
| -------------- | -------------- |
| 首页           | Home           |
| 媒体库         | Library        |
| 标签           | Tags           |
| 自动任务       | Automations    |
| 捕获           | Capture        |
| 回收站         | Trash          |
| 置信度         | Confidence     |
| 工作区         | Workspace      |
| 数据主页       | Data home      |
| 外观           | Appearance     |
| 设置           | Settings       |
| 聊天 / Copilot | Chat / Copilot |

**解析顺序**: 渲染层以持久化的 `language` 为准；该 profile 从未写过配置时才参考主机语言（`app.getLocale()`），仍不受支持则回到 `zh-CN`。`localStorage` 中的 `trove.locale` 只用于首屏防闪烁，不参与最终决定。Electron 原生层先使用渲染层通过 `appSetLanguage` 推送的值，未收到时同样回退到主机语言。日期、相对时间与文件大小经 `packages/i18n` 的格式化函数按当前 locale 交给 `Intl`；每个页面文档的 `<title>` 由入口挂载的 `DocumentTitle` 从目录设置。

**防回归**: `scripts/check-i18n-literals.mjs` 以 `i18n-baseline.json` 做棘轮，新增硬编码中文即失败；`scripts/check-i18n-parity.mjs` 校验两份词典的键集合；CI 单独运行 `pnpm i18n:scan` 让棘轮结果独立可见。设置页的语言选择器读取 baseline 总数，只有残余硬编码归零时才展示，避免在未完成本地化的界面上暴露切换项。

## 数据流

### 捕获流程

```
1. 用户在捕获面板点击「开始捕获」（作用于当前标签）
   ↓
2. CaptureManager 为该标签创建独立 runner 与 CaptureSessionStore 会话
   ↓
3. CaptureTarget.attach()：attach 该标签 webContents 的 debugger 会话
   ↓
4. 发送 Network.enable，订阅响应与字节计数事件
   ↓
5. Network.responseReceived 过滤 MIME type / 大小 / 视频模式
   ↓
6. Network.loadingFinished 后读取图片响应体
   ↓
7. 视频：re-download 读取完整 URL；buffer-only 校验区间覆盖并补齐缺口
   ↓
8. 音视频分离资源进入 TrackPairer，必要时由 FfmpegMuxer 合并
   ↓
9. 桌面 CaptureSink（VfsCaptureSink / FileCaptureSink）计算 hash、去重、原子入库
   ↓
10. 入库钩子广播 file:captured → 桌面自动任务的事件触发器
    ↓
11. 会话记录 saved/duplicate/skipped/failed/video/error 事件；捕获面板实时展示
```

每个标签的会话快照由该标签的 `CaptureSessionStore` 保留，用于面板切换或渲染层重载后的恢复。会话跨页面导航保留；关闭标签或应用重启后清除。捕获面板是全局唯一 dock，内容跟随当前标签实时切换。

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
                     OneShotCapture.resolve ──▶ CaptureSink / POST /upload
                              │
                              ▼
                     ingest hook ──▶ file:captured ──▶ 自动任务
```

- 扫描只在用户点击时注入，不常驻页面。
- `http(s)` 由宿主使用 host permission 拉取；`data:` 在主进程解码；`blob:` 在页面 MAIN world 读取（受 blob 生命周期和页面 CSP 限制）。
- 默认过滤 128×128 以下、1 KB 以下和 SVG 候选；单次最多 300 个；URL 与 hash 双重去重。
- 一次性捕获**不创建、不修改、不写入**捕获会话，不 attach debugger；保存结果通过 `file:captured` 进入全局媒体库与自动任务，只出现在扫描预览/结果里，不进入会话 feed 或计数器。

### 自动任务与 AI 处理流程

```
1. 触发：interval / daily / file:captured（去抖 10s、批量 ≤50、按 hash 去重）
   ↓
2. AutomationScheduler.tick（30s）检查 nextRunAt 与 pending 批次
   ↓
3. 存在阻塞中的 agent run → 批次进入 pending（>30min 记为 skipped）
   ↓
4. AutomationService 以 origin:'automation' 通过 CopilotManager/AgentRunManager 启动 run
   ↓
5. 用户消息 + turn 追加到任务绑定的 chat thread（不改动用户当前会话）
   ↓
6. 模型调用 process_media（actions: classify | rename，单次 ≤50 个唯一 hash）
   ↓
7. IPC → app 的 processMedia RPC：逐 hash eligibility 判定（不可处理 → skipped）
   ↓
8. 读取大缩略图（回退原图）→ 任务所选 provider 的 /v1/chat/completions
   ↓
9. classify → VFS applyClassification()：事务解析/创建标签、写别名、
   按文件差异增量维护 usage_count、保留 system:*、停写 category
   rename → VFS updateTaskStatus + updateMetadata({ ai_filename })
   ↓
10. 返回逐项结果与计数；标签变化广播 tags:updated，任务状态写回 tasks 表
```

工具策略为 `workspace-readonly`：只允许工作区只读工具加 `process_media`；策略外调用由守卫直接拒绝且不等待审批，策略内自动批准。不暴露 `tag_media` / `rename_media` 等通用媒体改写工具，也不暴露浏览器与工作区写入工具。单文件重处理与全量重扫分别走 `requeueTask(taskType, hash)` 与 `requeueAll(...)`。

### 文件展示流程

```
1. 桌面媒体库或捕获面板收到媒体事件
   ↓
2. Build media:// URL:
   - Original:  media://vfs/files/{hash}
   - Thumbnail: media://vfs/files/{hash}/thumbnail?size=medium
   ↓
3. 特权 scheme handler 直接从工作区流式读取 blob/thumbnail
   ↓
4. Chromium 原生缓存负责重复加载（Range/ETag/HEAD 语义保留）
```

独立客户端与外部工具仍可使用 HTTP（`http://localhost:<profile-port>/files/...`）。单文件响应默认使用 `Content-Disposition: inline`，供图片预览与 `<video>` 按需读取/seek；显式 `?download=1` 时返回 `attachment`，文件名优先取 `ai_filename` + 真实扩展名，缺失时回退到 `<hash>.<ext>`；文件名会清理路径分隔符、控制字符和保留名，并提供 RFC 5987 的 `filename*`。文件端点支持单段 `Range`、`ETag`/`If-None-Match` 和 `HEAD`，并以流式响应避免把大视频整体读入内存。

#### 媒体导出

桌面媒体库的多选导出在渲染层完成：它通过 `media://` 逐个读取选中的原图，用流式 zip 写入器打包，并附带 `metadata.json`（hash、MIME、大小、捕获时间、来源、标签、备注、收藏、AI 文件名、置信度、模型）。导出上限为 500 项 / 1 GB，逐文件显示进度，读取失败的条目会跳过并在结果中报告，不会生成半成品归档。

## 风险和缓解

### Risk 1: 本地后端未就绪

**风险**: 桌面应用的后端 utilityProcess 未启动或崩溃时无法保存文件。

**缓解**:

- `BackendManager` 以指数退避重启（上限 3 次）并每 5s 健康轮询；profile 不匹配时直接终止后端而不是复用。
- 桌面设置与捕获面板显示后端连接状态（`vfs:connected`）。
- `diagnostics/redact.ts` 在输出后端与捕获日志时脱敏 URL 与密钥，设置页的「诊断」标签可直接查看。
- 后端可独立运行和调试（`pnpm dev:app`），启动失败更容易观察。

### Risk 2: 端口冲突或本地防火墙限制

**风险**: 默认端口可能被占用或被本地安全策略阻止。

**缓解**:

- 端口按 profile 与产品面分离（standalone/desktop 使用不同区间），减少互抢。
- 独立后端支持 `VFS_WS_PORT` / `VFS_HTTP_PORT`，未打包桌面支持 `CAPTURE_BACKEND_WS_PORT` / `CAPTURE_BACKEND_HTTP_PORT`。
- 端口选择集中在 `vfs/src/profile.ts` 的 `defaultPorts()`，便于调整。
- `pnpm dev:doctor` 校验 launcher 与端口一致性。

### Risk 3: 多个 UI 表面共享状态

**风险**: 桌面媒体库、捕获面板、自动任务页与 Copilot sidecar 同时打开时，事件、会话和任务状态需要保持一致。

**缓解**:

- Electron main 作为唯一协调器，会话快照通过 `EVENTS.captureState` 广播。
- app 后端 WebSocket Server 广播事件，所有渲染视图消费同一真源；自动任务与工具目录变更同样由主进程主动广播而非轮询。
- 任务与线程状态持久化在 SQLite（`vfs.db` / `agent-runs.db`），不依赖 UI 状态。

### Risk 4: 本地视觉服务不可用

**风险**: 任务所选的本地视觉提供商未启动或模型不可用时，分类与重命名失败。

**缓解**:

- 失败按单个 hash 返回 `failed`，不影响捕获、浏览和聊天。
- 任务编辑器对非视觉模型给出提示（仅建议，不阻断保存或运行）。
- 用户可使用任意本地 OpenAI 兼容服务（Ollama / LM Studio / llama.cpp / vLLM），无需安装特定产品。
- 无人值守运行遇到阻塞 agent 时进入 pending 重试，而不是静默丢弃，超时才记为 skipped。

### Risk 5: SQLite 数据丢失

**风险**: SQLite 文件损坏或误删导致元数据丢失。

**缓解**:

- blob 文件独立存储且以 hash 命名，即使 SQLite 损坏也能通过 `syncBlobsToIndex()` 重建索引。
- `mediaStoragePath` 可把 blob 指向外置卷，与本地 `vfs.db` 分离备份。
- 未来可考虑备份或导出能力进一步提高可靠性（当前仅有媒体导出）。

## 未来扩展

### 分类提示词与界面语言

提示模板集中在 `packages/app/src/vision/prompt-templates.ts`，每个提示词只有一份模板，且与界面语言无关：切换界面语言不会改变分类/重命名提示词，也不会改变生成的标签或文件名。界面本地化见 Decision 7。

### 文件名风格配置

支持多种文件名生成风格（Hash / AI Name / Timestamp / Custom 模板）；当前只写 `ai_filename` 展示名，物理 blob 始终以 hash 命名。

### 自动任务的触发器与工具面

事件触发目前只有 `file:captured`，工具策略只有 `workspace-readonly`。后续可增加新事件源与可组合的策略集，而不改变任务→线程→run 的基本模型。

## 相关文档

- [README.md](README.md) - 项目概述、快速开始、打包与签名
- `packages/desktop/MANUAL-CHECKLIST.md` - 目标站点与发布手工验收
- `packages/desktop/INTERNAL-TEST-BUILD.md` - 内部测试包的安装、更新与回滚
- `packages/desktop/CAPTURE-CHECKLIST.md` - 捕获场景验收清单
- `openspec/specs/` - 当前能力规范（含 `desktop-automation-tasks`、`desktop-tool-catalog`、`desktop-ai-skills`、`media-storage-root` 等）
