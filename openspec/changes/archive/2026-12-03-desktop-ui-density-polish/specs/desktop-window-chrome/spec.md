## ADDED Requirements

### Requirement: New-tab control adjacent to the tab strip

The title band's new-tab control SHALL sit immediately after the last page tab instead of at the band's trailing edge, and SHALL use a borderless, Chrome-style circular hover treatment.

#### Scenario: Position next to the last tab

- **WHEN** Home is the active destination and the page tabs fit within the title band
- **THEN** the new-tab control SHALL render immediately to the right of the last tab with a small gap
- **AND** the remaining width of the title band SHALL remain a window drag region
- **AND** the global Chat toggle SHALL remain at the trailing edge of the title band

#### Scenario: Borderless circular control

- **WHEN** the new-tab control is at rest
- **THEN** it SHALL render with no border and a transparent background
- **WHEN** the pointer hovers the control
- **THEN** it SHALL show a circular hover background and a brighter icon color
- **AND** it SHALL NOT add a border in any state

#### Scenario: Overflowing tabs

- **WHEN** the page tabs exceed the available width of the tab strip
- **THEN** the tab list SHALL scroll horizontally
- **AND** the new-tab control SHALL remain visible outside the scrolling list at the tab strip's trailing edge

#### Scenario: New tab still opens

- **WHEN** the user activates the new-tab control
- **THEN** the application SHALL create a new page tab as before

### Requirement: Section status controls in the title band

While the 媒体库 destination is active, the trusted chrome SHALL render the media library's status controls at the trailing side of the title band, immediately before the global Chat toggle. The controls SHALL be driven by state published by the media library section view and SHALL NOT require navigating away from the library.

#### Scenario: Show library status controls

- **WHEN** the active destination is 媒体库 and the library has published its state
- **THEN** the title band SHALL show the 媒体库 / 回收站 switch, the current item total, the trash size when in the trash view, and the VFS connection state
- **AND** these controls SHALL appear to the left of the global Chat toggle
- **AND** the destination title SHALL remain visible at the leading side of the band

#### Scenario: Switch the library view from the title band

- **WHEN** the user activates 回收站 in the title band switch
- **THEN** the media library section view SHALL show the trash view
- **AND** the page SHALL NOT navigate to another destination
- **AND** the title band SHALL reflect the new view state

#### Scenario: Hide for other destinations

- **WHEN** a destination other than 媒体库 is active
- **THEN** the media library status controls SHALL NOT be rendered in the title band
- **AND** the Chat toggle SHALL remain at the trailing edge

#### Scenario: Avoid stale state

- **WHEN** the media library has not yet published its toolbar state, or its view is being recreated
- **THEN** the title band SHALL hide the library status controls until fresh state arrives

#### Scenario: Controls remain clickable

- **WHEN** the user clicks a control in the library status area
- **THEN** the control SHALL receive the click instead of starting a window drag
- **AND** the rest of the title band SHALL remain a drag region
