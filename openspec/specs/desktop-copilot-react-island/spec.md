# desktop-copilot-react-island Specification

## Purpose
Copilot chat is mounted inside a global chat column of the trusted desktop chrome renderer, using Ant Design X for the chat surface, with both the chat column and the surrounding browser shell implemented as React components provided by the `ui` package.

## Requirements

### Requirement: React Copilot island

The trusted chrome renderer SHALL mount the Copilot chat inside a global right chat column that is available across all navigation destinations. Both the chat column and the surrounding trusted shell SHALL be React components provided by the `ui` package.

#### Scenario: Mount the chat
- **WHEN** the chrome renderer loads
- **THEN** it SHALL mount the Copilot chat in the global chat column
- **AND** the shell, navigation rail, top bar, page tabs, section surfaces, capture panel, menus, and overlays SHALL render from the same React application
- **AND** the chat column SHALL remain available when the user switches between Home and section destinations

#### Scenario: Unmount or reload
- **WHEN** the trust shell reloads
- **THEN** the chat component SHALL clean up Copilot subscriptions before remounting
- **AND** it SHALL NOT leave duplicate send/control listeners

### Requirement: Local chat bundle

The Copilot chat SHALL be built locally by the `ui` package with Vite and bundled into the packaged application. It SHALL NOT load React, Ant Design, Ant Design X, or chat assets from a CDN or remote URL.

#### Scenario: Packaged launch
- **WHEN** the packaged app opens the chrome renderer
- **THEN** the chat bundle and styles SHALL load from the application bundle
- **AND** chat SHALL remain usable offline

#### Scenario: Build outputs
- **WHEN** the desktop build runs
- **THEN** the `ui` build SHALL produce the chat bundle and styles alongside the other desktop UI assets under the packaged renderer output
- **AND** electron-builder SHALL include those outputs

### Requirement: Existing Copilot state ownership

The React island SHALL own Copilot UI state and subscribe/use the existing typed IPC (`copilotGetState`, `onCopilot`, `copilotSend`, `copilotControl`, legacy run APIs). The old plain-DOM Copilot event handlers SHALL be removed rather than duplicated.

#### Scenario: State update
- **WHEN** the main process broadcasts `copilot` state
- **THEN** the React island SHALL update messages, turns, tool activity, queue, and run status

#### Scenario: Send and control
- **WHEN** the user sends a message, interrupts, pauses, resumes, takes over, or stops
- **THEN** the island SHALL call the existing Copilot IPC and reflect the returned state

#### Scenario: No duplicate ownership
- **WHEN** the island is active
- **THEN** no plain-DOM Copilot listeners SHALL also mutate the chat

### Requirement: Ant Design X presentation

The chat SHALL use Ant Design X-compatible presentation: message bubbles for user/assistant content, a sender/composer with loading state, compact thought/tool activity, and an empty-state welcome/prompt surface. Run controls and queued messages SHALL remain available around the conversation.

#### Scenario: Empty conversation
- **WHEN** no chat messages exist
- **THEN** the panel SHALL show a welcome/empty state with concise starter prompts or guidance

#### Scenario: Message and tool activity
- **WHEN** a turn includes assistant text and tool calls
- **THEN** messages SHALL render as bubbles
- **AND** tool activity SHALL render in a compact, expandable thought/activity surface

#### Scenario: Sending
- **WHEN** a message is being sent or a run is active
- **THEN** the sender SHALL show loading/disabled state appropriately
- **AND** run controls SHALL reflect the active state

#### Scenario: Theme
- **WHEN** the island renders
- **THEN** its Ant Design theme SHALL match the chrome dark palette and remain legible

### Requirement: Island security and CSP

The Copilot island SHALL run inside the trusted, context-isolated chrome renderer without Node.js or arbitrary remote navigation. Ant Design's CSS-in-JS SHALL be permitted by the trusted chrome CSP without weakening script execution.

#### Scenario: CSS-in-JS
- **WHEN** the island mounts and Ant Design injects component styles
- **THEN** the trusted chrome CSP SHALL allow the required inline style injection
- **AND** scripts SHALL remain restricted to local application sources

#### Scenario: Remote content
- **WHEN** a chat asset or component attempts to load remote script code
- **THEN** the CSP SHALL block it

### Requirement: Test hooks and failure fallback

The island SHALL expose stable semantic/test hooks for messages, tool activity, sender, status controls, and legacy runs. If the bundle fails to load, the panel SHALL show a visible local error instead of a blank panel.

#### Scenario: Renderer checks
- **WHEN** the renderer check drives chat and run controls
- **THEN** it SHALL locate elements through stable test IDs/roles
- **AND** the check SHALL still verify message/tool/status behavior

#### Scenario: Bundle failure
- **WHEN** the Copilot bundle cannot load
- **THEN** the panel SHALL show a local error message
- **AND** the rest of the trusted shell SHALL remain usable
