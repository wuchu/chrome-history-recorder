# desktop-chat-sidecar Specification

## Purpose
TBD - created by archiving change add-chat-sidecar-shell. Update Purpose after archive.
## Requirements
### Requirement: Native chat sidecar window

On macOS the desktop application SHALL present the Copilot chat in a dedicated frameless, opaque, rounded chat window that is 400 CSS pixels wide, matches the main window's height and top edge, and follows the main window when it moves. The window SHALL be non-resizable and non-movable by the user, SHALL be created on demand, and SHALL be destroyed or hidden when the main window closes.

#### Scenario: Create the sidecar

- **WHEN** the chat is opened and no sidecar window exists
- **THEN** the application SHALL create a frameless, opaque, 400px-wide chat window whose height equals the main window's height and whose vertical position matches the main window's top edge
- **AND** the window SHALL load the trusted chat renderer document
- **AND** the window SHALL NOT appear as a browser tab or page view

#### Scenario: Follow the main window

- **WHEN** the user moves the main window
- **THEN** the chat window SHALL follow without a visible lag
- **WHEN** the main window's height changes or the display metrics change
- **THEN** the chat window's height and right-edge anchor SHALL be synchronized without animation

#### Scenario: Closed state

- **WHEN** the chat is closed
- **THEN** the chat window SHALL NOT be visible
- **AND** no chat pixels or window shadow SHALL be visible beside or over the main window

#### Scenario: Main window teardown

- **WHEN** the main window closes
- **THEN** the chat window SHALL be closed
- **AND** the application SHALL NOT leave an orphan window behind

### Requirement: Sidecar z-order below the main window

The chat window SHALL be ordered directly below the main window in the native window stack so that the 28px overlap region and the tucked-away closed position are covered by the main window. When the native window-order addon is available the application SHALL attach the chat as a child window ordered below; when it is unavailable the application SHALL fall back to a sibling-window strategy that raises the main window above the chat whenever the chat is shown, moved, or focused.

#### Scenario: Native attachment

- **WHEN** the chat window is opened on macOS with the native addon loaded
- **THEN** the chat window SHALL be attached as a child of the main window ordered below it
- **AND** clicking the protruding part of the chat SHALL focus the chat while the main window remains above the overlapping strip

#### Scenario: Fallback ordering

- **WHEN** the native addon cannot be loaded
- **THEN** the chat SHALL remain usable with the JavaScript fallback
- **AND** the main window SHALL be raised above the chat on chat show, move, and focus
- **AND** the fallback SHALL NOT block interaction with either window

#### Scenario: Closed position is fully hidden

- **WHEN** the chat is closed at its resting position
- **THEN** the entire chat window SHALL be covered by the main window

### Requirement: Animated open and close

The chat window SHALL open by sliding out from behind the main window and close by sliding back. The open position SHALL be `mainRight - 28` and the closed position SHALL be `mainRight - 400`. The slide SHALL use a native frame animation of approximately 380ms with ease-in-out timing. Position and height tracking caused by moving or resizing SHALL NOT animate. After the close animation completes the window SHALL be hidden. The chat content SHALL inset 28px on its left edge so interactive content is not hidden under the main window.

#### Scenario: Open

- **WHEN** a closed chat is opened
- **THEN** the window SHALL be shown at the closed position and animate to `mainRight - 28`
- **AND** the animation SHALL complete in approximately 380ms

#### Scenario: Close

- **WHEN** an open chat is closed
- **THEN** the window SHALL animate to `mainRight - 400`
- **AND** it SHALL be hidden after the animation completes

#### Scenario: Repeated toggling

- **WHEN** the user toggles the chat while an open or close animation is running
- **THEN** the application SHALL start the opposite animation from the current frame without jumping
- **AND** the final state SHALL match the last toggle action

#### Scenario: Resize while open

- **WHEN** the main window is resized while the chat is open
- **THEN** the chat window's bounds SHALL be updated without an animation

#### Scenario: Content inset

- **WHEN** the chat is open
- **THEN** the visible content SHALL start 28px from the window's left edge
- **AND** no text, control, or scrollbar SHALL be hidden under the main window overlap

### Requirement: Docked chat presentation

When the main window is in native fullscreen, or when less than 380px of usable space exists to the right of the main window on its display, the application SHALL present the chat docked inside the main window as a 400px-wide right column instead of a floating window. In docked mode the page and section content SHALL be reduced by 400px on the right. Leaving fullscreen or regaining space SHALL restore the floating sidecar.

#### Scenario: Enter fullscreen

