## Why

桌面端在 `packages/desktop/src/browser-identity.ts` 中把 Electron 伪装成 Chrome 158：重写 User-Agent、Accept-Language、`Sec-CH-UA` client hints，并在每个页面 `dom-ready` 后用 JS 改写 `navigator.userAgentData` / `language` / `languages` / `vendor`。实测表明这套伪装没有让站点把它当成真 Chrome，反而制造了可被识别的矛盾：

- Electron 43.8.13 实际内置 Chromium 150.0.7871.250，UA 却声称 `Chrome/158.0.0.0`；真实 Chrome 158 的完整版本是 `158.0.8127.89`。
- client hints 的 GREASE 品牌与顺序和真实 Chrome 158 不一致：伪装用 `"Not_A Brand";v="24"`，Chrome 158 用 `"Not.A/Brand";v="24"`。
- `Sec-CH-UA-Platform-Version` / `navigator.userAgentData` 写死 `15.0.0`，系统实际是 `27.0.1`。
- 被改写的 getter 返回 `() => data`，而真 Chrome 是原生 `[native code]`。
- Electron 的 `window.chrome` 是空对象，真 Chrome 有 `loadTimes` / `csi` / `app`。

2026-12-03 在同一台机器、同一网络出口做了对照：真实 Chrome 158 直接进入 `sidhub.cc`；当前 Electron App 被 Cloudflare Managed Challenge 拦截，点击“验证您是真人”后循环且始终拿不到 `cf_clearance`；即使把 UA/client hints 改成诚实的 Chromium 150、不 patch 任何 JS，Electron 仍会被挑战。

继续伪装 Chrome 没有收益，只会主动提供 bot 信号、扩大 UA 与真实引擎的差距，并让页面看到一个不可信的浏览器。本次变更停止伪装，如实暴露 Electron/Chromium 身份，接受部分站点仍会触发验证挑战；挑战由现有的 sign-in/verification takeover 流程交给用户处理，而不是由应用假装能通过。

## What Changes

- 删除 `browser-identity.ts` 及其调用：不再设置 `app.userAgentFallback`，不再调用 `session.setUserAgent`，不再注册 `webRequest.onBeforeSendHeaders` 重写 UA / Accept-Language / client hints，也不再注入 `userAgentDataScript`。
- 页面 tab、AI tab 和 isolated partition 统一使用 Electron 内置 Chromium 的原生身份：真实引擎版本、原生 `navigator.userAgentData`、真实 `platformVersion`、真实语言列表。
- 保留与身份无关的真实浏览器设置（例如 `--lang zh-CN` 的界面语言），保留 `dom-ready` 的 `__copilot_user_input__` 输入探针。
- **BREAKING**（用户可见行为）：页面的 UA 将包含 `Electron/<version>` 与真实 Chromium 版本，不再是 `Chrome/158.0.0.0`。依赖 Chrome UA 白名单的站点可能改变行为。
- 新增一个 Electron 验收脚本，断言页面看到的是原生身份：UA 含 Electron、`userAgentData` getter 为原生、完整版本与内置 Chromium 一致、不存在对 `navigator` 的身份 patch。
- 更新 `desktop-login-session` 规范：把“Browser identity consistency”的内容改为如实报告真实引擎（保留 requirement 名称），并新增“Verification challenges are not bypassed”要求。
- 更新文档与手动检查清单，说明 Cloudflare 等受保护站点仍会挑战，应用不尝试绕过；用户可在页面中完成人工验证，或改用真实 Chrome 渠道。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `desktop-login-session`: “Browser identity consistency”要求改写（保留名称）：不再要求隐藏 Electron 或匹配 Chrome 版本，改为要求 UA、client hints、`navigator.userAgentData` 和语言如实反映实际运行环境，且不得用非原生 getter 改写；新增“Verification challenges are not bypassed”。

## Impact

- `packages/desktop/src/browser-identity.ts`：删除整个模块。
- `packages/desktop/src/main.ts`：移除 `applyBrowserIdentity` / `USER_AGENT` / `userAgentDataScript` 的 import 与调用（约 130、252、1671、1847、3412 行）；页面 tab、AI tab、shared/isolated partition 不再做身份覆盖。
- `packages/desktop/scripts/check-identity.cjs`（新增）与 `packages/desktop/package.json` 的 `check:identity` 脚本：验证页面看到原生身份且没有 `navigator` 改写。
- 规范：`openspec/specs/desktop-login-session/spec.md` 通过 delta 修改。
- 文档：`packages/desktop/README.md`（移除 “Chrome-compatible browser identity”“Chrome 158 UA”等描述与 Phase 状态项）、`packages/desktop/MANUAL-CHECKLIST.md`（补充受保护站点的预期行为）、必要时同步根 `README.md` / `ARCHITECTURE.md`。
- 不变：capture、copilot、session/partition 持久化、`SignInMonitor` 的 verification takeover；不升级 Electron，不引入真实 Chrome 通道，不做反检测指纹混淆。
