## MODIFIED Requirements

### Requirement: WebSocket Server 端点
VFS Service 必须 (SHALL) 提供 WebSocket 端点用于 API 调用和事件推送。

#### Scenario: WebSocket 连接端点
- **WHEN** 客户端连接 WebSocket 端点
- **THEN** 系统必须 (SHALL) 建立 WebSocket 连接
- **AND** 系统必须 (SHALL) 保持连接活跃
- **AND** 默认端口必须 (SHALL) 由 profile 决定：standalone production 为 `8765`，standalone development 为 `9765`，desktop production 为 `18765`，desktop development 为 `18775`
- **AND** 已配置的端口覆盖必须 (SHALL) 仍然生效

#### Scenario: 连接确认
- **WHEN** WebSocket 连接成功建立并通过 profile 校验
- **THEN** 系统必须 (SHALL) 发送连接确认消息
- **AND** 消息必须 (SHALL) 包含 `type: "connected"`、`timestamp`、`profile` 和 `workspacePath`

#### Scenario: 客户端声明 profile
- **WHEN** 客户端建立 WebSocket 连接
- **THEN** 客户端必须 (SHALL) 在连接 URL 中携带 `?profile=<kind>`
- **AND** 系统必须 (SHALL) 在服务任何 RPC 之前比较客户端 profile 与服务端 profile

#### Scenario: profile 不匹配
- **WHEN** 客户端 profile 与服务端 profile 不一致
- **THEN** 系统必须 (SHALL) 以关闭码 `4403` 关闭连接
- **AND** 关闭原因必须 (SHALL) 同时包含客户端与服务端 profile
- **AND** 系统不得 (MUST NOT) 处理该连接的任何 RPC

#### Scenario: 缺少 profile
- **WHEN** 客户端连接时未携带 `profile` 参数
- **THEN** 系统必须 (SHALL) 以关闭码 `4403` 拒绝连接

#### Scenario: API 请求响应
- **WHEN** 客户端发送 API 请求 `{ "id": <number>, "method": "<name>", "params": {...} }`
- **THEN** 系统必须 (SHALL) 路由到对应 API 方法
- **AND** 系统必须 (SHALL) 返回响应 `{ "id": <number>, "success": <boolean>, "data": {...} }`

#### Scenario: 支持的 API 方法
- **WHEN** 客户端调用 API 方法
- **THEN** 系统必须 (SHALL) 支持以下方法：
  - `saveFile`: 保存文件（重复内容若在回收站中则自动恢复）
  - `getFile`: 获取文件
  - `trashFile`: 移入回收站
  - `restoreFile`: 从回收站恢复
  - `restoreAll`: 恢复回收站中的全部文件
  - `purgeFile`: 永久删除单个文件
  - `emptyTrash`: 清空回收站
  - `listFiles`: 列出文件（支持 `status: 'active' | 'trashed' | 'all'`）
  - `updateMetadata`: 更新元数据
  - `getMetadata`: 获取元数据
  - `getThumbnail`: 获取缩略图
  - `getStats`: 获取统计（含回收站数量与占用）
  - `getWorkspaceConfig`: 获取工作空间配置
  - `syncBlobsToIndex`: 同步当前 workspace `blobs/` 目录中的原始媒体到 SQLite 索引
  - `enqueueClassification`: 加入分类队列
  - `getQueueStatus`: 获取队列状态
  - `getPendingTasks`: 获取待处理任务
  - `updateTaskStatus`: 更新任务状态
  - `retryFailedTasks`: 重试失败任务
  - `clearQueue`: 清空队列
  - `getTagCounts`: 获取标签使用统计
  - `clearIndex`: 清空 SQLite 索引（不删除物理文件）
