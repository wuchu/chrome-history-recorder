## Context

桌面端当前在 `packages/desktop/src/browser-identity.ts` 中做浏览器身份覆盖：

- `app.userAgentFallback = USER_AGENT` 与 `session.setUserAgent(USER_AGENT, ACCEPT_LANGUAGES)` 把 UA 固定为 `Chrome/158.0.0.0`。
- `webRequest.onBeforeSendHeaders` 重写 `User-Agent`、`Accept-Language` 和 `Sec-CH-UA*`。
- 每个 page tab 在 `dom-ready` 执行 `userAgentDataScript()`，用 `Object.defineProperty` 改写 `navigator.userAgentData`、`language`、`languages`、`vendor`。
- 该逻辑应用于 `persist:web` 与 agent partition（shared/isolated）。

实际运行时 Electron 43.8.13 内置 Chromium 150.0.7871.250。2026-12-03 的对照实验（见 proposal）显示：真 Chrome 158 在同一网络出口直接通过 Cloudflare；Electron 无论使用 158 伪装还是诚实的 150 身份都会被 Managed Challenge，且伪装版本在点击验证后循环。当前伪装把 UA 声称的版本、client hints 的 GREASE 品牌、`platformVersion`、getter 原生性全部暴露为不一致信号，没有收益。

## Goals / Non-Goals

**Goals:**

- 删除全部身份覆盖，让 page tab、AI tab、shared/isolated partition 都暴露 Electron 内置 Chromium 的原生身份。
- 删除应用注入的非原生 `navigator` getter，页面只能看到运行时原生 API。
- 用规范明确“不伪装、不绕过验证”的产品行为，并把这一限制写进文档与验收。
- 用可执行的 Electron 检查覆盖 UA、client hints、`userAgentData`、getter 原生性和平台版本。

**Non-Goals:**

- 不追求通过 Cloudflare 或其他 bot 检测；不提供“兼容模式”开关。
- 不升级 Electron，不引入真实 Chrome companion，不改变 partition/login/capture。
- 不做 `window.chrome` 补全、`Function.prototype.toString` 伪装等反检测措施。
- 不修改 `SignInMonitor` 既有的 sign-in / verification takeover 语义。

## Decisions

### D1. 删除 `browser-identity.ts`，而不是保留“诚实版”常量

**选择**: 删除模块及其全部调用。

**理由**: 只要应用主动设置 UA 或 client hints，就会与运行时原生值产生漂移（版本、GREASE 品牌、平台版本）。Chromium 原生值已经是正确、一致且随 Electron 升级自动更新的身份来源。

**替代方案**: 保留一个只含“诚实 UA 常量”的模块，继续 `setUserAgent`。否决：UA 常量仍会随 Electron 升级过期，而且 Browser Client Hints 由网络栈生成，手工覆盖只会制造新的不一致。

### D2. 让运行时原生值直接生效

**选择**: 不设置 `app.userAgentFallback`，不对任何 partition 调用 `setUserAgent`，不注册身份相关的 `webRequest.onBeforeSendHeaders`，不在 `dom-ready` 注入身份脚本。

**理由**: 这是“如实报告”的唯一实现方式；也保证 page tab、AI tab、isolated partition 之间身份完全一致，且不会随分区创建顺序不同而出现差异。

**替代方案**: 只删除 JS patch、保留 UA 覆盖。否决：UA 仍会声称一个与内置 Chromium 不同的版本，继续制造矛盾。

### D3. 保留 `--lang zh-CN` 与输入探针

**选择**: 保留 `app.commandLine.appendSwitch('lang', 'zh-CN')` 和 `dom-ready` 中的 `__copilot_user_input__` 探针。

**理由**: `--lang` 是真实的应用程序界面语言设置，不修改页面可见的 UA/client hints；输入探针用于 copilot takeover，与身份无关，删除会改变既有行为。

**替代方案**: 一并删除 `--lang`。否决：产品 UI 是中文，界面语言需要保持；它与“浏览器身份”无关。

