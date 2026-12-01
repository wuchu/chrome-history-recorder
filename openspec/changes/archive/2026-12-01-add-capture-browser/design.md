## Context

当前系统是四层结构：Chrome MV3 扩展（薄 UX + `chrome.debugger` CDP 捕获）、长驻 Node `app`（调度/配置/事件）、`ai`（Ollama）、`vfs`（SQLite/blob/缩略图 + WS/HTTP）。扩展依赖 Chrome 专有 API（`debugger`、`offscreen`、`sidePanel`），后端作为独立进程由用户手动启动。

产品目标转为 macOS 桌面 app：用户一次安装即可使用；AI 能自动抓取；用户可随时暂停并接管；登录态在手动浏览与 AI 抓取之间共享。Electron 的 `webContents.debugger` 与 `chrome.debugger` 是同一套 CDP，使捕获逻辑可以平移，而 `WebContentsView` 提供独立的浏览器视图和 session。原生 Swift/WKWebView 没有公开的响应体捕获与自动化通道，因此不在本设计范围内。

## Goals / Non-Goals

**Goals:**

- 单一 macOS 应用：安装即用，后端随 app 启动，用户不需要终端或手动起服务。
- 捕获能力对等：图片、直链视频重下载、buffer-only 视频组装、一次性抓取，行为与现有扩展一致。
- 登录态共享：用户在一个持久化 session 中登录一次，手动页面与 Agent 页面共用。
- Agent 自动抓取：可自主导航、识别、入库；进度可见、可暂停/恢复、可人工接管。
- 最大化复用：`vfs`、`ai`、`app` 与 React UI 不重写。
- 渐进落地：先 spike 验证风险，再进入 monorepo 新包；扩展在过渡期保持可用。

**Non-Goals:**

- 跨平台（Windows/Linux）。
- 完整浏览器对等（书签、自动填充、扩展生态、密码管理）。
- 多账号/多身份管理。
- 在 Electron 中加载现有 MV3 扩展。
- 导入 Chrome profile 或解密 Chrome cookie。
- DRM 内容、Canvas/WebGL 像素、任意 MSE 播放器状态的重建；但会捕获同一视频的独立音轨与视频轨并在入库前合并。
- 内置 Ollama 或模型；Ollama 保持外部依赖。
- 本阶段退役 Chrome 扩展。

## Decisions

### D1. 使用 Electron（Chromium/CDP），不使用原生 Swift

**选择**: macOS 专属 Electron 应用。

**理由**:

- 捕获核心是 CDP Network：`Network.enable`、`responseReceived`、`getResponseBody`、`streamResourceContent`。Electron 的 `webContents.debugger` 与扩展使用同一协议，移植成本主要是接口适配而不是重新实现。
- Agent 需要程序化导航、点击、滚动、观察与网络捕获；Electron 同时提供 CDP 自动化和网络可观测性。
- 后端是 Node/TypeScript，Electron 内嵌 Node，`vfs/ai/app` 可复用；React UI 可直接作为 renderer。

**替代方案**:

- 原生 Swift + WKWebView：无公开 CDP，响应体只能靠本地 MITM 代理或页面 JS 钩子；自动化能力弱；后端与 UI 需全量重写。仅原生感、内存和 WebKit 系统补丁有优势，不足以抵消捕获与复用成本。
- Tauri：macOS 使用 WKWebView，继承同样的捕获限制。
- Swift + CEF：原生壳 + Chromium，但 CEF 集成与 sidecar 成本高。
- 品牌化 Chromium 发行版：捕获保真但维护与分发成本不可接受。

### D2. 捕获层移植到主进程，不加载 MV3 扩展

**选择**: 把 background 的捕获模块移植到 Electron 主进程。

**理由**:

