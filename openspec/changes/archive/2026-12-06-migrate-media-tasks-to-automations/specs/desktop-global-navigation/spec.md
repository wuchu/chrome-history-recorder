## MODIFIED Requirements

### Requirement: Section destinations render trusted surfaces

媒体库, 标签, 任务, 自动任务, and 设置 SHALL render as full-area trusted section views that occupy the content region beside the rail. When the chat is docked, the content region SHALL exclude the 400px docked chat column.

#### Scenario: Open the media library

- **WHEN** the user selects 媒体库
- **THEN** the masonry media library SHALL fill the content region

#### Scenario: Open tags

- **WHEN** the user selects 标签
- **THEN** the tag governance surface SHALL fill the content region

#### Scenario: Open tasks

- **WHEN** the user selects 任务
- **THEN** the media archive card SHALL fill the content region
- **AND** the classify and rename task console SHALL NOT appear there

#### Scenario: Open automations

- **WHEN** the user selects 自动任务
- **THEN** the standard automation task list, including the seeded 自动打标签 and 自动重命名 tasks, SHALL fill the content region

#### Scenario: Open settings

- **WHEN** the user selects 设置
- **THEN** the merged settings page SHALL fill the content region

#### Scenario: Docked chat beside a section

- **WHEN** the chat is docked while a section destination is active
- **THEN** the section view SHALL end 400px before the window's right edge
- **AND** the docked chat column SHALL occupy that 400px
