import type { IpcMainInvokeEvent } from 'electron';
import { PRESET_TOOL_GROUPS, PRESET_TOOL_NAMES, toolAccess } from '../agent/tools/catalog';
import type { ToolCatalogEntry, ToolCatalogResult, ToolCatalogSnapshot } from '../ipc/contract';

export interface ToolCatalogIpcDeps {
  getDisabled: () => readonly string[];
  setDisabled: (disabled: string[]) => void;
  isTrusted: (event: IpcMainInvokeEvent) => boolean;
  broadcast: (snapshot: ToolCatalogSnapshot) => void;
}

export function sanitizeDisabledTools(raw: unknown): string[] | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const value = (raw as Record<string, unknown>).disabledTools;
  if (!Array.isArray(value)) return null;
  const names = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'string') return null;
    if (PRESET_TOOL_NAMES.has(item)) names.add(item);
  }
  return [...names];
}

function buildSnapshot(disabled: readonly string[]): ToolCatalogSnapshot {
  const disabledSet = new Set(disabled);
  const tools: ToolCatalogEntry[] = PRESET_TOOL_GROUPS.flatMap((group) =>
    group.tools.map((tool) => ({
      name: tool.name,
      label: tool.label,
      description: tool.description,
      category: group.id,
      access: toolAccess(tool.name),
      enabled: !disabledSet.has(tool.name),
    }))
  );
  return { tools, disabledTools: [...disabledSet] };
}

export function createToolCatalogIpcHandlers(deps: ToolCatalogIpcDeps) {
  const list = (event: IpcMainInvokeEvent): ToolCatalogResult => {
    if (!deps.isTrusted(event)) return { ok: false, error: 'untrusted' };
    return { ok: true, catalog: buildSnapshot(deps.getDisabled()) };
  };

  const update = (event: IpcMainInvokeEvent, raw: unknown): ToolCatalogResult => {
    if (!deps.isTrusted(event)) return { ok: false, error: 'untrusted' };
    const disabled = sanitizeDisabledTools(raw);
    if (!disabled) return { ok: false, error: 'invalid-input' };
    try {
      deps.setDisabled(disabled);
    } catch {
      return { ok: false, error: 'persist-failed' };
    }
    const snapshot = buildSnapshot(disabled);
    deps.broadcast(snapshot);
    return { ok: true, catalog: snapshot };
  };

  return { list, update };
}
