## ADDED Requirements

### Requirement: Window geometry persistence

The desktop application SHALL remember the main window's normal bounds, maximized state, and fullscreen state when the window closes and restore them on the next launch. The saved geometry SHALL live in a `window-state.json` file under the profile-scoped `userData` directory and SHALL be written atomically.

#### Scenario: Restore position and size after quit
- **WHEN** the user moves and resizes the main window and quits the application from normal state
- **THEN** the next launch SHALL create the main window at the saved position and size
- **AND** the window SHALL NOT be restored maximized or fullscreen

#### Scenario: Restore fullscreen state
- **WHEN** the user quits while the main window is in native fullscreen
- **THEN** the next launch SHALL open the window in fullscreen on the saved display
- **AND** leaving fullscreen SHALL reveal the saved normal bounds

#### Scenario: Restore maximized state
- **WHEN** the user quits while the main window is maximized
- **THEN** the next launch SHALL open the window maximized
- **AND** unmaximizing SHALL reveal the saved normal bounds

#### Scenario: Off-screen geometry fallback
- **WHEN** the saved rectangle no longer overlaps any connected display's work area (for example the display was removed or its resolution changed)
- **THEN** the application SHALL ignore the saved position and open the default 1280×860 window centered in the primary display's work area

#### Scenario: Unreadable or invalid state file
- **WHEN** `window-state.json` is missing, unparsable, or contains invalid geometry
- **THEN** the application SHALL fall back to the default window geometry
- **AND** it SHALL start without surfacing an error to the user
