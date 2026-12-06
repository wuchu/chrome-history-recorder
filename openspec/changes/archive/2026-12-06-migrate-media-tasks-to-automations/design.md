## Context

The app currently owns two AI task types (`classify`, `rename`) with a claim loop in `packages/app/src/scheduler.ts`, auto-enqueue on every ingest in `packages/app/src/index.ts`, persisted pause/concurrency/template settings, a desktop task console, and a mirrored console in the extension Options page. The desktop 自动任务 module separately owns prompt-driven agent tasks with triggers, bound threads, run history, and a single-flight execution policy.

The user wants one model: 自动打标签 and 自动重命名 should be ordinary trigger-based automation tasks. The existing Ollama vision logic stays valuable, but it should be invoked by automation runs through a tool instead of a dedicated queue/engine. The old special mode is to be removed, including the extension Options AI surfaces, with pending queue records preserved as `skipped`.

## Goals / Non-Goals

**Goals:**

- Provide a batch `process_media` operation (app RPC + desktop agent tool) that runs classify and/or rename for a bounded list of hashes, applies eligibility, writes tags/display names, and reports per-hash outcomes.
- Seed 「自动打标签」 and 「自动重命名」 as standard `automation_tasks` rows once per installation when a provider/model is available, triggered by `file:captured`, enabled, editable, and deletable.
- Give automation runs a tool set of read-only workspace tools plus `process_media`; no generic media mutation tools.
- Remove the desktop AI task console, the app scheduler + auto-enqueue, and the extension Options AI task/queue/prompt-template surfaces.
- On upgrade, mark pending/processing `classify`/`rename` tasks `skipped` with a migration reason.
- Keep the VFS `tasks` table, RPCs, and `classifyStatus` filters as legacy storage so media browsing and archive tasks keep working.

**Non-Goals:**

- Removing the VFS task table/API or `classifyStatus` filters (separate follow-up).
- Removing the Ollama client, vision prompts, model settings, or AI chat configuration.
- Removing media archive tasks, their runner, or the 任务 archive card.
- Recreating deleted default tasks or processing historical backlog at seed time.
- Changing the automation execution policy (single-flight, busy deferral, 30-minute expiry, batch cap 50) beyond tool access.

## Decisions

### `process_media` is one batch tool backed by an app RPC

Add `processMedia` to the app external handler with `{ hashes: string[], actions: ('classify'|'rename')[] }`. It:

1. Caps the batch at 50 unique hashes.
2. Looks up metadata; unknown, deleted, or trashed hashes are skipped with a reason.
3. Evaluates media eligibility once per hash; ineligible media is skipped without calling Ollama.
4. Runs `ai.classifyTagsByHash` and/or `ai.renameByHash` per hash, then writes through `api.applyClassification` / `api.updateMetadata`.
5. Emits `tags:updated` after classifications and returns per-hash status plus totals.

A single tool keeps the agent's surface small, lets the batch run inside the app process where the Ollama client and VFS API already live, and prevents the agent from issuing arbitrary metadata mutations. Exposing `tag_media`/`rename_media` directly was rejected as too permissive; two single-hash tools were rejected as unnecessary call churn.

### Automation runs get `process_media` plus read-only workspace tools

`resolveRunConfig` for `origin: 'automation'` returns `DEFAULT_PI_TOOLS`, `READ_ONLY_WORKSPACE_TOOL_MANIFESTS`, and the `process_media` manifest, still filtered by the disabled-tool set. The tool is registered in the desktop tool handler map but kept out of the preset chat tool groups so chat runs cannot call it unless explicitly enabled later. The agent policy allowlist gains `process_media`; the tool writes only through the media pipeline. Automation runs auto-approve tool calls because the run configuration and policy guard already constrain the surface; there is no interactive approval path.

### Default tasks are seeded, standard automation rows

Seeding lives in the desktop process, not the automation scheduler's trigger logic:

- Marker: `automationSeedVersion` in `app-preferences.json` (default `0`, current version `1`).
- When the marker is below `1` and a valid provider/model exists, create two tasks through `AutomationTaskStore.create`:
  - 自动打标签 — prompt tells the run to call `process_media` with `actions: ["classify"]` for every hash in the trigger context.
  - 自动重命名 — same with `actions: ["rename"]`.
- Both use the `file:captured` event trigger, `enabled: true`, and the active chat selection or the first configured provider/model.
- The marker is set only after both tasks are created. If no provider is configured, seeding is retried on the next startup, provider settings change, or automations list request.
- Deleted defaults are not recreated; the marker records that seeding happened.

Seeding rows in the automation table (rather than a built-in UI) means the tasks inherit existing edit, disable, run, thread, and delete behavior, and the agent automation scheduler owns their execution.

### Remove the special mode in two stages within this change

Stage 1 adds the tool, RPC, seeding, and removes the desktop console. Stage 2 removes the app scheduler/auto-enqueue and the extension Options AI surfaces. Development can temporarily have both paths, but the change is not archived until Stage 2 is complete, so no release ships with duplicate processing.

### Queue migration

Add `markTasksSkippedByType(taskTypes, reason)` to the VFS API (SQL update of `pending`/`processing` rows to `skipped`). The app calls it once on startup for `classify`/`rename` before any transport is ready. Completed/failed/skipped rows are untouched. Storage remains for diagnostics and for the legacy media filters.

### Extension removal

Delete `TaskConsole`, `useTaskQueue`, and the Options AI task sections (queue maintenance, prompt editors, per-type controls, live queue updates). Remove the DevTools/media requeue AI actions from `extension-classify-controls`. Keep Ollama connection/model settings, service status, archive, and media index actions. Runtime messaging helpers may remain unused for compatibility but no UI calls them.

## Risks / Trade-offs

- [Throughput drops: one agent run processes a batch sequentially instead of N concurrent queue slots] → Batch cap 50, capture debounce, and `process_media` loops inside the app process; document that defaults process new captures only.
- [No provider configured means no default tasks] → Defer seeding and retry when providers become available; the automation page still works for manual tasks.
- [Automation run blocked or waiting expires] → Existing single-flight/deferral/30-minute expiry policy applies; skipped batches are visible in the task thread.
- [Users lose the DevTools queue controls] → Intentional removal of the special mode; media requeue actions are removed from the library UI.
- [Legacy tasks marked skipped are irreversible] → Records are preserved, and the counts/status remain visible; no media or history is deleted.
- [Tool guard allowlist widens] → Only `process_media` is added, it is absent from preset chat groups, and it performs eligibility-checked writes only.
- [Vision calls on local models can be slow] → The tool RPC allows up to 600 seconds and the Ollama client allows 180 seconds per vision request; a timeout is reported as a failed hash without aborting the batch.

## Migration Plan

1. Stage 1: ship `processMedia` RPC + `process_media` tool, automation tool policy, seeding marker/seeding, desktop task-console removal, and tests.
2. Stage 2: remove app scheduler + auto-enqueue and task RPCs, run the skip migration, remove extension Options AI surfaces and requeue actions, update tests/builds.
3. Verify in a development profile: a captured file triggers both default tasks, `process_media` writes tags/name, no duplicate legacy processing occurs, and pending legacy tasks show `skipped`.
4. Rollback: revert the release commit. The marker prevents duplicate seeding; skipped legacy rows remain queryable but are not re-queued.

## Open Questions

- Should a future follow-up let users tune `process_media` prompts per default task? Recommended: keep the built-in vision prompts for now; the automation prompt only orchestrates the batch.
- Should seeded defaults process the existing pending legacy backlog once? Recommended: no; stale work is marked skipped.
