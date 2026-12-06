# desktop-tool-catalog Specification

## Purpose
TBD - created by archiving change add-tool-catalog. Update Purpose after archive.
## Requirements
### Requirement: Preset tool catalog

The desktop application SHALL maintain one registry of every preset agent tool with its category, manifest, and enable state. Categories SHALL be 浏览器与 CDP, 媒体库, AI 工作区, 媒体捕获, and 运行辅助, in that order. Every registered manifest SHALL appear exactly once across the categories.

#### Scenario: Catalog covers the preset surface

- **WHEN** the catalog is built
- **THEN** it SHALL include the browser/CDP tools, tab tools, media candidate tools, media-library search and metadata tools, workspace read and write tools, and the step-reporting tool
- **AND** no tool name SHALL appear in more than one category

#### Scenario: Unknown names are rejected

- **WHEN** a preference contains a tool name that is not in the registry
- **THEN** the name SHALL be dropped when preferences load or update
- **AND** the remaining valid names SHALL be preserved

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

