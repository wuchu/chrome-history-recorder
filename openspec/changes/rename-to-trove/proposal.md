## Why

The project still carries three legacy identities: the checkout directory `chrome-history-recorder`, the root package `browser-media-recorder`, and the product name `Capture Browser`. None describes what the app has become—a desktop browser that captures the media you browse, files it into a local library, and lets a Copilot organize it. "Capture Browser" is also a generic phrase that is hard to own as a brand.

The chosen new brand is **Trove**: a discovered store of valuable things. It covers both halves of the product—picking up media while browsing, and the library that accumulates.

## What Changes

- Rename the user-visible product to **Trove**: window and menu names, page titles, start page heading, settings copy, macOS permission prompts, documentation, and the Copilot's product identity.
- Change packaging identity: `productName: Trove`, `appId: com.trove.desktop`.
- Rename the root workspace package to `trove`.
- Keep the storage and credential namespaces unchanged: data home `~/.capture-browser`, `BMR_HOME` / `BMR_PROFILE`, workspace markers, and keychain service names `com.capturebrowser.*` stay as-is, so no data migration and no credential re-entry are required.
- Preserve identifiers that describe historical data: the legacy migration source `browser-media-recorder`, the legacy `desktop` userData directory, and archived OpenSpec records are not renamed or rewritten.
- Update the hard-coded brand assertion in `packages/desktop/scripts/check-renderer-build.mjs` and the app-name expectations in `packages/desktop/test/profile.test.ts` in the same change.
- Do **not** change the icon, storage layout, ports, or profile semantics.

## Capabilities

### New Capabilities

- `product-identity`: the product brand name, bundle identity, and the storage/credential namespaces that must remain stable across renames.

### Modified Capabilities

- `desktop-app-runtime`: the development-build application name example becomes `Trove (Development)`.

## Impact

- `packages/desktop`: `electron-builder.yml` (appId, productName, copyright, usage descriptions), `src/profile.ts` appName, `src/agent/pi/prompt.ts` product identity, internal build/checklist docs.
- `packages/ui`: `pages/index.html` title, `pages/static/start.html`, `src/shell/Shell.tsx` document title, settings copy, package description.
- Repository root: `package.json` name, `README.md`, `ARCHITECTURE.md`, `AGENTS.md`.
- Tests and tooling: `packages/desktop/test/profile.test.ts`, `packages/desktop/scripts/check-renderer-build.mjs`.
- Users: the new `appId` makes the build a distinct install from previous builds; the old app must be removed manually and macOS permissions re-granted. Existing media libraries and stored cloud credentials keep working because storage and keychain names are unchanged.
- The checkout directory rename (`chrome-history-recorder` → `trove`) is a manual step performed outside the code change.
