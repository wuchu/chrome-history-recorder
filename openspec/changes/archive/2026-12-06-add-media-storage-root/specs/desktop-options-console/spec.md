## MODIFIED Requirements

### Requirement: Desktop-owned console source

The desktop console SHALL be implemented entirely in the `ui` workspace package. The desktop host SHALL load only HTML and assets emitted by the `ui` build for console sections, and SHALL NOT load the Chrome extension's built Options bundle. The `ui` package SHALL NOT import code from the `extension` package, and the `extension` package SHALL NOT import code from the `ui` package.

#### Scenario: Console sources live in the UI package

- **WHEN** developers inspect `packages/ui/src/`
- **THEN** it SHALL contain the media library, tag governance, media storage settings, automation task, and settings sources used by desktop sections
- **AND** no desktop section SHALL require `packages/extension/src/entrypoints/options` to build or render

#### Scenario: Desktop loads only UI build output

- **WHEN** the desktop main process creates a 媒体库, 标签, 自动任务, or 设置 section view
- **THEN** it SHALL load an HTML document emitted by the `ui` package
- **AND** it SHALL NOT register or navigate to an `options://` URL
- **AND** it SHALL NOT read the extension `.wxt` build directory for UI

#### Scenario: Package isolation

- **WHEN** lint or a module graph check analyzes workspace imports
- **THEN** `packages/ui` SHALL have no dependency on the `extension` package
- **AND** `packages/extension` SHALL have no dependency on the `ui` package
- **AND** neither package SHALL import the other's source files

### Requirement: Console section composition

The desktop console SHALL be divided into four section surfaces that match the global rail destinations: 媒体库, 标签, 自动任务, and 设置. Each section SHALL fill the content region and SHALL NOT render its own application navigation.

#### Scenario: Media library section

- **WHEN** the user opens 媒体库
- **THEN** the section SHALL render the virtualized masonry media library with its active and trash views
- **AND** it SHALL support search, tag filtering, selection, and media detail

#### Scenario: Tags section

- **WHEN** the user opens 标签
- **THEN** the section SHALL render the system tags and the AI tag vocabulary
- **AND** it SHALL allow refreshing, pinning, renaming, merging, and deleting vocabulary tags

#### Scenario: Automations section

- **WHEN** the user opens 自动任务
- **THEN** the section SHALL render the standard automation task list, including seeded 自动打标签 and 自动重命名 tasks
- **AND** it SHALL provide the create, run, open-conversation, edit, enable, and delete controls for every task

#### Scenario: Settings section

- **WHEN** the user opens 设置
- **THEN** the section SHALL render the AI settings, appearance, workspace, media storage directory, advanced diagnostics, video capture, media index maintenance, and desktop controls
- **AND** the global rail SHALL remain the sole application navigation

#### Scenario: No tasks destination

- **WHEN** the console renders
- **THEN** it SHALL NOT provide a 任务 section or any archive configuration surface
- **AND** archive configuration SHALL NOT appear as a task card elsewhere

#### Scenario: No duplicate console navigation

- **WHEN** any console section renders
- **THEN** it SHALL NOT render the legacy Options console left navigation or section tabs

### Requirement: Typed desktop bridge data access

Console code SHALL read and write data through the typed `window.desktop` bridge. It SHALL NOT use `chrome.runtime`, `chrome.storage`, `chrome.downloads`, or Electron APIs directly.

#### Scenario: Load configuration and collections
- **WHEN** a console section initializes
- **THEN** it SHALL call `window.desktop.backendRequest` for configuration, tags, media, workspace, and Ollama data
- **AND** it SHALL unwrap the backend response into typed values or throw a user-visible error

#### Scenario: Persist a setting
- **WHEN** the user changes a supported setting
- **THEN** the section SHALL persist it through `window.desktop.backendRequest`
- **AND** on failure it SHALL show an error and keep the previous value visible
- **AND** it SHALL NOT present the failed value as saved

#### Scenario: Storage-backed preferences
- **WHEN** the console stores a local preference such as theme mode or recent searches
- **THEN** it SHALL use browser `localStorage`
- **AND** it SHALL tolerate unavailable or full storage without breaking the page

#### Scenario: Downloads
- **WHEN** the console downloads or exports media
- **THEN** it SHALL use the desktop download bridge or backend file URLs
- **AND** it SHALL NOT call `chrome.downloads`

### Requirement: Live backend updates

Console sections SHALL keep their displayed state current by subscribing to desktop backend events and by refreshing when a section becomes active again.

#### Scenario: Automation updates

- **WHEN** the main process broadcasts an automation list update
- **THEN** the 自动任务 section SHALL update its task rows and last-run status without a document reload

#### Scenario: Tag updates
- **WHEN** the backend emits `tags:updated`
- **THEN** the 标签 and 媒体库 sections SHALL refresh the tag vocabulary they display

#### Scenario: Media changes
- **WHEN** the backend emits `file:captured`, `file:trashed`, `file:restored`, `file:purged`, or a trash event
- **THEN** the 媒体库 section SHALL schedule a debounced reload of the active view

#### Scenario: Reactivated section
- **WHEN** a console section becomes active after being hidden
- **THEN** it SHALL refresh the data it owns
- **AND** it SHALL NOT rely on React state shared with another section

#### Scenario: Backend unavailable
- **WHEN** the backend is not connected
- **THEN** a console section SHALL show an explicit unavailable or disconnected state with a retry action
- **AND** it SHALL NOT present previously loaded rows as current

### Requirement: Console theme modes

The desktop console SHALL support `system`, `light`, and `dark` theme modes, persisted locally and shared across all desktop surfaces.

#### Scenario: Persist the selected mode
- **WHEN** the user selects a theme mode in 设置
- **THEN** the mode SHALL be stored under one desktop theme key in `localStorage`
- **AND** 媒体库, 标签, 自动任务, and 设置 SHALL apply the same mode
- **AND** 设置 SHALL offer 跟随系统, 亮色, and 暗色

#### Scenario: Migrate the legacy mode
- **WHEN** the stored mode is the legacy `auto` value
- **THEN** the console SHALL resolve and display it as `system`
- **AND** a subsequent change SHALL persist the new mode value

#### Scenario: Follow the system in system mode
- **WHEN** the saved mode is `system`
- **THEN** each console section SHALL follow `prefers-color-scheme`
- **AND** it SHALL update immediately when the system theme changes

#### Scenario: Apply theme to Ant Design and page styles
- **WHEN** a console section renders in light or dark mode
- **THEN** it SHALL receive the matching Ant Design algorithm and palette from the shared desktop theme provider
- **AND** it SHALL set a matching `data-theme` value and `color-scheme` on the document
- **AND** its CSS SHALL resolve from the shared semantic variables rather than a console-private palette

#### Scenario: All desktop surfaces share the mode
- **WHEN** the console is in light or dark mode
- **THEN** the Home shell, capture panel, omnibox overlay, and chat SHALL apply the same resolved mode
- **AND** the console SHALL NOT assume a fixed dark chrome
