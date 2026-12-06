## MODIFIED Requirements

### Requirement: Desktop-owned console source

The desktop console SHALL be implemented entirely in the `ui` workspace package. The desktop host SHALL load only HTML and assets emitted by the `ui` build for console sections.

#### Scenario: Console sources live in the UI package

- **WHEN** developers inspect `packages/ui/src/`
- **THEN** it SHALL contain the media library, tag governance, media storage settings, automation task, and settings sources used by desktop sections

#### Scenario: Desktop loads only UI build output

- **WHEN** the desktop main process creates a 媒体库, 标签, 自动任务, or 设置 section view
- **THEN** it SHALL load an HTML document emitted by the `ui` package
- **AND** it SHALL NOT register or navigate to an `options://` URL
