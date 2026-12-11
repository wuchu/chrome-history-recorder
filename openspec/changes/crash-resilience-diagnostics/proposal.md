# Proposal

## Why

QA 报告 A-06（阻断级）：三个运行时包没有任何 `uncaughtException` / `unhandledRejection`
兜底。Node 15+ 默认 `--unhandled-rejections=throw`，主进程内任意一个未处理的 Promise
拒绝都会终止整个应用，且用户看不到提示、没有崩溃日志、重启后无从知晓发生了什么。
同时诊断面板（设置 → DevTools）只有服务状态与重连按钮，没有版本、路径、崩溃记录与
导出手段，用户无法据此提交可用的 bug 报告。对承载用户媒体库的本地优先桌面应用，
这是最高的单点风险。

## What Changes

- Electron 主进程注册 `uncaughtException` / `unhandledRejection` 兜底：结构化崩溃日志
  落盘（时间、profile、版本、堆栈，经既有 redaction 脱敏），弹出可复制的错误对话框，
  除启动期致命错误外保持进程存活。
- 后端 utilityProcess 入口（`packages/app/src/index.ts`）同样注册兜底；崩溃事件经
  stdio / IPC 回传主进程，主进程记日志并在 UI 给出「后端已崩溃，正在重启 / 重启超限」
  的可见提示（复用 BackendManager 已有的有界重启状态机）。
- 为渲染进程崩溃（`render-process-gone`）与 GPU 崩溃（`child-process-gone`）补齐
  带退避上限的自动重载与日志记录。
- 新建进程内崩溃日志文件体系：`<userData>/logs/crash-YYYY-MM-DD.jsonl`，按天分文件、
  大小上限与保留天数，写入走串行队列不阻塞事件循环。
- 诊断面板补齐：应用版本、Electron/Node/Chromium 版本与架构、活跃 profile、数据目录
  与工作区路径、最近 N 条崩溃/错误日志、「复制诊断信息」按钮（含脱敏）、
  「打开日志目录」按钮。
- ESLint 启用 `no-empty`（`allowEmptyCatch: false`，注释视为非空由 `no-empty` 默认语义
  提供），存量 ~158 个空 catch 分两轮提交清理；IPC handler、工具调用、后端 RPC 等
  错误敏感路径优先补日志或注释说明。

## Capabilities

### New Capabilities

- `crash-resilience`：桌面端进程级崩溃兜底——主进程/后端进程/渲染进程异常捕获、
  崩溃日志落盘与保留策略、错误对话框、后端崩溃的用户可见提示与有界重启通知。

### Modified Capabilities

- `desktop-app-runtime`：**Diagnostics** 需求的用户可见诊断面从「服务状态」扩展为完整
  诊断报告（版本、运行时、profile、路径、最近错误日志、复制诊断信息、打开日志目录），
  且导出内容必须经脱敏。

## Impact

- `packages/desktop/src/main.ts`：注册崩溃处理器、`child-process-gone`、`onError` 订阅。
- `packages/desktop/src/backend/backend-process.ts`：捕获子进程 stderr 中的崩溃事件。
- `packages/desktop/src/diagnostics/`：新增 crash-log（JSONL 落盘 + 保留策略）与
  diagnostics 聚合/IPC 模块；`ipc/contract.ts` 新增请求通道与 `desktop:error` 推送通道。
- `packages/desktop/src/preload.ts` + `packages/ui/src/bridge/`：暴露诊断 API。
- `packages/app/src/index.ts`：utilityProcess 兜底 + 崩溃事件外发。
- `packages/ui/src/sections/settings/SettingsPage.tsx` diagnostics 区（现仅一个服务状态卡）：
  诊断面板 UI；`packages/i18n` 双语键（zh 为准）。
- `eslint.config.mjs`：`no-empty` 规则；全仓库空 catch 清理（触及多个包）。
- 无新第三方依赖，无破坏性 API 变更（仅新增 IPC 通道与 UI）。
