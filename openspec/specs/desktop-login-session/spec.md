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

The application SHALL present the native Electron/Chromium identity in every page tab and SHALL NOT impersonate a different browser or version. The user agent, client hints, `navigator.userAgentData`, and language values SHALL be produced by the bundled Chromium runtime without application JavaScript overrides, and SHALL truthfully identify the Electron runtime and its bundled Chromium version.

#### Scenario: Site reads the user agent

- **WHEN** a site reads the user agent from a page tab
- **THEN** the value SHALL contain the `Electron/` runtime token
- **AND** it SHALL report the bundled Chromium version
- **AND** it SHALL NOT claim a Chrome version that differs from the bundled engine

#### Scenario: Site reads client hints

- **WHEN** a site reads the `Sec-CH-UA` request headers or `navigator.userAgentData`
- **THEN** the values SHALL be the bundled Chromium runtime's native values
- **AND** the application SHALL NOT rewrite them
- **AND** they SHALL NOT claim a `Google Chrome` brand the runtime does not provide

#### Scenario: Site reads high-entropy values

- **WHEN** a site calls `navigator.userAgentData.getHighEntropyValues()` for the full version or platform version
- **THEN** the full version SHALL match the bundled Chromium version
- **AND** the platform version SHALL reflect the host operating system

#### Scenario: Site inspects navigator getters

- **WHEN** a site inspects `navigator.userAgentData`, `navigator.language`, `navigator.languages`, or `navigator.vendor`
- **THEN** each getter SHALL be a native getter
- **AND** the application SHALL NOT define them with JavaScript functions

#### Scenario: Site reads the language

- **WHEN** a site reads `navigator.language`, `navigator.languages`, or the `Accept-Language` header
- **THEN** the values SHALL reflect the host locale without an application-forced override

#### Scenario: Consistent across page and AI tabs

- **WHEN** a page tab or an AI tab uses the shared or an isolated partition
- **THEN** it SHALL expose the same native identity
- **AND** no partition SHALL apply an identity override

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

### Requirement: Verification challenges are not bypassed

The application MUST NOT attempt to defeat, automate, or spoof its way through bot-verification challenges. When a page presents a verification challenge that the Electron runtime cannot complete, the application SHALL surface the existing verification takeover path and SHALL NOT alter the browser identity to obtain access.

#### Scenario: Managed challenge the runtime cannot pass

- **WHEN** a page presents a bot-verification challenge that cannot be completed in the Electron runtime
- **THEN** the active run SHALL pause for user takeover
- **AND** the application SHALL NOT rewrite the user agent, client hints, or navigator properties to pass the challenge

#### Scenario: User cannot complete verification in the app

- **WHEN** the user cannot complete the verification in the page tab
- **THEN** the application SHALL leave the page available
- **AND** it SHALL NOT claim that the challenge was passed