- Electron 扩展宿主只支持 Chrome API 子集；本项目依赖的 `debugger`、`offscreen`、`sidePanel`、`declarativeNetRequest`、`contextMenus`、`downloads` 均不在支持列表，`debugger` 被明确拒绝。
- 同一能力在主进程完整存在：`webContents.debugger`、`session.fetch`、`WebContentsView`、`session.webRequest`、`Menu`、`will-download`。
- 移植面小：扩展 background 已是薄层，真正相关的是 `debugger-capture`、`video-download`、`video-assembly-controller`、`one-shot-*`、`video-source-probe`。

**替代方案**: `session.loadExtension` 或社区 `electron-chrome-extensions`。前者只支持子集且不持久；后者补齐 tabs/contextMenus 等，但仍缺 `debugger`、`offscreen`、`sidePanel`，无法运行本扩展。

**Spike 验证（2026-12-01）**: `Network.streamResourceContent` 在 Electron 43 可用，但必须在 `Network.responseReceived` 时开启，并通过 `Network.dataReceived` 消费流式数据；在 `loadingFinished` 时调用会失败并报 `Request with the provided ID has already finished loading`。本地小文件的响应可能在命令到达前结束，因此测试服务器改为慢速分块发送。真实抖音 MSE 流已验证，单页产生 8 次 `video-streamed`。

`session.fetch` 重下载时如果手动设置完整页面 URL 作为 `Referer`，Chromium 会以 `invalid referrer` 取消请求（`ERR_BLOCKED_BY_CLIENT`）。应使用页面 origin 作为 referrer，或省略该头；修正后真实抖音重下载成功。

### D3. 视图模型：BaseWindow + WebContentsView

**选择**: `BaseWindow` + 三个 `WebContentsView`：可信 `chromeView`、不可信 `pageView`、不可信 `agentView`。

```
BaseWindow.contentView
├─ chromeView  (persist:ui)      React：工具栏、侧栏、进度、库入口
├─ pageView    (persist:web)     用户浏览，sandbox，无 preload
└─ agentView   (persist:web)     Agent 页面，sandbox，无 preload
```

- `pageView` 与 `agentView` 在内容区互斥挂载；Agent 后台运行时 detach，用户点击"查看"时 attach。
- 内容区 bounds 由主进程统一计算（固定工具栏高度/侧栏宽度），窗口 resize 时重算。
- `chromeView` 使用 `persist:ui` 与站点数据隔离；站点视图使用 `persist:web`。
- 不使用 `<webview>`（官方不推荐，稳定性与安全坑多），不使用已废弃的 `BrowserView`，不使用 `<iframe>`。

**已知约束**: 视图层没有 DOM z-index。覆盖在页面之上的浮层（命令面板、全页模态）需要做成独立无边框子窗口，或限制在 chrome 区域。该约束进入 UI 设计规范。

### D4. 后端集成：先 utilityProcess + 现有传输，再收敛

**选择**: Phase 1 把现有 `packages/app` 跑在 Electron `utilityProcess` 中，保留其 HTTP/WS 接口；主进程作为唯一客户端。UI 只通过 IPC 与主进程通信。Phase 2/3 再把媒体传输换为 `media://`，并评估去掉 WS。

```
chromeView ⇄ IPC ⇄ Main
                    ├─ CaptureService / AgentRuntime
                    ├─ BackendClient ──HTTP/WS── utilityProcess(app/vfs/ai)
                    └─ protocol.handle('media')  ← Phase 3
```

**理由**:

- 大文件字节不经过 IPC 序列化；沿用已验证的流式 `POST /upload`、Range 文件服务。
- 原生模块（better-sqlite3/sharp/ffmpeg-static）运行在独立 Node 进程，主进程不被同步 SQLite 或 CPU 任务阻塞；崩溃隔离。
- 后端代码几乎不改，Phase 1 风险最低。后续可逐步把 RPC 换成 `MessagePort`、把文件服务换成 `media://`。

**替代方案**: 直接把 `vfs/ai/app` 进程内跑在主进程。少一层进程，但同步 SQLite、缩略图/哈希任务与 Chromium 主进程共享事件循环，长任务和崩溃会影响 UI；留待后续按测量结果决定。

