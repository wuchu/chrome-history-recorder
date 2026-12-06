import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  SKILL_BODY_LIMIT,
  SKILL_COUNT_LIMIT,
  SKILL_DESCRIPTION_LIMIT,
  SKILLS_INDEX_LIMIT,
  formatSkillsIndex,
  isValidSkillName,
  loadWorkspaceSkills,
  parseSkillFrontmatter,
} from '../src/agent/skills';

const tempDirs: string[] = [];

function tempDir(prefix = 'agent-skills-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return fs.realpathSync(dir);
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function writeSkill(
  root: string,
  relative: string,
  metadata: { name?: string; description?: string },
  body = 'Body'
): void {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const lines = ['---'];
  if (metadata.name !== undefined) lines.push(`name: ${metadata.name}`);
  if (metadata.description !== undefined) lines.push(`description: ${metadata.description}`);
  lines.push('---', body);
  fs.writeFileSync(file, lines.join('\n'));
}

describe('parseSkillFrontmatter', () => {
  it('parses single-line frontmatter and the body', () => {
    const parsed = parseSkillFrontmatter(
      '---\nname: quick-note\ndescription: "Write a note"\nother: ignored\n---\nBody line'
    );
    expect(parsed).toEqual({
      name: 'quick-note',
      description: 'Write a note',
      body: 'Body line',
    });
  });

  it('handles CRLF, a BOM, and single quotes', () => {
    const parsed = parseSkillFrontmatter(
      "\uFEFF---\r\nname: crlf-skill\r\ndescription: 'works'\r\n---\r\nBody"
    );
    expect(parsed).toEqual({ name: 'crlf-skill', description: 'works', body: 'Body' });
  });

  it('returns null without a closed frontmatter block', () => {
    expect(parseSkillFrontmatter('plain text')).toBeNull();
    expect(parseSkillFrontmatter('---\nname: open\nBody')).toBeNull();
  });
});

describe('isValidSkillName', () => {
  it('accepts lowercase hyphenated names and rejects other shapes', () => {
    expect(isValidSkillName('weekly-digest')).toBe(true);
    expect(isValidSkillName('v2-notes-3')).toBe(true);
    expect(isValidSkillName('Upper')).toBe(false);
    expect(isValidSkillName('with_underscore')).toBe(false);
    expect(isValidSkillName('double--hyphen')).toBe(false);
    expect(isValidSkillName('-leading')).toBe(false);
    expect(isValidSkillName('trailing-')).toBe(false);
    expect(isValidSkillName('a'.repeat(65))).toBe(false);
    expect(isValidSkillName('')).toBe(false);
  });
});

describe('loadWorkspaceSkills', () => {
  it('discovers directory and root-file skills with workspace-relative paths', () => {
    const root = tempDir();
    writeSkill(
      root,
      'skills/weekly-digest/SKILL.md',
      { name: 'weekly-digest', description: 'Summarize the week' },
      'Steps'
    );
    writeSkill(root, 'skills/quick-note.md', {
      name: 'quick-note',
      description: 'Write a quick note',
    });

    const result = loadWorkspaceSkills(root);
    expect(result.diagnostics).toEqual([]);
    expect(result.skills.map((skill) => skill.name)).toEqual(['quick-note', 'weekly-digest']);
    expect(result.skills[0]).toMatchObject({
      path: 'skills/quick-note.md',
      source: 'file',
      bodyBytes: 4,
    });
    expect(result.skills[1]).toMatchObject({
      path: 'skills/weekly-digest/SKILL.md',
      source: 'directory',
    });
  });

  it('returns no skills when the workspace or skills directory is missing', () => {
    const root = tempDir();
    expect(loadWorkspaceSkills(path.join(root, 'missing'))).toEqual({
      skills: [],
      diagnostics: [],
    });
    expect(loadWorkspaceSkills(root)).toEqual({ skills: [], diagnostics: [] });

    fs.writeFileSync(path.join(root, 'skills'), 'not a directory');
    expect(loadWorkspaceSkills(root)).toEqual({ skills: [], diagnostics: [] });
  });

  it('skips hidden entries, node_modules, non-markdown files, and empty directories', () => {
    const root = tempDir();
    writeSkill(root, 'skills/.hidden/SKILL.md', { name: 'hidden', description: 'x' });
    writeSkill(root, 'skills/node_modules/pkg/SKILL.md', { name: 'pkg', description: 'x' });
    writeSkill(root, 'skills/parent/SKILL.md', { name: 'parent', description: 'x' });
    writeSkill(root, 'skills/parent/nested/SKILL.md', { name: 'nested', description: 'x' });
    fs.mkdirSync(path.join(root, 'skills/empty-dir'));
    fs.writeFileSync(path.join(root, 'skills/readme.txt'), 'ignored');

    const result = loadWorkspaceSkills(root);
    expect(result.skills.map((skill) => skill.name)).toEqual(['parent']);
    expect(result.diagnostics).toEqual([]);
  });

  it('skips invalid metadata with diagnostics and continues', () => {
    const cases: Array<{ metadata: { name?: string; description?: string }; code: string }> = [
      { metadata: { name: 'no-description' }, code: 'missing-description' },
      { metadata: { description: 'no name' }, code: 'missing-name' },
      { metadata: { name: 'UPPER', description: 'x' }, code: 'invalid-name' },
      { metadata: { name: 'with_underscore', description: 'x' }, code: 'invalid-name' },
      { metadata: { name: 'double--hyphen', description: 'x' }, code: 'invalid-name' },
      { metadata: { name: 'a'.repeat(65), description: 'x' }, code: 'invalid-name' },
      {
        metadata: {
          name: 'long-description',
          description: 'd'.repeat(SKILL_DESCRIPTION_LIMIT + 1),
        },
        code: 'description-too-long',
      },
    ];

    for (const item of cases) {
      const root = tempDir();
      writeSkill(root, 'skills/candidate/SKILL.md', item.metadata);
      writeSkill(root, 'skills/valid/SKILL.md', { name: 'valid', description: 'ok' });

      const result = loadWorkspaceSkills(root);
      expect(result.skills.map((skill) => skill.name)).toEqual(['valid']);
      expect(result.diagnostics.map((diagnostic) => diagnostic.code)).toContain(item.code);
    }
  });

  it('skips oversized bodies and binary or frontmatterless files', () => {
    const root = tempDir();
    writeSkill(
      root,
      'skills/huge/SKILL.md',
      { name: 'huge', description: 'x' },
      'b'.repeat(SKILL_BODY_LIMIT + 1)
    );
    fs.mkdirSync(path.join(root, 'skills/binary'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'skills/binary/SKILL.md'),
      Buffer.from('---\nname: binary-skill\ndescription: x\n---\n\u0000')
    );
    fs.mkdirSync(path.join(root, 'skills/raw'), { recursive: true });
    fs.writeFileSync(path.join(root, 'skills/raw/SKILL.md'), 'no frontmatter');

    const result = loadWorkspaceSkills(root);
    expect(result.skills).toEqual([]);
    expect(result.diagnostics.map((diagnostic) => diagnostic.code).sort()).toEqual([
      'binary',
      'body-too-large',
      'missing-frontmatter',
    ]);
  });

  it('keeps the first skill when names collide', () => {
    const root = tempDir();
    writeSkill(root, 'skills/a-first/SKILL.md', {
      name: 'shared',
      description: 'first',
    });
    writeSkill(root, 'skills/b-second/SKILL.md', {
      name: 'shared',
      description: 'second',
    });

    const result = loadWorkspaceSkills(root);
    expect(result.skills).toHaveLength(1);
    expect(result.skills[0]).toMatchObject({ name: 'shared', path: 'skills/a-first/SKILL.md' });
    expect(result.diagnostics.map((diagnostic) => diagnostic.code)).toEqual(['duplicate-name']);
  });

  it('caps the number of indexed skills', () => {
    const root = tempDir();
    for (let index = 0; index < SKILL_COUNT_LIMIT + 5; index += 1) {
      const name = `skill-${String(index).padStart(2, '0')}`;
      writeSkill(root, `skills/${name}/SKILL.md`, { name, description: `${name} description` });
    }

    const result = loadWorkspaceSkills(root);
    expect(result.skills).toHaveLength(SKILL_COUNT_LIMIT);
    expect(
      result.diagnostics.filter((diagnostic) => diagnostic.code === 'skill-limit')
    ).toHaveLength(5);
  });

  it('caps the aggregate skills index size', () => {
    const root = tempDir();
    for (let index = 0; index < 20; index += 1) {
      const name = `skill-${String(index).padStart(2, '0')}`;
      writeSkill(root, `skills/${name}/SKILL.md`, {
        name,
        description: 'd'.repeat(1000),
      });
    }

    const result = loadWorkspaceSkills(root);
    expect(result.skills.length).toBeGreaterThan(10);
    expect(result.skills.length).toBeLessThan(20);
    expect(formatSkillsIndex(result.skills).length).toBeLessThanOrEqual(SKILLS_INDEX_LIMIT);
    expect(result.diagnostics.some((diagnostic) => diagnostic.code === 'index-limit')).toBe(true);
  });

  it('rejects skill entries that resolve outside the workspace', () => {
    const root = tempDir();
    writeSkill(root, 'skills/valid/SKILL.md', { name: 'valid', description: 'ok' });

    const outside = tempDir('agent-skills-outside-');
    writeSkill(outside, 'leak/SKILL.md', { name: 'leak', description: 'x' });
    fs.symlinkSync(path.join(outside, 'leak'), path.join(root, 'skills/leak'));

    writeSkill(outside, 'note.md', { name: 'leak-file', description: 'x' });
    fs.symlinkSync(path.join(outside, 'note.md'), path.join(root, 'skills/leak-file.md'));

    const result = loadWorkspaceSkills(root);
    expect(result.skills.map((skill) => skill.name)).toEqual(['valid']);
    expect(
      result.diagnostics.filter((diagnostic) => diagnostic.code === 'outside-workspace')
    ).toHaveLength(2);
  });

  it('treats a skills directory that escapes the workspace as absent', () => {
    const root = tempDir();
    const outside = tempDir('agent-skills-outside-');
    writeSkill(outside, 'skills/leak/SKILL.md', { name: 'leak', description: 'x' });
    fs.symlinkSync(path.join(outside, 'skills'), path.join(root, 'skills'));

    expect(loadWorkspaceSkills(root)).toEqual({ skills: [], diagnostics: [] });
  });
});

describe('formatSkillsIndex', () => {
  it('escapes metadata and wraps entries in available_skills', () => {
    const text = formatSkillsIndex([
      {
        name: 'safe-name',
        description: '<b>&"\'</b>',
        path: 'skills/safe-name/SKILL.md',
        source: 'directory',
        bodyBytes: 1,
      },
    ]);
    expect(text).toContain('<available_skills>');
    expect(text).toContain('name="safe-name"');
    expect(text).toContain('location="skills/safe-name/SKILL.md"');
    expect(text).toContain('&lt;b&gt;&amp;&quot;&apos;&lt;/b&gt;');
    expect(text).not.toContain('<b>');
    expect(text).toContain('read_file');
  });
});
