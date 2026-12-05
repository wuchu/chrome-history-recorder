## 1. Remove the dot

- [x] 1.1 Delete the conditional `chat-dot` span from the global Chat toggle in `packages/ui/src/shell/Shell.tsx`.
- [x] 1.2 Delete the `.chat-dot` rule from `packages/ui/src/styles/shell.css`.

## 2. Verification

- [x] 2.1 Run `pnpm lint`, `pnpm test`, `pnpm format:check`, and `pnpm build:ui`.
- [x] 2.2 Runtime check: with the chat closed the toggle shows no dot or badge; toggling still opens/closes the chat in floating and docked modes; after restart the open/closed state persists with no dot.
