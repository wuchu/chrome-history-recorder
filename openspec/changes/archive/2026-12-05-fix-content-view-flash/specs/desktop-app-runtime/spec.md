## ADDED Requirements

### Requirement: Flash-free window reveal

The main window SHALL be created hidden and SHALL become visible only after the trusted chrome view has painted its first frame, with a bounded timeout fallback so a load failure cannot leave the application invisible.

#### Scenario: Launch with a healthy chrome view

- **WHEN** the application finishes starting its backend and creates the main window
- **THEN** the window SHALL be created with `show: false`
- **AND** the remembered maximize and fullscreen state SHALL still be applied before reveal
- **AND** the window SHALL be shown only after the chrome view's first frame has been committed
- **AND** the user SHALL NOT see a transparent window without the title band, navigation rail, and Home toolbar

#### Scenario: Chrome view fails or stalls

- **WHEN** the chrome view does not report its first frame within the bounded timeout
- **THEN** the window SHALL still be revealed when the timeout elapses
- **AND** the content rectangle SHALL remain covered by the theme-colored backdrop rather than the desktop

#### Scenario: Re-show an existing window

- **WHEN** the user selects the tray's show item or activates the application while the window already exists
- **THEN** the window SHALL be focused and shown without recreating it or repeating the first-paint gate

#### Scenario: Restored fullscreen

- **WHEN** the remembered window state requests native fullscreen
- **THEN** the window SHALL enter fullscreen before the reveal
- **AND** the reveal SHALL NOT briefly show the windowed bounds first