**Options UI 复用（4.4）**: 不重写 React 组件。用 `options://` 协议服务 `packages/extension/.wxt/chrome-mv3`，因为 Vite 产物使用根绝对路径；`options-preload` 安装 `chrome.*` shim（`runtime.sendMessage/onMessage`、`storage.local/onChanged`、`downloads.download`），把消息路由到 `BackendClient`。控制台是可信本地页面：`contextIsolation: false`、`nodeIntegration: false`，导航限制在 `options://`。扩展端的 `__VFS_HTTP_BASE_URL__` 覆盖为桌面后端端口。

### D5. 登录态：共享 persist:web，拒绝导入 Chrome 数据

**选择**: 手动页面与 Agent 页面默认共用 `persist:web`；登录一次即可共享 cookie、localStorage、IndexedDB。

**理由**:

- Electron 持久化 partition 落在 `userData`，重启后保留。
- Chrome 从 136 起禁止对默认 profile 开启远程调试端口，外部程序无法合法接管用户现有会话；导入 cookie 又依赖 Keychain 解密且脆弱。
- 让 app 成为浏览器，登录态就是原生的；用户也能在同一个可见页面完成 2FA/验证码。

**替代方案**: 导入 Chrome cookie、用户数据目录复制、外部 Chrome + CDP。均因加密、profile 锁、Chrome 安全策略或不可嵌入而拒绝。

**多账号**: 非核心。保留 `persist:web` 单身份；实验/隔离任务可使用独立 partition，但不做账号切换 UI。

**浏览器身份（spike 已验证）**: 在 `browser-identity` 模块统一 UA、Accept-Language、Client Hints 和 `navigator.userAgentData`。UA 使用冻结的 Chrome 158 串（`Macintosh; Intel Mac OS X 10_15_7`），`Sec-CH-UA` 重写为 Chromium/Google Chrome/Not_A Brand，`userAgentData` 在页面加载后注入一致值。这里只做浏览器身份一致性，不做反检测指纹混淆。

**会话实现（5.x 已验证）**: 页面与共享 Agent 使用 `persist:web`；独立 Agent run 使用 `isolated-<id>` 内存 partition，切换时销毁视图并清理旧 session。清除共享登录执行 `clearStorageData + clearCache` 并重载页面与共享 Agent。独立 partition 同样应用 Chrome 身份与权限收口。持久 cookie 已验证跨重启保留。

**诊断脱敏（5.5）**: 捕获事件、后端事件与后端 stdout/stderr 在进入 UI/console 前经过 `diagnostics/redact`：URL 仅保留 origin + path，query/fragment 替换；cookie/authorization 头与 password/token/session/签名参数替换；`data:` URL 整体替换。这样 Agent 和捕获产生的大量签名 URL 不会进入诊断面。

### D6. Agent 运行时：可见、可中断、只读

**选择**: 主进程 `AgentRuntime` 驱动 `agentView`，与 `CaptureService` 共享同一个 per-view debugger 会话。

**循环**:

```
目标 → 计划 → 动作（导航/滚动/点击/等待）
     → 观察（CDP 网络 + DOM + 截图）
     → AI 判定（保存/跳过/继续，附理由）
     → 入库 → 进度事件
     ↑__________________ 用户可暂停/接管/停止
```

- 每个 `webContents` 只允许一个 debugger 客户端；由 `PageSession` 统一持有连接，向捕获和自动化提供命令与事件，避免 attach 冲突。
- Agent 运行记录与步骤写入 `userData/agent-runs.db`（独立于媒体工作区），支持恢复与回看。
  **P6.1 实现**: schema v1，WAL + 外键级联 + `0600`；运行状态机与步骤序列/决策/理由/置信度持久化；启动时把遗留 `running` 运行和 `started` 步骤标记为 `interrupted`，不自动恢复；主进程用 `better-sqlite3-electron` 打开，测试用 Node ABI。
  **P6.2 实现**: `AgentRunManager` 强制同时只有一个阻塞 run（`queued`/`running`/`waiting_for_user`），paused/interrupted 可保留但不能在另一个阻塞 run 存在时恢复；显式恢复；活动时长排除暂停/接管/重启空档；上限触发记为 `stopped` + `step-limit`/`duration-limit`；通过 `AgentRunDriver` 与 P6.3 的 PiAgentHost 解耦。
