import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import {
  SKILLS_DIR_NAME,
  SKILL_BODY_LIMIT,
  SKILL_COUNT_LIMIT,
  SKILL_DESCRIPTION_LIMIT,
  isValidSkillName,
  loadWorkspaceSkills,
  parseSkillFrontmatter,
  type WorkspaceSkill,
} from '../agent/skills';
import { isInsideWorkspace } from '../agent/workspace';
import type { SkillCatalog, SkillImportResult, SkillImportSkipReason } from '../ipc/contract';

export const SKILL_IMPORT_FILE_LIMIT = 1024 * 1024;
export const SKILL_IMPORT_BATCH_LIMIT = 100;

export function sanitizeDisabledSkillNames(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const name = entry.trim();
    if (!isValidSkillName(name) || seen.has(name)) continue;
    seen.add(name);
    if (seen.size >= SKILL_COUNT_LIMIT) break;
  }
  return [...seen];
}

export function filterEnabledSkills(
  skills: readonly WorkspaceSkill[],
  disabled: readonly string[]
): WorkspaceSkill[] {
  if (disabled.length === 0) return [...skills];
  const blocked = new Set(disabled);
  return skills.filter((skill) => !blocked.has(skill.name));
}

export function listSkillCatalog(root: string | null, disabled: readonly string[]): SkillCatalog {
  if (!root) return { root: null, skills: [], diagnostics: [] };
  const loaded = loadWorkspaceSkills(root);
  const blocked = new Set(disabled);
  return {
    root,
    skills: loaded.skills.map((skill) => ({
      name: skill.name,
      description: skill.description,
      path: skill.path,
      source: skill.source,
      bodyBytes: skill.bodyBytes,
      enabled: !blocked.has(skill.name),
    })),
    diagnostics: loaded.diagnostics,
  };
}

interface PreparedSkill {
  name: string;
  body: string;
  folder: boolean;
  relativePath: string;
}

type PrepareResult =
  | { ok: true; skill: PreparedSkill }
  | { ok: false; reason: SkillImportSkipReason; message: string };

function prepareSkill(sourcePath: string): PrepareResult {
  let target = sourcePath;
  let folder = false;
  try {
    const stat = fs.statSync(sourcePath);
    if (stat.isDirectory()) {
      target = path.join(sourcePath, 'SKILL.md');
      folder = true;
    } else if (!stat.isFile()) {
      return { ok: false, reason: 'unreadable', message: 'Source is not a file or directory' };
    }
  } catch {
    return { ok: false, reason: 'unreadable', message: 'Source cannot be read' };
  }

  let buffer: Buffer;
  try {
    const stat = fs.statSync(target);
    if (!stat.isFile()) {
      return { ok: false, reason: 'unreadable', message: 'SKILL.md is missing' };
    }
    if (stat.size > SKILL_IMPORT_FILE_LIMIT) {
      return {
        ok: false,
        reason: 'too-large',
        message: `File exceeds ${SKILL_IMPORT_FILE_LIMIT} bytes`,
      };
    }
    buffer = fs.readFileSync(target);
  } catch {
    return { ok: false, reason: 'unreadable', message: 'Skill file cannot be read' };
  }

  if (buffer.includes(0)) {
    return { ok: false, reason: 'non-text', message: 'Skill file is not UTF-8 text' };
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return { ok: false, reason: 'non-text', message: 'Skill file is not UTF-8 text' };
  }

  const frontmatter = parseSkillFrontmatter(text);
  if (!frontmatter) {
    return { ok: false, reason: 'invalid', message: 'Skill file has no frontmatter block' };
  }
  const name = frontmatter.name?.trim() ?? '';
  if (!name) return { ok: false, reason: 'invalid', message: 'Skill name is required' };
  if (!isValidSkillName(name)) {
    return {
      ok: false,
      reason: 'invalid',
      message: 'Skill name must be lowercase words joined by single hyphens',
    };
  }
  const description = frontmatter.description?.trim() ?? '';
  if (!description) {
    return { ok: false, reason: 'invalid', message: 'Skill description is required' };
  }
  if (description.length > SKILL_DESCRIPTION_LIMIT) {
    return {
      ok: false,
      reason: 'invalid',
      message: `Description exceeds ${SKILL_DESCRIPTION_LIMIT} characters`,
    };
  }
  if (Buffer.byteLength(frontmatter.body, 'utf8') > SKILL_BODY_LIMIT) {
    return {
      ok: false,
      reason: 'too-large',
      message: `Skill body exceeds ${SKILL_BODY_LIMIT} bytes`,
    };
  }

  const named = path.basename(sourcePath) === 'SKILL.md';
  return {
    ok: true,
    skill: {
      name,
      body: text,
      folder: folder || named,
      relativePath: folder || named ? `skills/${name}/SKILL.md` : `skills/${name}.md`,
    },
  };
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException)?.code === 'ENOENT';
}

