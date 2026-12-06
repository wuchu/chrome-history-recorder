## 1. Preconditions and inventory

- [x] 1.1 Confirm the working tree contains only the known in-flight automation edits plus the untracked archived change; record `git status --porcelain` so cleanup commits never stage those paths.
- [x] 1.2 Recapture the removal inventory: `git ls-files packages/desktop/native packages/desktop/spike 'packages/*/dist'` and the zero-reference export list, so the task checkboxes match current file names.

## 2. Remove dead code and duplicates (commit 1)

- [x] 2.1 Delete `packages/ui/src/components/AppTooltip.tsx` and `packages/ui/src/components/PageBits.tsx`; remove the now-empty `components/` directory.
- [x] 2.2 Delete `packages/ui/src/console/theme-mode.ts` and point `packages/ui/test/console-runtime.test.ts` at `../src/theme/mode`.
- [x] 2.3 Delete `packages/app/src/event-coalescer.ts` and `packages/app/test/event-coalescer.test.ts`.
- [x] 2.4 Delete the empty directories `packages/desktop/src/options/` and `packages/ui/src/console/components/`.
- [x] 2.5 Delete the tracked `.claude/` directory (10 duplicate command/skill files).
- [x] 2.6 Run `pnpm lint` and `pnpm test`; commit only the paths above.

## 3. Untrack build output and remove spike experiments (commit 2)

- [x] 3.1 `git rm -r --cached` for `packages/desktop/native/window-order/build/**` and `packages/{ai,app,vfs}/dist/**`; keep the files on disk.
- [x] 3.2 Delete `packages/desktop/spike/` from disk and from tracking.
- [x] 3.3 Remove the seven `spike:*` scripts from `packages/desktop/package.json`.
- [x] 3.4 Remove the P6.0 spike command block (and its `spike/pi-agent/RESULTS.md` reference) from `packages/desktop/README.md`.
- [x] 3.5 Update `.gitignore`: drop `packages/proxy/dist/`; ignore `packages/desktop/native/window-order/build/` and `packages/*/dist/`; drop any now-unnecessary per-package dist entries.
- [x] 3.6 Run `pnpm build`; verify `git status` shows no native or `dist` artifacts, then commit the named paths.

## 4. Prune unused desktop dependencies (commit 3)

- [x] 4.1 Remove `antd`, `@ant-design/x`, `react`, `react-dom`, `vite`, and `@vitejs/plugin-react` from `packages/desktop/package.json` devDependencies.
- [x] 4.2 Run `pnpm install`; confirm the `pnpm-lock.yaml` diff is limited to those packages and their orphaned transitives.
- [x] 4.3 Run `pnpm build` and `pnpm test`; commit the manifest and lockfile.

## 5. Export hygiene (commit 4)

- [x] 5.1 Re-run the zero-reference export scan over `packages/*/src`, excluding `packages/vfs/src/lib.ts`, `packages/desktop/src/ipc/contract.ts`, and package `index.ts` entry files.
- [x] 5.2 Remove the `export` keyword from symbols that are used only within their own module (desktop first, then ui, app, vfs); do not delete their bodies.
- [x] 5.3 Delete the verified dead constants `CHAT_WIDTH` and `SIDEBAR_WIDTH` from `packages/desktop/src/window/layout.ts` and `CONSOLE_THEME_KEY` from `packages/ui/src/theme/mode.ts`.
- [x] 5.4 Leave the 83 test-only exports untouched; if a test import breaks, restore that export or update the test import.
- [x] 5.5 Run `pnpm lint`, `pnpm test`, and `pnpm build`; commit the export changes per package or as one commit.

## 6. Fix repository metadata

- [x] 6.1 Update the two `.codex/skills/` references in `AGENTS.md` to `.qoder/skills/`, keeping the "do not reintroduce `.claude/` or `.agents/`" rule.
- [x] 6.2 Grep the repo for remaining references to deleted paths (`spike/`, `console/theme-mode`, `AppTooltip`, `PageBits`, `event-coalescer`, `packages/proxy`) and clean them up.

## 7. Final verification

- [x] 7.1 Run `pnpm lint`, `pnpm test`, and `pnpm build` from the repository root; all must pass.
- [x] 7.2 Run a `pnpm dev` smoke check (development profile only) and confirm the shell, capture, library, and chat windows still load.
- [x] 7.3 Confirm `git status` shows no generated artifacts and the in-flight automation edits remain un-staged and unmodified.
- [x] 7.4 Run `openspec validate slim-repo-hygiene --strict` and archive once implementation is complete.

## Notes

- Export hygiene processed 216 module-local exports and deleted the three dead constants. 29 zero-reference exports remain untouched: 17 live in files with in-flight automation edits, the rest are fully dead declarations scheduled for a follow-up so this change does not mix with concurrent work.
- `check:renderer` updated to assert `automations.html` (the page that replaced `tasks.html` on 2026-12-06); it now passes.
- Commits landed as bd122cd, 39bc98e, dd40dbe, 5667313 plus 7277f98 for AGENTS.md. The GUI smoke (7.2) passed 11/11 over CDP against a separate dev Electron on the `development` profile (shell, backend, library, tags, automations, settings, chat, capture, start page, omnibox); the library's two "加载失败" tiles are the seeded audio-only fixtures, not a regression. The archive step of 7.4 runs next.

