## ADDED Requirements

### Requirement: Generated build outputs are not tracked

Version control SHALL track source and build configuration only, not generated native or JavaScript build output. Native addon compilation products and package `dist/` trees SHALL be regenerable from the documented `pnpm build` / `pnpm build:native` commands and SHALL NOT appear in `git ls-files`.

#### Scenario: Native addon build tree is untracked

- **WHEN** developers run `git ls-files packages/desktop/native`
- **THEN** the output contains `binding.gyp` and the addon source only
- **AND** it does not contain `build/Makefile`, `build/config.gypi`, `*.o`, or `*.node` artifacts

#### Scenario: Package dist trees are untracked

- **WHEN** developers run `git ls-files 'packages/*/dist/**'`
- **THEN** the output is empty
- **AND** `pnpm build` recreates the `vfs`, `ai`, and `app` `dist` trees used by the desktop host

#### Scenario: Rebuilding leaves the working tree clean

- **WHEN** a developer runs `pnpm build` in a clean checkout on macOS
- **THEN** `git status` does not list generated binaries or `dist` files as modified or untracked

### Requirement: Workspace dependency manifests list only imported packages

Package manifests SHALL declare dependencies that the package itself imports or runs. Renderer-only libraries SHALL live in `packages/ui` rather than in the Electron host package.

#### Scenario: Desktop host manifest excludes renderer-only dependencies

- **WHEN** developers inspect `packages/desktop/package.json`
- **THEN** `antd`, `@ant-design/x`, `react`, `react-dom`, `vite`, and `@vitejs/plugin-react` do not appear in its `dependencies` or `devDependencies`
- **AND** `packages/ui/package.json` still declares the renderer libraries it imports
- **AND** `pnpm build` and `pnpm test` succeed after the manifest change

### Requirement: Superseded modules and experiment code are removed

Dead modules, compatibility shims with no production importer, dead exported constants, and the completed spike experiments SHALL be removed rather than kept in the tree. Exported declarations that are used only within their defining module SHALL NOT carry an `export` keyword; the declared public entry surfaces (`packages/vfs/src/lib.ts`, `packages/desktop/src/ipc/contract.ts`, and package `index.ts` files) are exempt.

#### Scenario: Dead and superseded source files are absent

- **WHEN** developers inspect `packages/ui/src/components` and `packages/ui/src/console`
- **THEN** `AppTooltip.tsx`, `PageBits.tsx`, and `console/theme-mode.ts` do not exist
- **AND** the console runtime test imports theme helpers from `src/theme/mode.ts`
- **AND** `packages/app/src/event-coalescer.ts` and its test file do not exist

#### Scenario: Dead exported constants are absent

- **WHEN** developers inspect `packages/desktop/src/window/layout.ts` and `packages/ui/src/theme/mode.ts`
- **THEN** `CHAT_WIDTH`, `SIDEBAR_WIDTH`, and `CONSOLE_THEME_KEY` are not exported
- **AND** `pnpm build` reports no missing imports

#### Scenario: Module-local helpers are not exported

- **WHEN** developers scan `packages/*/src` for declarations whose only references are inside their own file
- **THEN** those declarations do not carry an `export` keyword
- **AND** the public entry surfaces (`vfs/src/lib.ts`, `desktop/src/ipc/contract.ts`, package `index.ts` files) are unchanged

#### Scenario: Spike experiments are removed with their instructions

- **WHEN** developers inspect `packages/desktop`
- **THEN** no `spike/` directory exists
- **AND** `packages/desktop/package.json` defines no `spike:*` scripts
- **AND** `packages/desktop/README.md` contains no instructions to run those scripts

### Requirement: Active guidance and ignore rules match the repository

Repository guidance and ignore metadata SHALL reference only directories and packages that exist in the current workspace.

#### Scenario: Agent guidance points at the active skill directory

- **WHEN** developers read `AGENTS.md`
- **THEN** its skill references point at `.qoder/skills/`
- **AND** only one agent command/skill directory (`.qoder/`) is tracked by git

#### Scenario: Ignore rules reference current packages

- **WHEN** developers read `.gitignore`
- **THEN** it contains no ignore entry for a package that no longer exists (such as `packages/proxy/`)
- **AND** it covers the untracked native addon build tree, package `dist` trees, and the removed spike tree
