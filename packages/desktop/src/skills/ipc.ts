import type { IpcMainInvokeEvent } from 'electron';
import type {
  SkillCatalog,
  SkillCatalogResult,
  SkillImportKind,
  SkillImportResponse,
  SkillRemoveResponse,
} from '../ipc/contract';
import {
  importSkillSources,
  listSkillCatalog,
  removeWorkspaceSkill,
  sanitizeDisabledSkillNames,
} from './manager';

export interface SkillsIpcDeps {
  getRoot: () => string | null;
  getDisabled: () => readonly string[];
  setDisabled: (names: string[]) => void;
  isTrusted: (event: IpcMainInvokeEvent) => boolean;
  broadcast: (catalog: SkillCatalog) => void;
  pickSources: (kind: SkillImportKind) => Promise<string[]>;
}

function parseDisabledSkills(raw: unknown): string[] | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const value = (raw as Record<string, unknown>).disabledSkills;
  if (!Array.isArray(value)) return null;
  if (value.some((entry) => typeof entry !== 'string')) return null;
  return sanitizeDisabledSkillNames(value);
}

function parseImportInput(raw: unknown): { kind: SkillImportKind; overwrite: boolean } | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const kind = record.kind;
  if (kind !== 'files' && kind !== 'folder') return null;
  return { kind, overwrite: record.overwrite === true };
}

function parseRemovePath(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const value = (raw as Record<string, unknown>).path;
  if (typeof value !== 'string' || !value.trim()) return null;
  return value.trim();
}

export function createSkillsIpcHandlers(deps: SkillsIpcDeps) {
  const catalog = (): SkillCatalog => listSkillCatalog(deps.getRoot(), deps.getDisabled());

  const list = (event: IpcMainInvokeEvent): SkillCatalogResult => {
    if (!deps.isTrusted(event)) return { ok: false, error: 'untrusted' };
    return { ok: true, catalog: catalog() };
  };

  const update = (event: IpcMainInvokeEvent, raw: unknown): SkillCatalogResult => {
    if (!deps.isTrusted(event)) return { ok: false, error: 'untrusted' };
    const disabled = parseDisabledSkills(raw);
    if (!disabled) return { ok: false, error: 'invalid-input' };
    try {
      deps.setDisabled(disabled);
    } catch {
      return { ok: false, error: 'persist-failed' };
    }
    const next = catalog();
    deps.broadcast(next);
    return { ok: true, catalog: next };
  };

  const importSkills = async (
    event: IpcMainInvokeEvent,
    raw: unknown
  ): Promise<SkillImportResponse> => {
    if (!deps.isTrusted(event)) return { ok: false, error: 'untrusted' };
    const input = parseImportInput(raw);
    if (!input) return { ok: false, error: 'invalid-input' };
    const root = deps.getRoot();
    if (!root) return { ok: false, error: 'unavailable' };
    let sources: string[];
    try {
      sources = await deps.pickSources(input.kind);
    } catch {
      return { ok: false, error: 'dialog-failed' };
    }
    if (sources.length === 0) {
      return { ok: true, result: { imported: [], skipped: [] }, catalog: catalog() };
    }
    let result;
    try {
      result = importSkillSources(root, sources, input.overwrite);
    } catch {
      return { ok: false, error: 'import-failed' };
    }
    const next = catalog();
    deps.broadcast(next);
    return { ok: true, result, catalog: next };
  };

  const remove = (event: IpcMainInvokeEvent, raw: unknown): SkillRemoveResponse => {
    if (!deps.isTrusted(event)) return { ok: false, error: 'untrusted' };
    const relativePath = parseRemovePath(raw);
    if (!relativePath) return { ok: false, error: 'invalid-input' };
    const root = deps.getRoot();
    if (!root) return { ok: false, error: 'unavailable' };
    try {
      removeWorkspaceSkill(root, relativePath);
    } catch {
      return { ok: false, error: 'remove-failed' };
    }
    const next = catalog();
    deps.broadcast(next);
    return { ok: true, catalog: next };
  };

  return { list, update, import: importSkills, remove };
}
