# Data Home

## Purpose

Define the user-level data home, the profile-first subtree layout, profile determination, path derivation from the active profile, and test profile isolation.

## Requirements

### Requirement: Data home root

The system SHALL keep all durable application data under one user-level data home directory. The default data home SHALL be `~/.capture-browser`. The `BMR_HOME` environment variable SHALL override the data home and SHALL be expanded to an absolute path before use.

The data home and every profile subtree SHALL be created with owner-only permissions (`0700` directories, `0600` configuration files). A `layout.json` file at the data home root SHALL record the layout version.

#### Scenario: Default data home

- **WHEN** the system starts without `BMR_HOME`
- **THEN** it SHALL use `~/.capture-browser` as the data home
- **AND** it SHALL create the directory with owner-only permissions when missing

#### Scenario: Overridden data home

- **WHEN** the system starts with `BMR_HOME=/Volumes/dev/bmr-home`
- **THEN** every derived path SHALL be resolved under `/Volumes/dev/bmr-home`
- **AND** it SHALL NOT read or write any data under the default data home

#### Scenario: Unknown layout version

- **WHEN** `layout.json` declares a layout version newer than the running build supports
- **THEN** the system SHALL refuse to start
- **AND** it SHALL print the data home path, the found version, and the supported version

### Requirement: Profile-first subtree layout

The data home SHALL contain one subtree per data profile. Each profile subtree SHALL be self-contained:

```
<data-home>/
├── layout.json
├── production/
│   ├── profile.json
│   ├── launcher.json
│   ├── user-data/
│   └── workspace/
└── development/
    ├── profile.json
    ├── launcher.json
    ├── user-data/
    ├── workspace/
    ├── archive/
    └── extension-profile/
```

`profile.json` SHALL record the profile kind and creation metadata. `launcher.json` SHALL hold the workspace pointer for that profile. `user-data/` SHALL be the Electron `userData` directory. `workspace/` SHALL be the default workspace.

The development subtree additionally owns `archive/` (the only allowed development archive target) and `extension-profile/` (the dedicated Chromium profile for the development extension).

#### Scenario: Production subtree contents

- **WHEN** the production profile is initialized
- **THEN** `<data-home>/production/` SHALL contain `profile.json`, `launcher.json`, `user-data/`, and `workspace/`
- **AND** it SHALL NOT create `archive/` or `extension-profile/`

#### Scenario: Development subtree contents

- **WHEN** the development profile is initialized
- **THEN** `<data-home>/development/` SHALL contain `profile.json`, `launcher.json`, `user-data/`, `workspace/`, `archive/`, and `extension-profile/`

#### Scenario: Profile data is not shared

- **WHEN** any profile runs, starts, stops, resets, or migrates
- **THEN** it SHALL NOT create, modify, or delete files in another profile's subtree

### Requirement: Profile determination

The system SHALL resolve one data profile exactly once at startup. The supported values SHALL be `production`, `development`, and `test`.

The profile SHALL be determined as follows:

- An explicit `BMR_PROFILE` value SHALL win when valid.
- The packaged desktop application SHALL default to `production`.
- An unpackaged desktop application and any source-run backend SHALL default to `development`.
- The backend utility process SHALL always receive an explicit profile from the desktop host and SHALL NOT guess one.
- The test profile SHALL only be selectable when `BMR_PROFILE=test` (or by the test runner).

A non-packaged binary SHALL refuse to run the `production` profile unless `BMR_ALLOW_REAL_DATA=1` is also set.

#### Scenario: Packaged application

- **WHEN** the packaged desktop application starts
- **THEN** its profile SHALL be `production`
- **AND** it SHALL use the production subtree

#### Scenario: Development desktop

- **WHEN** the desktop application runs unpackaged without `BMR_PROFILE`
- **THEN** its profile SHALL be `development`
- **AND** it SHALL use the development subtree

#### Scenario: Explicit development backend

- **WHEN** the desktop host spawns the backend utility process
- **THEN** it SHALL pass `BMR_PROFILE` explicitly in the child environment
- **AND** the backend SHALL use that value without re-deriving it

#### Scenario: Production from a source run

- **WHEN** a non-packaged binary is started with `BMR_PROFILE=production` but without `BMR_ALLOW_REAL_DATA=1`
- **THEN** it SHALL refuse to start
- **AND** it SHALL explain that opening real data from a development build requires the explicit double opt-in

#### Scenario: Invalid profile value

- **WHEN** `BMR_PROFILE` is not one of the supported values
- **THEN** the system SHALL fail fast with the received value and the supported values

### Requirement: Path derivation from profile

Every data path SHALL be derived from the resolved profile. The system SHALL NOT resolve these locations independently or fall back to legacy platform-specific locations.

| Data | Derived path |
| --- | --- |
| Launcher configuration | `<data-home>/<profile>/launcher.json` |
| Default workspace | `<data-home>/<profile>/workspace` |
| Electron `userData` | `<data-home>/<profile>/user-data` |
| Development archive target | `<data-home>/development/archive` |
| Development extension browser profile | `<data-home>/development/extension-profile` |

The production profile SHALL be allowed to point its workspace at an external or mounted location through `launcher.json`; all other production data SHALL stay in its subtree. The development profile SHALL NOT point its workspace outside `<data-home>/development`.

#### Scenario: Desktop user data location

- **WHEN** the desktop application starts in any profile
- **THEN** it SHALL set Electron `userData` to `<data-home>/<profile>/user-data` before the app becomes ready
- **AND** omnibox history, agent databases, chat data, preferences, sessions, captures, and capture temp files SHALL be written below that directory

#### Scenario: Default workspace location

- **WHEN** neither `--workspace`, `VFS_WORKSPACE`, nor a launcher configuration supplies a workspace
- **THEN** the workspace SHALL be `<data-home>/<profile>/workspace`

#### Scenario: Production external workspace

- **WHEN** the production launcher configuration points at a mounted external directory
- **THEN** the production workspace SHALL open at that path
- **AND** production `user-data/` and `launcher.json` SHALL remain in the production subtree

#### Scenario: No legacy path fallback

- **WHEN** the system resolves any derived path
- **THEN** it SHALL NOT fall back to `~/.vfs-workspace`, `~/Library/Application Support/browser-media-recorder`, `~/Library/Application Support/desktop`, or any other legacy location

### Requirement: Test profile isolation

The `test` profile SHALL operate only on temporary workspaces created under the operating system temporary directory. The test profile SHALL NOT read or write the data home.

#### Scenario: Test workspace location

- **WHEN** tests or acceptance scripts run with `BMR_PROFILE=test`
- **THEN** every workspace path SHALL be a temporary directory created for that test
- **AND** the test SHALL clean up its temporary directory

#### Scenario: Refusal outside temporary storage

- **WHEN** the test profile is asked to open a workspace outside the operating system temporary directory
- **THEN** the open SHALL fail with a profile-mismatch error
