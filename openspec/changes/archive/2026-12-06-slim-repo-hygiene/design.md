## Context

A repository-wide scan of the current tree (1,593 tracked files) found maintenance weight that the shipped desktop-only architecture no longer needs:

- 161 tracked build artifacts: `packages/desktop/native/window-order/build/**` (11 files, 391 KB, including `window_order.node` which is currently modified in the working tree), `packages/{ai,app,vfs}/dist/**` (128 files, 719 KB), and `packages/desktop/spike/**` (22 files, 278 KB).
- Four dead or superseded source files (`ui/src/components/AppTooltip.tsx`, `ui/src/components/PageBits.tsx`, `ui/src/console/theme-mode.ts`, `app/src/event-coalescer.ts`), two empty source directories, and a duplicate `.claude/` agent directory that is byte-equivalent to `.qoder/`.
- 269 exported symbols with zero references anywhere in the repository (desktop 220, ui 81, app 34, vfs 17), most of them internal helpers/types that only needed to stay module-local.
- Six `packages/desktop` devDependencies (`antd`, `@ant-design/x`, `react`, `react-dom`, `vite`, `@vitejs/plugin-react`) that the host never imports; the renderer is owned and built by `packages/ui`.
- Stale metadata: a `.gitignore` entry for the removed `packages/proxy/`, and `AGENTS.md` skill paths pointing at `.codex/skills/` which does not exist.

Important constraint: the working tree currently contains unrelated in-progress automation changes (modified `packages/desktop/src/automation/**`, `run-store.ts`, `AutomationsPage.tsx`, their tests, two spec files, and an untracked archived change). Cleanup work must not stage or commit those paths.

## Goals / Non-Goals

**Goals:**

- Remove dead code, experiment trees, and duplicate agent assets with zero runtime behavior change.
- Stop tracking regenerable build output so `git status` stays clean after builds.
- Make dependency manifests and repository metadata describe the current workspace.
- Land the work as small, independently revertable commits, each verified with lint/test/build.

**Non-Goals:**

- No application feature, IPC contract, or protocol changes.
- No pruning of the OpenSpec archive screenshots (~7.4 MB) or older change records.
- No rewrite of `ARCHITECTURE.md` or the desktop phase-log README sections beyond removing instructions for deleted spike scripts.
- No consolidation of duplicated cross-package helpers (`asRecord`, `isHttpUrl`, `errorMessage`, etc.).
- No pruning of the 83 exports that are referenced only by tests; they remain test-visible.

## Decisions

### D1: `git rm --cached` for build output, not file deletion

Untrack native build products and package `dist/` with `git rm --cached -r`, keep the files on disk, and add ignore rules. This preserves local builds while removing them from history going forward.

- Alternative: delete the directories outright. Rejected because it forces a rebuild immediately and offers no extra repository benefit.
- Alternative: leave tracking and rely on a pre-commit hook. Rejected; hooks do not stop accidental `git add` in this repo's workflow.

### D2: Remove the spike tree with its scripts and README block

`spike/pi-agent` and `spike/chat-host` were investigation harnesses for Pi and the chat sidecar. Both capabilities now live in `packages/desktop/pi-worker/` and `packages/desktop/src/chat-host/`. The spike tree is deleted, the seven `spike:pi*` scripts are removed, and the `packages/desktop/README.md` P6.0 command block that points at them is removed.

- Alternative: keep the spike as documentation. Rejected: git history preserves it, and stale commands in the README are an active trap.
- Alternative: ignore the spike's build output only. Rejected: the source harnesses are equally obsolete.

### D3: Export pruning drops keywords, keeps public surfaces

Only symbols with zero references anywhere in the repository lose their `export` keyword; genuinely unused constants (`CHAT_WIDTH`, `SIDEBAR_WIDTH`, `CONSOLE_THEME_KEY`) are deleted. Public entry surfaces stay untouched: `packages/vfs/src/lib.ts`, `packages/desktop/src/ipc/contract.ts`, package `index.ts` files, and anything consumed through the package `exports` map.

- Alternative: delete every unreferenced declaration. Rejected: many are used inside their own module and only the keyword is redundant.
- Alternative: skip export hygiene entirely. Rejected: it is the second-largest source of dead API surface after the build artifacts.

### D4: Delete `.claude/` and keep `.qoder/`

`.claude/` duplicates `.qoder/` with only quoting differences, and `AGENTS.md` explicitly forbids reintroducing it. `.qoder/` is the skill directory this environment actually loads.

- Alternative: keep both in sync. Rejected: guaranteed drift.
- Open item: `AGENTS.md` currently describes Codex as the only agent surface while the tracked directory is `.qoder/`; this change only fixes the paths, not the product narrative.

### D5: Remove renderer-only devDependencies from the desktop package

The desktop host builds with `tsc` only and delegates renderer builds to `pnpm --filter ui build`; it has no Vite config and imports none of the six packages. Removing them narrows the Electron host's dependency surface.

- Risk control: `pnpm install` must change only those lockfile entries, then `pnpm build` and `pnpm test` must pass.

### D6: Four path-scoped commits

1. P0 dead code, empty dirs, `.claude`, ignore/guidance fixes.
2. P1 untrack build output and remove the spike tree, scripts, and README block.
3. P2a desktop devDependency pruning + lockfile.
4. P2b export hygiene (per package if useful).

Each commit stages only the paths it names; the in-progress automation edits and the untracked archived change stay untouched.

## Risks / Trade-offs

- [Fresh clone cannot run `electron .` before building] → The documented entry points already build first (`pnpm dev` runs `dev:setup` + `build:app`; `pnpm start` runs `pnpm build`). Note the requirement in the commit message.
- [Native addon rebuild needs the node-gyp toolchain] → `dev:electron` and `build` already run `build:native` on macOS; non-macOS machines skip the addon. No new toolchain requirement.
- [Export pruning breaks a test import or a package consumer] → Run `pnpm lint`, `pnpm test`, and `pnpm build` after each commit; any test-only reference is restored or the test import is updated. Public entry surfaces are excluded by rule.
- [Dependency removal surprises a transitive consumer] → pnpm's isolated layout means `packages/ui` keeps its own declarations; verify the lockfile diff is limited to the six removals.
- [Removing `.claude/` breaks a user's Claude Code workflow] → Reversible with git; this repository's supported surface is `.qoder/` (and the forbidden list in `AGENTS.md` names `.claude` explicitly).
- [Dirty working tree mixes into cleanup commits] → All commits use explicit path lists; `git status` is re-checked before each commit.

## Migration Plan

No runtime migration. Rollback is commit-level `git revert`; untracked artifacts return with `git checkout <parent> -- <paths>` if ever needed. Local build output is never deleted by the change, so rollback does not require a rebuild.

## Open Questions

- Should the 83 test-only exports be collapsed too? Recommendation: no — tests legitimately use them, and removing them expands the blast radius for little gain.
- Should `AGENTS.md` keep the Codex narrative or be retitled to match `.qoder/`? Recommendation: only fix the paths in this change; revisit agent-surface wording separately.
