import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  SKILL_IMPORT_BATCH_LIMIT,
  filterEnabledSkills,
  importSkillSources,
  listSkillCatalog,
  removeWorkspaceSkill,
  sanitizeDisabledSkillNames,
} from '../src/skills/manager';
import type { WorkspaceSkill } from '../src/agent/skills';

const tempDirs: string[] = [];

function tempDir(prefix = 'skills-manager-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return fs.realpathSync(dir);
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function skillText(name: string, description = 'Does a thing', body = 'Body'): string {
  return `---\nname: ${name}\ndescription: ${description}\n---\n${body}`;
}

function writeFile(dir: string, relative: string, content: string): string {
  const file = path.join(dir, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
}

describe('sanitizeDisabledSkillNames', () => {
  it('keeps valid names, dedupes, and drops invalid entries', () => {
    expect(
      sanitizeDisabledSkillNames(['weekly-report', 'Bad Name', 'weekly-report', 42, 'a-b'])
    ).toEqual(['weekly-report', 'a-b']);
    expect(sanitizeDisabledSkillNames('weekly-report')).toEqual([]);
    expect(sanitizeDisabledSkillNames(undefined)).toEqual([]);
  });

  it('caps the set at the skill count limit', () => {
    const names = Array.from({ length: 60 }, (_, index) => `skill-${index}`);
    expect(sanitizeDisabledSkillNames(names)).toHaveLength(50);
  });
});

describe('filterEnabledSkills', () => {
  it('removes disabled names and preserves order', () => {
    const skills: WorkspaceSkill[] = [
      { name: 'a', description: 'A', path: 'skills/a.md', source: 'file', bodyBytes: 1 },
      { name: 'b', description: 'B', path: 'skills/b.md', source: 'file', bodyBytes: 1 },
    ];
    expect(filterEnabledSkills(skills, ['b']).map((skill) => skill.name)).toEqual(['a']);
    expect(filterEnabledSkills(skills, [])).toHaveLength(2);
  });
});

describe('listSkillCatalog', () => {
  it('returns an unavailable catalog without a root', () => {
    expect(listSkillCatalog(null, [])).toEqual({ root: null, skills: [], diagnostics: [] });
  });

  it('lists folder and flat skills with enabled state and diagnostics', () => {
    const root = tempDir();
    writeFile(root, 'skills/folder-skill/SKILL.md', skillText('folder-skill'));
    writeFile(root, 'skills/flat-skill.md', skillText('flat-skill'));
    writeFile(root, 'skills/broken.md', 'no frontmatter');

    const catalog = listSkillCatalog(root, ['flat-skill']);
    expect(catalog.root).toBe(root);
    expect(catalog.skills.map((skill) => [skill.name, skill.source, skill.enabled])).toEqual([
      ['flat-skill', 'file', false],
      ['folder-skill', 'directory', true],
    ]);
    expect(catalog.diagnostics).toHaveLength(1);
    expect(catalog.diagnostics[0].path).toBe('skills/broken.md');
  });
});

describe('importSkillSources', () => {
  it('writes flat files and folder skills into the workspace', () => {
    const root = tempDir();
    const flat = writeFile(root, 'inbox/weekly.md', skillText('weekly-report'));
    const folder = writeFile(root, 'inbox/pack/SKILL.md', skillText('media-pack'));

    const result = importSkillSources(root, [flat, folder], false);

    expect(result.imported).toEqual(['skills/weekly-report.md', 'skills/media-pack/SKILL.md']);
    expect(result.skipped).toEqual([]);
    expect(fs.readFileSync(path.join(root, 'skills/weekly-report.md'), 'utf8')).toContain(
      'name: weekly-report'
    );
    expect(fs.readFileSync(path.join(root, 'skills/media-pack/SKILL.md'), 'utf8')).toContain(
      'name: media-pack'
    );
  });

  it('treats a chosen SKILL.md file as a folder skill', () => {
    const root = tempDir();
    const source = writeFile(root, 'inbox/SKILL.md', skillText('from-file'));

    const result = importSkillSources(root, [source], false);

    expect(result.imported).toEqual(['skills/from-file/SKILL.md']);
    expect(fs.existsSync(path.join(root, 'skills/from-file/SKILL.md'))).toBe(true);
  });

  it('skips conflicts by default and replaces them when overwrite is on', () => {
    const root = tempDir();
    writeFile(root, 'skills/keep-me.md', skillText('keep-me', 'Old description'));
    const source = writeFile(root, 'inbox/keep-me.md', skillText('keep-me', 'New description'));

    const skipped = importSkillSources(root, [source], false);
    expect(skipped.skipped[0]).toMatchObject({ reason: 'conflict' });
    expect(fs.readFileSync(path.join(root, 'skills/keep-me.md'), 'utf8')).toContain(
      'Old description'
    );

    const replaced = importSkillSources(root, [source], true);
    expect(replaced.imported).toEqual(['skills/keep-me.md']);
    expect(fs.readFileSync(path.join(root, 'skills/keep-me.md'), 'utf8')).toContain(
      'New description'
    );
  });

  it('replaces a folder skill root atomically without merging old files', () => {
    const root = tempDir();
    writeFile(root, 'skills/pack/SKILL.md', skillText('pack', 'Old'));
    writeFile(root, 'skills/pack/extra.txt', 'leftover');
    const source = writeFile(root, 'inbox/pack/SKILL.md', skillText('pack', 'New'));

    importSkillSources(root, [source], true);

    expect(fs.readFileSync(path.join(root, 'skills/pack/SKILL.md'), 'utf8')).toContain('New');
    expect(fs.existsSync(path.join(root, 'skills/pack/extra.txt'))).toBe(false);
  });

  it('skips invalid, non-text, and oversized sources', () => {
    const root = tempDir();
    const missingFrontmatter = writeFile(root, 'inbox/plain.md', 'just text');
    const badName = writeFile(root, 'inbox/bad.md', skillText('Bad Name'));
    const nul = path.join(root, 'inbox/nul.md');
    fs.writeFileSync(nul, Buffer.from([0x2d, 0x2d, 0x2d, 0x00, 0x2d]));
    const invalidUtf8 = path.join(root, 'inbox/binary.md');
    fs.writeFileSync(invalidUtf8, Buffer.from([0xff, 0xfe, 0xfd]));
    const hugeBody = writeFile(
      root,
      'inbox/huge.md',
      skillText('huge-body', 'Huge', 'x'.repeat(33 * 1024))
    );
    const hugeFile = path.join(root, 'inbox/huge-file.md');
    fs.writeFileSync(hugeFile, Buffer.alloc(1024 * 1024 + 1, 0x61));

    const result = importSkillSources(
      root,
      [missingFrontmatter, badName, nul, invalidUtf8, hugeBody, hugeFile],
      false
    );

    expect(result.imported).toEqual([]);
    expect(result.skipped.map((skip) => skip.reason)).toEqual([
      'invalid',
      'invalid',
      'non-text',
      'non-text',
      'too-large',
      'too-large',
    ]);
    expect(fs.existsSync(path.join(root, 'skills'))).toBe(true);
    expect(fs.readdirSync(path.join(root, 'skills'))).toEqual([]);
  });

  it('caps one batch and reports the overflow', () => {
    const root = tempDir();
    const sources = Array.from({ length: SKILL_IMPORT_BATCH_LIMIT + 1 }, (_, index) =>
      writeFile(root, `inbox/skill-${index}.md`, skillText(`skill-${index}`))
    );

    const result = importSkillSources(root, sources, false);

    expect(result.imported).toHaveLength(SKILL_IMPORT_BATCH_LIMIT);
    expect(result.skipped).toHaveLength(1);
    expect(result.skipped[0].reason).toBe('limit');
  });

  it('rejects a skills directory that escapes the workspace', () => {
    const root = tempDir();
    const outside = tempDir('skills-outside-');
    fs.symlinkSync(outside, path.join(root, 'skills'));
    const source = writeFile(root, 'inbox/escape.md', skillText('escape'));

    expect(() => importSkillSources(root, [source], false)).toThrow(/outside the workspace/);
    expect(fs.readdirSync(outside)).toEqual([]);
  });
});

describe('removeWorkspaceSkill', () => {
  it('deletes a flat file and a folder skill from the catalog paths', () => {
    const root = tempDir();
    writeFile(root, 'skills/flat.md', skillText('flat'));
    writeFile(root, 'skills/pack/SKILL.md', skillText('pack'));

    removeWorkspaceSkill(root, 'skills/flat.md');
    removeWorkspaceSkill(root, 'skills/pack/SKILL.md');

    expect(fs.existsSync(path.join(root, 'skills/flat.md'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'skills/pack'))).toBe(false);
  });

  it('rejects paths outside skills/, nested paths, and symlinks', () => {
    const root = tempDir();
    writeFile(root, 'outside.md', skillText('outside'));
    writeFile(root, 'skills/nested/deep.md', skillText('deep'));
    const linked = path.join(root, 'skills/linked.md');
    fs.symlinkSync(path.join(root, 'outside.md'), linked);

    expect(() => removeWorkspaceSkill(root, 'outside.md')).toThrow(/outside the skills/);
    expect(() => removeWorkspaceSkill(root, 'skills/../outside.md')).toThrow(/traverse/);
    expect(() => removeWorkspaceSkill(root, 'skills/nested/deep.md')).toThrow(/direct child/);
    expect(() => removeWorkspaceSkill(root, 'skills/linked.md')).toThrow(/symlink/);
    expect(fs.existsSync(path.join(root, 'outside.md'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'skills/nested/deep.md'))).toBe(true);
  });
});
