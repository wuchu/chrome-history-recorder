# Capture Host Checklist (Phase 1)

## Automated

- [x] `pnpm --filter desktop build`
- [x] Root Vitest: 32 desktop tests across filters, ledger, session store, sink,
      pairing, FFmpeg mux, and IPC validation

## Local end-to-end (test server)

Setup:

```bash
pnpm --filter desktop test-server
pnpm --filter desktop start:debug
```

Open `http://127.0.0.1:8899/`.

- [x] Image capture: 1 saved + 3 duplicates for four requests of the same PNG
- [x] `buffer-only` progressive `av` video: saved
- [x] `buffer-only` separate MSE tracks: video 283,757 B + audio 194,027 B
- [x] Gap fill: missing range 184,320–262,143 filled (77,824 B)
- [x] Mux: 481,263 B; FFmpeg probe shows H.264 + AAC, 12 s
- [x] `re-download` progressive video: `video-saved`, 481,263 B
- [x] `re-download` separate MSE tracks: downloaded and muxed
- [x] One-shot scan: 4 candidates; saving a selected candidate returns the
      expected saved/duplicate result
- [x] `ERR_ABORTED` media requests are recorded as `video-aborted` and do not
      increment the failure counter

## Real Douyin (logged-in session reused from the spike profile)

Launch:

```bash
cd packages/desktop
./node_modules/.bin/electron . --remote-debugging-port=9444 \
  --user-data-dir="$HOME/Library/Application Support/capture-browser-spike"
```

- [x] The Douyin video page loads logged in and the video plays
- [x] Image capture: 41 images saved
- [x] `re-download`: video track 42,841,886 B, audio track 1,143,625 B
- [x] Mux: 44,065,453 B
- [x] FFmpeg probe: HEVC 1920×1080 + HE-AAC stereo, 2:57
- [ ] `buffer-only` on a real short video (re-download was used for reliability)
- [ ] Long-video policy (100 MB+)

## Backend integration

- [x] `pnpm --filter desktop rebuild:electron` + `check:native`: Electron ABI alias loads
- [x] `packages/app` runs in a utilityProcess on 18765/18766
- [x] Existing `/Users/wuchu/.vfs-workspace` opens with 8,637 files
- [x] Media library window lists 60 files and loads thumbnails
- [x] Capturing the test PNG uploads it through `POST /upload`; library total 8,637 → 8,638
- [x] Backend `file:captured`/`queue:updated` events reach the cockpit and refresh the library
- [x] Restart changed the backend PID and reopened the same workspace
- [x] Quit left no listeners on 18765/18766
- [x] Reuse the full Options React UI over `options://` with a `chrome.*` shim
- [x] Console navigation: overview, media library (8,638 items), tags, tasks, settings
- [x] Media library thumbnails load from the desktop backend (first image 320px)
- [x] Tasks tab shows archive and AI queue data from the backend
- [x] Settings tab shows Ollama, video config, theme, and `/Users/wuchu/.vfs-workspace`

## Shared session

- [x] Shared page and shared agent view both see `desktop_probe=shared`
- [x] Isolated agent (`isolated-<id>`) has no shared cookie
- [x] Switching back to shared gives the agent the shared cookie again
- [x] Clear shared login removes the cookie from the page and the shared agent
- [x] A persistent `desktop_login=persist` cookie survived an app restart
- [x] Diagnostic redaction: URLs lose query/fragment; cookie/auth headers and
      password/token keys are replaced in session events, backend events, and logs

## Notes

- Track pairing key: page URL + start-time window (10 s), with a 30 s unpaired
  timeout. This is a heuristic; multi-video pages may need a stronger key.
- The file sink writes to `app.getPath('userData')/captures`. VFS upload is
  task 4.2.
- The muxer uses `ffmpeg -c copy`, so HEVC/AVC + AAC are not re-encoded.
- Individual tracks are retained if muxing fails or a counterpart never
  arrives.