- 进度事件：`agent:run-started`、`agent:step`、`agent:candidate`、`agent:saved`、`agent:skipped`、`agent:paused`、`agent:takeover-requested`、`agent:completed`、`agent:failed`。
- 登录墙/验证码：检测到后暂停，`agentView` 保持挂载，用户在真实页面操作；恢复后继续。
- 只读安全边界：仅允许导航、滚动、等待、观察、采集；禁止点赞、关注、发布、支付、删除等状态变更；按域限速；默认单 Agent run。

**替代方案**: 隐藏无头 Agent。无法处理登录/验证码，进度不可见，用户无法接管，放弃。

### D7. 捕获策略：手动与 Agent 共用 CaptureService

**选择**: `CaptureService` 是唯一捕获实现，手动捕获与 Agent 捕获都通过 `PageSession` 挂接。

- 默认不自动 attach；只有用户显式开启捕获或 Agent run 声明目标页面时才 attach。
- 单 Agent run 全局最多一个；同一 pageView 同一时刻只有一个捕获会话。
- 视频模式沿用 `re-download` / `buffer-only` 与按站点覆盖；AI 自动抓取不改变底层捕获语义。

### D8. 安全模型

- `pageView`/`agentView`: `sandbox: true`、`contextIsolation: true`、`nodeIntegration: false`、`webSecurity: true`、`webviewTag: false`、无 preload。
- `chromeView`: 可信本地 UI，允许最小 preload + `contextBridge`，只暴露白名单 IPC。
- 主进程校验所有 IPC 参数与来源；`setWindowOpenHandler` 默认拒绝或转新视图；`will-navigate` 限制 chromeView 不得离开本地应用页。
- 权限请求默认拒绝或经 UI 确认；`will-attach-webview` 一律拒绝。
- Agent 不读取/记录表单密码；不把 cookie 写入日志。

### D9. 媒体服务：media:// 优先，HTTP 过渡

**选择**: Phase 1 继续使用 `http://127.0.0.1` 文件/缩略图端点；Phase 3 注册 `media://` 协议，主进程从工作区流式返回，支持 `Range`、`ETag`、`HEAD`。

**理由**: `media://` 去掉端口与本地 HTTP 依赖，统一走 Electron 协议处理；但 Range/缓存细节需要单独验证，放在捕获链路稳定之后。

**Spike 发现**: 自定义协议按 Electron session 注册。页面使用 `persist:web` 时，必须在 `session.fromPartition('persist:web').protocol.handle(...)` 注册 `media://`，只在默认 session 注册会得到 `ERR_UNKNOWN_URL_SCHEME`。spike 已验证 206 Range、ETag/HEAD 与视频 seek；当前实现整文件读入内存，生产必须改为流式。

### D10. 原生模块与打包

- `better-sqlite3` 是 ABI 敏感的；`sharp` 使用 N-API，`ffmpeg-static` 是独立二进制，二者不参与 ABI 重建。
- Node 后端与测试继续使用 `better-sqlite3@13.2.0`（Node ABI）。桌面 utilityProcess 使用独立的别名 `better-sqlite3-electron: npm:better-sqlite3@13.0.0`，由 `electron-rebuild` 重建为 Electron ABI。主进程通过 `require.resolve('better-sqlite3-electron')` 取得绝对路径，并以 `VFS_SQLITE_MODULE` 注入 vfs；两套 ABI 共存，不需要在测试和桌面之间来回重建。
- `utilityProcess` 使用 Electron 的 Node ABI；后端入口由 `require.resolve('app')` 解析，固定端口 18765/18766。VFS 服务当前绑定 `::1`，桌面客户端使用 `localhost`。
- 打包阶段仍需 `asarUnpack`：ffmpeg 二进制与 `better-sqlite3-electron` 的原生二进制不能留在 asar 内。
- macOS 分发：签名 + notarize 的 DMG，`electron-updater` 自动更新；固定 Electron 大版本，按安全公告跟进。
- 启动：`app.setLoginItemSettings({ openAtLogin, openAsHidden })` + 托盘；不注册 launchd。
- Ollama：启动时探测 `localhost:11434`，显示状态并引导安装/选模型；不可用时捕获与 Agent 的判定降级为规则，不阻塞入库。

