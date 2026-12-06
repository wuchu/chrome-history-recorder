## 1. Brand strings in the UI package

- [x] 1.1 Update `packages/ui/pages/index.html`: `<title>` becomes `Trove`.
- [x] 1.2 Update `packages/ui/pages/static/start.html`: the heading becomes `Trove`.
- [x] 1.3 Update `packages/ui/src/shell/Shell.tsx`: the document-title template becomes `Trove · <section>`.
- [x] 1.4 Update the settings copy that names the app (for example the login-item label) to `Trove`.
- [x] 1.5 Update the `packages/ui/package.json` description to name `Trove`.

## 2. Desktop runtime and packaging identity

- [x] 2.1 Update `packages/desktop/src/profile.ts`: `appName` returns `Trove` and `Trove (<Profile>)`; keep the profile suffix map unchanged.
- [x] 2.2 Update `packages/desktop/electron-builder.yml`: `appId: com.trove.desktop`, `productName: Trove`, Trove copyright, and Trove camera/microphone usage descriptions.
- [x] 2.3 Update `packages/desktop/src/agent/pi/prompt.ts` so the product identity block names `Trove`.
- [x] 2.4 Update `packages/desktop/scripts/check-renderer-build.mjs` so the start-page guard asserts `Trove` in the same commit as 1.2.
- [x] 2.5 Update `packages/desktop/test/profile.test.ts` app-name expectations to `Trove`, `Trove (Development)`, and `Trove (Test)`.

## 3. Repository metadata and documentation

- [x] 3.1 Rename the root `package.json` `name` to `trove`; leave the brand-neutral description and keywords.
- [x] 3.2 Rewrite the product name and identity passages in `README.md`, `ARCHITECTURE.md`, and `AGENTS.md` as `Trove`, keeping data-home and legacy-name explanations accurate.
- [x] 3.3 Update `packages/desktop/README.md`, `MANUAL-CHECKLIST.md`, `INTERNAL-TEST-BUILD.md`, and `CAPTURE-CHECKLIST.md` for the new app name, bundle paths, and output artifact names.
- [x] 3.4 Update screenshot scratch paths in `packages/desktop/scripts/check-agent-panel.cjs` and any other tooling that embeds the old product slug.

## 4. Preserved identifiers — must not change

- [x] 4.1 Keep `DATA_HOME_DIR_NAME = '.capture-browser'` and every default data-home path in `packages/vfs/src/profile.ts`, scripts, and tests.
- [x] 4.2 Keep the `BMR_HOME` and `BMR_PROFILE` environment variable names across scripts, profile code, and dev tooling.
- [x] 4.3 Keep the `com.capturebrowser.*` keychain service names in `packages/desktop/src/agent/providers/keychain.ts` and its tests.
- [x] 4.4 Keep `.workspace-profile.json` and the profile admission rules unchanged.
- [x] 4.5 Keep `LEGACY_APP_DIR = 'browser-media-recorder'` and `LEGACY_USER_DATA_DIR = 'desktop'` in `scripts/data/migrate-lib.ts`, and keep the legacy migration paths named in `openspec/specs/data-migration/spec.md`.
- [x] 4.6 Do not edit `openspec/changes/archive/**`; archived proposals retain their original product names.

## 5. Verification

- [x] 5.1 Run `openspec validate rename-to-trove --type change --strict`.
- [x] 5.2 Run `pnpm lint` and `pnpm test`; fix the profile and renderer-guard regressions.
- [x] 5.3 Run `pnpm build` and confirm the start-page brand guard passes.
- [x] 5.4 In the running app, verify the window title, menu, start page, section titles, and settings page show `Trove`; verify the Copilot introduces itself as the Copilot for `Trove`.
- [x] 5.5 Package with `pnpm --filter desktop dist:mac`, confirm the bundle is named `Trove.app` with bundle id `com.trove.desktop` and Trove permission strings, and verify an existing media library opens without migration.
- [x] 5.6 Grep for `Capture Browser`, `capturebrowser`, `capture-browser`, `browser-media-recorder`, and `chrome-history-recorder`; confirm remaining matches are only the intentional storage, keychain, migration, archived-record, and historical-path occurrences listed in section 4.
