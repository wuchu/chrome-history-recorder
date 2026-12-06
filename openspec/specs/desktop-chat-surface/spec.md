# desktop-chat-surface Specification

## Purpose
TBD - created by archiving change add-chat-sidecar-shell. Update Purpose after archive.
## Requirements
### Requirement: Paper chat surface theme

The chat renderer SHALL use the unified desktop light/dark palette: a warm-gray paper canvas in light mode and a warm charcoal canvas in dark mode, with card surfaces, ink text, muted secondary text, and hairline separators drawn from the shared semantic variables. The theme SHALL apply to the whole chat window and docked column, including Ant Design primitives rendered inside the chat.

#### Scenario: Chat page theme

- **WHEN** the chat renderer loads in light mode
- **THEN** the canvas SHALL use `--surface-app`, cards and the composer surface `--surface-card`, text `--text-primary`, and separators `--border-default`
- **AND** the result SHALL keep the warm paper character of the previous chat palette

#### Scenario: Chat dark theme

- **WHEN** the chat renderer loads in dark mode
- **THEN** the canvas SHALL resolve `#1F1F1F`, elevated cards `#262626`, text `#F4EEE7`, and separators `#FFFFFF1A`
- **AND** Ant Design primitives inside the chat SHALL use the dark algorithm

#### Scenario: Chat follows the desktop

- **WHEN** the user changes the desktop theme, or the system theme changes while the mode is `system`
- **THEN** the chat SHALL update without a reload
- **AND** it SHALL match the resolved theme of the main window chrome

#### Scenario: Rest of the application consistent

- **WHEN** the chat is visible beside the main window
- **THEN** the main window chrome, sections, and overlays SHALL use the same resolved theme as the chat
- **AND** they SHALL NOT keep an independent fixed theme

### Requirement: Chat header

The chat SHALL render a header with 8px vertical and 10px horizontal padding containing the conversation title, a new-conversation control, and a history control. The header SHALL remain visible while messages scroll and SHALL NOT be covered by the history drawer when the drawer is closed.

#### Scenario: Header contents

- **WHEN** the chat renders
- **THEN** the header SHALL show the active conversation title
- **AND** it SHALL show a new-conversation control and a history control

#### Scenario: New conversation

- **WHEN** the user activates the new-conversation control
- **THEN** a new empty conversation SHALL become active
- **AND** the message list SHALL show the empty state
- **AND** the composer draft SHALL be cleared

#### Scenario: History control

- **WHEN** the user activates the history control while the drawer is closed
- **THEN** the history drawer SHALL open
- **WHEN** the user activates it while the drawer is open
- **THEN** the drawer SHALL close

### Requirement: History drawer presentation

The history drawer SHALL be 360px wide, slide over the message area from the left edge of the chat, and group conversations under the headings 置顶, 今天, 昨天, 7 天, and 更早. Each row SHALL show the conversation title and its last-updated time. Selecting a row SHALL make that conversation active and close the drawer. An empty history SHALL show a local empty state.

#### Scenario: Grouped list

- **WHEN** the drawer opens with conversations in multiple recency groups
- **THEN** it SHALL render the groups in the order 置顶, 今天, 昨天, 7 天, 更早
- **AND** each group SHALL list its conversations newest first
- **AND** a group with no conversations SHALL NOT render a heading

#### Scenario: Select a conversation

- **WHEN** the user selects a conversation in the drawer
- **THEN** that conversation SHALL become active
- **AND** the drawer SHALL close
- **AND** the message list SHALL show that conversation's messages

#### Scenario: Empty history

- **WHEN** no conversations other than the active one exist
- **THEN** the drawer SHALL show a local empty state
- **AND** the new-conversation control SHALL remain usable

#### Scenario: Drawer geometry

- **WHEN** the drawer is open in the 400px chat
- **THEN** the drawer SHALL be 360px wide
- **AND** the remaining 40px SHALL act as a click-away area that closes the drawer

### Requirement: Message list presentation

The message list SHALL use a 13px base font with 8px list padding. User messages SHALL render as right-aligned filled bubbles with 8px vertical and 10px horizontal padding. Assistant replies SHALL render without a bubble, at 100% width, with zero horizontal padding. Message text SHALL wrap and preserve line breaks.

#### Scenario: User message

- **WHEN** a user message renders
- **THEN** it SHALL be right-aligned in a filled bubble
- **AND** the bubble content padding SHALL be 8px vertical and 10px horizontal

#### Scenario: Assistant reply

- **WHEN** an assistant message with text renders
- **THEN** it SHALL occupy the full message width
- **AND** it SHALL NOT render a bubble or card background
- **AND** it SHALL NOT add horizontal padding

#### Scenario: Streaming reply

- **WHEN** assistant text or reasoning is streaming
- **THEN** the partial reply SHALL render in the same assistant presentation
- **AND** the list SHALL auto-scroll only while the user is at the bottom

### Requirement: Tool activity timeline