- **WHEN** the main window enters native fullscreen
- **THEN** the floating chat window SHALL be hidden
- **AND** a 400px-wide chat view SHALL be docked to the right edge below the title band
- **AND** the active content view SHALL be reduced by 400px on the right

#### Scenario: Leave fullscreen

- **WHEN** the main window leaves native fullscreen
- **THEN** the docked chat view SHALL be released
- **AND** the floating sidecar SHALL be restored in its previous open/closed state
- **AND** the content view SHALL return to full width when the chat is closed

#### Scenario: Insufficient space

- **WHEN** the main window's right edge leaves less than 380px of usable space on its display
- **THEN** the chat SHALL switch to the docked presentation instead of extending beyond the screen
- **AND** it SHALL return to floating when sufficient space is available again

#### Scenario: Toggle while docked

- **WHEN** the user activates the Chat toggle while the chat is docked
- **THEN** the dock SHALL collapse to zero width or expand to 400px
- **AND** the content view SHALL expand or contract by the same width
- **AND** no floating window SHALL be shown

### Requirement: Renderer continuity across presentations

The chat renderer SHALL preserve its view state — composer draft, scroll anchor, expanded tool groups, and history drawer state — when switching between the floating sidecar and the docked presentation, without a visible reload. If the platform cannot reparent the chat view between the window and the main window, the application SHALL keep two live chat renderers synchronized from the same authoritative chat state.

#### Scenario: Fullscreen transition

- **WHEN** the chat switches between floating and docked while a draft exists
- **THEN** the draft, scroll anchor, expanded groups, and drawer state SHALL be preserved
- **AND** the user SHALL NOT observe a page reload or empty flash

#### Scenario: Two-renderer fallback

- **WHEN** the platform does not support moving the chat view
- **THEN** the inactive chat renderer SHALL remain live and receive the same state broadcasts
- **AND** activating it SHALL NOT duplicate send, control, or delta subscriptions

### Requirement: Chat toggle and closed indicator

A persistent Chat toggle SHALL remain at the trailing edge of the title band. The toggle SHALL NOT render a closed-state dot or badge in any state. Activating the toggle while closed SHALL open the chat; activating it while open SHALL close it. The open/closed state SHALL persist across restarts.

#### Scenario: No closed indicator

- **WHEN** the Chat toggle renders while the chat is open or closed
- **THEN** the toggle SHALL NOT render a dot or badge

#### Scenario: Toggle in floating and docked modes

- **WHEN** the user activates the toggle in windowed mode
- **THEN** the sidecar window SHALL open or close
- **WHEN** the user activates the toggle in docked mode
- **THEN** the docked column SHALL expand or collapse

#### Scenario: Restore state

- **WHEN** the application restarts
- **THEN** the chat SHALL restore its previous open/closed state
- **AND** the toggle SHALL NOT render a closed-state dot

### Requirement: Chat window trust and broadcasts

The chat window or docked view SHALL be a trusted sender for chat IPC only, SHALL receive the same Copilot state broadcasts as other trusted desktop views, SHALL deny popups and navigation away from the trusted chat document, and SHALL release its IPC subscriptions when closed.

#### Scenario: Send from the chat

- **WHEN** the chat renderer invokes a chat IPC handler
- **THEN** the main process SHALL accept it as trusted
- **AND** it SHALL reject the same invocation from an untrusted page view

#### Scenario: State broadcast

- **WHEN** the main process broadcasts Copilot state or deltas
- **THEN** the chat window or docked view SHALL receive them
- **AND** the chrome renderer, section views, and capture overlay SHALL continue to receive their existing broadcasts

#### Scenario: Navigation and popups

- **WHEN** the chat renderer attempts to open a popup or navigate to a remote URL
- **THEN** the application SHALL deny the request

### Requirement: Native window-order addon

The desktop build SHALL produce and ship an N-API addon exposing child-with-order-below attachment, detachment, and frame animation with a caller-specified duration. The addon SHALL be unpacked from the application archive and loaded at runtime from the unpacked path. If loading fails the application SHALL log the failure and use the JavaScript fallback. Non-macOS platforms SHALL use the docked presentation.

#### Scenario: Addon available

- **WHEN** the packaged macOS application starts
- **THEN** the window-order addon SHALL load from the unpacked application resources
- **AND** the native backend SHALL be reported as active

#### Scenario: Addon unavailable

- **WHEN** the addon is missing, fails to load, or the platform is not macOS
- **THEN** the application SHALL log the reason
- **AND** the chat SHALL remain functional through the fallback or the docked presentation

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

