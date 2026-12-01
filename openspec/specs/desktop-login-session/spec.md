# desktop-login-session Specification

## Purpose
TBD - created by archiving change add-capture-browser. Update Purpose after archive.
## Requirements
### Requirement: Persistent shared web identity

The desktop application SHALL provide a persistent web session partition that survives application restarts and holds cookies, local storage, and IndexedDB for sites.

#### Scenario: Restart the application
- **WHEN** the user signs in to a site and restarts the application
- **THEN** the site SHALL recognize the retained signed-in session

#### Scenario: Separate application UI partition
- **WHEN** the trusted application UI is loaded
- **THEN** it SHALL use a partition separate from the shared web identity

### Requirement: No Chrome profile or cookie import

The application MUST NOT decrypt, copy, or import cookies or profile data from an installed Chrome browser.

#### Scenario: First launch
- **WHEN** the application starts for the first time
- **THEN** it SHALL start with an empty web identity
- **AND** it SHALL NOT read Chrome's user data directory or Keychain-stored cookie keys

### Requirement: Isolated partitions for non-default runs

The application SHALL allow a copilot run or AI-owned tab to use a non-default partition that does not share login state with the default web identity.

#### Scenario: Start an isolated run

- **WHEN** a run is configured to use an isolated partition
- **THEN** its AI-owned tab SHALL use that partition
- **AND** cookies from the default web identity SHALL NOT be available to it

#### Scenario: Clean up an isolated run

- **WHEN** an isolated run or its AI-owned tab is discarded
- **THEN** its stored site data SHALL be cleared

### Requirement: Browser identity consistency

The application SHALL present a consistent Chromium identity — user agent, Accept-Language, client hints, and `navigator.userAgentData` — in every page tab and SHALL NOT expose the Electron runtime in any of them.

#### Scenario: Site reads the user agent

- **WHEN** a site reads the user agent from a page tab
- **THEN** the value SHALL NOT contain the Electron runtime token
- **AND** it SHALL match the configured Chrome identity

#### Scenario: Site reads client hints

- **WHEN** a site reads the `Sec-CH-UA` request headers or `navigator.userAgentData`
- **THEN** the values SHALL be consistent with the configured Chrome identity
- **AND** they SHALL NOT expose the Electron runtime

#### Scenario: Site reads the language

- **WHEN** a site reads `navigator.language`, `navigator.languages`, or the `Accept-Language` header
- **THEN** the values SHALL match the configured browser locale

### Requirement: Authentication takeover

When the copilot encounters a sign-in wall or a verification challenge, the application SHALL pause the run and allow the user to complete authentication in the same visible page tab.

#### Scenario: Sign-in wall detected

- **WHEN** a copilot run detects a sign-in requirement
- **THEN** the run SHALL pause
- **AND** the active page tab SHALL remain available for user interaction
- **AND** the copilot chat SHALL show a takeover prompt

#### Scenario: User completes authentication

- **WHEN** the user completes authentication and resumes the run
- **THEN** the copilot SHALL continue in the same page tab with the updated session

### Requirement: Session data control

The application SHALL let the user clear site data for the shared web identity and SHALL NOT write credentials or cookie values to logs.

#### Scenario: Clear site data
- **WHEN** the user requests clearing site data
- **THEN** the application SHALL clear cookies, local storage, and IndexedDB for the shared web identity
- **AND** it SHALL require an explicit confirmation

#### Scenario: Diagnostics logging
- **WHEN** the application writes capture or agent diagnostics
- **THEN** logs SHALL NOT contain password values or raw cookie values

### Requirement: Shared login in the active browser tab

The active page tab SHALL use the shared web identity by default, so a sign-in performed by the user or the copilot is available to subsequent AI and manual actions in that tab and other shared page tabs.

#### Scenario: Sign in manually, capture with the copilot

- **WHEN** the user signs in to a site in a page tab
- **THEN** the copilot operating that tab or another shared tab for the same site SHALL use the same signed-in session

#### Scenario: Sign in during a copilot run

- **WHEN** the user completes a sign-in in the active page tab during a run
- **THEN** subsequent manual and copilot actions for that site SHALL use the same signed-in session

