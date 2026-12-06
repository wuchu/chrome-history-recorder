# Capture Bridge（Chrome 扩展）

这是一个只做一件事的 Chrome 扩展：在本机建立一条 loopback WebSocket 桥，把 Chrome 标签页的 CDP 能力交给 **Capture Browser** 桌面应用使用。扩展本身不捕获、不存储、不展示媒体库，也不连接 app 后端。

## 它提供什么

- 连接桌面应用的桥接服务（生产 `127.0.0.1:18768`，开发/测试 `18778`），自动断线重连。
- 按桌面请求执行固定命令：`tabs.list`、`tabs.activate`、`debugger.attach/detach`、`events.subscribe`、`cdp.send`、`page.eval`、`body.open`。
- 通过二进制帧把响应体传回桌面，桌面负责入库、去重、mux 与 AI 处理。
- 一个只读 popup：显示连接状态、profile、端口、活动会话数和 Chrome 版本。

## 权限

仅 `debugger`、`scripting` 与 `<all_urls>`。没有 Side Panel、Options、右键菜单、下载、offscreen 或 storage。

## 开发

```bash
# 完整开发栈：桌面后端 + 桥 + 扩展 + Chrome
pnpm dev

# 只跑扩展包（自动启动 Chrome；需桌面桥已在运行）
pnpm dev:extension

# 构建
pnpm --filter extension build

# 打包 zip
pnpm zip
```

开发构建通过 `BMR_PROFILE=development` 使用共享数据目录下的独立 Chromium profile（`<BMR_HOME>/development/extension-profile`）。

## 加载

1. 构建扩展：`pnpm --filter extension build`。
2. 打开 `chrome://extensions/`，启用开发者模式。
3. 选择「加载已解压的扩展程序」，指向 `packages/extension/.wxt/chrome-mv3/`。
4. 启动桌面应用；扩展会自动连接，图标角标显示 `ON`。
5. 在桌面应用的捕获面板选择 Chrome 标签页开始捕获，或让 Copilot 使用 `chrome_*` 工具。

## 结构

```
extension/
├── src/
│   ├── entrypoints/
│   │   ├── background/     # 单例桥接客户端、状态广播
│   │   └── popup/          # 只读状态页
│   ├── background/
│   │   └── bridge-client.ts
│   └── shared/
│       ├── bridge.ts       # 协议常量、帧编解码、消息类型
│       └── profile.ts      # profile / 端口 / 存储键
└── wxt.config.ts
```

## 技术栈

- WXT 0.20+
- TypeScript 5.6+
- Chrome MV3 service worker
