## Why

The Chat toggle renders a red dot while the chat is closed, but red badges read as unread messages or errors, not as a closed-state hint. The toggle already communicates its state through `aria-pressed` and the active border, so the dot adds ambiguity without new information.

## What Changes

- The Chat toggle no longer renders the red `chat-dot` span when the chat is closed.
- The `.chat-dot` style is removed from the shell CSS.
- The chat toggle's placement, open/close behavior, active styling, and persisted state are unchanged.
- The `desktop-chat-sidecar` requirement is updated to state that the toggle renders no closed-state dot or badge.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-chat-sidecar`: the chat toggle requirement drops the red closed-state indicator and its scenarios while keeping toggle behavior and state persistence.

## Impact

- `packages/ui/src/shell/Shell.tsx` — remove the conditional `chat-dot` span.
- `packages/ui/src/styles/shell.css` — remove the `.chat-dot` rule.
- No main-process, IPC, session, or persistence changes.
