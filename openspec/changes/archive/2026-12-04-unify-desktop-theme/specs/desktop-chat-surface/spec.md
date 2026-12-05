## MODIFIED Requirements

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
