# desktop-localization Specification

## Purpose

Defines the shared `zh-CN` and `en` locale catalogs, locale resolution, the renderer localization provider, localized formatting and document metadata, and the coverage guard that keeps the desktop interface translatable in both languages.
## Requirements
### Requirement: Locale catalogs

The system SHALL provide complete message catalogs for every user-visible interface string in `zh-CN` and `en`, held in a shared locale package that both the renderer process and the Electron main process read.

#### Scenario: Single source for both processes

- **WHEN** the renderer resolves a navigation label and the main process resolves a tray menu label
- **THEN** both SHALL read from the same locale package
- **AND** neither SHALL define an interface string as a literal in its own source file

#### Scenario: Default language is Chinese

- **WHEN** the application starts with no language preference available
- **THEN** the interface SHALL render from the `zh-CN` catalog

#### Scenario: English catalog is complete

- **WHEN** the locale package is type-checked
- **THEN** every key present in `zh-CN` SHALL be present in `en`
- **AND** no key SHALL exist in `en` that is absent from `zh-CN`

### Requirement: Key typing and interpolation

Message keys SHALL be derived from the source-of-truth catalog so that referencing an undefined key is a compile-time error, and messages SHALL support named placeholder interpolation.

#### Scenario: Unknown key is rejected at build time

- **WHEN** a component requests a message key that the source catalog does not declare
- **THEN** the TypeScript build SHALL fail

#### Scenario: Named placeholders are substituted

- **WHEN** a message contains a `{name}` placeholder and the caller supplies that parameter
- **THEN** the rendered string SHALL replace the placeholder with the parameter value
- **AND** an unsupplied placeholder SHALL render unchanged rather than as an empty string

#### Scenario: Counted nouns use locale rules

- **WHEN** a message varies by count and the active locale is `en`
- **THEN** the singular or plural form SHALL be selected through `Intl.PluralRules`
- **AND** the `zh-CN` catalog SHALL render a single form

### Requirement: Locale resolution

The active locale SHALL be resolved from the persisted application configuration, and host-locale detection SHALL apply only to a profile that has never persisted configuration.

#### Scenario: Persisted preference wins

- **WHEN** the workspace configuration contains a `language` value
- **THEN** the interface SHALL use that value
- **AND** it SHALL NOT be overridden by the host operating system language

#### Scenario: Existing installs are unchanged

- **WHEN** an installation created before localization support starts for the first time after the upgrade
- **THEN** its stored `language` SHALL resolve to `zh-CN`
- **AND** the interface SHALL render as it did before the upgrade

#### Scenario: Fresh profile follows the host

- **WHEN** a profile has no persisted configuration and the host language begins with `zh`
- **THEN** the resolved locale SHALL be `zh-CN`

#### Scenario: Fresh profile with a non-Chinese host

- **WHEN** a profile has no persisted configuration and the host language does not begin with `zh`
- **THEN** the resolved locale SHALL be `en`

#### Scenario: Unrecognized locale falls back

- **WHEN** the stored or detected locale has no catalog
- **THEN** the system SHALL fall back to `zh-CN`

### Requirement: Language selection in settings

The settings appearance section SHALL offer an interface language control that persists through the app configuration and applies without an application restart.

#### Scenario: Changing the language

- **WHEN** the user selects `English` in the appearance section
- **THEN** the selection SHALL be written through the app configuration RPC
- **AND** the renderer SHALL re-render in English immediately
- **AND** the main process SHALL rebuild its menus in English

#### Scenario: Selection is only offered at full coverage

- **WHEN** hard-coded interface literals remain outside the locale catalogs
- **THEN** the language control SHALL NOT be presented to the user
- **AND** the interface SHALL continue to render `zh-CN`

#### Scenario: Selection persists

- **WHEN** the user restarts the application after changing the language
- **THEN** the interface SHALL open in the selected language

### Requirement: Renderer localization provider

Every UI document SHALL initialize a localization provider that supplies the message dictionary, the Ant Design component locale, the dayjs locale, and the document language attribute from one selection.

#### Scenario: React documents are wrapped

- **WHEN** any of the shell, chat, library, tags, automations, settings, capture, or omnibox documents loads
- **THEN** its React tree SHALL be wrapped in the localization provider

#### Scenario: Frameworkless documents are localized

- **WHEN** the desktop host opens the start or error document
- **THEN** it SHALL pass the active locale to that document
- **AND** the document SHALL render its heading, guidance text, and language attribute from a dictionary for that locale
- **AND** the product name SHALL remain `Trove` in both locales

#### Scenario: Ant Design follows an English selection

- **WHEN** the active locale is `en`
- **THEN** the `ConfigProvider` SHALL supply the English Ant Design locale
- **AND** built-in component text such as dialog default buttons and empty-state descriptions SHALL be English

#### Scenario: Ant Design follows a Chinese selection

- **WHEN** the active locale is `zh-CN`
- **THEN** the `ConfigProvider` SHALL supply the Simplified Chinese Ant Design locale
- **AND** the same built-in component text SHALL be Chinese

#### Scenario: Nested providers inherit

- **WHEN** a component renders a nested `ConfigProvider` for its own configuration
- **THEN** it SHALL preserve the inherited locale rather than reset it

### Requirement: Localized formatting and document metadata

Dates, numbers, and sizes SHALL be formatted with the active locale, and each document SHALL declare that locale in its language attribute and title.

#### Scenario: Timestamps follow the locale

- **WHEN** the media detail view renders a capture time
- **THEN** the formatted value SHALL be produced with the active locale rather than the runtime default

#### Scenario: Document language attribute

- **WHEN** a document finishes initializing
- **THEN** `document.documentElement.lang` SHALL match the active locale
- **AND** the committed HTML default SHALL remain `zh-CN`

#### Scenario: Localized titles

- **WHEN** the window title or a page heading is composed for a section
- **THEN** the section name SHALL come from the active catalog
- **AND** the product name `Trove` SHALL remain untranslated

### Requirement: Coverage guard

The repository SHALL fail a check when locale coverage regresses, by comparing catalogs for parity and by rejecting new hard-coded interface literals.

#### Scenario: Catalog parity check

- **WHEN** the localization check runs
- **THEN** it SHALL report any key missing from either catalog
- **AND** it SHALL report any `en` value that contains Chinese characters

#### Scenario: New literal is rejected

- **WHEN** a source file outside the catalogs introduces a hard-coded Chinese interface literal
- **THEN** the check SHALL fail with the file and line

#### Scenario: Existing debt is tracked

- **WHEN** the check runs against the committed per-file baseline
- **THEN** a decrease in remaining literals SHALL update the baseline
- **AND** an increase SHALL fail the build

#### Scenario: Unused keys are reported

- **WHEN** a catalog key is referenced by no source file
- **THEN** the check SHALL report it for removal
