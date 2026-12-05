## ADDED Requirements

### Requirement: Tools menu renders above content

While the Home toolbar tools menu is open, the trusted chrome surface SHALL be layered above the active page, the Capture panel, and a docked Chat column, and the chrome background outside its own controls SHALL be transparent so the covered content remains visible around the menu.

#### Scenario: Open over an opaque web page

- **WHEN** the user opens the tools menu while the active page shows opaque web content
- **THEN** the full menu SHALL render above the page without clipping or occlusion
- **AND** the page SHALL remain visible around the menu
- **AND** every menu item SHALL be clickable

#### Scenario: Open with the Capture panel or docked Chat visible

- **WHEN** the Capture panel is open or the Chat is docked, and the user opens the tools menu
- **THEN** the menu SHALL render above those surfaces
- **AND** those surfaces SHALL remain visible around the menu

#### Scenario: Dismiss the tools menu

- **WHEN** the user chooses an item, presses Escape, or clicks outside the menu
- **THEN** the menu SHALL close
- **AND** the content views SHALL be restored above the chrome surface
- **AND** subsequent pointer input SHALL reach the page

### Requirement: Home toolbar trailing controls

The Home toolbar SHALL place the Capture activity indicator immediately before the tools trigger, and the tools trigger SHALL be the trailing-most toolbar control, aligned to the toolbar row's trailing edge.

#### Scenario: Trailing order

- **WHEN** the Home toolbar renders at any window width
- **THEN** the Capture activity indicator SHALL appear immediately to the left of the 更多 trigger
- **AND** the 更多 trigger SHALL be the last control in the row with no control after it
- **AND** the address field SHALL absorb the remaining width

#### Scenario: Docked Chat trailing edge

- **WHEN** the Chat is docked and the Home toolbar renders
- **THEN** the 更多 trigger SHALL sit at the toolbar row's trailing edge, which ends at the docked Chat column

### Requirement: Capture activity indicator

The Home Capture toggle SHALL render as a red status dot instead of an icon. The dot SHALL blink while the active page tab is the tab being captured and SHALL remain static otherwise. Clicking the dot SHALL continue to toggle the Capture panel exactly as the previous Capture toggle did.

#### Scenario: The active tab is being captured

- **WHEN** a capture session is active for the active page tab
- **THEN** the dot SHALL show a repeating blink animation
- **AND** the control title SHALL indicate that capture is active

#### Scenario: Capture is idle or stopped

- **WHEN** no capture session is active, or the session has stopped
- **THEN** the dot SHALL render as a static red dot

#### Scenario: Capture belongs to another tab

- **WHEN** a capture session is active but the active page tab is not the captured tab
- **THEN** the dot SHALL render as a static red dot

#### Scenario: Toggle the Capture panel from the dot

- **WHEN** the user clicks the dot
- **THEN** the Capture panel SHALL collapse or expand exactly as the previous Capture toggle did
- **AND** the dot's capture-state indication SHALL NOT change because of the click

#### Scenario: Chrome surface reload while capturing

- **WHEN** the chrome surface reloads while a capture session is active for the active tab
- **THEN** the dot SHALL show the blinking state again once the surface is ready

#### Scenario: Reduced motion

- **WHEN** the user prefers reduced motion
- **THEN** the dot SHALL NOT blink
- **AND** it SHALL still distinguish the active-capture state from the idle state
