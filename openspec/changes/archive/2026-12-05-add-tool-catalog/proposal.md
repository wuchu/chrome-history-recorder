## Why

The assistant already has a fixed set of preset tools (browser/CDP control, media-library search, workspace reading), but there is no place to see what exists or to turn individual tools off. The media metadata and workspace write capabilities the assistant needs are also missing entirely. Users cannot audit or constrain what the assistant can touch.

## What Changes

- Add a preset tool catalog: every agent tool grouped by category with a per-tool enable/disable state persisted per profile. The management surface is delivered by `add-ai-settings-hub` under 设置 › AI › 工具; this change stops at the registry, IPC, and enforcement.
  - 浏览器与 CDP: `navigate`, `scroll`, `wait`, `observe`, `browser_back`, `browser_forward`, `browser_reload`, `tabs_list`, `tabs_open`, `tabs_activate`, `tabs_close`.
  - 媒体库: existing `search_library` plus new metadata write tools `rename_media`, `tag_media`, `star_media`, `note_media`.
  - AI 工作区: existing `list_dir`, `read_file` plus new `write_file`, `make_dir`.
  - 媒体捕获: `list_candidates`, `save_candidates`.
  - 运行辅助: `report_step`.
- Persist disabled tool names in `app-preferences.json` (`disabledTools`), scoped per profile like other preferences.
- Enforce the disabled set at run configuration time: disabled tools are not offered to the model, and the tool guard rejects direct calls.
- Expand the tool guard allowlist from the read-only subset to every registered preset tool so write tools can run under `ask`/`full` permission modes. The read-only set keeps its meaning: `auto` mode still runs read-only tools silently and refuses the rest.
- Add media metadata tools backed by the existing VFS RPC (`updateMetadata`, `addFileTags`, `removeFileTags`, `setFileStarred`, `updateFileNotes`).
- Add workspace write tools (`write_file`, `make_dir`) with the existing containment rules plus size and overwrite guards.
- Automation runs remain read-only: they receive only `list_dir` and `read_file` from the workspace tools, never the new write tools.

## Capabilities

### New Capabilities

- `desktop-tool-catalog`: the catalog registry, grouped metadata, enable/disable persistence, IPC/bridge surface, and enforcement.

### Modified Capabilities

- `desktop-agent-workspace`: workspace tools become read/write with containment, size caps, and explicit overwrite semantics.
- `desktop-copilot-execution`: the tool guard admits the full registered preset surface; permission modes still gate approval.

## Impact

- `packages/desktop/src/agent/tools/`: export manifest constants, add a catalog module, add media metadata tools and workspace write tools.
- `packages/desktop/src/agent/workspace.ts`, `agent/policy.ts`: write handlers and guard allowlist.
- `packages/desktop/src/ipc/contract.ts`, `preload.ts`, `main.ts`: `toolsList` / `toolsUpdate` IPC, preference persistence, per-run filtering, broadcast.
- `packages/desktop/test/`: catalog, enforcement, media/workspace tool, and IPC tests.
- UI placement is out of scope here: `add-ai-settings-hub` embeds the catalog in 设置 › AI › 工具 and removes any provisional rail entry.
- No changes to media archive, classification, or the Ollama pipeline.
