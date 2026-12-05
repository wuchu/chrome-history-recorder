## ADDED Requirements

### Requirement: Glass navigation rail surface

When native glass is active, the persistent left navigation rail SHALL render over the glass backdrop with a translucent surface tint. Its destination order, interaction, active state, collapse behavior, and content-region layout SHALL be unchanged.

#### Scenario: Render the rail on glass

- **WHEN** the app runs on a glass-capable macOS configuration with glass enabled
- **THEN** the navigation rail background SHALL be translucent and the glass material SHALL be visible behind it
- **AND** the five destinations, icons, labels, hover treatment, and active treatment SHALL render as before
- **AND** the rail SHALL remain interactive while browser or section content is shown

#### Scenario: Collapse and expand over glass

- **WHEN** the user collapses or expands the rail
- **THEN** the glass region behind the rail SHALL follow the rail width
- **AND** icons-only and icon-plus-label rendering SHALL be unchanged
- **AND** content SHALL still be laid out to the right of the rail without overlap

#### Scenario: Opaque rail fallback

- **WHEN** glass is unavailable
- **THEN** the navigation rail SHALL use its existing opaque surface
- **AND** all navigation behavior SHALL be unchanged
