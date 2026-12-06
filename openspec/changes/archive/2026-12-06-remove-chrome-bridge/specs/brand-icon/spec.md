## MODIFIED Requirements

### Requirement: Single vector source of truth

The product mark SHALL be defined by one master SVG at `packages/desktop/build/icon.svg`. All raster icons, including the macOS application icon, SHALL be generated from that file by the icon generation script. Hand-edited raster variants SHALL NOT be introduced.

#### Scenario: Regeneration produces every target

- **WHEN** `pnpm icons:generate` runs
- **THEN** it SHALL write `packages/desktop/build/icon.png` at 1024×1024
- **AND** the output SHALL match its declared pixel size
- **AND** the script SHALL exit non-zero if the target cannot be generated

#### Scenario: Source edits propagate

- **WHEN** the master SVG changes and generation runs
- **THEN** every raster target SHALL reflect the change without manual image edits

## REMOVED Requirements

### Requirement: Extension icon set is declared and resolvable

**Reason**: The Chrome extension package is removed, so no extension icon set exists.

**Migration**: None; desktop icons continue to be generated from the master SVG.

### Requirement: Cross-surface consistency

**Reason**: Only the desktop application icon remains, so cross-surface icon parity no longer applies.

**Migration**: None.
