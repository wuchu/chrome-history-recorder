## MODIFIED Requirements

### Requirement: UI package owns all desktop UI documents

The repository SHALL provide a workspace package `ui` that is the sole source of desktop UI HTML, front-end code, components, and styles. No hand-written desktop UI document SHALL remain under `packages/desktop`.

#### Scenario: UI document inventory
- **WHEN** developers inspect `packages/ui/pages/`
- **THEN** it SHALL contain the trusted shell, library, tags, tasks, settings, and capture entry documents
- **AND** it SHALL contain the start and error static documents
- **AND** `packages/desktop` SHALL NOT contain hand-written `.html`, renderer `.js`, or renderer `.css` UI sources after migration completes

#### Scenario: Electron loads UI outputs
- **WHEN** the desktop main process loads the trusted shell, a section, the capture panel, or a static page
- **THEN** it SHALL load the HTML emitted by the `ui` package build
- **AND** the loaded document SHALL reference UI assets with relative paths
- **AND** it SHALL NOT load a document from the extension build output for any section
- **AND** it SHALL NOT register or navigate to an `options://` URL
