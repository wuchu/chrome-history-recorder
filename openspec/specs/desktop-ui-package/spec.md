# desktop-ui-package Specification

## Purpose

Defines the `ui` workspace package as the sole home of desktop UI documents, React/TypeScript front-end code, components, and styles, and the build and packaging contract that delivers those documents to the Electron desktop host.
## Requirements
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

#### Scenario: Single source of truth

- **WHEN** developers inspect palette values in the UI package
- **THEN** they SHALL be defined only in `src/theme/tokens.ts`
- **AND** no entry, component, or stylesheet SHALL hard-code a palette color that duplicates a token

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

### Requirement: Behavior parity during migration

Each migrated desktop page SHALL preserve its existing user-visible behavior and IPC interactions until a later change explicitly alters them.

#### Scenario: Migrated page
- **WHEN** a page is migrated to the `ui` package
- **THEN** its navigation, IPC calls, event subscriptions, and visible controls SHALL remain equivalent
- **AND** the relevant Electron check script SHALL pass against the migrated page

#### Scenario: Incremental rollback
- **WHEN** a migrated page fails verification
- **THEN** the desktop main process SHALL be able to point back to the previous page implementation
- **AND** no other page SHALL require a rollback

### Requirement: Development hot reload

The `ui` package SHALL support a development mode in which a local Vite dev server serves the UI pages and the Electron host loads them over HTTP, enabling React Fast Refresh and hot module replacement without rebuilding static assets.

#### Scenario: Development launch
- **WHEN** a developer starts the UI dev server and launches the desktop host in development mode
- **THEN** the Electron host SHALL load UI pages from the configured local dev server origin
- **AND** editing a React component SHALL update the running page without a full application restart
- **AND** main-process and preload changes MAY still require a rebuild and restart

#### Scenario: Desktop host without hot reload
- **WHEN** the desktop host runs without the development switch
- **THEN** it SHALL load UI pages from the bundled `file://` output as before
- **AND** it SHALL NOT require an external dev server to start

#### Scenario: Production isolation
- **WHEN** the application is packaged or the development switch is absent
- **THEN** the dev server URL SHALL be ignored
- **AND** the packaged UI artifacts SHALL reference only relative local assets

#### Scenario: Development CSP
- **WHEN** a trusted UI page is loaded from the dev server
- **THEN** its CSP SHALL allow the HMR WebSocket connection to the dev server origin
- **AND** scripts SHALL remain restricted to local sources with no remote code loading
- **AND** non-trusted static pages SHALL remain on the stricter production CSP

#### Scenario: Dev server unavailable
- **WHEN** the development switch is set but the dev server is not reachable
- **THEN** the desktop host SHALL surface a visible error instead of a blank window
- **AND** it SHALL NOT silently fall back to stale bundled assets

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

### Requirement: Glass surface theme tokens

The shared desktop theme SHALL define glass surface tokens for both the light and dark themes in `src/theme/tokens.ts`, expose matching semantic CSS variables, and make the resolved glass availability available to every trusted renderer. Pages SHALL NOT hard-code glass colors or decide on their own whether native glass is enabled.

#### Scenario: Tokens exist in both themes
- **WHEN** developers inspect the desktop theme palette
- **THEN** glass chrome tint, chat tint, edge, and highlight values SHALL be defined for both light and dark themes
- **AND** the same values SHALL be exposed as semantic CSS variables used by the chrome and chat styles
- **AND** the theme consistency test SHALL assert every glass variable in both theme blocks

#### Scenario: Shared availability state
- **WHEN** a trusted chrome, section, capture, omnibox, or chat page loads
- **THEN** it SHALL obtain glass availability and backend from the desktop host
- **AND** it SHALL apply the shared glass-active class and tokens
- **AND** no page SHALL infer glass availability from the platform on its own

#### Scenario: Opaque equivalents
- **WHEN** glass is unavailable
- **THEN** pages SHALL render the existing opaque surface variables
- **AND** glass-specific variables SHALL NOT alter layout or text contrast

#### Scenario: Theme switching
- **WHEN** the resolved theme changes while glass is active
- **THEN** every trusted page SHALL apply the matching theme's glass variables
- **AND** Ant Design components SHALL continue to use the same resolved theme algorithm

