## Context

`Shell.tsx` renders the global Chat toggle at the trailing edge of the title band and, when `panels.chatOpen` is false, appends a 6px `--danger` dot positioned at the button's top-right corner (`.chat-dot` in `shell.css`). The dot exists only to flag the closed state; the toggle already exposes that state through `aria-pressed` and the `.active` accent border, and the chat defaults to open.

## Goals / Non-Goals

**Goals:**
- Remove the red dot in every state without changing toggle behavior, placement, or persisted state.

**Non-Goals:**
- Introducing another closed-state cue (badge, count, color change) or an unread indicator.
- Changing chat open/close defaults, dock/floating transitions, or IPC.

## Decisions

### D1 — Delete the element and its CSS instead of hiding it

Remove the conditional `chat-dot` span from `Shell.tsx` and the `.chat-dot` rule from `shell.css`. No replacement markup is added. The toggle keeps `aria-pressed={panels.chatOpen}`, its active class, tooltip, and accessible name.

Alternatives: hiding the dot with `display: none` leaves dead markup; recoloring or shrinking it still reads as a notification badge. Deletion matches the requested outcome with the least code.

### D2 — Keep the requirement header stable

The delta uses `## MODIFIED Requirements` with the existing `Chat toggle and closed indicator` header and rewrites the full requirement and scenarios. This follows the repository precedent of keeping requirement names stable so archive-time matching cannot drop content (rename + modify combinations were previously rejected for that reason).

### D3 — No state plumbing changes

`panels.chatOpen` continues to drive visibility and persistence exactly as before; only presentation changes. No preload, IPC, backend, or session-schema files are touched.

## Risks / Trade-offs

- [The closed state becomes less visible at a glance] → The toggle's default vs. active border and `aria-pressed` still distinguish open from closed, and the chat is open by default.
- [Users may later want a true unread indicator in this spot] → Out of scope; a future change can add an unread model rather than conflating it with closed state.

## Migration Plan

No data or protocol changes. Revert the commit to restore the dot.

## Open Questions

None.
