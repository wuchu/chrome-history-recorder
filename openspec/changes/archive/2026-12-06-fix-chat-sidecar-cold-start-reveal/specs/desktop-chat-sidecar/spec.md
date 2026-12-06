## ADDED Requirements

### Requirement: Startup reveal ordering

The desktop application SHALL make the main window visible before the floating chat sidecar becomes visible. While the main window is hidden — including during its first-paint wait — the sidecar window SHALL NOT be visible, and the application SHALL NOT leave a lone chat window on screen.

Once the main window is visible, an initially open floating chat SHALL open from the covered closed position using the standard slide-out animation (~380ms, ease-in-out) so its first visible motion starts behind the main window. The docked chat presentation SHALL remain a child of the main window and SHALL appear together with it without a separate reveal step.

#### Scenario: Cold start with the chat open

- **WHEN** the application cold-starts with the persisted chat-open state and the floating presentation applies
- **THEN** the main window SHALL become visible first
- **AND** the chat window SHALL NOT have been visible before that
- **AND** after the main window is visible the chat SHALL move from `mainRight - 400` to `mainRight - 28`
- **AND** it SHALL end at `mainRight - 28` even if the platform skips the window animation

#### Scenario: Cold start with the chat closed

- **WHEN** the application cold-starts with the persisted chat-closed state
- **THEN** only the main window SHALL appear
- **AND** no chat window SHALL be visible

#### Scenario: Slow main-window first paint

- **WHEN** the chrome view takes the full first-paint timeout to commit its first frame
- **THEN** the chat window SHALL remain hidden for the entire wait
- **AND** no lone chat window SHALL be visible before the main window

#### Scenario: Docked reveal

- **WHEN** the initial presentation resolves to docked
- **THEN** the docked chat column SHALL be laid out while the main window is still hidden
- **AND** the main window and the docked column SHALL appear together without a separate chat reveal
- **AND** no floating chat window SHALL be shown

#### Scenario: Main window recreated

- **WHEN** the main window is recreated after being closed (for example via Dock activation)
- **THEN** the same reveal ordering SHALL apply

### Requirement: Sidecar reveal readiness and guaranteed final frame

The floating sidecar SHALL only be revealed after its chat document has finished loading, and SHALL wait a short bounded settle after being shown at the covered closed position so the slide does not begin on an unpainted canvas. The platform window animation is best-effort: the application SHALL pin the final open frame at the end of the animation window so the chat never remains parked in the covered closed position when the animator is skipped (inactive app, reduced motion, or a fully occluded window).

#### Scenario: Document still loading

- **WHEN** the chat document is still loading while the main window becomes visible
- **THEN** the chat window SHALL stay hidden
- **AND** it SHALL be shown only after the document load resolves

#### Scenario: Animator skipped

- **WHEN** the platform does not animate the frame change (inactive app, reduced motion, or occluded window)
- **THEN** the chat SHALL still end at the open position within the animation window
- **AND** it SHALL NOT remain hidden behind the main window

#### Scenario: Settle before slide

- **WHEN** the sidecar is first shown at the covered closed position
- **THEN** a bounded settle SHALL elapse before the open motion starts
- **AND** the settle SHALL not be user-visible because the main window fully covers the sidecar
