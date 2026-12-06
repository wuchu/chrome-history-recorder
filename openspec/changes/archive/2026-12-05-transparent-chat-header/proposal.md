## Why

The Copilot chat header renders as a solid band: an opaque card surface normally and a ~72% opaque tint under glass. In the now-seamless shell — where the title band, navigation rail, and borderless controls flow together — the chat header still reads as a separate bar and hides the glass material behind it.

## What Changes

- The chat header SHALL render fully transparent with no background fill and no bottom separator, in both the floating sidecar window and the docked chat column.
- Transparency SHALL apply in opaque mode too (the header merges into the chat canvas) and under glass (the native material shows through).
- The existing glass header tint and the reduced-transparency header fill SHALL be removed; readability under reduced transparency is preserved by the already-opaque page canvas.
- Header layout, title, new-conversation and history controls, hit areas, and test identifiers SHALL remain unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-chat-surface`: adds a requirement that the chat header is transparent (no fill, no separator) across floating, docked, glass, and opaque presentations.

## Impact

- `packages/ui/src/chat/styles.css` — `.chat-header` background/border, the glass header override, and the reduced-transparency header override.
- OpenSpec specs: `desktop-chat-surface`.
- No desktop main-process, window creation, IPC, or layout changes.
