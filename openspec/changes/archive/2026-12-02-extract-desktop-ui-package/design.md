## Context

桌面应用的渲染层目前横跨三个来源：

- `packages/desktop/renderer`：5 个手写 HTML（`index` / `library` / `downloads` / `desktop-settings` / `capture`）和对应 vanilla JS、1000+ 行全局 CSS；由 `tsc` 之外的方式直接加载，没有类型检查。
- `packages/desktop/renderer/chat`：唯一的 React + TypeScript + Vite 构建产物（Copilot 岛），通过 `index.html` 的 `<script type="module" src="./dist/copilot.js">` 加载。
- `packages/extension`：媒体库/设置通过 `options://local/options.html#hash` 嵌入扩展的 React Options 页面，由 `options-preload.ts` 注入 `chrome.*` shim。

渲染层通过两套 preload 桥访问主进程：`preload.ts`（`window.desktop`，contextIsolation）和 `options-preload.ts`（`window.desktop` + `chrome.*` shim + `__DESKTOP_EMBED__` / `__VFS_HTTP_BASE_URL__`）。IPC 类型定义在 `packages/desktop/src/ipc/contract.ts`（375 行），并反向从 capture/agent/copilot/window 等领域模块导入类型。

构建与打包现状：`packages/desktop/package.json` 的 `build` 是 `tsc -p tsconfig.json && vite build --config renderer/chat/vite.config.mts`；electron-builder 只收集 `dist/**`、`renderer/**`、`static/**`；`dev:desktop` 走 `pnpm build:app` → extension build → `desktop start`。

约束：

- 桌面是当前主目标；extension 退役的前提之一是桌面不再依赖 extension 提供核心 UI（见 `EXTENSION-RETIREMENT.md`）。
- 信任渲染层允许内联样式，但脚本必须来自本地；非信任页面视图（start/error）不应被放宽。
- 本轮只拆包和迁移，媒体库瀑布流/Options 去嵌入是后续变更。

## Goals / Non-Goals

**Goals:**

- 新增 `packages/ui`，作为所有桌面 UI HTML、React/TS 代码、组件和样式的唯一来源。
- 统一为 React 18 + TypeScript + Ant Design，单个 Vite 多页构建。
- 明确 UI 包与 Electron 主进程/preload 的边界，UI 包不依赖 Electron API。
- 构建产物进入 `packages/desktop/renderer/ui/`，保持 electron-builder 现有打包规则。
- 开发期由 Vite dev server 提供 UI 页面，Electron 可通过显式开发开关加载 `http://127.0.0.1:<port>`，从而获得 React Fast Refresh/HMR。
- 分阶段迁移，每一步用户可见行为不变，可独立回滚。

**Non-Goals:**

- 不在本轮接入媒体库瀑布流，也不重写媒体库的数据/视图逻辑。
- 不把嵌入的 extension Options 页面（`#library` / `#settings`）从 extension 中移除。
- 不实现 Electron 主进程/preload 的热重载；主进程改动仍需重新构建并重启 Electron。
- 不改 IPC handler、backend、capture host、agent 或 `media://` 协议行为。
- 不做 CSS-in-JS 之外的样式体系重构（保留现有视觉）。

## Decisions

### D1: 包位置与命名

新增 `packages/ui`，package name 为 `ui`（`private: true`，`type: module`）。依赖 `react@18`、`react-dom@18`、`antd`、`@ant-design/x`（由 chat 迁入）、`vite`、`typescript`、`vitest`、`jsdom`。

目录：

```
packages/ui/
├── package.json
├── tsconfig.json            strict, DOM, jsx: react-jsx, moduleResolution: Bundler
├── vite.config.mts          MPA，输出 ../desktop/renderer/ui
├── pages/                   所有 HTML 入口（见 D2）
├── src/
│   ├── bridge/              window.desktop 类型与订阅辅助
│   ├── shell/               导航 rail、标签条、地址栏、find、modal、面板开关
│   ├── sections/            library / downloads / settings
│   ├── capture/             capture panel
│   ├── chat/                Copilot 岛（从 renderer/chat 迁入）
│   ├── components/          共享组件
│   └── styles/              tokens + 全局样式
└── test/
```

