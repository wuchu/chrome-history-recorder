## ADDED Requirements

### Requirement: Transparent chrome surface without repaint flashes

The trusted chrome surface SHALL render transparent outside the regions it paints itself (title band, Home toolbar, navigation rail, and modal layers) at all times, not only while the tools menu is open. Opening or closing the tools menu SHALL change view stacking only and SHALL NOT produce a full-window flash of the chrome surface background.

#### Scenario: Open the tools menu over an opaque page

- **WHEN** the user opens the tools menu while the active page shows opaque web content
- **THEN** the window SHALL NOT flash a full-window surface color
- **AND** the page SHALL remain visible around the menu
- **AND** the menu SHALL still render above the active content

#### Scenario: Rest state transparency

- **WHEN** no chrome popover is open
- **THEN** the chrome surface SHALL remain transparent outside its painted regions
- **AND** the title band, Home toolbar, and navigation rail SHALL paint their own theme backgrounds
- **AND** the transparent area SHALL be covered by trusted content, section, Capture, or docked Chat views so no uncomposited surface is exposed

#### Scenario: Modal backdrop stays opaque

- **WHEN** a permission or confirmation dialog is shown above the active page
- **THEN** the dialog layer SHALL paint an opaque panel-colored backdrop beneath its scrim
- **AND** the page SHALL NOT be visible through the backdrop
