# Repository Guidelines

## Project Structure & Module Organization

`browser-media-recorder` is a pnpm workspace defined in `pnpm-workspace.yaml`. Five packages live under `packages/`:

- `packages/ui` — Desktop UI package (React + TypeScript + Ant Design). Owns every desktop HTML entry (`pages/`), the console sections (library, tags, tasks, settings), shell/capture/chat components, typed preload bridge, and styles. Built by Vite into `packages/desktop/renderer/ui/` (gitignored); `pnpm dev:ui` serves it for Fast Refresh. `ui` and `extension` must not import each other's code; each owns its own console implementation.
- `packages/desktop` — Electron host: main process, window/view composition, preload bridges, backend lifecycle, capture host, agent runtime, and packaging. Contains no hand-written UI sources.

- `packages/extension` — WXT + React Chrome extension reduced to a loopback CDP bridge: one MV3 service worker (`src/background/bridge-client.ts`), the `shared/` wire protocol and profile, and a read-only popup. Build artifacts land in `.wxt/` (gitignored). It connects only to the desktop bridge and never loads the desktop `ui` console.
- `packages/vfs` — Storage library and transport (formerly `vfs-service`). Exposes `VFSAPI`, SQLite/blob storage, thumbnails, and the WebSocket + HTTP servers. Code in `src/` (library entry `src/lib.ts`), tests in `test/`, build output in `dist/`, templates in `templates/`.
- `packages/ai` — Ollama vision classification, renaming, translation, health checks, and model listing. Depends on the `vfs` API type only; media is injected through a `MediaReader`.
- `packages/app` — Long-running composition root: bootstrap, task scheduler, configuration store, event bus, and transport startup. The desktop app embeds it as a utility process; the Chrome extension talks to the desktop bridge, not to this backend.

Specifications and proposed changes live in `openspec/` (driven by the OpenSpec skills in `.codex/skills/`). Top-level docs: `README.md`, `ARCHITECTURE.md`.

## Build, Test, and Development Commands

Run from the repo root unless noted.

- `pnpm dev` — Full development stack: prepares the `development` profile, builds `app`, then concurrently runs the `ui` Vite dev server, the extension dev build (auto-launches Chrome), and Electron with UI Fast Refresh.
- `pnpm dev:debug` — Same stack with the Electron main inspector on 9229 and renderer remote debugging on 9444.
- `pnpm dev:desktop:ui` — Desktop only: the `ui` Vite dev server plus Electron (UI Fast Refresh; main-process edits still need a rebuild/restart).
- `pnpm dev:extension` — Extension dev build only; requires an already-running desktop bridge. `pnpm dev:app` / `pnpm dev:vfs` run a single backend package; do not run them beside the desktop against the same workspace.
- `pnpm build:ui` / `pnpm --filter ui dev` — Build the desktop UI once / run its Vite dev server.
- `pnpm build` — Builds `vfs` → `ai` → `app` → `ui` → `desktop` → extension (`packages/extension/.wxt/chrome-mv3`).
- `pnpm zip` — Packages the built extension for distribution.
- `pnpm test` / `pnpm test:watch` / `pnpm test:coverage` — Vitest suites.
- `pnpm lint` / `pnpm lint:fix` — ESLint over the workspace.
- `pnpm format` / `pnpm format:check` — Prettier write/check.

## Coding Style & Naming Conventions

TypeScript everywhere. Prettier (`.prettierrc.mjs`) enforces 2-space indent, single quotes, semicolons, ES5 trailing commas, 100-col width, LF endings. ESLint extends `@eslint/js` + `typescript-eslint` recommended with `eslint-config-prettier`; unused vars must be prefixed `_` to silence. Use `camelCase` for variables/functions, `PascalCase` for React components and types, `kebab-case` for filenames except React components (e.g. `App.tsx`, `useOptionsData.ts`, `ollama-client.ts`).

## Testing Guidelines

Vitest (`vitest.config.ts`) discovers `packages/**/test/**/*.test.ts` in a Node environment. Place tests beside the package under `packages/<pkg>/test/`, named `<unit>.test.ts`. Coverage uses the v8 provider (`pnpm test:coverage`); aim to cover new public APIs in `vfs`, `ai`, and `app`, plus protocol changes in the WebSocket/HTTP transport.

## Commit & Pull Request Guidelines

History favors Conventional Commits (`feat:`, `feat(scope):`, `docs:`, `refactor:`); follow that pattern with imperative subjects. Husky runs `lint-staged` (`eslint --fix`, `prettier --write`) on commit—keep commits clean. PRs should describe intent, link any OpenSpec change under `openspec/changes/`, list manual verification (e.g. `pnpm test`, extension reload steps), and include screenshots/GIFs for desktop UI tweaks under `packages/ui`.

## Data Safety

Debugging must never read or modify real data. Development and test work is confined to the `development` and `test` profiles (`pnpm dev:*`, `BMR_PROFILE=test` in tests, temporary `BMR_HOME` when needed). Do not touch `<home>/production`, `~/.vfs-workspace`, or the legacy Electron userData while debugging. Production access requires an explicit user request plus the double opt-in (`BMR_PROFILE=production` and `BMR_ALLOW_REAL_DATA=1`); if a command could affect production data, stop and ask first.

## Agent-Specific Instructions

Use Codex skills under `.codex/skills/` (especially the `openspec-*` flow) for proposing, applying, and archiving spec-driven changes. Do not reintroduce `.claude/` or `.agents/` directories—Codex is the only supported agent surface here.
