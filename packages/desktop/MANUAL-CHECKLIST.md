# Capture Browser — Manual Verification Checklist

Use this before a release. Automated checks are listed first; the manual section
covers target sites and OS-level behavior that cannot be fully asserted in CI.

## Automated

```bash
pnpm lint
pnpm test
pnpm format:check
pnpm --filter desktop check:tabs
pnpm --filter desktop check:app-tabs
pnpm --filter desktop check:omnibox
pnpm --filter desktop check:dock
pnpm --filter desktop check:agent-panel
pnpm --filter desktop check:agent-signin
pnpm --filter desktop check:agent-policy
pnpm --filter desktop check:identity
```

For real Ollama runs (model must be installed):

```bash
pnpm --filter desktop check:pi-host
pnpm --filter desktop check:pi-host:resume
pnpm --filter desktop check:pi-host:browser
pnpm --filter desktop check:pi-host:media
pnpm --filter desktop check:pi-host:fallback
```

## Packaged app

```bash
pnpm --filter desktop dist:mac:dir
open "packages/desktop/release/mac-arm64/Capture Browser.app"
```

Expected: window opens, start page loads, backend logs `WebSocket Server listening`
and `Media app started`, no `MODULE_NOT_FOUND` in the app log.

Signing/notarization require Developer ID credentials; verify
`codesign --verify --deep --strict "Capture Browser.app"` and
`spctl -a -vv "Capture Browser.app"` on a signed artifact.

## Manual

### Navigation and sections

- [ ] Launch: the left rail shows 首页 / 媒体库 / 下载 / 设置 and 首页 is active.
- [ ] Collapse/expand the rail; content reflows and never overlaps the rail; the state persists after restart.
- [ ] Open several page tabs in 首页; switch to 媒体库 and back; the tabs and active page are preserved without reloading.
- [ ] 媒体库 renders the masonry grid full-bleed with no console left menu.
- [ ] 设置 shows AI settings and the 桌面 card (session, launch-at-login, backend restart) on one page.
- [ ] 下载 shows the download manager; cancelling/completing a download updates the list.
- [ ] In a non-Home section there is no address bar, tab strip, or Capture toggle.
- [ ] The Chat toggle is at the top-right and works in every section; the Chat column persists across section switches.
- [ ] Capture panel is only available in 首页; switching to a section hides it while an in-flight capture keeps running.
- [ ] Entering a URL while a section is active switches back to 首页 and opens a page tab.
- [ ] Omnibox: typing a phrase searches Google; `localhost:3000` opens over http; typing a visited URL or an open tab shows a suggestion; Up/Down + Enter works; Tab accepts inline completion; Shift+Delete removes a history row; the page does not resize or reflow while the dropdown is open; confirming an IME composition with Enter does not navigate or query suggestions.
- [ ] Omnibox editing: Backspace deletes the selected inline-completion suffix and then typed characters one by one, without the suggestion re-selecting the suffix or restoring the current URL; typing afterward re-enables inline completion.
- [ ] Restart: the last active section and rail state restore; browser tabs restore under 首页; previous history suggestions appear in the omnibox.

### Login and shared session

- [ ] Open a target site (e.g. Douyin) in a page tab and sign in.
- [ ] Ask the Copilot to use the signed-in page; it operates the same active tab and does not ask for the password again.
- [ ] Start a Copilot run; it does not ask for the password again.
- [ ] Switch Agent profile to 独立会话; shared login is not present; run can log
      in separately; switching back restores the shared session.
- [ ] 清除共享登录 clears page and shared-agent cookies; both ask to sign in.

### Browser identity and verification

- [ ] `pnpm --filter desktop check:identity` passes: the UA contains `Electron/`, the
      `navigator.userAgentData` / language getters are native, client hints show Chromium
      (no `Google Chrome` brand), and shared/isolated partitions match.
- [ ] Open a Cloudflare-protected target such as `https://sidhub.cc/`. A managed challenge
      is expected; the app must not rewrite the UA/client hints or claim to pass it.
- [ ] The verification takeover prompt remains available; if the challenge cannot be
      completed in the Electron browser, use the Chrome extension.
- [ ] An ordinary site still navigates, renders, and captures normally.

### Capture

- [ ] Right-click an image → save; file/thumbnail appears in Media Library.
- [ ] Scan current page, multi-select, save; thumbnails and counts are correct.
- [ ] Start a capture session on an image page; captured media ingests.
- [ ] On a video page, verify re-download and buffer-only modes, gap fill, and a
      playable final MP4 with a poster.
