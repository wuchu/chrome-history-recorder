## MODIFIED Requirements

### Requirement: React Copilot island

The trusted desktop UI SHALL mount the Copilot chat as a React application in a dedicated chat renderer document, hosted either in a chat sidecar window or a docked `WebContentsView`. The chat SHALL NOT be mounted as a column inside the chrome renderer. Both the chat surface and the surrounding trusted shell SHALL be React components provided by the `ui` package.

#### Scenario: Mount the chat
- **WHEN** the chat host loads
- **THEN** it SHALL mount the Copilot chat React application from the chat document
- **AND** the shell, navigation rail, top bar, page tabs, section surfaces, capture panel, menus, and overlays SHALL continue to render from the chrome React application
- **AND** the chat SHALL remain available when the user switches between Home and section destinations

#### Scenario: Switch presentation
- **WHEN** the chat moves between the floating sidecar and the docked view
- **THEN** the chat React application SHALL preserve its draft, scroll anchor, expanded groups, and drawer state
- **AND** it SHALL NOT remount into an empty conversation

#### Scenario: Unmount or reload
- **WHEN** the chat host reloads or closes
- **THEN** the chat component SHALL clean up Copilot subscriptions before remounting
- **AND** it SHALL NOT leave duplicate send/control listeners

### Requirement: Local chat bundle

The Copilot chat SHALL be built locally by the `ui` package with Vite and bundled into the packaged application. It SHALL NOT load React, Ant Design, Ant Design X, or chat assets from a CDN or remote URL.

#### Scenario: Packaged launch
- **WHEN** the packaged app opens the chat renderer
- **THEN** the chat bundle and styles SHALL load from the application bundle
- **AND** chat SHALL remain usable offline

#### Scenario: Build outputs
- **WHEN** the desktop build runs
- **THEN** the `ui` build SHALL produce the chat document, chat bundle, and styles alongside the other desktop UI assets under the packaged renderer output
- **AND** electron-builder SHALL include those outputs

### Requirement: Existing Copilot state ownership

The chat renderer SHALL own Copilot UI state and subscribe/use the existing typed IPC (`copilotGetState`, `onCopilot`, `copilotSend`, `copilotControl`, chat delta events, thread APIs, and model listing). The old plain-DOM Copilot event handlers SHALL be removed rather than duplicated.

#### Scenario: State update
- **WHEN** the main process broadcasts `copilot` state
- **THEN** the chat renderer SHALL update messages, turns, tool activity, queue, run status, active thread summary, permission mode, and model selection

#### Scenario: Send and control
- **WHEN** the user sends a message, interrupts, pauses, resumes, takes over, or stops
- **THEN** the renderer SHALL call the existing Copilot IPC and reflect the returned state

#### Scenario: Thread operations
- **WHEN** the user creates, switches, renames, or pins a conversation
- **THEN** the renderer SHALL call the thread IPC and reflect the returned thread list and active thread

#### Scenario: No duplicate ownership
- **WHEN** the chat renderer is active
- **THEN** no plain-DOM Copilot listeners SHALL also mutate the chat

### Requirement: Island security and CSP

The Copilot renderer SHALL run in the trusted, context-isolated chat renderer without Node.js or arbitrary remote navigation. Ant Design's CSS-in-JS and the paper theme's inline styles SHALL be permitted by the chat renderer CSP without weakening script execution.

#### Scenario: CSS-in-JS
- **WHEN** the chat mounts and Ant Design injects component styles
- **THEN** the chat CSP SHALL allow the required inline style injection
- **AND** scripts SHALL remain restricted to local application sources

#### Scenario: Remote content
- **WHEN** a chat asset or component attempts to load remote script code
- **THEN** the CSP SHALL block it

### Requirement: Test hooks and failure fallback

The chat surface SHALL expose stable semantic/test hooks for the header, history drawer, thread rows, messages, tool timeline, approval card, composer, permission control, model dropdown, and send/stop button. If the bundle fails to load, the chat host SHALL show a visible local error instead of a blank window.

#### Scenario: Renderer checks
- **WHEN** the renderer check drives the chat
- **THEN** it SHALL locate elements through stable test IDs/roles
- **AND** the check SHALL verify message, timeline, composer, and history behavior

#### Scenario: Bundle failure
- **WHEN** the Copilot bundle cannot load
- **THEN** the chat host SHALL show a local error message
- **AND** the main window SHALL remain usable

## REMOVED Requirements

### Requirement: Ant Design X presentation

**Reason**: The chat surface is replaced by a dedicated paper-themed custom surface with a collapsible tool timeline, approval card, and single-row composer. Ant Design X bubble/sender presentation no longer matches the product design.

**Migration**: See `desktop-chat-surface` for the message, timeline, approval, composer, and history requirements. Ant Design primitives may still be used inside the new surface.
