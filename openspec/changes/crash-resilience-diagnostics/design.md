# Design

## Context

现状（调查报告摘要，动机见 proposal.md - Why）：

- 崩溃处理仅有：main.ts 的 `render-process-gone → recoverTab`（无次数上限）、
  vfs/app 的 SIGINT/SIGTERM、pi-worker 自带的 `uncaughtException` 处理器。
  主进程与后端 utilityProcess 均无异常兜底。
- 全仓库无任何文件日志；后端 stdout/stderr 只 `console.log`（已过 `redactText`）。
  脱敏工具 `packages/desktop/src/diagnostics/redact.ts` 已具备 key/URL/header 三类规则。
- 后端重启已有有界状态机（3 次、指数退避、连接成功后清零），超限后无恢复窗口，
  仅能通过 `restart()` 手动重置；状态经 `EVENTS.backendState` 广播给渲染层。
- userData 在 `app.whenReady()` 之前已被设为 profile 化的
  `<data-home>/<profile>/user-data`（main.ts:227-228），日志目录直接挂在其下即可满足
  profile 隔离。
- IPC 约定：通道集中在 `ipc/contract.ts`（`IPC` invoke / `EVENTS` push），handler 首行
  `isTrusted(event)` 守卫，preload 平铺具名函数，渲染层经 `window.desktop` 桥。
- ESLint `no-empty` 已生效（注释块豁免），真正的空 catch 为 0；被吞的是 ~66 处
  注释-only catch，其中约 10 处位于 IPC/工具/RPC 关键路径。

## Goals / Non-Goals

**Goals:**

- 崩溃事件三进程全覆盖（main / backend utility / renderer+GPU），且互不放大（对话框节流）。
- 崩溃记录格式统一、脱敏、可整份复制提交给开发者。
- 后端崩溃从「状态字段变化」升级为「用户可见的通知 + 手动重试入口」。
- 为错误必须可见的路径建立 lint 约束，避免新增静默吞错。

**Non-Goals:**

- 不引入 `electron-log`/`log4js` 等新依赖，也不做通用 debug 日志体系（仅崩溃/错误记录）。
- 不做崩溃上报到远端（无网络 telemetry；本次只落盘与本地导出）。
- 不启用 type-aware ESLint（`no-floating-promises` 需 `projectService`，存量违规面过大，
  另立 change 处理）。
- 不重写 recoverTab 的恢复策略本身，只加计数上限。

## Decisions

### D1. 新增 `diagnostics/crash-log.ts`：进程内崩溃记录器（main 侧）

- 导出 `recordCrash(kind, error|details)`：构造结构化记录（ts、appVersion、
  electron/node/chromium 版本、arch、profile、processRole、kind、errorName、message、
  stack，全部字符串字段过 `redactText`），追加为一行 JSON 到
  `<userData>/logs/crash-YYYY-MM-DD.jsonl`。
- 写入走**串行 Promise 队列**（`chain = chain.then(write)`），首个写任务 `mkdir`
  （0o700，与 `prepareDesktopUserData` 一致）；启动路径零同步 IO。
- 保留策略：文件名含日期即天然按天轮转；每次跨天写入时清理超过 `RETAIN_DAYS=7` 的
  `crash-*.jsonl`；单文件超过 5 MB 时当日文件追加写入 `crash-YYYY-MM-DD.1.jsonl` 递增。
- 同时在 main 进程内维护 `RING_CAPACITY=50` 的最近记录环形数组，诊断面板读取它 +
  当日活动文件尾部，避免每次开面板都做文件 IO。
- 备选：electron-log——否决，新增依赖且脱敏管线要重新接；console 重定向——否决,
  非结构化且无法脱敏堆栈。

### D2. 新增 `diagnostics/crash-guard.ts`：main 进程兜底安装器

- `installMainCrashGuard(getPhase)` 在 main.ts 顶部（`app.setPath` 之后、`whenReady` 之前）
  调用；phase 由模块内标记（`ready` 前为 `startup`）。
- `uncaughtException` / `unhandledRejection` → `recordCrash` → 若 phase 为 `ready`：
  `dialog.showMessageBox`（错误摘要 + 「Copy Details」按钮写入剪贴板，含完整堆栈）；
  进程保持存活。startup 阶段或 `will-quit` 之后：写日志后 `app.exit(1)`。
- 对话框节流：同一错误签名（`errorName@首个堆栈帧`）60s 冷却；任一时刻最多一个崩溃
  对话框（`dialogOpen` 标志）。记录本身永不节流。
- 备选：`crashReporter`（minidump）——否决，产物不可读、脱敏困难、体积大。

### D3. 后端兜底：`packages/app/src/index.ts` + parentPort 协议

- app 入口注册同款 handler：构造与 D1 同 shape 的记录（`processRole: 'backend'`），
  `process.parentPort?.postMessage({ type: 'crash', record })` 后 `process.exit(1)`，
  把恢复交给 BackendManager 的既有重启状态机。standalone 运行（无 parentPort）时仅
  `console.error` JSON 行。
- `BackendManager.spawn` 里 `child.on('message')`：识别 `{type:'crash'}` → `recordCrash`
  → `onEvent` 转发为 `backend:crash` 事件（record 过 `redactEvent`）。`handleExit` 若
  本次退出未收到 crash 消息，则补记 `kind: 'exit-without-report'` 的记录——满足
  「native crash 也能落盘」。
