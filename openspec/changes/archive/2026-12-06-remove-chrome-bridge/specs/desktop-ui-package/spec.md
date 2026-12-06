## MODIFIED Requirements

### Requirement: UI package owns all desktop UI documents

The repository SHALL provide a workspace package `ui` that is the sole source of desktop UI HTML, front-end code, components, and styles. No hand-written desktop UI document SHALL remain under `packages/desktop`.

#### Scenario: UI document inventory

- **WHEN** developers inspect `packages/ui/pages/`
- **THEN** it SHALL contain the trusted shell, library, tags, tasks, settings, capture, and chat entry documents
- **AND** it SHALL contain the start and error static documents
- **AND** `packages/desktop` SHALL NOT contain hand-written `.html`, renderer `.js`, or renderer `.css` UI sources after migration completes

#### Scenario: Electron loads UI outputs

- **WHEN** the desktop main process loads the trusted shell, a section, the capture panel, the chat surface, or a static page
- **THEN** it SHALL load the HTML emitted by the `ui` package build
- **AND** the loaded document SHALL reference UI assets with relative paths
- **AND** it SHALL NOT register or navigate to an `options://` URL

### Requirement: UI package boundary

The Electron preload implementations and main-process orchestration SHALL remain in `packages/desktop`, while the `ui` package owns the browser-side rendering layer. All section views SHALL use the main desktop preload; no browser-extension shim or extension-specific preload SHALL exist.

#### Scenario: Preload ownership

- **WHEN** developers inspect `packages/desktop/src/preload.ts`
- **THEN** it SHALL remain the implementation of the desktop bridge used by the shell, capture panel, and every section view
- **AND** `packages/desktop/src` SHALL NOT contain an extension-specific preload, message router, or `chrome.*` shim
- **AND** the `ui` package SHALL NOT contain a `chrome.*` shim

#### Scenario: Main-process ownership

- **WHEN** developers inspect `packages/desktop/src`
- **THEN** it SHALL continue to own window and view composition, backend lifecycle, capture host, agent runtime, and the `media://` protocol
- **AND** the `ui` package SHALL NOT contain main-process logic
