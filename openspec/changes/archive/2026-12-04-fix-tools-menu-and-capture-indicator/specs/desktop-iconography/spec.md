## MODIFIED Requirements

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
