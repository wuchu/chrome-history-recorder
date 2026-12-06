## ADDED Requirements

### Requirement: Transparent chat header

The chat header SHALL render fully transparent — no background fill and no bottom separator — in every presentation (floating sidecar window and docked chat column) and in every glass state (glass active, glass unavailable, and reduced transparency). The header's title, new-conversation and history controls, padding, hit areas, test identifiers, and scroll behavior SHALL remain unchanged.

#### Scenario: Floating sidecar header

- **WHEN** the Copilot chat is floating as a sidecar window
- **THEN** the header SHALL show no background fill and no bottom separator
- **AND** the chat canvas or glass material SHALL be visible through the header area
- **AND** the header SHALL remain visible while messages scroll

#### Scenario: Docked header

- **WHEN** the Copilot chat is docked in the main window
- **THEN** the header SHALL use the same transparent treatment
- **AND** it SHALL not paint a band distinct from the chat canvas

#### Scenario: Header on glass

- **WHEN** native glass is active
- **THEN** the glass material SHALL show through the header without a chat header tint
- **AND** the title and header controls SHALL keep the active theme's ink and muted colors

#### Scenario: Opaque and reduced-transparency fallback

- **WHEN** glass is unavailable or reduced transparency is requested
- **THEN** the header SHALL remain transparent over the opaque chat canvas
- **AND** no opaque header fill or separator SHALL be re-added

#### Scenario: Header controls unchanged

- **WHEN** the header renders in any presentation
- **THEN** the title, new-conversation control, and history control SHALL keep their existing position, hit areas, and test identifiers
- **AND** the header SHALL keep its existing padding and layout height tolerance