### D11. Spike 先行

Phase 0 在独立临时仓库验证，不接 `vfs/ai/app`，用假存储。通过 go/no-go 后才在 monorepo 新建 `packages/desktop`。spike 代码只作为证据，不直接晋升为产品代码。

### D12. MSE 音视频轨配对与合并（已确认，Phase 1）

**真实验证（2026-12-01）**: 登录抖音后，图片捕获、MSE range 流式、`re-download` 与 `buffer-only` 都跑通。但抖音视频页把视频拆成两个 MSE 资源：

```
media-video-hvc1      HEVC 视频轨（2:57 片段为 7.6 MB / 42.8 MB 两档）
media-audio-und-mp4a  HE-AAC 音频轨（同一片段 1.1 MB）
```

spike 已分别保存两条轨，并用 `ffmpeg -c copy` 合并成可播放文件：
`merged-7705.mp4`（960×540，8.4 MB）和 `merged-7712766662272945471.mp4`（1920×1080，42 MB）。

**选择**: 在 `packages/desktop` 的捕获宿主中按页面 + 视频会话把音视频轨配对，入库前用 ffmpeg `-c copy` 合并为一个可播放资产；合并失败时保留两条独立轨并记录原因。

**理由**:

- ffmpeg `-c copy` 对 HEVC + AAC 只做容器重写，不重编码，速度快、无质量损失；spike 已验证 42 MB / 2:57 文件秒级合并。
- 合并放在 desktop 捕获宿主而不是 VFS：VFS 只负责存储与检索，不应理解"同一视频的音视频轨"这类捕获语义。
- 两条轨的完成时机可能不同；以页面 URL、视频会话开始时间和时长为配对键，等待双方完成后再合并。

**长视频策略（待 Phase 1 确认）**: `buffer-only` 在正常窗口内无法覆盖 100 MB+ 长视频；`re-download` 可完整拉取但成本高。默认对短视频走自动捕获，长视频提示用户显式下载。

### D13. P6.0：Pi 作为 Agent Harness（spike 通过，待纳入 P6）

**选择**: 用 Pi（`@earendil-works/pi-coding-agent` 1.7.0）作为 AI 对话与 Agent 循环的底座，包一层 `PiAgentHost`；Pi 跑在 app 自己的 `utilityProcess`，只开放我们的自定义工具。

**spike 证据（2026-12-01）**:

- Pi 1.7.0 是 ESM；Electron 43 的 Node 24.22.3 可直接在 `utilityProcess` 加载，无 ABI 问题。
- `createAgentSession({ agentDir, modelRuntime, model, noTools: 'builtin', customTools })` 可用。
- `noTools: 'builtin'` 后 system prompt 的 `<tools>` 为 `(none)`，bash/read/write/edit 不存在。
- Ollama 通过 OpenAI-compatible `models.json`（`http://localhost:11434/v1`）工作；Gemma 4 e4b 支持 tools/vision。
- 自定义 `echo_probe` 工具被模型调用并执行；流式 `text_delta` 正常。
- `DefaultResourceLoader({ systemPrompt })` 把 Pi 的 coding-assistant 提示词替换为 capture-agent 提示词；只读工具仍可调用。
- 自定义工具结果可返回 `{ type:'image', data, mimeType }`；`vision_probe` 返回红色 PNG，模型正确回答 `Red`（Node 与 Electron 均通过）。
- 云端 provider：consent 在 Keychain 读取之前检查；密钥经 `security -i` 从 stdin 写入并读回验证，`models.json` 只引用 `$PI_CLOUD_API_KEY`，密钥不落盘；mock 与预置密钥的外部 OpenAI-compatible 端点均返回 `cloud-ok`（Node 与 Electron）。
- 会话持久化为 app 自有目录下的 JSONL；重新打开列出 1 个 session，未自动重放 prompt。
- 测量：session 创建 14–20ms；首次工具调用 ~4.8s；完成 ~6.5s；vision 调用 ~10.4–12.9s；worker RSS 110–154MB；heap 38–59MB；Pi 包 27MB。

