## MODIFIED Requirements

### Requirement: Desktop navigation uses Ant Design icons

The desktop UI SHALL render navigation affordances with `@ant-design/icons` components instead of emoji or Unicode glyph substitutes.

#### Scenario: Navigation rail icons

- **WHEN** the left navigation rail renders
- **THEN** each destination SHALL show an Ant Design icon: `HomeOutlined` (首页), `PictureOutlined` (媒体库), `TagsOutlined` (标签), `ThunderboltOutlined` (任务), and `SettingOutlined` (设置)
- **AND** the collapse/expand control SHALL use `MenuFoldOutlined` / `MenuUnfoldOutlined`

#### Scenario: Home tab strip icons

- **WHEN** the Home tab strip renders
- **THEN** the new-tab button SHALL use `PlusOutlined`
- **AND** each closable tab SHALL use `CloseOutlined`
- **AND** an agent-owned tab SHALL show a `RobotOutlined` marker