替代方案：命名 `desktop-ui` 或并入 `app`。否决——`ui` 是用户指定名称；`app` 是 Node 编排层，职责不同。

### D2: HTML 所有权与输出布局

`packages/ui/pages/` 持有全部桌面 UI HTML：

```
pages/index.html            信任壳
pages/library.html          媒体库（当前降级页；瀑布流后续）
pages/downloads.html
pages/desktop-settings.html
pages/capture.html
pages/static/start.html     无脚本静态页
pages/static/error.html
```

Vite 以 `root = packages/ui`、`build.rollupOptions.input` 指向这些 HTML，`base: './'`，`outDir = ../desktop/renderer/ui`，`emptyOutDir: true`。产物结构为 `renderer/ui/pages/**` + `renderer/ui/assets/**`。

`packages/desktop/src/main.ts` 统一用 `const UI_DIR = path.join(APP_ROOT, 'renderer', 'ui')` 组装路径；`app-routes.ts` 的 `localFile` 改为 `ui/pages/*.html` 或由 `sectionUrl` 统一前缀。

替代方案：ui 构建到自己的 `dist/`，electron-builder 增加外部路径映射。否决——`files` 只接受项目内路径，asar 与 `loadFile` 都容易出错。

### D3: 构建工具与产物

单个 Vite 多页构建，不做每页独立构建。页面框架共享 `react`、`react-dom`、`antd` 的 vendor chunk（`manualChunks`），静态页不引入 JS。

- `pnpm --filter ui build` = `tsc --noEmit && vite build`。
- 根 `build` 顺序：`vfs → ai → app → ui → desktop → extension`。
- `packages/desktop` 的 `build` 先调用 `pnpm --filter ui build`，再执行主进程 `tsc`；这样 `dev:desktop` 无需额外改动也能拿到最新 UI。
- 开发期 `pnpm --filter ui dev` 启动 Vite dev server（见 D8）；构建命令只产出静态文件。

### D4: IPC contract 归属

本轮**保留** `packages/desktop/src/ipc/contract.ts` 作为类型真源。`ui` 通过 desktop 包的子路径导出以 `import type` 方式引用：

```jsonc
// packages/desktop/package.json
"exports": {
  "./ipc/contract": { "types": "./src/ipc/contract.ts", "default": "./src/ipc/contract.ts" }
}
```

`ui/src/bridge` 只做三件事：声明 `window.desktop` 的类型、包装订阅（自动去重/清理）、提供 React hooks。UI 不直接构造 IPC channel 字符串（preload 已暴露高层方法）。

依赖方向：`ui → desktop`（仅类型 + 为构建脚本顺序），`desktop` 不在代码中 import `ui`。

替代方案与取舍：

- 把 contract 移入 `ui`：会让主进程依赖 UI 包，且 contract 反向引用 capture/agent/copilot 领域类型，迁移面过大。否决。
- 新建 `packages/contract`：方向最干净，但用户本轮只要一个包；记为后续逃生方案（见 Open Questions）。
- 在 `ui` 复制类型：会立即产生漂移。否决。

### D5: Ant Design 与 CSP

- 信任壳与分区页使用 `ConfigProvider` 深色主题，antd 组件优先用于按钮、输入、标签、弹窗、菜单等；既有自定义视觉通过 CSS 保留。
- 信任页面 HP 放行 `style-src 'self' 'unsafe-inline'`（antd CSS-in-JS 必需），与现有 `index.html` 一致；`script-src` 仍为 `'self'`。
- 非信任静态页（start/error）保持 `style-src 'self'`，不引入 antd。
- Copilot 岛沿用 Ant Design X，迁入 `ui/src/chat` 后与主构建共享 React/antd chunk。