**安全边界（必须由我们强制）**:

- Pi 没有权限系统/沙箱；只给 `customTools`，绝不启用 bash/read/write/edit。
- `utilityProcess` + 最小环境；浏览器/媒体工具只读、域策略、限速由工具实现负责。
- 页面内容可能 prompt-inject；工具永不接受 shell/文件系统/变更性动作。
- 云端 provider 需显式同意、Keychain 密钥、发送前脱敏。

**替代方案**:

- 自研 `AiProvider + AiGateway + AgentRuntime`：更可控，但重复实现 provider 路由、工具循环、会话/流式。
- `pi --mode rpc` sidecar：隔离更好、协议稳定，但自定义工具/禁用内置工具需额外验证；保留为 SDK 路径失败时的备选。
- Inflection 3 Pi 仅作为模型 provider，不作为 harness。

**P6 修订**: Pi session = 对话 + Agent 循环；我们实现浏览器/媒体/库工具、CaptureGate、登录接管、进度持久化与安全边界。系统提示词、图片 tool result、以及云端 provider 的 Keychain + 同意机制已在 spike 中验证（真实第三方账号仍需用户提供密钥）。P6.3 已把 Pi 放入 app 自有 utilityProcess：`PiAgentHost` 作为 `AgentRunDriver`，工具通过 RPC 回到主进程执行；暂停/停止会 abort 并关闭 worker，恢复时重新打开 JSONL session。P6.4 已接入只读浏览器工具（navigate/scroll/wait/observe）：直接操作 agent view 的 `WebContents`，不附加第二个 debugger；observe 返回文本/媒体/网络资源/截图，截图带绘制等待、`capturePage` 重试与 CDP 兜底。P6.5 已接入媒体/库工具：`list_candidates` 返回候选与缩略图（作为图片内容），`save_candidates` 仅接受最近一次列表的 ID 并经 `CaptureService`/sink 保存，`search_library` 映射 VFS `listFiles`。P6.6 已加入 provider/consent 配置（`userData/agent-provider.json` + Keychain）、可追加但不可覆盖安全规则的 prompt 配置、Ollama `/api/tags` 预检，以及无模型时的 `RuleBasedAgentDriver` / `FallbackAgentDriver`。P6.7 已加入 `SignInMonitor`：运行中每 2.5s 检查 agent view 的登录/验证码信号，命中后 `requestTakeover` 暂停 run、切到 agent view 并聚焦，不尝试绕过。P6.8 已加入 `userData/agent-policy.json` 的域名允许/排除、状态变更路径拦截、当前页/媒体 URL 校验、只读工具白名单与按域限速；浏览器/媒体/规则回退共用同一策略。P6.9 已加入有界重试（导航 2 次、候选保存 2 次）、每 run/页面失败计数（3 次转 `AgentTerminalError`）、host 终态工具错误处理，以及 `manager.fail` 的 failed system step + lastError/terminalReason。P6.10 已加入 schema v3 `agent_events`（每 run 单调 seq、脱敏 data、级联删除），manager emit 落库，启动恢复追加 `run-interrupted` 事件并保留 Pi session，不自动恢复运行。P6.11 已补齐完整状态迁移矩阵、只读工具白名单覆盖、Pi 工具事件→step 映射测试；P6 runtime 完成。P7.1 已加入可信侧栏 Agent 面板（目标/网址、开始/暂停/恢复/接管/停止、状态/计数/活动时长/终态原因）、typed agent IPC 与 `agentEvent` 广播，并有 mock renderer 交互检查与截图。P7.2 已加入 `agentGetEvents` 与增量事件流：`<details>` 展开 step 决策/理由/置信度/候选/URL，run 事件显示状态/终态/计数/错误/上限及脱敏原始 JSON；按 seq 去重、100 行上限、自动滚动，DOM 仅用 textContent。P7.3 已加入 Agent 面板“查看/收起 Agent”，复用 viewSwitch 在 agent/page 之间切换；detach 不中断后台 run，takeover 自动切换会同步标签。P7.4 已细化控制：操作中禁用并显示进行中标签，按状态给出提示（含等待登录/验证后恢复、中断后恢复/停止），常见冲突/无效迁移/不可用错误转中文提示。P7.5 已加入运行历史与详情：`agentListRuns`/`agentGetRunDetail`，历史列表（状态/目标/时间/计数），详情含终态原因、限制、session、步骤与可展开事件，支持刷新/返回。P7.6 已加入 `AgentProviderStatus`（active provider、model/baseUrl、Ollama 可用性、degraded/reason/checkedAt），随 `agentGetState`/`agentProvider` 暴露；启动预检和运行时 fallback 都会更新；面板显示 Ollama/Cloud/规则回退与黄色降级横幅。P7.7 已加入 `AgentDockIndicator`：Dock 徽标映射运行中保存数/●、排队…、暂停Ⅱ、等待接管/中断!，终态清除；等待接管 bounce 一次并在离开时取消；主进程从 active run 初始化并随 manager 事件更新。P7 完成。P8.1 已加入 `BrowserTabModel` 与每标签 `WebContentsView` 生命周期：agent 标签固定、最后一个 page 标签不可关闭、关闭 active 选邻近标签；主进程只 attach active view，导航/捕获/弹窗/快捷键都走 active tab，inactive 事件仍刷新 tabs；`tabsGetState`/`tabCreate`/`tabClose`/`tabActivate` + `tabs` 事件供 P8.2；`viewSwitch` 保持兼容。P8.2 已加入标签栏、+、关闭/中键、⌘T/⌘W 与 tabs 状态驱动 UI。P8.3 已加入 `will-download` 下载跟踪、唯一保存路径、下载列表（取消/打开/显示/清除）与测试。P8.4/P8.9 已加入权限请求与全页 overlay：trusted chrome view 提升到内容之上显示 Allow/Deny，30s 超时、同源决策缓存、Escape 拒绝，响应后重挂 active view；系统文件对话框仍原生。P8.5 已加入页内查找（⌘F、计数、前后、Escape）。P8.6 已加入每标签缩放（按钮/快捷键/IPC/菜单）、页面右键菜单与按 view 的 DevTools/Inspect。P8.7 已加入 render-process-gone 后按原 partition 重建 view 并重载最后 URL。P8.8 已加入浏览器会话保存/恢复（仅 http/https、最多 20 页、原子写、防抖/关闭/退出落盘）。P9.1–P9.4 已加入 privileged `media://vfs/files/<hash>` 文件/缩略图（Range/ETag/HEAD/304/416）、Options UI 媒体改为 media://、桌面下载 IPC 支持 media、HTTP 绑定 127.0.0.1 仅内部使用。P9.5 已加入 electron-builder arm64 dmg/zip、hardened runtime/entitlements、pnpm deploy 后端资源与 shim；无 Developer ID 时产出 unsigned app 并完成启动冒烟，签名/公证保留凭据入口。P9.6 已加入 electron-updater generic feed（`CAPTURE_BROWSER_UPDATE_URL`，仅打包版，下载后退出安装）。P9.7 已加入登录启动偏好、Tray 菜单（显示/新标签/Agent 控制/退出）与权限校验失败回退。P9.8 已加入 Ollama 运行期重新检测、60s 定时探测、引导文案与“重新检测”按钮。P10 完成文档、覆盖率、手动验收清单、扩展退役标准、打包冒烟与归档。

