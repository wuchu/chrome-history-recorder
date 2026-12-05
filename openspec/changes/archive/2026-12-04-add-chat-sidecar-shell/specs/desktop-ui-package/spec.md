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
- **AND** it SHALL NOT load a document from the extension build output for any section
- **AND** it SHALL NOT register or navigate to an `options://` URL

### Requirement: React and TypeScript UI stack

The `ui` package SHALL implement desktop UI with React 18, TypeScript, and Ant Design, compiled by Vite.

#### Scenario: Source conventions
- **WHEN** developers inspect `packages/ui/src/`
- **THEN** UI modules SHALL be `.ts`/`.tsx` files with React components
- **AND** the package SHALL compile with TypeScript strict mode
- **AND** it SHALL NOT contain frameworkless DOM page controllers written in plain JavaScript

#### Scenario: Ant Design theming
- **WHEN** a trusted page renders Ant Design components
- **THEN** the chrome, section, and capture pages SHALL provide a dark Ant Design theme consistent with the existing chrome palette
- **AND** the chat page SHALL provide its own warm paper theme, including Ant Design primitives rendered inside it
- **AND** the page SHALL load Ant Design and React from the local application bundle rather than a CDN
