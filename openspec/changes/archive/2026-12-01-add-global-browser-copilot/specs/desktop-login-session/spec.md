## RENAMED Requirements

- FROM: `### Requirement: Shared login between manual and agent views`
- TO: `### Requirement: Shared login in the active browser tab`

## MODIFIED Requirements

### Requirement: Shared login in the active browser tab

The active page tab SHALL use the shared web identity by default, so a sign-in performed by the user or the copilot is available to subsequent AI and manual actions in that tab and other shared page tabs.

#### Scenario: Sign in manually, capture with the copilot

- **WHEN** the user signs in to a site in a page tab
- **THEN** the copilot operating that tab or another shared tab for the same site SHALL use the same signed-in session

#### Scenario: Sign in during a copilot run

- **WHEN** the user completes a sign-in in the active page tab during a run
- **THEN** subsequent manual and copilot actions for that site SHALL use the same signed-in session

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