function removeExisting(target: string): void {
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(target);
  } catch (error) {
    if (isMissing(error)) return;
    throw error;
  }
  if (stat.isDirectory() && !stat.isSymbolicLink()) {
    fs.rmSync(target, { recursive: true, force: false });
  } else {
    fs.unlinkSync(target);
  }
}

export function importSkillSources(
  root: string,
  sources: readonly string[],
  overwrite: boolean
): SkillImportResult {
  const result: SkillImportResult = { imported: [], skipped: [] };
  const rootReal = fs.realpathSync(root);
  const skillsDir = ensureSkillsDir(rootReal);

  sources.forEach((sourcePath, index) => {
    if (index >= SKILL_IMPORT_BATCH_LIMIT) {
      result.skipped.push({
        path: sourcePath,
        reason: 'limit',
        message: `Only ${SKILL_IMPORT_BATCH_LIMIT} sources are imported per batch`,
      });
      return;
    }

    const prepared = prepareSkill(sourcePath);
    if (!prepared.ok) {
      result.skipped.push({ path: sourcePath, reason: prepared.reason, message: prepared.message });
      return;
    }

    const { name, body, folder, relativePath } = prepared.skill;
    const folderTarget = path.join(skillsDir, name);
    const flatTarget = path.join(skillsDir, `${name}.md`);

    if (!overwrite && (fs.existsSync(folderTarget) || fs.existsSync(flatTarget))) {
      result.skipped.push({
        path: sourcePath,
        reason: 'conflict',
        message: `Skill "${name}" already exists`,
      });
      return;
    }

    try {
      if (overwrite) {
        removeExisting(folderTarget);
        removeExisting(flatTarget);
      }
      const temp = path.join(skillsDir, `.import-${randomBytes(6).toString('hex')}.tmp`);
      fs.writeFileSync(temp, body, { mode: 0o600 });
      try {
        if (folder) {
          fs.mkdirSync(folderTarget, { mode: 0o700 });
          fs.renameSync(temp, path.join(folderTarget, 'SKILL.md'));
        } else {
          fs.renameSync(temp, flatTarget);
        }
      } catch (error) {
        try {
          fs.unlinkSync(temp);
        } catch {
          // temp already moved or never created
        }
        throw error;
      }
      result.imported.push(relativePath);
    } catch {
      result.skipped.push({
        path: sourcePath,
        reason: 'unreadable',
        message: 'Skill could not be written to the workspace',
      });
    }
  });

  return result;
}

function ensureSkillsDir(rootReal: string): string {
  const dir = path.join(rootReal, SKILLS_DIR_NAME);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const real = fs.realpathSync(dir);
  if (!isInsideWorkspace(rootReal, real)) {
    throw new Error('Skills directory resolves outside the workspace');
  }
  return real;
}

export function removeWorkspaceSkill(root: string, relativePath: string): void {
  const rootReal = fs.realpathSync(root);
  const skillsDir = fs.realpathSync(path.join(rootReal, SKILLS_DIR_NAME));

  const normalized = relativePath.replace(/\\/g, '/');
  if (!normalized.startsWith(`${SKILLS_DIR_NAME}/`)) {
    throw new Error('Skill path is outside the skills directory');
  }
  let rel = normalized;
  if (rel.endsWith('/SKILL.md')) rel = rel.slice(0, -'/SKILL.md'.length);
  if (rel.includes('..')) throw new Error('Skill path must not traverse upward');

  const target = path.resolve(rootReal, rel);
  if (path.dirname(target) !== skillsDir) {
    throw new Error('Skill path must be a direct child of the skills directory');
  }

  const stat = fs.lstatSync(target);
  if (stat.isSymbolicLink()) throw new Error('Refusing to remove a symlink');
  if (stat.isDirectory()) fs.rmSync(target, { recursive: true, force: false });
  else fs.unlinkSync(target);
}