### D4. 规范保留 requirement 名称，内容改写；新增“不绕过验证”要求

**选择**: 在 `desktop-login-session` 中用 `## MODIFIED Requirements` 改写现有 `Browser identity consistency`（保留名称，避免 rename 语义风险），并新增 `Verification challenges are not bypassed`。

**理由**: requirement 名称不变可以让 OpenSpec 的 MODIFIED 匹配稳定；内容改为“如实、原生、一致”的身份要求。新增要求把“遇到无法通过的挑战就 takeover、不改身份”固化为产品行为，避免未来又用伪装去“修”兼容性。

**替代方案**: 使用 RENAMED + MODIFIED 组合改名。否决：当前 schema 的 rename/modify 组合更容易在归档时丢内容。

### D5. 用 `check:identity` 做 Electron 验收

**选择**: 新增 `packages/desktop/scripts/check-identity.cjs`，由 `pnpm --filter desktop check:identity` 运行。启动一个页面，断言：

- `navigator.userAgent` 包含 `Electron/`，且其中的 Chromium 版本等于 `process.versions.chrome`。
- `navigator.userAgentData.getHighEntropyValues(['uaFullVersion'])` 等于 `process.versions.chrome`。
- `navigator.userAgentData`、`language`、`languages`、`vendor` 的 descriptor getter 是原生函数。
- `navigator.language` / `languages` 未被应用改写。
- 页面可见身份在 shared 与 isolated partition 中一致。

**理由**: 现有 `packages/desktop/test/` 没有 browser-identity 单测；身份行为只能在真实 Electron 渲染进程里验证。沿用仓库已有的 `check:*` Electron 验收脚本模式，不引入新测试框架。

**替代方案**: 只做 unit test。否决：单元测试无法覆盖 Electron 的 UA/client hints/原生 getter 行为。

## Risks / Trade-offs

- [依赖 Chrome UA 的站点可能拒绝或降级服务] → 在 `MANUAL-CHECKLIST.md` 记录目标站点回归；在 README 说明真实 Chrome extension 通道是兼容性兜底。
- [Cloudflare 等 Managed Challenge 仍会出现，且部分挑战在 Electron 内无法完成] → 由既有 takeover 流程暂停并交给用户；文档明确不尝试绕过，必要时引导使用真实 Chrome。
- [Accept-Language 改为跟随系统 locale，可能与中文 UI 不一致] → 接受为“如实身份”的一部分；`--lang` 仍控制应用界面语言。
- [Electron 43 的 Chromium 150 比当前 Chrome 158 旧，部分站点可能提示浏览器过旧] → 记录为已知限制；升级 Electron 是独立变更，不在本次范围。
- [移除伪装后，某些媒体站点的页面结构/UA 分支可能变化] → 用 `check:identity` + 手动捕获清单验证；capture 代码不依赖 UA。
- [没有运行时开关，回滚只能 revert] → 变更集中、模块独立，revert 成本低；不保留长期双路径，避免伪装逻辑再次被误用。

## Migration Plan

- 单个 PR 完成：删除模块与调用 → 新增 `check:identity` → 更新规范/文档/清单。
- 无数据迁移；`persist:web`、`persist:ui`、isolated partition 的 cookie/localStorage/IndexedDB 不受影响。
- 验证顺序：`pnpm --filter desktop check:identity` → `pnpm test` → `pnpm --filter desktop check:tabs` → 手动打开 sidhub.cc（预期被挑战，不视为失败）→ 打开普通站点并完成一次 sign-in takeover。
- 回滚：revert 该 PR；不需要清理新格式的数据。

## Open Questions

- 是否要在 verification takeover 的提示文案里明确建议“该站点无法在当前 Electron 浏览器完成验证，请用 Chrome 扩展打开”？这属于后续 UX 变更，不在本次范围。
- 是否需要在设置页展示“当前浏览器身份为 Electron/Chromium 150”的诊断信息？暂不加入，避免扩大 UI 变更。
