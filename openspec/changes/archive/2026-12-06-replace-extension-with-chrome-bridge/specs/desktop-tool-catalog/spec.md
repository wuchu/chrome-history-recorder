## MODIFIED Requirements

### Requirement: Preset tool catalog

The desktop application SHALL maintain one registry of every preset agent tool with its category, manifest, and enable state. Categories SHALL be 浏览器与 CDP, Chrome 桥, 媒体库, AI 工作区, 媒体捕获, and 运行辅助, in that order. Every registered manifest SHALL appear exactly once across the categories.

#### Scenario: Catalog covers the preset surface

- **WHEN** the catalog is built
- **THEN** it SHALL include the browser/CDP tools, tab tools, Chrome bridge tools, media candidate tools, media-library search and metadata tools, workspace read and write tools, and the step-reporting tool
- **AND** no tool name SHALL appear in more than one category

#### Scenario: Unknown names are rejected

- **WHEN** a preference contains a tool name that is not in the registry
- **THEN** the name SHALL be dropped when preferences load or update
- **AND** the remaining valid names SHALL be preserved

## ADDED Requirements

### Requirement: Chrome bridge tools

The catalog SHALL expose exactly these Chrome bridge tools: `chrome_tabs_list` and `chrome_tab_activate` as read tools, and `chrome_capture_start`, `chrome_capture_stop`, `chrome_scan_page`, and `chrome_save_media` as write tools. Low-level bridge primitives (`cdp.send`, `page.eval`, `body.open`) SHALL NOT be registered as agent tools. Bridge tools SHALL fail with a structured disconnected error when no extension is connected.

#### Scenario: Tool list

- **WHEN** the catalog is built
- **THEN** the Chrome 桥 category SHALL contain the six bridge tools in a stable order
- **AND** their read/write classification SHALL follow the list above

#### Scenario: Primitives stay internal

- **WHEN** an agent run requests `cdp.send`, `page.eval`, or `body.open` by name
- **THEN** the tool guard SHALL reject the call as unknown
- **AND** no bridge command SHALL execute

#### Scenario: Disabled tool

- **WHEN** the user disables `chrome_capture_start`
- **THEN** agent runs SHALL NOT receive that tool
- **AND** a direct call SHALL be rejected before approval or execution

#### Scenario: No connection

- **WHEN** an agent invokes a Chrome bridge tool while no extension is connected
- **THEN** the handler SHALL return a disconnected error
- **AND** the run SHALL be able to continue or report the failure without crashing

#### Scenario: Capture tool shares session rules

- **WHEN** an agent invokes `chrome_capture_start` for a connected tab
- **THEN** the handler SHALL use the same single-session rules as the capture panel
- **AND** it SHALL end any other active session first
