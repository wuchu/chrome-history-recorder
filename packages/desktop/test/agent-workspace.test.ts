import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  WORKSPACE_AGENTS_LIMIT,
  WORKSPACE_DIR_NAME,
  WORKSPACE_LIST_LIMIT,
  WorkspaceError,
  createWorkspaceTools,
  defaultWorkspaceDir,
  listWorkspaceDir,
  makeWorkspaceDir,
  loadWorkspaceContext,
  readWorkspaceFile,
  resolveWorkspaceDir,
  writeWorkspaceFile,
} from '../src/agent/workspace';

const tempDirs: string[] = [];

function tempDir(prefix = 'agent-workspace-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return fs.realpathSync(dir);
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('resolveWorkspaceDir', () => {
  it('creates the profile-scoped default directory with owner-only permissions', () => {
    const userData = tempDir();
    const root = resolveWorkspaceDir(userData, null);

    expect(root).toBe(path.join(userData, WORKSPACE_DIR_NAME));
    expect(fs.statSync(root).isDirectory()).toBe(true);
    expect(fs.statSync(root).mode & 0o777).toBe(0o700);
    expect(defaultWorkspaceDir(userData)).toBe(root);
  });

  it('requires a configured workspace to be an existing absolute directory', () => {
    const userData = tempDir();
    expect(() => resolveWorkspaceDir(userData, 'relative/path')).toThrow(WorkspaceError);
    expect(() => resolveWorkspaceDir(userData, path.join(userData, 'missing'))).toThrow(
      'Workspace directory does not exist'
    );

    const file = path.join(userData, 'file.txt');
    fs.writeFileSync(file, 'x');
    expect(() => resolveWorkspaceDir(userData, file)).toThrow('not a directory');

    expect(resolveWorkspaceDir(userData, userData)).toBe(userData);
  });
});

describe('listWorkspaceDir', () => {
  it('lists directories first and reports paths relative to the root', () => {
    const root = tempDir();
    fs.mkdirSync(path.join(root, 'b-dir'));
    fs.mkdirSync(path.join(root, 'a-dir'));
    fs.writeFileSync(path.join(root, 'z.txt'), 'zz');
    fs.writeFileSync(path.join(root, 'a.txt'), 'aaa');

    const listing = listWorkspaceDir(root);
    expect(listing.path).toBe('.');
    expect(listing.truncated).toBe(false);
    expect(listing.entries.map((entry) => entry.name)).toEqual([
      'a-dir',
      'b-dir',
      'a.txt',
      'z.txt',
    ]);
    expect(listing.entries.find((entry) => entry.name === 'a.txt')?.size).toBe(3);

    expect(listWorkspaceDir(root, 'a-dir').path).toBe('a-dir');
    expect(() => listWorkspaceDir(root, 'a.txt')).toThrow('not a directory');
  });

  it('caps the listing', () => {
    const root = tempDir();
    for (let index = 0; index < WORKSPACE_LIST_LIMIT + 5; index += 1) {
      fs.writeFileSync(path.join(root, `file-${index}.txt`), '');
    }
    const listing = listWorkspaceDir(root);
    expect(listing.entries).toHaveLength(WORKSPACE_LIST_LIMIT);
    expect(listing.truncated).toBe(true);
  });
});

describe('readWorkspaceFile', () => {
  it('reads text files and truncates with a marker', () => {
    const root = tempDir();
    fs.writeFileSync(path.join(root, 'notes.md'), 'hello world');

    const file = readWorkspaceFile(root, 'notes.md');
    expect(file.path).toBe('notes.md');
    expect(file.content).toBe('hello world');
    expect(file.truncated).toBe(false);

    const partial = readWorkspaceFile(root, 'notes.md', 5);
    expect(partial.truncated).toBe(true);
    expect(partial.content).toBe('hello\n… [truncated at 5 bytes]');
  });

  it('rejects binary files', () => {
    const root = tempDir();
    fs.writeFileSync(path.join(root, 'image.bin'), Buffer.from([0x89, 0x00, 0x50]));
    expect(() => readWorkspaceFile(root, 'image.bin')).toThrow('Binary files cannot be read');
  });

  it('rejects traversal, absolute escapes, and symlink escapes', () => {
    const root = tempDir();
    const outside = tempDir('agent-workspace-outside-');
    fs.writeFileSync(path.join(outside, 'secret.txt'), 'secret');
    fs.symlinkSync(outside, path.join(root, 'link'));

    expect(() => readWorkspaceFile(root, '../secret.txt')).toThrow(WorkspaceError);
    expect(() => readWorkspaceFile(root, path.join(outside, 'secret.txt'))).toThrow(
      'outside the workspace'
    );
    expect(() => readWorkspaceFile(root, 'link/secret.txt')).toThrow('outside the workspace');
    expect(() => readWorkspaceFile(root, 'missing.txt')).toThrow('does not exist');
  });
});

describe('loadWorkspaceContext', () => {
  it('loads AGENTS.md and caps it', () => {
    const root = tempDir();
    expect(loadWorkspaceContext(root)).toBeNull();

    fs.writeFileSync(path.join(root, 'AGENTS.md'), 'a'.repeat(WORKSPACE_AGENTS_LIMIT + 10));
    const context = loadWorkspaceContext(root);
    expect(context?.path).toBe('AGENTS.md');
    expect(context?.content).toHaveLength(WORKSPACE_AGENTS_LIMIT);

    fs.writeFileSync(path.join(root, 'AGENTS.md'), '   ');
    expect(loadWorkspaceContext(root)).toBeNull();
  });

  it('ignores symlinked AGENTS.md outside the workspace', () => {
    const root = tempDir();
    const outside = tempDir('agent-workspace-outside-');
    fs.writeFileSync(path.join(outside, 'AGENTS.md'), 'outside instructions');
    fs.symlinkSync(path.join(outside, 'AGENTS.md'), path.join(root, 'AGENTS.md'));
    expect(loadWorkspaceContext(root)).toBeNull();
  });
});

describe('createWorkspaceTools', () => {
  it('exposes list_dir and read_file handlers over a lazy root', async () => {
    const root = tempDir();
    fs.writeFileSync(path.join(root, 'guide.md'), 'guide');
    let current = root;
    const tools = createWorkspaceTools(() => current);
    expect(tools.manifests.map((manifest) => manifest.name)).toEqual([
      'list_dir',
      'read_file',
      'write_file',
      'make_dir',
    ]);

    const listing = await tools.handlers.list_dir({ path: '.' }, context());
    expect(listing.details).toMatchObject({ path: '.', truncated: false });

    const file = await tools.handlers.read_file({ path: 'guide.md' }, context());
    expect(file.details).toMatchObject({ path: 'guide.md', content: 'guide' });

    current = path.join(root, 'missing');
    expect(() => tools.handlers.list_dir({}, context())).toThrow(WorkspaceError);
  });

  it('requires a path for read_file', () => {
    const root = tempDir();
    const tools = createWorkspaceTools(root);
    expect(() => tools.handlers.read_file({}, context())).toThrow('path is required');
    expect(() => tools.handlers.read_file({ path: '   ' }, context())).toThrow('path is required');
  });
});

describe('workspace writes', () => {
  it('creates a file inside the workspace', () => {
    const root = tempDir();
    const created = writeWorkspaceFile(root, 'a.md', 'hello', undefined);
    expect(created).toEqual({ path: 'a.md', bytes: 5 });
    expect(fs.readFileSync(path.join(root, 'a.md'), 'utf8')).toBe('hello');
  });

  it('creates parent directories first', () => {
    const root = tempDir();
    expect(() => writeWorkspaceFile(root, 'docs/a.md', 'x', undefined)).toThrow(/Parent directory/);
    expect(makeWorkspaceDir(root, 'docs')).toEqual({ path: 'docs', created: true });
    expect(() => makeWorkspaceDir(root, 'docs')).toThrow(/already exists/);
    writeWorkspaceFile(root, 'docs/a.md', 'hello', undefined);
    expect(() => writeWorkspaceFile(root, 'docs/a.md', 'next', undefined)).toThrow(
      /already exists/
    );
    const replaced = writeWorkspaceFile(root, 'docs/a.md', 'next', true);
    expect(replaced.bytes).toBe(4);
    expect(fs.readFileSync(path.join(root, 'docs/a.md'), 'utf8')).toBe('next');
  });

  it('rejects directories, binary content, oversized content, and escapes', () => {
    const root = tempDir();
    const outside = tempDir('agent-workspace-outside-');
    fs.mkdirSync(path.join(root, 'dir'));
    expect(() => writeWorkspaceFile(root, 'dir', 'x', true)).toThrow(/directory/);
    expect(() => writeWorkspaceFile(root, 'a.txt', 'a\0b', undefined)).toThrow(/Binary/);
    expect(() => writeWorkspaceFile(root, 'a.txt', 'x'.repeat(256 * 1024 + 1), undefined)).toThrow(
      /exceeds/
    );
    expect(() => writeWorkspaceFile(root, '../escape.txt', 'x', undefined)).toThrow(
      /outside the workspace/
    );
    expect(() => writeWorkspaceFile(root, path.join(outside, 'x.txt'), 'x', undefined)).toThrow(
      /outside the workspace/
    );
    fs.symlinkSync(path.join(outside, 'x.txt'), path.join(root, 'link.txt'));
    expect(() => writeWorkspaceFile(root, 'link.txt', 'x', true)).toThrow(/Symbolic links/);
  });

  it('runs write_file and make_dir handlers', async () => {
    const root = tempDir();
    const tools = createWorkspaceTools(root);
    const made = await tools.handlers.make_dir({ path: 'out' }, context());
    expect(made.details).toMatchObject({ path: 'out', created: true });
    const written = await tools.handlers.write_file(
      { path: 'out/note.txt', content: 'hi' },
      context()
    );
    expect(written.details).toMatchObject({ path: 'out/note.txt', bytes: 2 });
  });
});

function context() {
  return { runId: 'run-1', toolCallId: 'call-1', signal: new AbortController().signal };
}
