## REMOVED Requirements

### Requirement: Ollama 服务健康监控

**Reason**: The app no longer runs a global Ollama client or a periodic health check, and the `ollama:status` event has no consumer. Vision availability is reported per media item in the batch result of the invoking automation task.

**Migration**: Use the task editor and the media batch result to diagnose vision failures; there is no app-wide Ollama status indicator to check.

## MODIFIED Requirements

### Requirement: 服务状态聚合显示

系统必须 (SHALL) 在 DevTools Panel 和共享媒体浏览界面聚合显示多个服务状态。

#### Scenario: 状态栏布局

- **WHEN** DevTools Panel 显示
- **THEN** 系统必须 (SHALL) 在顶部状态栏显示所有服务状态
- **AND** 状态栏应该 (SHOULD) 使用紧凑格式：`● VFS:已连接`
- **AND** 连接状态圆点必须 (SHALL) 使用统一的视觉尺寸

#### Scenario: 状态区域可点击

- **WHEN** 用户点击某个服务状态区域
- **THEN** 系统必须 (SHALL) 展开显示详细信息和操作按钮
- **AND** 详细信息必须 (SHALL) 包含：服务名称、当前状态、上次检查时间

#### Scenario: 状态持久化

- **WHEN** DevTools Panel 关闭后重新打开
- **THEN** 系统必须 (SHALL) 立即恢复显示上次的服务状态
- **AND** 系统必须 (SHALL) 立即执行新的健康检查验证状态