- [ ] Stop capture; no further events are recorded.

### Agent

- [ ] Ollama available: banner shows `Ollama · <model>`; a run navigates,
      observes, lists candidates, saves media, and completes.
- [ ] Ollama unavailable: degraded banner appears; rule fallback still completes
      a run; `重新检测` updates the banner.
- [ ] Pause: active action stops; resume continues; active time excludes the pause.
- [ ] Takeover: run becomes 等待接管 in the chat, the controlled tab is focused,
      badge shows `!`; after login/verification, Resume continues.
- [ ] Typing/clicking in the controlled tab pauses for takeover.
- [ ] Sending a second chat message while running queues it; “中断并发送” stops
      the old run and starts the new one.
- [ ] Stop and failed tool paths produce terminal status and a failed system step.
- [ ] Event stream/history detail show decisions, reason, confidence, counts,
      limits, and redacted data.
- [ ] Launch with an interrupted run: panel offers Resume; no auto-resume.
- [ ] Dock badge: `●`/saved count while running, `Ⅱ` paused, `!` waiting; clears.

### Tabs and browser shell

- [ ] - creates a tab; clicking switches; middle-click/× closes; the last page and
    Agent tab cannot be closed.
- [ ] ⌘T/⌘W work while focus is in the shell.
- [ ] Download a file: progress, cancel, open, show in Finder, clear completed.
- [ ] A site requests camera/mic/notifications: full-page Allow/Deny overlay covers
      content; decision persists for the origin; deny/Escape/timeout restores page.
- [ ] Chat/Capture toggles are in the global top-right; Chat opens and Capture is
      collapsed by default. Toggle both, restart, and verify the state persists.
- [ ] Open Capture over a page with bottom-anchored content: the page does not
      reflow or resize, and the panel floats over the content area.
- [ ] With Chat open, the floating Capture panel stops before the Chat column and
      does not cover the composer.
- [ ] Switch page/app tabs and resize the window while Capture is open: the panel
      stays anchored to the bottom of the content area and above the page.
- [ ] Trigger a camera/mic permission prompt while Capture is open: the modal
      covers the panel; after Allow/Deny the panel returns above the page.
- [ ] Copilot renders as React bubbles with a Sender composer, welcome/prompts,
      ThoughtChain tool activity, and legacy runs; no blank panel or unstyled buttons.
- [ ] ⌘F opens find, highlights matches, counts update, Enter/Shift+Enter navigate,
      Escape/× closes.
- [ ] ⌘+/⌘−/⌘0 and toolbar buttons change page zoom; each tab keeps its own zoom.
- [ ] Right-click page: links, media save, copy/paste, back/forward/reload, inspect
      element, devtools.
- [ ] Force a renderer crash (DevTools/`chrome://crash` or test hook); the tab view
      reloads the last URL and remains usable.
- [ ] Open several tabs, quit, relaunch: page URLs, active page, and Agent focus
      restore; unsafe/file URLs are skipped.

### Media protocol

- [ ] Media Library thumbnails and detail images load via `media://` (DevTools
      Network shows the custom scheme, not `localhost:18766`).
- [ ] Video preview seeks (Range requests) and sends `If-None-Match` (304).
- [ ] Download original uses the desktop save dialog and produces a valid file.

### Packaging and update

- [ ] Desktop settings app tab toggles launch at login; unsigned dev builds may
      refuse (UI reverts with an error). Signed builds register the login item.
- [ ] No Options/Media Library BrowserWindow appears from any menu or button.
- [ ] Menu bar icon shows the app; Show window, New Tab, Agent pause/resume/stop,
      and Quit work.
- [ ] With a test generic feed and `CAPTURE_BROWSER_UPDATE_URL`, a higher version
      downloads and installs on quit.

## 2026-12-01 build verification

- [x] Unsigned arm64 dmg/zip built with electron-builder.
- [x] Packaged app smoke: backend WebSocket/HTTP ready, media app started, no
      `MODULE_NOT_FOUND`.
- [x] Packaged app Copilot end-to-end: sent a chat message through the real
      renderer → CopilotManager → Pi/Ollama → assistant reply and tool cards;
      the run completed with a persisted turn.
- [ ] Signed/notarized artifact and update feed (requires credentials/hosting).
