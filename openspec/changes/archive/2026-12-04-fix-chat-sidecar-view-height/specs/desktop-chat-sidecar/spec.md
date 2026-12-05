## ADDED Requirements

### Requirement: Floating chat content fills the sidecar window

In the floating presentation the embedded chat view SHALL fill the sidecar window's content area at the window's current size, so the renderer viewport height equals the window content height and the composer stays anchored to the bottom edge. The view size SHALL be updated whenever the sidecar window's frame changes, without reloading the renderer.

#### Scenario: Open at a tall main window

- **WHEN** the chat opens in the floating presentation while the main window is taller than 600px
- **THEN** the chat view SHALL fill the sidecar window's content area at the main window's height
- **AND** the composer card SHALL sit flush against the window's bottom edge with no blank canvas band beneath it

#### Scenario: Main window height changes

- **WHEN** the main window is resized while the chat is floating
- **THEN** the chat view's height SHALL follow the window content height without animation or reload
- **AND** the composer SHALL remain anchored to the bottom edge

#### Scenario: Return from docked

- **WHEN** the chat leaves the docked presentation and is restored as the floating sidecar
- **THEN** the chat view SHALL fill the floating window's content area before the next visible frame
- **AND** the renderer SHALL NOT reload or lose its draft and scroll state

#### Scenario: Docked presentation unchanged

- **WHEN** the chat is presented docked inside the main window
- **THEN** the chat view SHALL continue to use the layout `chatRect`
- **AND** the floating window sizing SHALL NOT affect the docked view bounds
