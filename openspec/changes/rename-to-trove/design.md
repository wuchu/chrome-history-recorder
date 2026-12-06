## Context

The repository has three stale identifiers: the directory `chrome-history-recorder`, the root package `browser-media-recorder`, and the product name `Capture Browser`. They date from a Chrome-history and pure-recorder era; the current product is a desktop browser with a capture host, a media library, an AI Copilot, and automation tasks.

A rename touches three very different layers:

| Layer | Examples | Cost |
| --- | --- | --- |
| Brand | Titles, menu, docs, prompt, permission copy | Text edits, no runtime risk |
| Identity | `appId`, `productName`, keychain service names | Install identity and stored-secret continuity |
| Storage | `<home>/.capture-browser`, `BMR_HOME`, workspace markers | Migrating real user data |

The rename to **Trove** keeps the brand and bundle identity moving while freezing storage and credential namespaces.

## Goals / Non-Goals

**Goals:**

- Present one consistent product name, `Trove`, on every user-visible and developer-facing surface.
- Move the packaged bundle to `appId com.trove.desktop` and `productName Trove`.
- Keep existing installations' media libraries and cloud credentials usable with zero migration.
- Keep historical records (archived OpenSpec changes, legacy migration source names) truthful and untouched.

**Non-Goals:**

- Renaming the data home, `BMR_*` environment variables, workspace marker file, or keychain service names.
- Redesigning the icon or the visual identity mark. The current mark (viewfinder, play glyph, recording dot) still describes the capture product; a Trove-specific mark is a separate branding decision.
- Renaming the internal workspace packages `desktop`, `ui`, `app`, and `vfs`.
- Rewriting archived OpenSpec proposals or their embedded legacy names.
- Any change to capture behavior, storage layout, ports, or profile isolation.

## Decisions

### D1: Rename brand and bundle identity, freeze storage and credentials

Brand strings and the bundle identifier move to Trove in this change. Storage and credential identifiers do not. The split follows blast radius: brand edits are reversible text, while changing the data home or keychain namespace forces a production data migration and invalidates stored API keys for no user-visible benefit—neither name appears in the UI.

### D2: Keep `com.capturebrowser.*` keychain services

Agent provider secrets are stored under keychain service names such as `com.capturebrowser.pi.provider`. Renaming them would silently orphan every stored cloud key and force users to re-enter secrets. The service namespace is an internal stable identifier, not branding, so it stays.

### D3: Accept the new install identity

Changing `appId` from `com.capturebrowser.desktop` to `com.trove.desktop` makes the new build a distinct macOS application: the old bundle is not overwritten, Dock entries can coexist, and camera/microphone permissions are requested again. This is acceptable because builds are unsigned internal artifacts, signing and auto-update are deferred, and a clean identity avoids reusing a name the project is retiring. The internal build notes explain the manual removal step.

### D4: Preserve legacy migration identifiers

`scripts/data/migrate-lib.ts` defines `LEGACY_APP_DIR = 'browser-media-recorder'` and `LEGACY_USER_DATA_DIR = 'desktop'`; the data-migration spec names the same legacy config location. These describe where old data lives, not what the product is called, so they are neither renamed nor "fixed" during the text sweep. Archived OpenSpec changes are historical records and are not rewritten.

### D5: Product name is `Trove`, not `Trove Browser`

The app's context already establishes that it is a browser. A single short noun gives a cleaner menu-bar, window, and bundle name, and keeps room for "Trove Library" / "Trove Copilot" phrasing.

### D6: Update the build guard in the same change

`packages/desktop/scripts/check-renderer-build.mjs` asserts that the built start page contains the product name. Its literal must change together with `start.html`, otherwise `pnpm build` fails after the rename. The same applies to `packages/desktop/test/profile.test.ts` expectations.

### D7: Repository directory rename is manual

The checkout directory cannot be renamed from inside the running workspace. After the change lands, the operator renames `chrome-history-recorder` → `trove` locally and updates the remote if desired. No code references the current directory name except documentation, which this change updates.

## Risks / Trade-offs

- [Over-broad search-and-replace] → The task list names every intentional legacy match (storage path, keychain namespace, migration constants, archive) and ends with a grep audit; anything else matching the old names must be fixed.
- [Duplicate app after upgrade] → Documented manual removal in the internal build notes; an accepted one-time cost of the new `appId`.
- [Permission prompts reappear] → Expected consequence of the new bundle identifier; noted for internal testers.
- [Stale spec example] → The `desktop-app-runtime` delta updates the development-name example so active specs do not name the retired brand.

## Migration Plan

No data migration. The new bundle installs alongside the old one; the operator removes the old app after verifying the new build. Rollback is a revert of the change: data, credentials, and ports were never touched.
