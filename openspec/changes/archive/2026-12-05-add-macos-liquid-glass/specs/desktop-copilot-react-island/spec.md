## ADDED Requirements

### Requirement: Glass-hosted chat surface

When native glass is active, the Copilot chat renderer SHALL host its canvas on the glass backdrop while keeping message, approval, tool timeline, and composer content on a high-opacity content material.

#### Scenario: Floating chat

- **WHEN** the chat is floating as a sidecar window and glass is enabled
- **THEN** the sidecar window SHALL render over a full-window glass region with rounded corners
- **AND** the chat canvas SHALL be transparent so the material is visible
- **AND** the chat header, message list, approval cards, tool timeline, and composer SHALL keep readable content surfaces

#### Scenario: Docked chat

- **WHEN** the chat is docked and glass is enabled
- **THEN** the chat column SHALL render over a glass region matching its docked rectangle
- **AND** the chat canvas SHALL be transparent
- **AND** the column's leading edge SHALL remain visually separated from browser or section content

#### Scenario: Presentation switch preserves state

- **WHEN** the chat switches between floating and docked while glass is active
- **THEN** the draft, scroll anchor, expanded tool groups, and drawer state SHALL be preserved
- **AND** the chat SHALL NOT remount into an empty conversation

#### Scenario: Opaque chat fallback

- **WHEN** glass is unavailable
- **THEN** the chat canvas SHALL render with its existing opaque surface
- **AND** all chat behavior and test hooks SHALL be unchanged
