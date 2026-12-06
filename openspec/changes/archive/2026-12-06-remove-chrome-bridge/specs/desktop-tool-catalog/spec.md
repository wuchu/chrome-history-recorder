## MODIFIED Requirements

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

## REMOVED Requirements

### Requirement: Chrome bridge tools

**Reason**: External Chrome capture and the bridge transport are removed, so the six `chrome_*` tools no longer exist.

**Migration**: Agents capture media through the desktop browser and capture tools. Persisted disabled entries containing removed names are dropped by the unknown-name rule.
