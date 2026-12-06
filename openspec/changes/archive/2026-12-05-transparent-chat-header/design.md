## Context

The Copilot chat renders in a frameless `BaseWindow` sidecar (transparent when glass is active, `packages/desktop/src/chat-host/chat-window.ts`) or as a docked column inside the main window. Both presentations mount the same `CopilotApp`, whose HTML `.chat-header` (title "Copilot", new-conversation and history buttons) is the only visual top bar — there is no native title bar.

The header currently paints a solid band: `background: var(--chat-card)` plus a `var(--chat-line)` bottom border (chat/styles.css), overridden under glass by `var(--glass-chat-tint)` (`#efefeeb8` / `#1f1f1fb8`, roughly 70% opaque) and again under `prefers-reduced-transparency`, which restores an opaque card fill.

The rest of the chat already supports transparency: under glass the page background and chat canvas are `transparent`, and the host sets the view background to `#00000000`, so the native material shows through everything except the header band and content cards.

## Goals / Non-Goals

**Goals:**

- Make the chat header fully transparent — no background, no bottom separator — in floating and docked presentations, glass and opaque modes.
- Keep the header's layout, title, controls, hit areas, test ids, and behavior unchanged.

**Non-Goals:**

- No change to chat content cards, composer, timeline, approval cards, or drawer surfaces.
- No change to the window creation, glass regions, docking/layout, or IPC.
- No change to reduced-transparency behavior beyond removing the header's special-case fill (the page canvas is already opaque in that mode).

## Decisions

### Remove the fill entirely instead of tinting

`background: transparent` and `border-bottom: 0` on `.chat-header`, in every mode. A translucent tint (`--glass-chat-tint`, or the lighter `--glass-chrome-tint`) was considered and rejected: the user wants the header to disappear as a bar, and the glass material is already blurred by the system, so the header title and buttons sit on the same material as the main title band.

### Apply in opaque mode too

In opaque mode the chat canvas is `--surface-app`; a transparent header simply merges into it, leaving only the title and controls. Keeping the card fill only when glass is off was considered and rejected — it would produce two different header treatments for the same window.

### Delete the glass and reduced-transparency header overrides

With the base rule transparent, the `[data-glass='true'] .chat-header` tint rule and the reduced-transparency `.chat-header` fill rule become dead weight and are removed. Under reduced transparency the page canvas is forced opaque (`body.chat-page.chat-glass { background: var(--surface-app) }`), so a transparent header still resolves against an opaque surface — no accessibility regression.

### Accept the 1px height change from dropping the border

The header is a flex row above the scrolling list, not an overlay; removing the 1px border shortens it by 1px without affecting scroll, stickiness, or hit areas.

## Risks / Trade-offs

- [Header text over a busy wallpaper could lose contrast under glass] → The native material blur provides separation, and the ink tokens already target the material; verify light and dark themes over a detailed backdrop. If it reads poorly, the fallback is a light `--glass-chrome-tint` header fill rather than the old 72% tint.
- [Only the header is transparent while content cards stay 88% opaque] → This is the intended hierarchy (chrome/canvas transparent, content surfaces legible) and matches `desktop-liquid-glass` readable-content rules.
- [Someone later re-adds a header band for "structure"] → The new requirement states the header has no fill and no separator in every presentation.

## Migration Plan

Not applicable — CSS-only visual change inside `packages/ui`; no persisted state or data migration. Rollback is reverting `chat/styles.css`.