替代方案：使用 `@ant-design/cssinjs` 的 nonce/StyleProvider 规避 `unsafe-inline`。否决——`file://` 页面无法可靠注入 nonce，且信任页本来就是特权页面。

### D6: 迁移策略（React 化而非仅移动文件）

迁移顺序按风险从低到高：

1. 脚手架 + 构建链 + 一个空壳页面验证 Electron 加载。
2. `downloads` 试点：React + antd，验证 typed bridge、antd 主题、打包路径。
3. `desktop-settings`。
4. `capture` 面板（IPC 较多，但仍独立）。
5. `library` 降级页（保持当前固定网格；瀑布流后续）。
6. 信任壳 `index`：最大一块。把 `app.js` 的全局可变状态收进 typed store（`useSyncExternalStore`），再拆 rail / tabs / address bar / find / modal 组件；CSS 结构先保持不变，确保 `check-app-tabs` / `check-tabs` 通过。
7. `chat` 迁入并复用主构建的 vendor chunk。
8. `static/start`、`static/error` 归位，删除 `desktop/renderer` 旧源码，更新文档与检查脚本。

每一阶段独立可合并、可回滚：主进程路径指回旧页即可回退，旧文件在全部阶段完成前不删除。

### D7: preload 边界

- `preload.ts`、`options-preload.ts` 及其 `chrome.*` shim 继续留在 `packages/desktop/src`，因为它们依赖 `ipcRenderer`，属于 Electron preload 上下文。
- `ui` 只消费 `window.desktop`（以及嵌入场景下 preload 注入的 `chrome.*`），不得 import `electron`。
- 为防漂移，在 `packages/desktop/test` 增加一个类型测试：preload 暴露的 api 对象必须满足 `ui` 导出的 `DesktopApi` 接口。

### D8: 开发期 Vite dev server 与 Electron 加载

开发模式使用 Vite dev server 提供 UI 页面，Electron 通过 HTTP 加载，以获得 React Fast Refresh/HMR。

- `ui` 的 Vite 配置在 `command === 'serve'` 时使用 `base: '/'`，构建时使用 `base: './'`；加入 `@vitejs/plugin-react`。
- dev server 固定 `host: '127.0.0.1'`、`port: 5173`、`strictPort: true`，失败时直接报错而不是换端口（避免 Electron 连错地址）。
- 主进程新增 `uiDevServerUrl()`：仅当 `!app.isPackaged` 且环境变量 `CAPTURE_UI_DEV_SERVER`（值为 `http://127.0.0.1:5173`）存在时返回该 URL；否则返回 `null`。
- 主进程用统一的 `uiPageUrl(relativePath)` 生成页面地址：
  - 开发模式：`${devUrl}/pages/${relativePath}`
  - 生产模式：`file://${UI_DIR}/pages/${relativePath}`
  - `sectionUrl`、`RENDERER_HTML`、`CAPTURE_PANEL_HTML`、`LIBRARY_HTML`、`START_PAGE`、`ERROR_PAGE` 全部经过该函数。
- `configureSectionView` 的 `will-navigate` 白名单在开发模式下额外允许 dev server origin。
- CSP：信任页的 `connect-src` 增加 `ws://127.0.0.1:5173 ws://localhost:5173`（HMR WebSocket）；`script-src` 仍为 `'self'`（dev 下即 dev origin），不加载任何远程代码。静态非信任页不加入该规则。
- 打包产物中不包含 dev URL；`CAPTURE_UI_DEV_SERVER` 在 packaged 运行时被忽略。
- 主进程/preload 的 TS 变更不在 HMR 范围内：脚本仍按需 `tsc` 构建并重启 Electron。

开发脚本：

