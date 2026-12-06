## Context

Agent tools are assembled in three places in `packages/desktop/src/main.ts`:

- The `PiAgentHost` default `tools` (capture/rule runs): `DEFAULT_PI_TOOLS` + browser + tab + media manifests.
- The automation branch of `resolveRunConfig`: `DEFAULT_PI_TOOLS` + workspace manifests.
- The copilot branch of `resolveRunConfig`: default tool manifests + workspace manifests.

Manifests are currently private constants in `browser-tools.ts`, `tab-tools.ts`, and `media-tools.ts`; workspace manifests are exported but contain only `list_dir` and `read_file`. The guard in `AgentPolicy.assertToolAllowed` only admits `READ_ONLY_AGENT_TOOL_NAMES`, so no write tool could execute even under `full` mode. `CopilotApprovalBroker` uses the same read-only set for the `auto` mode decision.

Preferences live in `app-preferences.json` under the profile-scoped `userData` directory and are loaded into `appPreferences` in the main process. The UI receives snapshots through IPC and a broadcast event.

## Goals / Non-Goals

**Goals:**

- One authoritative registry describing every preset tool, its category, and whether it can be enabled.
- Per-tool enable/disable persisted per profile and applied before the model sees the tool list.
- A catalog snapshot and update IPC that any trusted settings surface can render.
- Media-library metadata write tools and workspace write tools that are usable under `ask`/`full`.
- Keep automation runs read-only.

**Non-Goals:**

- Building the management surface; `add-ai-settings-hub` embeds the catalog under 设置 › AI › 工具.
- Per-run or per-thread tool allowlists beyond the global disabled set.
- Editing tool manifests, prompts, or parameters from the UI.
- Custom user-defined tools, MCP tools, or dynamic tool discovery.
- Making write tools available in `auto` mode or in automation runs.
- Changing VFS storage, archive, or classification behavior.

## Decisions

### Registry module owns categories and membership

A new `packages/desktop/src/agent/tools/catalog.ts` exports:

```ts
export type ToolCategoryId = 'browser' | 'media-library' | 'workspace' | 'capture' | 'runtime';

export interface ToolCatalogGroup {
  id: ToolCategoryId;
  label: string;
  description: string;
  tools: PiToolManifest[];
}

export const PRESET_TOOL_MANIFESTS: PiToolManifest[];       // all presets, no duplicates
export const PRESET_TOOL_GROUPS: ToolCatalogGroup[];
export const PRESET_TOOL_NAMES: ReadonlySet<string>;
export function isPresetToolName(name: string): boolean;
export function filterEnabledTools(
  tools: readonly PiToolManifest[],
  disabled: ReadonlySet<string>
): PiToolManifest[];
```

The underlying manifest constants in `browser-tools.ts`, `tab-tools.ts`, and `media-tools.ts` become exported so the registry composes them without duplicating metadata. Group labels are Chinese UI copy (浏览器与 CDP / 媒体库 / AI 工作区 / 媒体捕获 / 运行辅助); manifest labels/descriptions stay English like the rest of the agent surface.

Alternative considered: derive groups from manifest name prefixes. Rejected because `search_library` and `save_candidates` belong to different categories and names do not encode that.

### Disabled set lives in AppPreferences

`AppPreferences` gains `disabledTools: string[]` (default `[]`). `loadAppPreferences` sanitizes it: only known preset names, strings, deduped, capped at the registry size. `persistAppPreferences` already writes the whole object.

Alternative considered: a separate `tools.json`. Rejected because preferences are already profile-scoped, loaded at startup, and broadcast to section views; a second file adds lifecycle without benefit.

### Enforcement has two layers

1. **Offer-time filtering**: every run configuration filters disabled names out of the manifest list. The capture/rule default run also gets an explicit filtered list, so a toggle takes effect on the next run without restarting the host.
2. **Call-time guard**: `toolGuard` rejects a disabled tool even if the model hallucinated or retained the name. The guard reads the live preference, so a mid-run toggle applies immediately.