- 消息入口做最小运行时校验（`type==='crash' && record.ts` 数字），不信任子进程 payload。
- 备选：让后端自己写 userData 日志文件——否决，两个进程写同一文件有交错风险，且
  后端不应知道 desktop 的目录布局。

### D4. UI 可见性：全局后端崩溃横幅（packages/ui console）

- 渲染层已有 `onBackendState` 订阅（useDesktopEvent）。在 console 外壳挂载
  `BackendCrashBanner`：`status === 'restarting'` → 「后端已崩溃，正在重启（第 N 次）」；
  `status === 'unavailable' && error === 'backend restart limit reached'` → 「后端多次重启
  失败」+「重试」按钮（调 `api().backendRestart()`，重置 attempt budget 由现有
  `restart()` 完成）。`running` 后横幅自动消失。横幅文案走 i18n（zh/en 目录）。
- 不加 `EVENTS` 新推送通道——backendState 已携带 status/restarts/error，够渲染横幅；
  `backend:crash` 详情仅进诊断面板。

### D5. IPC / preload / 桥扩展（contract 先行）

- `IPC.diagnosticsGet: 'desktop:diagnostics-get'`、`IPC.diagnosticsOpenLogs:
  'desktop:diagnostics-open-logs'` 两个 invoke 通道；handler 均 `isTrusted` 守卫。
  `diagnosticsGet` 返回类型 `DiagnosticsReport` 定义在 contract.ts：
  `{ appVersion, electron, node, chrome, arch, profile, dataHomePath, userDataPath,
  logsDir, workspacePath?, backendState, recentCrashes: CrashRecordView[] }`。
- `diagnosticsOpenLogs`：`shell.openPath(logsDir)`，仅此本机路径，无参数注入面。
- preload 增加 `getDiagnostics()` / `openLogsDir()` 两个具名函数，`bridge/types.ts` 同步。

### D6. 诊断面板 UI（SettingsPage diagnostics 区）

- 保留现有服务状态卡；新增「诊断信息」卡：两列字段（版本组、运行时组、路径组）+
  最近错误列表（折叠，默认 5 条，含时间与 kind）+ 两个按钮：
  「复制诊断信息」（`navigator.clipboard.writeText`，文本由主进程 `diagnosticsGet`
  结果拼装，堆栈已在源头脱敏）与「打开日志目录」。
- 文案全部新增 i18n 键（`settings.diagnostics.*`、`backend.crashBanner.*`），zh 为准。

### D7. 渲染/GPU 事件兜底

- `wireContentEvents` 的 `render-process-gone` 增加 per-tab 计数（30s 窗口、上限 3 次），
  超限后不再 `recoverTab`，改 `showError` 持久错误态；每次事件 `recordCrash`。
- main.ts 增加 `app.on('child-process-gone')`：`details.type === 'GPU'` → `recordCrash`；
  冷却窗口内重复崩溃时 `dialog.showMessageBox` 建议重启应用（每窗口最多一次）。
  GPU 进程本体重启由 Chromium 管理，应用层只观测与提示（已在 spec 中按可验证行为措辞）。

### D8. 空 catch 与 lint

- `eslint.config.mjs` 显式声明 `no-empty: ['error', { allowEmptyCatch: false }]`
  （注释块仍豁免，语义不变，意图入档）。
- 对调查报告列出的错误敏感路径（main.ts 的 loadURL/recoverTab 链、backend-client
  health、agent/pi host、fallback-driver、media-tools 计数器、i18n provider 桥缺失分支）
  补 `console.warn('[scope] ...', error)` 或 `recordCrash`，共约 10 处；其余注释-only
  catch 保留注释即可。不做全仓库 66 处机械改动——避免无关 churn。
- 备选：自定义 ESLint 规则强制 catch 内必须 log——否决，会把大量良性
  「Already destroyed」类 catch 变成噪音，收益不抵成本。

## Risks / Trade-offs

- [unhandledRejection 后进程状态可能已腐坏] → 保持存活仅针对非启动期；对话框明确
  告知用户可重启；崩溃记录含计数便于人工判断频率。
- [后端 crash 消息与 exit 竞态] → handleExit 用「本次 spawn 是否收到过 crash 消息」
  标志兜底补记，双保险去重（kind 不同但 ts 邻近时面板只显示一条）。
- [`no-empty` 显式化后 lint-staged 在他人提交上报注释缺失] → 规则本就是默认行为,
  显式声明不改变结果；风险为零。
- [诊断面板暴露路径信息] → 仅本机 UI 与剪贴板，不含内容枚举；堆栈/URL 已脱敏，
  与现有 `redactEvent` 一致。
- [renderer 计数窗口误伤正常崩溃后的一次手动重载] → 计数只统计 `render-process-gone`
  事件本身，用户手动刷新不累加。

## Migration Plan

纯增量：无数据迁移、无破坏性 IPC。回滚 = revert 提交。真机验证用 development profile
（`pnpm dev`），在生产 profile 上不落任何改动。

## Open Questions

- 崩溃日志是否需要随「导出媒体库」一起打包导出？（本次不做，观察使用后另立 change）
