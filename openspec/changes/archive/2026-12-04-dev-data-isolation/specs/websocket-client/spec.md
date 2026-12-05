## MODIFIED Requirements

### Requirement: WebSocket 客户端连接
Extension 必须 (SHALL) 实现 WebSocket 客户端连接 VFS Service，并在连接时声明自身的数据 profile。

#### Scenario: 自动连接
- **WHEN** DevTools 面板打开
- **THEN** 系统 必须 (SHALL) 自动连接到 VFS WebSocket 端点
- **AND** 连接端点 必须 (SHALL) 使用当前 VFS Service 地址
- **AND** 连接 URL 必须 (SHALL) 携带 `?profile=<kind>`，取值由 extension 构建的 profile 决定

#### Scenario: 端点按构建 profile 派生
- **WHEN** extension 为 development 构建
- **THEN** 默认 WebSocket 端点 必须 (SHALL) 为 `ws://localhost:9765`
- **AND** 默认 HTTP 端点 必须 (SHALL) 为 `http://localhost:9766`
- **WHEN** extension 为 production 构建
- **THEN** 默认 WebSocket 端点 必须 (SHALL) 为 `ws://localhost:8765`
- **AND** 默认 HTTP 端点 必须 (SHALL) 为 `http://localhost:8766`

#### Scenario: 连接状态显示
- **WHEN** WebSocket 连接状态变化
- **THEN** Extension 必须 (SHALL) 更新界面显示的连接状态
- **AND** 状态 必须 (SHALL) 显示：已连接 / 断开 / 重连中
- **AND** 已连接时 应该 (SHOULD) 显示服务端报告的 profile 与 workspacePath

#### Scenario: 断线重连
- **WHEN** WebSocket 连接断开（非 profile 不匹配原因）
- **THEN** Extension 必须 (SHALL) 自动尝试重连
- **AND** 重连间隔 应该 (SHOULD) 为 5 秒
- **AND** 最大重连尝试 应该 (SHOULD) 为无限

#### Scenario: profile 不匹配
- **WHEN** 服务端以关闭码 `4403` 关闭连接
- **THEN** Extension 必须 (SHALL) 在界面显示 profile 不匹配及双方 profile
- **AND** Extension 不得 (MUST NOT) 自动重连
- **AND** Extension 应该 (SHOULD) 提供手动重连按钮

#### Scenario: 连接失败处理
- **WHEN** WebSocket 连接失败超过 3 次
- **THEN** Extension 应该 (SHOULD) 显示错误提示
- **AND** Extension 应该 (SHOULD) 提供手动重连按钮