`AgentPolicy` gains a configurable allowed-name set. `assertToolAllowed` admits every preset name; `isToolAllowed` is used only for that domain check. The read-only set stays separate and keeps its meaning for `auto` mode in `CopilotApprovalBroker` and for automation run tool selection. This is the key distinction:

```
registered preset surface ── toolGuard ──▶ toolApproval (mode)
        all 23 tools                        auto: read-only only
                                            ask:  approve everything but report_step
                                            full: allow everything

disabledTools ── offer-time filter + guard reject
```

### Automation runs keep only read-only workspace tools

`createWorkspaceTools` will now return four manifests. The automation branch must not hand write tools to an unattended run. The registry exports `READ_ONLY_WORKSPACE_TOOL_MANIFESTS = [list_dir, read_file]`; the automation branch uses that list (filtered by disabled) instead of `workspaceTools.manifests`. Copilot uses the full workspace set.

### Media metadata tools call VFS RPC directly

`createMediaTools` already receives a `LibraryBackend` with `request`. Add manifests/handlers:

| Tool | Params | RPC |
| --- | --- | --- |
| `rename_media` | `hash`, `filename` | `updateMetadata({hash, updates:{ai_filename}})` |
| `tag_media` | `hash`, `addTags?`, `removeTags?` | `addFileTags` / `removeFileTags` |
| `star_media` | `hash`, `starred` | `setFileStarred` |
| `note_media` | `hash`, `notes` | `updateFileNotes` |

Handlers validate hash/filename/tag shapes, cap list sizes, and surface `{success:false}` as a tool error. They return the updated tags/star/notes so the model can confirm. Tags are normalized (trim, drop empties, dedupe) and capped at 20 per call.

### Workspace write tools stay inside the existing containment

Add `write_file` (`path`, `content`, `overwrite=false`) and `make_dir` (`path`). Both resolve the canonical parent with `fs.realpathSync`, reject escapes, absolute paths outside the root, and `..` traversal, then join the final segment. `write_file` caps content at 256 KiB, rejects existing targets unless `overwrite:true`, rejects directories, and writes with `flag: 'wx'` when not overwriting to avoid TOCTOU. `make_dir` creates one level by default with `0o700`, failing when the parent is missing or the target exists.

Alternative considered: allow recursive mkdir and unconditional overwrite. Rejected because an unattended or careless model could destroy workspace content; explicit flags keep the blast radius small.

### IPC surface mirrors the automation seam

Add contract types and channels:

- `toolsList: 'desktop:tools-list'` → `{ ok, catalog: ToolCatalogSnapshot } | { ok: false, error }`
- `toolsUpdate: 'desktop:tools-update'` (payload `string[]` of disabled names) → updated snapshot
- `EVENTS.tools` broadcast after any successful update

A `createToolCatalogIpcHandlers` factory (same DI style as `createAutomationIpcHandlers`) keeps handlers testable without Electron: `getDisabled`, `setDisabled`, `isTrusted`, `broadcast`. `isTrusted` uses the same section-view check as other main-process IPC.

### Catalog rendering lives in the settings hub

This change ships no section page and adds no rail destination. `add-ai-settings-hub` renders the snapshot as one card per category inside 设置 › AI › 工具, reusing the snapshot fields (name, label, description, category, access, enabled). The renderer may keep a provisional harness while this change is in flight; the final surface is owned by the hub change.

## Risks / Trade-offs

- **Model still calls disabled tools**: mitigated by the call-time guard returning a structured policy error; the model can recover and explain.
- **Write tools under `ask` are noisy**: each call prompts. This is intended; `full` is the opt-out and is already labelled as such.
- **Workspace writes can clobber files**: `overwrite=false` default and size cap limit damage; the containment rules already reject symlink escapes.
- **VFS update failures**: handlers surface backend errors without retry; a missing hash is a tool error, not a silent no-op.

## Migration Plan

- `disabledTools` is additive; missing field loads as `[]`, so existing profiles need no migration.
- No database schema change.
- No change to Keychain, provider config, or archive data.

## Open Questions

None blocking. Auto-approval of write tools is deliberately out of scope; revisit only if users ask for a "read-only plus media-metadata" preset.
