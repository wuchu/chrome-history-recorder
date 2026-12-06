import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IpcMainInvokeEvent } from 'electron';
import { afterEach, describe, expect, it } from 'vitest';
import type { SkillCatalog } from '../src/ipc/contract';
import { createSkillsIpcHandlers } from '../src/skills/ipc';

const event = {} as IpcMainInvokeEvent;

const tempDirs: string[] = [];

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-ipc-'));
  tempDirs.push(dir);
  return fs.realpathSync(dir);
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function skillText(name: string): string {
  return `---\nname: ${name}\ndescription: Works\n---\nBody`;
}

function setup(options: { root?: string | null; trusted?: boolean; sources?: string[] } = {}) {
  let disabled: string[] = [];
  const broadcasts: SkillCatalog[] = [];
  const root = options.root === undefined ? tempDir() : options.root;
  const handlers = createSkillsIpcHandlers({
    getRoot: () => root,
    getDisabled: () => disabled,
    setDisabled: (next) => {
      disabled = next;
    },
    isTrusted: () => options.trusted !== false,
    broadcast: (catalog) => broadcasts.push(catalog),
    pickSources: async () => options.sources ?? [],
  });
  return { handlers, broadcasts, root, getDisabled: () => disabled };
}

describe('createSkillsIpcHandlers', () => {
  it('lists the catalog and rejects untrusted callers', () => {
    const { handlers, root } = setup();
    fs.mkdirSync(path.join(root!, 'skills'), { recursive: true });
    fs.writeFileSync(path.join(root!, 'skills/one.md'), skillText('one'));

    const result = handlers.list(event);
    expect(result.ok).toBe(true);
    expect(result.catalog?.skills).toHaveLength(1);
    expect(result.catalog?.skills[0].enabled).toBe(true);

    const untrusted = setup({ trusted: false, root: null });
    expect(untrusted.handlers.list(event)).toEqual({ ok: false, error: 'untrusted' });
    expect(untrusted.handlers.update(event, { disabledSkills: [] })).toEqual({
      ok: false,
      error: 'untrusted',
    });
    expect(untrusted.handlers.remove(event, { path: 'skills/x.md' })).toEqual({
      ok: false,
      error: 'untrusted',
    });
  });

  it('persists sanitized disabled names and broadcasts', () => {
    const { handlers, broadcasts, getDisabled } = setup();
    const result = handlers.update(event, {
      disabledSkills: ['weekly-report', 'Bad Name', 'weekly-report'],
    });

    expect(result.ok).toBe(true);
    expect(getDisabled()).toEqual(['weekly-report']);
    expect(result.catalog?.skills).toEqual([]);
    expect(broadcasts).toHaveLength(1);

    expect(handlers.update(event, { disabledSkills: 'nope' })).toEqual({
      ok: false,
      error: 'invalid-input',
    });
  });

  it('imports picked sources and broadcasts the refreshed catalog', async () => {
    const root = tempDir();
    const source = path.join(root, 'weekly.md');
    fs.writeFileSync(source, skillText('weekly-report'));
    const { handlers, broadcasts } = setup({ root, sources: [source] });

    const result = await handlers.import(event, { kind: 'files', overwrite: false });

    expect(result.ok).toBe(true);
    expect(result.result?.imported).toEqual(['skills/weekly-report.md']);
    expect(result.catalog?.skills.map((skill) => skill.name)).toEqual(['weekly-report']);
    expect(broadcasts).toHaveLength(1);
  });

  it('treats a cancelled dialog as a no-op', async () => {
    const { handlers, broadcasts } = setup({ sources: [] });
    const result = await handlers.import(event, { kind: 'folder' });
    expect(result).toEqual({
      ok: true,
      result: { imported: [], skipped: [] },
      catalog: expect.anything(),
    });
    expect(broadcasts).toHaveLength(0);
  });

  it('reports unavailable workspaces and invalid payloads', async () => {
    const { handlers } = setup({ root: null });
    expect(await handlers.import(event, { kind: 'files' })).toEqual({
      ok: false,
      error: 'unavailable',
    });
    expect(handlers.remove(event, { path: 'skills/x.md' })).toEqual({
      ok: false,
      error: 'unavailable',
    });
    expect(await handlers.import(event, { kind: 'zip' })).toEqual({
      ok: false,
      error: 'invalid-input',
    });
  });

  it('removes catalog paths and rejects escapes', () => {
    const { handlers, root, broadcasts } = setup();
    fs.mkdirSync(path.join(root!, 'skills'), { recursive: true });
    fs.writeFileSync(path.join(root!, 'skills/one.md'), skillText('one'));
    fs.writeFileSync(path.join(root!, 'outside.md'), 'keep');

    expect(handlers.remove(event, { path: 'outside.md' })).toEqual({
      ok: false,
      error: 'remove-failed',
    });
    expect(fs.existsSync(path.join(root!, 'outside.md'))).toBe(true);

    const removed = handlers.remove(event, { path: 'skills/one.md' });
    expect(removed.ok).toBe(true);
    expect(removed.catalog?.skills).toEqual([]);
    expect(broadcasts).toHaveLength(1);
  });
});
