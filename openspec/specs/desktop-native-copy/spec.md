# desktop-native-copy Specification

## Purpose

Defines how the Electron main process resolves its user-visible native strings — menus, dialogs, status text, and diagnostic reasons — from the shared locale catalogs and keeps them in step with the active interface language.
## Requirements
### Requirement: Native copy comes from the shared catalogs

The Electron main process SHALL resolve every user-visible native string from the shared locale catalogs rather than from a literal in its own source file.

#### Scenario: Menu and dialog copy is catalog-backed

- **WHEN** the main process builds an application menu, tray menu, context menu, or message box
- **THEN** each label and message SHALL be produced by the shared translate function for the active locale
- **AND** no Chinese or English interface literal SHALL remain in the desktop main source

#### Scenario: Catalogs are read synchronously

- **WHEN** the main process resolves a label during startup
- **THEN** the catalog SHALL already be available without an IPC round trip to the renderer or the app process

### Requirement: Locale is resolved before native surfaces exist

The main process SHALL determine the active locale before it creates the application menu, before it registers tray status labels, and before the Chromium language switch is applied.

#### Scenario: Chromium language matches the interface

- **WHEN** the application starts with the `en` locale
- **THEN** the Chromium language switch SHALL be set to `en-US` before the app is ready
- **AND** the renderer SHALL receive the same locale value in its initial bridge snapshot

#### Scenario: No language flash on first paint

- **WHEN** a UI document first renders
- **THEN** the locale it uses SHALL already be known to the main process
- **AND** it SHALL NOT change after an asynchronous configuration fetch completes

### Requirement: Native menu localization

The application menu, the tray menu, and the tab context menu SHALL present their items in the active locale.

#### Scenario: Application menu in English

- **WHEN** the active locale is `en`
- **THEN** the File, Edit, View, and Window item labels SHALL be English
- **AND** accelerators and roles SHALL be unchanged

#### Scenario: Application menu in Chinese

- **WHEN** the active locale is `zh-CN`
- **THEN** those labels SHALL be Chinese

#### Scenario: Tray menu status labels

- **WHEN** the tray menu displays the Agent run state
- **THEN** the status words for queued, running, paused, waiting, interrupted, and idle SHALL come from the catalog
- **AND** the localized label SHALL not change the underlying status identifier

#### Scenario: Tab fallback title

- **WHEN** a tab has no document title
- **THEN** its fallback title SHALL be the catalog term for a new or blank tab in the active locale
- **AND** a page-supplied document title SHALL be used unchanged

### Requirement: Native dialog localization

Permission prompts, confirmation dialogs, and their button labels SHALL be rendered in the locale active when the dialog is created.

#### Scenario: Agent close-tab confirmation

- **WHEN** the Copilot requests closing a user-opened tab while the active locale is `en`
- **THEN** the dialog message and both button labels SHALL be English

#### Scenario: Permission request labels

- **WHEN** the app asks the user to allow a capability such as clipboard or notification access
- **THEN** the confirm and deny labels SHALL come from the catalog for the active locale

#### Scenario: A dialog opened before a language change

- **WHEN** the user changes the language while a modal dialog is open
- **THEN** that dialog SHALL keep the language it was created with
- **AND** any dialog created afterwards SHALL use the new language

### Requirement: Native status and health text is localized

Diagnostic text that the main process returns for display SHALL be localizable, and any consumer that shows it SHALL resolve it from a code plus the active locale.

#### Scenario: AI provider availability reasons

- **WHEN** the main process reports that no provider is configured or a local endpoint is unreachable
- **THEN** it SHALL return a stable reason identifier
- **AND** the settings surface SHALL render catalog text for that identifier in the active locale

#### Scenario: Logs keep readable text

- **WHEN** the same condition is written to the development log
- **THEN** the log line SHALL remain human-readable regardless of interface locale

### Requirement: Menus rebuild on language change

Changing the interface language SHALL take effect in native surfaces without restarting the application.

#### Scenario: Menu update after selection

- **WHEN** the user selects a different interface language and the configuration update succeeds
- **THEN** the main process SHALL detect the change through the configuration update event
- **AND** it SHALL rebuild the application menu and the tray menu in the new locale

#### Scenario: Failed selection leaves native state intact

- **WHEN** the configuration update is rejected
- **THEN** the native menus SHALL keep their previous language
- **AND** the renderer SHALL revert its displayed selection

#### Scenario: Context menus are always current

- **WHEN** a context menu is opened after a language change
- **THEN** it SHALL be constructed in the newly active locale
