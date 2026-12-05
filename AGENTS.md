# Repository Guidelines

## Project Structure & Module Organization

`browser-media-recorder` is a pnpm workspace defined in `pnpm-workspace.yaml`. Five packages live under `packages/`:

- `packages/ui` — Desktop UI package (React + TypeScript + Ant Design). Owns every desktop HTML entry (`pages/`), the console sections (library, tags, tasks, settings), shell/capture/chat components, typed preload bridge, and styles. Built by Vite into `packages/desktop/renderer/ui/` (gitignored); `pnpm dev:ui` serves it for Fast Refresh. `ui` and `extension` must not import each other's code; each owns its own console implementation.
- `packages/desktop` — Electron host: main process, window/view composition, preload bridges, backend lifecycle, capture host, agent runtime, and packaging. Contains no hand-written UI sources.

- `packages/extension` — WXT + React Chrome extension (thin UX layer). Source under `src/`, split into `entrypoints/` (`background`, `sidepanel`, `options`, `offscreen`), reusable `background/` capture services, `shared/` types. Build artifacts land in `.wxt/` (gitignored). Its Options page is independent of the desktop `ui` console; the desktop host does not load its build output.
- `packages/vfs` — Storage library and transport (formerly `vfs-service`). Exposes `VFSAPI`, SQLite/blob storage, thumbnails, and the WebSocket + HTTP servers. Code in `src/` (library entry `src/lib.ts`), tests in `test/`, build output in `dist/`, templates in `templates/`.
- `packages/ai` — Ollama vision classification, renaming, translation, health checks, and model listing. Depends on the `vfs` API type only; media is injected through a `MediaReader`.
- `packages/app` — Long-running composition root: bootstrap, task scheduler, configuration store, event bus, and transport startup. This is the process `pnpm dev:extension-app` runs (the desktop app embeds it). The extension talks to it over WebSocket/HTTP.

Specifications and proposed changes live in `openspec/` (driven by the OpenSpec skills in `.codex/skills/`). Top-level docs: `README.md`, `ARCHITECTURE.md`.

## Build, Test, and Development Commands

Run from the repo root unless noted.

- `pnpm dev` — Builds `app`, then starts the desktop dev workflow (`dev:desktop:ui`): the `ui` Vite dev server plus Electron with UI Fast Refresh.
- `pnpm dev:extension-app` — Concurrently starts the `app` backend and the extension dev build (auto-launches Chromium).
- `pnpm dev:desktop:ui` — Starts the `ui` Vite dev server and launches Electron against it (UI Fast Refresh; main-process edits still need a rebuild/restart).
- `pnpm dev:no-browser` — Same as `dev:extension-app` without launching Chromium.
- `pnpm dev:extension` / `pnpm dev:app` / `pnpm dev:vfs` — Run a single package in dev mode.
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

History favors Conventional Commits (`feat:`, `feat(scope):`, `docs:`, `refactor:`); follow that pattern with imperative subjects. Husky runs `lint-staged` (`eslint --fix`, `prettier --write`) on commit—keep commits clean. PRs should describe intent, link any OpenSpec change under `openspec/changes/`, list manual verification (e.g. `pnpm test`, extension reload steps), and include screenshots/GIFs for UI tweaks in `entrypoints/devtools-panel` or `entrypoints/options`.

## Data Safety

Debugging must never read or modify real data. Development and test work is confined to the `development` and `test` profiles (`pnpm dev:*`, `BMR_PROFILE=test` in tests, temporary `BMR_HOME` when needed). Do not touch `<home>/production`, `~/.vfs-workspace`, or the legacy Electron userData while debugging. Production access requires an explicit user request plus the double opt-in (`BMR_PROFILE=production` and `BMR_ALLOW_REAL_DATA=1`); if a command could affect production data, stop and ask first.

## Agent-Specific Instructions

Use Codex skills under `.codex/skills/` (especially the `openspec-*` flow) for proposing, applying, and archiving spec-driven changes. Do not reintroduce `.claude/` or `.agents/` directories—Codex is the only supported agent surface here.
