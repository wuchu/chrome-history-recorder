## MODIFIED Requirements

### Requirement: React and TypeScript UI stack

The `ui` package SHALL implement desktop UI with React 18, TypeScript, and Ant Design, compiled by Vite, and SHALL render every trusted desktop surface with one shared light/dark Ant Design theme supplied by the desktop theme system and one shared interface locale supplied by the desktop localization system.

#### Scenario: Source conventions

- **WHEN** developers inspect `packages/ui/src/`
- **THEN** UI modules SHALL be `.ts`/`.tsx` files with React components
- **AND** the package SHALL compile with TypeScript strict mode
- **AND** it SHALL NOT contain frameworkless DOM page controllers written in plain JavaScript

#### Scenario: Ant Design theming

- **WHEN** a trusted page renders Ant Design components
- **THEN** the shell, section, capture, omnibox, and chat pages SHALL obtain their Ant Design theme from the shared desktop theme configuration
- **AND** no page SHALL declare its own inline `ConfigProvider` palette overrides
- **AND** the chat page SHALL use the same palette as the chrome instead of an independent theme
- **AND** the page SHALL load Ant Design and React from the local application bundle rather than a CDN

#### Scenario: Theme switching

- **WHEN** the resolved theme mode is light or dark
- **THEN** every trusted page SHALL apply the matching Ant Design algorithm and palette
- **AND** the page SHALL apply the matching semantic CSS variables so page-level styles agree with Ant Design components

#### Scenario: Shared locale provider

- **WHEN** a trusted page renders
- **THEN** it SHALL obtain interface text and the Ant Design component locale from the localization provider that wraps the page entry
- **AND** no page SHALL define its own message dictionary or its own translation helper
- **AND** interface strings SHALL NOT be written as literals inside components

#### Scenario: Committed document metadata

- **WHEN** developers inspect `packages/ui/pages/`
- **THEN** each document SHALL declare `lang="zh-CN"` as its committed default
- **AND** its `<title>` SHALL be the product name or a value that the running page replaces from the active catalog

### Requirement: Multi-page build and packaging

The `ui` package SHALL produce all desktop UI documents and assets in one Vite multi-page build whose output is consumed by electron-builder without custom external path mapping, and the shared locale package SHALL be available to that build.

#### Scenario: Build invocation

- **WHEN** a developer runs the desktop build
- **THEN** the `ui` package SHALL build before the Electron main process build
- **AND** a failed UI build SHALL fail the desktop build
- **AND** the output SHALL be written under `packages/desktop/renderer/ui/`

#### Scenario: Locale package ordering

- **WHEN** the workspace build runs
- **THEN** the shared locale package SHALL build before `ui`, `app`, and the Electron main process
- **AND** the UI bundle SHALL contain the catalogs it needs rather than fetch them at runtime

#### Scenario: Packaged application

- **WHEN** the packaged application starts
- **THEN** every desktop UI page SHALL load from the application bundle
- **AND** electron-builder SHALL include the UI HTML and assets through its existing renderer rule

#### Scenario: Relative assets

- **WHEN** a built UI document is opened from `file://`
- **THEN** its script and stylesheet references SHALL be relative
- **AND** the trusted pages' CSP SHALL allow the inline styles required by Ant Design while keeping scripts restricted to local sources

### Requirement: Typed desktop bridge

The UI package SHALL consume the desktop preload API through TypeScript types and SHALL NOT depend on Electron APIs directly.

#### Scenario: Bridge consumption

- **WHEN** UI code calls the desktop bridge
- **THEN** the call SHALL be typed against the shared IPC contract
- **AND** the UI package SHALL NOT import `electron`
- **AND** it SHALL NOT re-declare IPC payload types that already exist in the contract

#### Scenario: Initial locale snapshot

- **WHEN** a UI document requests its startup state
- **THEN** the bridge SHALL supply the locale the main process already resolved
- **AND** the renderer SHALL NOT wait for a separate configuration round trip to choose its language

#### Scenario: Preload conformance

- **WHEN** the desktop preload objects are checked against the UI bridge interface
- **THEN** the preload implementation SHALL satisfy that interface in a type-level test
- **AND** a mismatch SHALL fail the test suite
