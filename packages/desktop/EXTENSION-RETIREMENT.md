# Chrome Extension Retention and Retirement

Capture Browser (Electron) and the standalone Chrome extension share `vfs`, `ai`,
and `app`. The desktop app is the current target; the extension remains for users
who need a browser-only workflow.

## Retain while any of these are true

- A supported capture, library, AI, or export workflow exists only in the
  extension.
- The desktop app cannot be installed/updated on a supported macOS version.
- Enterprise or remote-desktop users require Chrome-only deployment.
- The packaged desktop app still depends on the extension for core UI (Options).

## Retire when all of these are true

1. The packaged app covers capture sessions, one-shot capture, media library,
   AI classification/rename, search/export, trash/purge, and settings.
2. Shared-login and isolated-agent flows are documented and verified on target
   sites; no password/cookie import is required.
3. Packaging, signing, notarization, and auto-update have shipped for at least two
   stable releases.
4. A migration note explains how extension users move their workspace and how to
   keep using the same backend data.
5. No release-blocking extension-only bug remains open.
6. Product owner signs off on ending extension support.

## Retirement steps

1. Announce a deprecation window and freeze extension feature work except fixes.
2. Publish the final extension release pointing users to the desktop app.
3. Keep `packages/extension` buildable for the deprecation window; then remove the
   WXT entrypoints and manifest, retaining shared media URL helpers only if the
   desktop build still imports them.
4. Remove extension-only docs/CI and update `README.md` / `ARCHITECTURE.md`.
5. Archive this decision and the final extension package.

Until all criteria are met, extension changes must keep the shared `vfs`/`ai`/`app`
contracts compatible with the desktop app.
