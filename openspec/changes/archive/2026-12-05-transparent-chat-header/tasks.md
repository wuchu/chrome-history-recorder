## 1. Chat header transparency

- [x] 1.1 In `packages/ui/src/chat/styles.css`, set `.chat-header` to `background: transparent` and remove its `border-bottom`
- [x] 1.2 Delete the `.chat-root[data-glass='true'] .chat-header` glass tint/border override
- [x] 1.3 Delete the reduced-transparency `.chat-header` fill override so the transparent rule wins in that mode
- [x] 1.4 Confirm header padding, title, controls, hit areas, and `data-testid` values are untouched

## 2. Verification

- [x] 2.1 In the dev shell, check the floating sidecar header under glass: no band, material visible, title and buttons legible
- [x] 2.2 Dock the chat and confirm the docked header matches the transparent treatment
- [x] 2.3 Switch light/dark themes and confirm header text and icon contrast over the material and canvas
- [x] 2.4 Check an opaque fallback (glass off) and the reduced-transparency branch: header stays transparent over the opaque canvas
- [x] 2.5 Run `pnpm vitest run packages/ui/test` and `pnpm build:ui`