Tool activity for a turn SHALL render as a collapsible timeline beneath the turn. The group header SHALL read "运行了 N 个工具". The group SHALL be expanded while its turn is running and SHALL auto-collapse when the turn reaches a terminal state unless the user has explicitly expanded or collapsed it. Each tool row SHALL show a status icon, the tool name, and the first line of its arguments. Activating a row SHALL reveal the full arguments and the tool result.

#### Scenario: Running group

- **WHEN** a turn is running and has called N tools
- **THEN** the timeline header SHALL read "运行了 N 个工具"
- **AND** the group SHALL be expanded

#### Scenario: Terminal group

- **WHEN** the turn completes, fails, or stops
- **THEN** the group SHALL collapse automatically
- **AND** the header SHALL remain visible

#### Scenario: User override

- **WHEN** the user expands or collapses a group manually
- **THEN** later status updates SHALL NOT override that choice

#### Scenario: Tool row

- **WHEN** a tool row is collapsed
- **THEN** it SHALL show a status icon, the tool name, and the first line of the arguments
- **WHEN** the user activates the row
- **THEN** it SHALL reveal the full arguments and the result
- **AND** activating it again SHALL collapse it

#### Scenario: No tools

- **WHEN** a turn has no tool activity
- **THEN** no timeline group SHALL render

### Requirement: Approval card

When a pending approval exists for a turn, the chat SHALL render an approval card. The card SHALL always show its title, its source, and the tool name, SHALL place the full arguments inside a `details` element that is closed by default, and SHALL provide allow and deny actions. The allow action SHALL use a solid green treatment and the deny action SHALL use a red treatment. The actions SHALL resolve the pending approval through the desktop bridge and SHALL be disabled while a resolution is in flight.

#### Scenario: Pending approval

- **WHEN** a pending approval is present
- **THEN** the card SHALL show the title, source, and tool name without expanding
- **AND** the arguments `details` SHALL be closed by default
- **AND** the allow action SHALL be solid green and the deny action red

#### Scenario: Allow the call

- **WHEN** the user activates the allow action
- **THEN** the chat SHALL resolve the approval as allowed through the bridge
- **AND** the card SHALL clear when the approval is no longer pending

#### Scenario: Deny the call

- **WHEN** the user activates the deny action
- **THEN** the chat SHALL resolve the approval as denied through the bridge
- **AND** the card SHALL clear when the approval is no longer pending

#### Scenario: Resolution in flight

- **WHEN** an allow or deny resolution has been sent and the state has not updated
- **THEN** both actions SHALL be disabled to prevent duplicate resolutions

#### Scenario: Expand arguments

- **WHEN** the user opens the arguments disclosure
- **THEN** the full arguments SHALL be readable
- **AND** closing it SHALL restore the compact card

#### Scenario: No pending approval

- **WHEN** no approval is pending
- **THEN** no approval card SHALL render

### Requirement: Composer

The composer SHALL be borderless and occupy a single bottom row. The row SHALL place the permission-mode control on the left, showing 自动, 询问, or 完全, and on the right a model dropdown plus a 22×22 solid primary circular button with a 12px icon that switches between send and stop in the same slot. Enter SHALL send and Shift+Enter SHALL insert a newline. The button and permission control SHALL be disabled while a send is not allowed. The model dropdown SHALL group available models by provider and SHALL label each choice with the provider name and model name.

#### Scenario: Send state

- **WHEN** the composer contains text and no turn is running
- **THEN** the circular button SHALL show a send icon
- **WHEN** the user activates it or presses Enter
- **THEN** the message SHALL be sent

#### Scenario: Stop state

- **WHEN** the active conversation has a turn that is running, paused, or waiting for the user
- **THEN** the circular button SHALL show a stop icon in the same 22×22 slot
- **AND** it SHALL keep showing the stop icon for as long as that turn remains non-terminal, independent of the send bridge call
- **WHEN** the user activates it
- **THEN** the active turn SHALL stop
- **AND** messages submitted while the turn is live SHALL queue instead of replacing the turn

#### Scenario: Permission mode

- **WHEN** the user selects 自动, 询问, or 完全
- **THEN** the selection SHALL be shown in the composer
- **AND** the selection SHALL persist across restarts

#### Scenario: Model dropdown

- **WHEN** the user opens the model dropdown
- **THEN** it SHALL list the models of every configured provider, grouped by provider
- **AND** it SHALL mark the current provider and model
- **WHEN** the user selects a model
- **THEN** the composer SHALL show that provider and model
- **AND** subsequent chat runs SHALL use that provider and model
- **AND** the selection SHALL persist across restarts

#### Scenario: Disabled composer

- **WHEN** no chat provider is available or the chat is initializing
- **THEN** the composer SHALL be disabled with a visible explanation that identifies the missing provider configuration

### Requirement: Turn activity feedback