```text
pnpm --filter ui dev             # Vite dev server
pnpm --filter desktop dev:electron -- <env>   # 构建主进程后带 CAPTURE_UI_DEV_SERVER 启动
pnpm dev:desktop:ui              # concurrently: ui dev server + wait-on + desktop dev:electron
```

`dev:desktop` 保持"构建 UI 静态产物 + Electron"的生产语义，`dev:desktop:ui` 专用于日常 UI 调试。

### D9: 测试与校验

- `ui` 使用 vitest + jsdom，测试放进 `packages/ui/test/`（根 `vitest.config.ts` 已匹配 `packages/**/test/**/*.test.{ts,tsx}`）。
- 现有 Electron 检查脚本（`check-app-tabs.mjs`、`check-renderer-build.mjs`、`check-tabs.cjs`、`check-dock.cjs` 等）更新为新路径与选择器。
- 新增 `check-ui-build` 或复用 `check-renderer-build`，断言 `renderer/ui/pages/*.html` 与 assets 存在且引用相对路径。

## Risks / Trade-offs

- **信任壳重写回归** → 最后迁移；保留旧页直到新页通过 `check-app-tabs`/`check-tabs`；按功能清单逐项比对。
- **antd CSS-in-JS 与 CSP** → 仅对信任页放开 `style-src 'unsafe-inline'`；静态非信任页保持严格。
- **file:// 下模块与资源路径** → `base: './'`；构建后检查 HTML 中的资源引用为相对路径；不做绝对 `/assets`。
- **跨包类型引用脆弱** → 增加 preload 类型一致性测试；若 desktop 源码导出方式受限，升级为 `packages/contract`。
- **构建耦合** → desktop 的 `build` 调用 ui；若 ui 构建失败，desktop 构建应显式失败而非使用陈旧产物。
- **包体积** → antd 进入多个页面；通过共享 vendor chunk 与按页入口控制，接受信任页体积增长。
- **迁移期间的混合路径** → 明确 `renderer/ui` 为生成目录并加入 `.gitignore`/lint 忽略，旧 `renderer` 源码在收尾阶段删除，避免两套真源长期并存。
- **dev/prod 加载路径与 CSP 分叉** → 所有页面统一经 `uiPageUrl()` 解析；dev 开关仅在非 packaged 且显式设置环境变量时生效；检查脚本同时覆盖 `file://` 与 dev server 两种加载方式。
- **dev server 端口冲突** → `strictPort: true`，启动失败直接报错而不是静默换端口；文档说明释放 5173。
- **误把 dev URL 打进生产** → packaged 运行时忽略 `CAPTURE_UI_DEV_SERVER`；打包检查断言产物只引用相对路径。

## Migration Plan

1. 建 `packages/ui` 与构建链，产出一个最小页面并由 desktop 成功加载。
2. 落地 dev server harness（Vite dev server + `uiPageUrl()` + dev CSP），用最小页面验证 Fast Refresh，再开始逐页迁移。
3. 按 D6 顺序逐页迁移；每页合并后更新对应检查脚本。
4. 全部页面迁移后删除 `packages/desktop/renderer` 手写源码与 `static/`，仅保留构建生成的 `renderer/ui/`（gitignored）。
5. 更新 `AGENTS.md`、`ARCHITECTURE.md`、`README.md`、electron-builder 忽略项。
6. 回滚：任一阶段把 `main.ts` / `app-routes.ts` 的路径指回旧页即可；代码回退到该阶段前的 commit。

## Open Questions

- 是否在后续变更中新建 `packages/contract`，彻底消除 `ui → desktop` 的类型依赖？
- 信任壳是否全面 antd 化（现以自定义 CSS 为主），还是只在新交互中使用 antd？
- 是否需要在 dev server 之外再加主进程 watch + Electron 自动重启（例如 electronmon），以覆盖 `main.ts` 的改动？
- 媒体库瀑布流接入时，masonry 组件放 `ui/src/components` 还是从 extension 共享？