## Risks / Trade-offs

- **`streamResourceContent` 在 Electron 下行为不一致** → Phase 0 已确认命令可用；剩余风险是调用时机：必须在 `responseReceived` 开启并消费 `dataReceived`，且快速响应可能在命令到达前结束。真实站点需复验，失败时回退 `getResponseBody` 分段方案。
- **站点风控/自动化识别** → 使用真实持久化 profile、人工接管、限速、只读动作；不承诺绕过平台风控。
- **Agent 与用户共用 session 的副作用** → Agent 只读；同一站点状态可能相互影响，隔离任务使用独立 partition。
- **Chromium 安全补丁由自己跟进** → 固定大版本 + 自动更新 + 定期跟进 Electron 安全版本。
- **每视图一个 renderer 的内存开销** → 隐藏视图按需销毁/重建的可配置策略；默认保活但限制数量。
- **视图层无 z-index** → 浮层用子窗口或限制在 chrome 区域；在 UI 规范中显式约束。
- **原生模块 ABI/打包** → spike 验证 electron-rebuild；失败回退独立 Node 运行时。
- **Ollama 外部依赖** → 捕获不依赖 AI；AI 不可用时 Agent 退回规则判定并提示用户。
- **Widevine/DRM** → 明确不支持；目标站点必须是非 DRM 的渐进式/HLS/MSE 内容。
- **MSE 音视频轨配对/合并** → 真实抖音需要把独立的音轨和视频轨合并；配对错误会产生错位文件，合并失败则退回分别保存。需要跨轨的会话键、时长校验和 ffmpeg 失败处理。
- **长视频覆盖** → `buffer-only` 在正常捕获窗口内无法覆盖 100 MB 以上的长视频；`re-download` 可以完整拉取但成本高。需要明确“短视频自动、长视频显式下载”的策略。
- **long-running Agent 成本** → 单 run 并发、步数/时长上限、失败退避、用户可见的停止控制。

