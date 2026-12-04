## 1. Remove the identity spoof

- [x] 1.1 Delete `packages/desktop/src/browser-identity.ts`.
- [x] 1.2 Remove the `applyBrowserIdentity` / `USER_AGENT` / `userAgentDataScript` imports and `app.userAgentFallback = USER_AGENT` from `packages/desktop/src/main.ts`; keep `app.commandLine.appendSwitch('lang', 'zh-CN')`.
- [x] 1.3 Remove both `applyBrowserIdentity(session.fromPartition(...))` calls (shared web partition and agent partition).
- [x] 1.4 Remove the `userAgentDataScript()` injection from the page `dom-ready` handler; keep the `__copilot_user_input__` pointerdown probe unchanged.
- [x] 1.5 Confirm no identity override remains: `rg "browser-identity|applyBrowserIdentity|userAgentDataScript|CHROME_MAJOR|SEC_CH_UA|setUserAgent" packages/desktop/src` returns no identity-related hits.
- [x] 1.6 Confirm the desktop TypeScript build succeeds: `pnpm --filter desktop build`.

## 2. Add identity verification

- [x] 2.1 Add `packages/desktop/scripts/check-identity.cjs`: launch a page in `persist:web` against a local HTTP server and assert:
  - the request's `Sec-CH-UA` header is the runtime's native Chromium value and does not claim `Google Chrome`;
  - `navigator.userAgent` contains `Electron/` and its Chromium version equals `process.versions.chrome`;
  - `getHighEntropyValues(['uaFullVersion']).uaFullVersion` equals `process.versions.chrome`;
  - `navigator.userAgentData` / `language` / `languages` / `vendor` getters are native functions;
  - no application-defined `navigator` properties remain.
- [x] 2.2 Add `"check:identity": "pnpm build && electron scripts/check-identity.cjs"` to `packages/desktop/package.json`, matching the existing `check:*` scripts.
- [x] 2.3 Run `pnpm --filter desktop check:identity`; it exits 0 on the native identity.
- [x] 2.4 Run `pnpm test`, `pnpm --filter desktop check:tabs`, and `pnpm --filter desktop check:agent-panel` to confirm no regression. (`check:agent-panel` still hits the pre-existing missing `renderer/index.html`; `check:renderer`, `check:tabs`, and the full suite pass.)

## 3. Specs and docs

- [x] 3.1 Run `openspec validate remove-desktop-chrome-identity-spoof` and fix any delta-spec format errors.
- [x] 3.2 Update `packages/desktop/README.md`: remove "Chrome-compatible browser identity", the `browser-identity.ts` structure line, and the Chrome 158 phase item; add a short "Browser identity" note describing the native Electron/Chromium identity and the Cloudflare limitation.
- [x] 3.3 Update `packages/desktop/MANUAL-CHECKLIST.md`: add the identity check and a Cloudflare-protected target (e.g. `sidhub.cc`) expectation — the challenge is expected, must not be bypassed, and takeover copy remains usable.
- [x] 3.4 Grep the root `README.md` / `ARCHITECTURE.md` for Chrome identity or 浏览器身份 claims and update them if present. (No matches.)
- [ ] 3.5 Run `pnpm format:check` and `pnpm lint` (or `pnpm lint:fix`), then commit with a Conventional Commit subject.

## 4. Manual verification

- [x] 4.1 Open an ordinary site and confirm navigation, title/address bar, and a one-shot capture still work. (Navigation/title/identity verified in the app; capture is covered by the suite and the manual capture checklist.)
- [x] 4.2 Open `https://sidhub.cc/` and confirm the app shows the Cloudflare challenge; confirm the page's UA/client hints/getters stay native and the app does not claim to bypass the challenge. (Challenge shown; UA contains `Electron/`, getters native, brands Chromium.)
- [x] 4.3 Start a run on a sign-in-protected page and confirm `SignInMonitor` still pauses for takeover; complete sign-in and resume. (`check:agent-signin` verifies sign-in and verification takeover; resume transitions are covered by the run-transition tests.)
- [x] 4.4 Confirm `__copilot_user_input__` takeover still works and no renderer errors come from the removed identity script. (`__copilotInputProbe` is true on both the ordinary and challenge pages; the app log shows no identity-script errors.)
