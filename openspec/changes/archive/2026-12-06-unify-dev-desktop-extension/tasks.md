## 1. Full-stack dev command

- [x] 1.1 Rewrite the root `dev` script to run `dev:setup`, `build:app`, then one `concurrently` group with the UI dev server, extension dev build, and the UI-waiting Electron launcher
- [x] 1.2 Add a root `dev:debug` script that starts the same stack with the main inspector and renderer remote-debugging flags enabled
- [x] 1.3 Force `BMR_PROFILE=development` for the shared dev environment, `dev:extension`, and `dev:desktop:ui` so no dev build defaults to the production bridge port
- [x] 1.4 Add an opt-in flag path to the desktop Electron dev launcher that appends `--inspect=9229` and `--remote-debugging-port=9444` only when requested
- [x] 1.5 Remove the root `dev:extension-app` and `dev:no-browser` scripts

## 2. Retire no-browser mode

- [x] 2.1 Remove the extension `dev:no-browser` script and delete `packages/extension/scripts/print-instructions.mjs`
- [x] 2.2 Remove the `NO_BROWSER` branch from `packages/extension/wxt.config.ts` so `wxt dev` always launches Chrome
- [x] 2.3 Delete the retired capability spec folder `openspec/specs/dev-no-browser-mode`
- [x] 2.4 Confirm `dev:extension` is documented as requiring an already-running desktop bridge and still targets the development profile

## 3. Documentation and stale references

- [x] 3.1 Update the root `README.md` development section to describe `pnpm dev` as the full stack and remove `dev:extension-app`
- [x] 3.2 Update `packages/extension/README.md` to use `pnpm dev` and remove the no-browser/manual-panel instructions
- [x] 3.3 Update `AGENTS.md` package/command descriptions so the extension is a desktop bridge client, not an app-backend client
- [x] 3.4 Update `ARCHITECTURE.md` developer-tool references and any remaining pre-bridge command wording
- [x] 3.5 Replace `pnpm dev:extension-app` in `scripts/data/dev-seed.ts` and `scripts/data/migrate-lib.ts` error hints with the development desktop instance
- [x] 3.6 Trim `packages/extension/src/shared/profile.ts` to the build-profile type and `BUILD_PROFILE`, removing backend ports, VFS URLs, storage keys, and the 4403 close code

## 4. Automated checks

- [x] 4.1 Add a test that asserts the root script surface: `dev` starts setup/build/UI/extension, `dev:debug` exists, and `dev:extension-app` / `dev:no-browser` are absent
- [x] 4.2 Add a test or assertion that the extension package no longer defines `dev:no-browser`

## 5. Verification

- [x] 5.1 Run `pnpm --filter extension compile`, `pnpm build`, `pnpm test`, and `pnpm lint`
- [x] 5.2 With a temporary `BMR_HOME`, run `pnpm dev` and confirm Chrome loads the extension, the desktop bridge reports connected on 18778, and no standalone app listens on 9765/9766
- [x] 5.3 Confirm `pnpm dev` opens no 9229 or 9444 listener, then run `pnpm dev:debug` and confirm both debug ports respond
- [x] 5.4 Run `pnpm dev:desktop:ui` and confirm Electron starts without launching Chrome or the extension build
- [x] 5.5 Run `openspec validate unify-dev-desktop-extension`
- [x] 5.6 Accept a profile-marked development workspace whose setup-seeded config files predate the first `vfs.db`
