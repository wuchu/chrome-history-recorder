# desktop-iconography Specification

## Purpose

Defines a consistent Ant Design icon language for the desktop UI, replacing emoji and Unicode glyph substitutes in navigation and action controls while preserving layout dimensions, theme-driven colors, accessibility, and non-icon emoji content.
## Requirements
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

### Requirement: Desktop action buttons use Ant Design icons

The desktop UI SHALL replace existing emoji or Unicode glyphs in action buttons with matching `@ant-design/icons` components while preserving button behavior and hit areas.

#### Scenario: Browser toolbar icons

- **WHEN** the Home toolbar renders
- **THEN** back and forward SHALL use `ArrowLeftOutlined` and `ArrowRightOutlined`
- **AND** reload and stop SHALL use `ReloadOutlined` and `StopOutlined` according to loading state
- **AND** the tools menu trigger SHALL use `MoreOutlined`
- **AND** find previous, next, and close SHALL use `UpOutlined`, `DownOutlined`, and `CloseOutlined`
- **AND** the tools menu SHALL use `SearchOutlined` for 页内查找, `ZoomOutOutlined` and `ZoomInOutlined` for 缩小 and 放大, and SHALL keep the 重置缩放 label with the current percentage as text
- **AND** the capture toggle SHALL render the red capture-status dot instead of an icon
- **AND** the global chat toggle SHALL use `MessageOutlined`

#### Scenario: Media action icons

- **WHEN** media detail, masonry item, or media search chip controls render
- **THEN** previous, next, favorite, download, more, delete, and close SHALL use the corresponding Ant Design icons
- **AND** selection and starred overlays SHALL use `CheckOutlined` and `StarFilled`

### Requirement: Icon rendering follows the theme and stays aligned

Ant Design icons SHALL inherit the surrounding text color and remain centered within their existing button hit areas.

#### Scenario: State color changes

- **WHEN** a navigation item becomes active, a button is hovered, or an error style applies
- **THEN** the icon SHALL inherit the same color as the surrounding control

#### Scenario: Layout dimensions preserved

- **WHEN** an emoji or glyph is replaced by an Ant Design icon
- **THEN** the navigation rail, tab strip, toolbar rows, and media control hit areas SHALL keep their existing dimensions

### Requirement: Icon-only controls remain accessible

Decorative icons SHALL be hidden from assistive technology, and every icon-only button SHALL expose an accessible name.

#### Scenario: Decorative icons

- **WHEN** an icon accompanies a visible label or a button that already has an accessible name
- **THEN** the icon SHALL be hidden with `aria-hidden`

#### Scenario: Icon-only buttons

- **WHEN** a button contains only an icon
- **THEN** the button SHALL expose an `aria-label` or equivalent accessible name
- **AND** its existing `title` tooltip SHALL be preserved

### Requirement: Non-icon emoji content is preserved

Emoji used as user-visible content or data SHALL NOT be converted to icons as part of this change.

#### Scenario: Tag and suggestion emoji

- **WHEN** tag labels, the pinned marker, or media-search suggestion prefixes render
- **THEN** their existing emoji SHALL be preserved
- **AND** placeholder hints and the zoom reset percentage SHALL remain text

### Requirement: Borderless toolbar icon buttons share a hover highlight

The Home toolbar SHALL render back, forward, reload/stop, the tools trigger (更多), and the capture toggle as borderless icon buttons with no resting border and no resting fill. Hovering an enabled one SHALL apply a rounded highlight background that is visibly stronger than the app's default subtle hover tint, and its icon SHALL switch to the primary foreground color. Disabled controls SHALL stay flat.

#### Scenario: Rest state

- **WHEN** the Home toolbar renders
- **THEN** back, forward, reload/stop, 更多, and the capture toggle SHALL show no border and no resting fill
- **AND** their icons SHALL use the muted foreground color
- **AND** the capture dot SHALL remain red
- **AND** hit areas and the trailing control order SHALL be unchanged

#### Scenario: Hover feedback

- **WHEN** the pointer hovers an enabled back, forward, reload/stop, 更多, or capture control
- **THEN** the control SHALL show a rounded highlight background
- **AND** its icon SHALL switch to the primary foreground color
- **AND** the capture dot SHALL keep its red color and capture-state indication

#### Scenario: Disabled navigation controls

- **WHEN** back or forward is disabled
- **THEN** the control SHALL show no border, no fill, and no hover highlight
- **AND** its icon SHALL use the disabled foreground color