## Migration Plan

1. **Phase 0 — Spike（独立仓库，3–5 天）**：验证 CDP 捕获、登录持久化、原生模块、Range、目标站点两种视频模式。go/no-go。
2. **Phase 1 — 基础桌面版**：新建 `packages/desktop`；单窗口 + 单 pageView；移植捕获；`utilityProcess` 跑现有后端；React UI 复用；扩展保持可用。
3. **Phase 2 — Agent 闭环**：共享 `persist:web`；AgentRuntime + 进度侧栏 + 接管；运行记录持久化；Ollama 判定。
4. **Phase 3 — 浏览器壳与分发**：多标签、下载/权限/查找/快捷键、`media://`、签名/公证/自动更新；按使用情况决定扩展去留。

**回滚**: 桌面包是增量，删除 `packages/desktop` 与相关脚本即可回到扩展 + 手动后端；工作区格式不变，无数据迁移。扩展始终可用。

## Open Questions

- `utilityProcess` 与进程内后端，长期哪个是默认？需要 Phase 1 的性能/稳定性数据。
- 全页浮层（命令面板、模态）用子窗口还是限制在 chrome 区域？需要 UI 原型验证。
- Agent 的"目标"如何输入：自然语言、站点模板，还是两者都有？
- AI 判定用哪个 Ollama 视觉模型，如何平衡速度/质量？是否需要截图与 DOM 混合输入？
- 目标站点是否需要域白名单/黑名单？默认策略是什么？
- 单 Agent run 之外，是否允许"后台常驻监控"模式？
- 扩展退役的判据是什么（功能对等、用户迁移、维护成本）？
- Agent 运行库放 `userData` 还是媒体工作区？当前倾向 `userData`。
- 音视频轨的配对键如何确定：页面 URL + 视频会话开始时间 + 时长是否足够？跨页面切换或多视频并发时如何避免错配？
- 长视频（100 MB+）默认走 `re-download`、`buffer-only`，还是提示用户手动选择？