While the active conversation has a non-terminal turn, the chat SHALL render a single activity bubble in the assistant presentation for that turn. The bubble SHALL be derived from the turn's status rather than from the send round-trip, SHALL persist until the turn reaches a terminal state, and SHALL NOT duplicate an assistant reply.

#### Scenario: Activity persists after send

- **WHEN** the user submits a message and the send bridge call returns before the reply is produced
- **THEN** the activity bubble SHALL remain visible for the full turn
- **AND** it SHALL show "正在思考…" until assistant text or reasoning arrives

#### Scenario: Streaming stays visible

- **WHEN** the turn produces assistant text or reasoning deltas
- **THEN** the partial content SHALL render inside the activity bubble in the assistant presentation
- **AND** it SHALL remain visible after the send bridge call returns

#### Scenario: Queued behind a live turn

- **WHEN** a submitted message is queued because another turn is live
- **THEN** the bubble SHALL read "已排队，等待当前任务完成…"
- **AND** it SHALL report the queued count when more than one turn is queued
- **AND** the bubble SHALL switch to the running presentation when the queued turn starts

#### Scenario: Live turn with newer queued messages

- **WHEN** one turn is live and newer messages are queued behind it
- **THEN** the bubble SHALL show the live turn's activity
- **AND** it SHALL include the queued count

#### Scenario: Paused and takeover states

- **WHEN** the turn is paused
- **THEN** the bubble SHALL read "已暂停"
- **WHEN** the turn is waiting for the user to take over
- **THEN** the bubble SHALL read "等待你接管页面…"
- **AND** the tool timeline SHALL remain available beneath the bubble while the turn is non-terminal

#### Scenario: Run status line

- **WHEN** the live turn's run reports activity
- **THEN** the bubble SHALL show a muted status line with the run state and its saved, skipped, and failed counts

#### Scenario: No stale activity

- **WHEN** the newest turn is interrupted, completed, failed, stopped, or answered
- **THEN** no activity bubble SHALL render for it
- **AND** the conversation SHALL keep its persisted messages readable

#### Scenario: Thread switching

- **WHEN** the user switches to a conversation with no live turn
- **THEN** no activity bubble from the previous conversation SHALL render
- **AND** streaming content from the previous conversation SHALL NOT appear

### Requirement: Empty, streaming, and failure states

The chat SHALL show an empty state with a short description and starter prompts when the conversation has no messages, a thinking/streaming state while a reply is being generated, and a local error message when sending fails or the chat renderer cannot load. A renderer failure SHALL NOT blank the whole window.

#### Scenario: Empty conversation

- **WHEN** the active conversation has no messages
- **THEN** the chat SHALL show the empty state and starter prompts
- **AND** selecting a prompt SHALL send it

#### Scenario: Send failure

- **WHEN** sending a message fails
- **THEN** the chat SHALL show a local error message
- **AND** the draft SHALL remain recoverable

#### Scenario: Renderer failure

- **WHEN** the chat bundle fails to load or throws
- **THEN** the chat host SHALL show a visible local error
- **AND** the main window SHALL remain usable

### Requirement: Stable test hooks

The chat surface SHALL expose stable test identifiers for the root, header, history drawer, thread rows, message rows, tool timeline groups and rows, approval card, composer, permission control, model dropdown, and send/stop button.

#### Scenario: Renderer checks

- **WHEN** the renderer check drives the chat through the desktop bridge
- **THEN** it SHALL locate the root, header, drawer, messages, timeline, approval card, composer, and send/stop button through stable test identifiers

### Requirement: Transparent chat header

The chat header SHALL render fully transparent — no background fill and no bottom separator — in every presentation (floating sidecar window and docked chat column) and in every glass state (glass active, glass unavailable, and reduced transparency). The header's title, new-conversation and history controls, padding, hit areas, test identifiers, and scroll behavior SHALL remain unchanged.

#### Scenario: Floating sidecar header

- **WHEN** the Copilot chat is floating as a sidecar window
- **THEN** the header SHALL show no background fill and no bottom separator
- **AND** the chat canvas or glass material SHALL be visible through the header area
- **AND** the header SHALL remain visible while messages scroll

#### Scenario: Docked header

- **WHEN** the Copilot chat is docked in the main window
- **THEN** the header SHALL use the same transparent treatment
- **AND** it SHALL not paint a band distinct from the chat canvas

#### Scenario: Header on glass

- **WHEN** native glass is active
- **THEN** the glass material SHALL show through the header without a chat header tint
- **AND** the title and header controls SHALL keep the active theme's ink and muted colors

#### Scenario: Opaque and reduced-transparency fallback

- **WHEN** glass is unavailable or reduced transparency is requested
- **THEN** the header SHALL remain transparent over the opaque chat canvas
- **AND** no opaque header fill or separator SHALL be re-added

#### Scenario: Header controls unchanged

- **WHEN** the header renders in any presentation
- **THEN** the title, new-conversation control, and history control SHALL keep their existing position, hit areas, and test identifiers
- **AND** the header SHALL keep its existing padding and layout height tolerance

