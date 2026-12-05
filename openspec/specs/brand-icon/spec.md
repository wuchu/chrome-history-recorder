# brand-icon Specification

## Purpose
TBD - created by archiving change add-brand-icon. Update Purpose after archive.
## Requirements
### Requirement: Single vector source of truth

The product mark SHALL be defined by one master SVG at `packages/desktop/build/icon.svg`. All raster icons, including the macOS application icon and the extension icon set, SHALL be generated from that file by the icon generation script. Hand-edited raster variants SHALL NOT be introduced.

#### Scenario: Regeneration produces every target

- **WHEN** `pnpm icons:generate` runs
- **THEN** it SHALL write `packages/desktop/build/icon.png` at 1024×1024 and `packages/extension/public/icon/{16,32,48,96,128}.png`
- **AND** each output SHALL match its declared pixel size
- **AND** the script SHALL exit non-zero if any target cannot be generated

#### Scenario: Source edits propagate

- **WHEN** the master SVG changes and generation runs
- **THEN** every raster target SHALL reflect the change without manual image edits

### Requirement: Desktop packaging uses the generated icon

The macOS application produced by electron-builder SHALL use the generated brand icon instead of the stock Electron icon.

#### Scenario: Build-time regeneration

- **WHEN** a `dist:mac*` packaging script runs
- **THEN** icon generation SHALL run as part of its build chain before electron-builder
- **AND** packaging SHALL NOT consume icons older than the current master SVG

#### Scenario: Packaged bundle

- **WHEN** packaging completes
- **THEN** the `.app` bundle SHALL contain an `.icns` derived from the generated PNG and reference it as the bundle icon
- **AND** the stock `electron.icns` SHALL no longer be the displayed application icon

### Requirement: Extension icon set is declared and resolvable

The built MV3 extension SHALL declare icons at 16, 32, 48, 96, and 128 px, including the toolbar action icon.

#### Scenario: Built manifest

- **WHEN** the extension builds
- **THEN** `manifest.json` SHALL list `icons` and `action.default_icon` entries for all five sizes pointing at `icon/<size>.png`

#### Scenario: Asset availability

- **WHEN** the built extension is inspected
- **THEN** every declared icon file SHALL exist and decode at its declared dimensions
- **AND** a fresh checkout SHALL include the committed raster icons so extension dev mode resolves them before a full build

### Requirement: Mark composition and small-size legibility

The mark SHALL combine viewfinder corner brackets (capture), a play glyph (media), and a red recording dot (recording) on a squircle tile. It SHALL contain no text and SHALL keep all content inside the icon's safe area.

#### Scenario: 16 px legibility

- **WHEN** the icon is rendered at 16×16
- **THEN** the brackets and play glyph SHALL remain distinguishable
- **AND** the recording dot SHALL remain visible

#### Scenario: Safe area

- **WHEN** the icon is shown in the Dock or Finder
- **THEN** no shape SHALL be clipped by the tile corners or fall outside the 824/1024 safe area

#### Scenario: No typography

- **THEN** the icon SHALL NOT contain letters, words, or taglines

### Requirement: Cross-surface consistency

The desktop application icon and the extension icon set SHALL show the same mark generated from the same master revision.

#### Scenario: Same revision

- **WHEN** desktop and extension artifacts are built from one commit
- **THEN** their icons SHALL match in composition, palette, and proportions with no surface-specific recoloring

