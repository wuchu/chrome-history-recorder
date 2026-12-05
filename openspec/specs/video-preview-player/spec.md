# Purpose

TBD - Video preview player functionality for the media browser.

## Requirements

### Requirement: Video playback in MediaDetail
MediaDetail 组件 SHALL 支持在模态框中播放视频文件。播放器布局 SHALL 由视频自身的固有尺寸驱动；`poster`（缩略图）仅作为未播放状态的视觉预览，不得决定播放器的布局盒。

#### Scenario: Display video player for video items

- **WHEN** 用户点击一个 MIME 类型以 `video/` 开头的媒体项打开 MediaDetail
- **THEN** MediaDetail 显示 HTML5 `<video>` 播放器而非占位符文本

#### Scenario: Video player controls enabled

- **WHEN** 视频播放器渲染
- **THEN** 播放器显示原生控件（播放/暂停、进度条、音量、全屏等）

#### Scenario: Video preloads metadata

- **WHEN** 视频播放器初始化
- **THEN** 视频预加载元数据（时长、尺寸等），不自动加载完整文件

#### Scenario: Fallback for unsupported formats

- **WHEN** 浏览器无法播放该视频格式
- **THEN** 显示友好提示信息，告知用户该格式不被支持

#### Scenario: Video fits within viewer before playback

- **WHEN** 视频元数据可用、用户尚未开始播放（暂停状态）
- **THEN** 播放器立即按视频固有宽高比与查看区可用尺寸（扣除标题与工具栏留白）计算并应用适配尺寸，保持宽高比且不超出查看区

#### Scenario: Poster preview matches player size

- **WHEN** 媒体项带有 poster（缩略图）且用户尚未开始播放
- **THEN** poster 以播放器的完整尺寸等比展示，而不是以缩略图自身像素尺寸作为播放器尺寸

#### Scenario: Poster does not lock player size

- **WHEN** poster 的固有尺寸与视频固有尺寸不同
- **THEN** 播放器布局盒只由视频固有尺寸与查看区约束决定，不因 poster 加载而停留在缩略图尺寸

#### Scenario: Resize keeps fit

- **WHEN** 查看区尺寸变化（窗口缩放、侧栏展开/收起、窄屏纵向布局）
- **THEN** 播放器重新按同一规则适配查看区，保持宽高比

#### Scenario: Missing video dimensions

- **WHEN** 元数据未提供有效视频尺寸（例如仅有音轨或元数据加载失败）
- **THEN** 播放器退化为受查看区约束的默认尺寸，不破坏布局

### Requirement: Video player styling
视频播放器 SHALL 适配现有 UI 风格和主题。

#### Scenario: Video player has proper styling
- **WHEN** 视频播放器显示
- **THEN** 播放器有适当的阴影、圆角等样式，与图片查看器风格一致

#### Scenario: Dark theme compatibility
- **WHEN** 使用深色主题
- **THEN** 视频播放器界面与深色背景协调
