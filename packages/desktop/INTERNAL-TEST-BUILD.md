# Desktop internal test build

Internal test artifact for the macOS desktop app. Not a public release.

- **Version:** `0.1.3` (desktop package; the extension remains `0.5.0`)
- **Platform:** macOS arm64
- **Artifacts:** `packages/desktop/release/Capture-Browser-0.1.3-arm64.dmg` and
  `packages/desktop/release/Capture Browser-0.1.3-arm64-mac.zip`
- **Signing:** unsigned and not notarized

## Install

The app is not signed, so Gatekeeper will quarantine it after download. Either:

1. Right-click the app → **Open** → **Open** again, or
2. Remove the quarantine attribute:

   ```bash
   xattr -dr com.apple.quarantine "/Applications/Capture Browser.app"
   ```

Then launch **Capture Browser** normally.

## Data location

The packaged app always uses the `production` profile:

- Data home: `~/.capture-browser/production`
- Backups: no automatic backup is performed by the app; testers should not
  point this build at data they cannot lose.

Development profiles and the WebSocket/HTTP ports are unchanged. The backend
binds `127.0.0.1:18765` (WebSocket) and `127.0.0.1:18766` (HTTP).

## Copilot requirements

Copilot needs a reachable local Ollama instance:

```bash
ollama serve
ollama pull fredrezones55/Gemma-4-Uncensored-HauhauCS-Aggressive:e4b
```

The default agent model is
`fredrezones55/Gemma-4-Uncensored-HauhauCS-Aggressive:e4b`. Without Ollama the
Copilot shows the degraded banner and falls back to rule-based runs.

## Updates

Auto updates are disabled unless a feed URL is configured at build/launch time
(`CAPTURE_BROWSER_UPDATE_URL`). Internal testers must install new builds
manually.

## Known limitations

- Unsigned build: Gatekeeper prompts on first launch; no notarization.
- The default Electron icon is used when no 1024×1024 icon source is present in
  `packages/desktop/build/`.
- Version drift between desktop (`0.1.3`) and the Chrome extension (`0.5.0`) is
  expected.
- Public-release requirements (Developer ID signing, notarization, update feed)
  are tracked separately and are not part of this build.

## Verification record

Packaged smoke on 2026-12-04 against the `dist:mac:dir` build (macOS arm64,
isolated `BMR_HOME=/tmp/bmr-internal-smoke`):

- [x] Packaged app launches with the backend ready (WebSocket 18765 / HTTP 18766) and no `MODULE_NOT_FOUND`.
- [x] One image is saved and its thumbnail renders in the media library.
- [x] A Copilot message receives an assistant reply through the bundled Pi
      worker (`打包冒烟通过。` via the default Ollama model).
- [x] Chat history and saved media survive a quit/relaunch.

## Rollback

Reinstall the previous `0.1.2` build (its dmg/zip remain in `packages/desktop/release/`); the on-disk data layout is unchanged.
