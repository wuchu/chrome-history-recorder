# desktop-tool-catalog Specification

## Purpose
TBD - created by archiving change add-tool-catalog. Update Purpose after archive.
## Requirements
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

### Requirement: Per-tool enable state

The application SHALL persist the names of disabled preset tools in the profile-scoped application preferences. Absent or invalid state SHALL load as "all tools enabled". Updating the set SHALL replace it atomically and SHALL persist it before responding.

#### Scenario: Disable a tool

- **WHEN** the user turns off a tool on the tool settings surface
- **THEN** the tool name SHALL be added to the persisted disabled set
- **AND** the updated catalog SHALL be broadcast to every UI surface

#### Scenario: Re-enable a tool

- **WHEN** the user turns a disabled tool back on
- **THEN** its name SHALL be removed from the persisted disabled set
- **AND** subsequent runs SHALL offer the tool again

#### Scenario: Restart restores state

- **WHEN** the application restarts with a persisted disabled set
- **THEN** the tool settings surface SHALL render those tools as disabled
- **AND** the run filters SHALL still exclude them

### Requirement: Disabled tools are not offered or executed

A disabled tool SHALL be removed from the manifest list given to the model for every run type, including copilot, capture, and automation runs. If a tool call for a disabled name still arrives, the tool guard SHALL reject it with a structured error before approval or execution.

#### Scenario: Copilot run omits a disabled tool

- **WHEN** a copilot run starts while the browser tool `navigate` is disabled
- **THEN** the run's tool list SHALL NOT contain `navigate`
- **AND** the rest of the enabled tools SHALL remain available

#### Scenario: Direct call is rejected

- **WHEN** a run invokes a tool that is currently disabled
- **THEN** the guard SHALL reject the call
- **AND** no handler SHALL execute and no approval SHALL be raised

#### Scenario: Toggle applies without restart

- **WHEN** the user disables a tool and starts a new run
- **THEN** the new run SHALL observe the new disabled set
- **AND** an in-flight run SHALL receive a guard rejection if it calls the newly disabled tool

### Requirement: Tool catalog IPC surface

The main process SHALL expose list and update operations for the catalog to trusted section views. The list result SHALL include each tool's name, label, description, category, read/write classification, and enabled state. The update operation SHALL accept the complete disabled-name list. Both SHALL reject untrusted callers.

#### Scenario: List the catalog

- **WHEN** a trusted section view requests the catalog
- **THEN** it SHALL receive every tool grouped by category with its current enabled state

#### Scenario: Update the disabled set

- **WHEN** a trusted view submits a valid disabled-name list
- **THEN** the main process SHALL persist it, broadcast the new state, and return the updated catalog

#### Scenario: Reject untrusted callers

- **WHEN** an untrusted renderer requests or updates the catalog
- **THEN** the IPC call SHALL fail with an `untrusted` error
- **AND** no preference SHALL change

