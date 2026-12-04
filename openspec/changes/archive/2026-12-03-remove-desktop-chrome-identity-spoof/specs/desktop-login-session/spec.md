## MODIFIED Requirements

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

## ADDED Requirements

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
