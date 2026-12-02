# `ui` — Desktop UI package

React 18 + TypeScript + Ant Design UI for the Capture Browser desktop app.

## Layout

```
pages/            Vite multi-page HTML entries (shell, library, downloads,
                  settings, capture, static start/error)
src/
├── bridge/       Typed `window.desktop` contract, global declaration, event hook
├── shell/        Trusted chrome: nav rail, tabs, address bar, find, modals
├── sections/     library / downloads / settings pages
├── capture/      Home capture panel
├── chat/         Copilot island (moved from desktop/renderer/chat)
├── components/   Shared bits
└── styles/       Shell/page/library CSS copied from the legacy renderer
```

The build outputs to `packages/desktop/renderer/ui/` (gitignored). Electron loads
those files in production; in development `pnpm dev:desktop:ui` loads the Vite
dev server at `http://127.0.0.1:5173` for Fast Refresh.

## Scripts

```bash
pnpm --filter ui build   # tsc --noEmit + vite build
pnpm --filter ui dev     # Vite dev server (127.0.0.1:5173, strict port)
pnpm --filter ui test    # vitest
```

## Notes

- The preload implementations stay in `packages/desktop/src`; this package only
  consumes the typed bridge and must not import `electron`.
- The media library page currently keeps the fixed-grid fallback behavior. The
  React masonry/waterfall integration is a follow-up change.
