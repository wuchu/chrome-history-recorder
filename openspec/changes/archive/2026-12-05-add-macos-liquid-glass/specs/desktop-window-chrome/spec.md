## MODIFIED Requirements

### Requirement: Chrome-style page tabs

The Home page tab strip SHALL follow Chrome's tab anatomy: tabs SHALL be bottom-anchored in the title band with rounded top corners and square bottom corners, and the active tab SHALL visually attach to the toolbar row. The Home title band SHALL render on a tab-strip frame surface that is distinct from the toolbar surface; the active tab SHALL share the toolbar surface with no border, outline, or shadow; inactive tabs SHALL be transparent with hairline separators between them; and the close affordance SHALL appear on the active, hovered, or focused tab. When native glass is active, the tab-strip frame, toolbar, and active-tab surfaces SHALL be rendered as distinct translucent tints over the shared glass material instead of opaque fills; when glass is unavailable they SHALL remain opaque.

#### Scenario: Active tab attaches to the toolbar
- **WHEN** Home is the active destination
- **THEN** the title band SHALL render on the tab-strip frame surface
- **AND** the active tab SHALL be bottom-anchored with rounded top corners and square bottom corners
- **AND** the active tab SHALL use the toolbar surface with no border, outline, or shadow
- **AND** the Home title band SHALL NOT render a separator line between the tab strip and the toolbar row
- **AND** when glass is active the toolbar surface tint SHALL remain distinguishable from the tab-strip frame tint

#### Scenario: Inactive and hovered tabs
- **WHEN** a page tab is not active
- **THEN** it SHALL render transparent with no outline
- **AND** a hairline divider SHALL separate adjacent inactive tabs
- **AND** the divider SHALL NOT render next to the active or hovered tab
- **WHEN** the pointer hovers an inactive tab
- **THEN** the tab SHALL show a translucent fill with the same top-rounded shape and a brighter title
- **AND** the translucent fill SHALL remain visible over the glass material

#### Scenario: Close affordance
- **WHEN** a closable tab is active, hovered, or contains keyboard focus
- **THEN** its close control SHALL be visible
- **WHEN** a closable tab is inactive, unhovered, and unfocused
- **THEN** its close control SHALL be visually hidden without changing the tab's layout
- **AND** middle-clicking the tab SHALL still close it

#### Scenario: Other destinations keep the band treatment
- **WHEN** a non-Home destination is active
- **THEN** the title band SHALL keep the existing panel surface, or its glass tint equivalent when glass is active
- **AND** it SHALL keep the bottom separator
- **AND** the tab-strip frame surface and tab anatomy rules SHALL NOT apply

#### Scenario: Opaque fallback preserves the tab anatomy
- **WHEN** glass is unavailable on the current platform, macOS version, or accessibility setting
- **THEN** the title band, toolbar, and active tab SHALL use their opaque surfaces
- **AND** the tab anatomy, separators, and close affordance SHALL behave exactly as before
