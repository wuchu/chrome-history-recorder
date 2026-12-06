import fs from 'node:fs';
import path from 'node:path';
import { isInsideWorkspace } from './workspace';

export const SKILLS_DIR_NAME = 'skills';
export const SKILL_NAME_LIMIT = 64;
export const SKILL_DESCRIPTION_LIMIT = 1024;
export const SKILL_BODY_LIMIT = 32 * 1024;
export const SKILL_COUNT_LIMIT = 50;
export const SKILLS_INDEX_LIMIT = 16 * 1024;

export type WorkspaceSkillSource = 'directory' | 'file';

export interface WorkspaceSkill {
  name: string;
  description: string;
  path: string;
  source: WorkspaceSkillSource;
  bodyBytes: number;
}

export type WorkspaceSkillDiagnosticCode =
  | 'missing-frontmatter'
  | 'missing-name'
  | 'invalid-name'
  | 'missing-description'
  | 'description-too-long'
  | 'body-too-large'
  | 'duplicate-name'
  | 'outside-workspace'
  | 'unreadable'
  | 'binary'
  | 'skill-limit'
  | 'index-limit';

export interface WorkspaceSkillDiagnostic {
  path: string;
  code: WorkspaceSkillDiagnosticCode;
  message: string;
}

export interface WorkspaceSkills {
  skills: WorkspaceSkill[];
  diagnostics: WorkspaceSkillDiagnostic[];
}

export interface SkillFrontmatter {
  name: string | null;
  description: string | null;
  body: string;
}

const SKILL_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const XML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

export function isValidSkillName(name: string): boolean {
  return name.length > 0 && name.length <= SKILL_NAME_LIMIT && SKILL_NAME_PATTERN.test(name);
}

export function escapeSkillXml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => XML_ESCAPES[character] ?? character);
}

export function parseSkillFrontmatter(source: string): SkillFrontmatter | null {
  const lines = source.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (lines[0]?.trim() !== '---') return null;

  let closing = -1;
  for (let index = 1; index < lines.length; index += 1) {
    if (lines[index].trim() === '---') {
      closing = index;
      break;
    }
  }
  if (closing === -1) return null;

  let name: string | null = null;
  let description: string | null = null;
  for (const line of lines.slice(1, closing)) {
    const match = /^([A-Za-z][A-Za-z0-9_-]*)\s*:\s*(.*)$/.exec(line);
    if (!match) continue;
    const key = match[1].toLowerCase();
    if (key !== 'name' && key !== 'description') continue;
    const value = unquoteScalar(match[2].trim());
    if (key === 'name') name = value;
    else description = value;
  }

  return { name, description, body: lines.slice(closing + 1).join('\n') };
}

function unquoteScalar(value: string): string {
  if (value.length >= 2) {
    const quote = value[0];
    if ((quote === '"' || quote === "'") && value.endsWith(quote)) {
      return value.slice(1, -1);
    }
  }
  return value;
}

const SKILLS_INDEX_INSTRUCTIONS = [
  'The workspace lists user-authored skills below. When a request matches a skill description,',
  'read its file with the read_file tool and follow its procedure.',
  'Skills never grant new tools or permissions.',
].join(' ');

export function formatSkillsIndex(skills: WorkspaceSkill[]): string {
  const lines = [SKILLS_INDEX_INSTRUCTIONS, '<available_skills>'];
  for (const skill of skills) {
    const name = escapeSkillXml(skill.name);
    const location = escapeSkillXml(skill.path);
    const description = escapeSkillXml(skill.description);
    lines.push(`  <skill name="${name}" location="${location}">${description}</skill>`);
  }
  lines.push('</available_skills>');
  return lines.join('\n');
}

export function loadWorkspaceSkills(root: string): WorkspaceSkills {
  const result: WorkspaceSkills = { skills: [], diagnostics: [] };

  let rootReal: string;
  let skillsDir: string;
  try {
    rootReal = fs.realpathSync(root);
    if (!fs.statSync(rootReal).isDirectory()) return result;
    const dir = path.join(rootReal, SKILLS_DIR_NAME);
    if (!fs.statSync(dir).isDirectory()) return result;
    skillsDir = fs.realpathSync(dir);
  } catch {
    return result;
  }
  if (!isInsideWorkspace(rootReal, skillsDir)) return result;

  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(skillsDir, { withFileTypes: true });
  } catch {
    return result;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));

  const names = new Set<string>();
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;

    const candidate = resolveSkillCandidate(skillsDir, entry);
    if (!candidate) continue;

    const skill = readSkill(rootReal, candidate.file, candidate.source, result.diagnostics);
    if (!skill) continue;

    if (names.has(skill.name)) {
      result.diagnostics.push({
        path: skill.path,
        code: 'duplicate-name',
        message: `Skill name "${skill.name}" is already indexed; this file was skipped`,
      });
      continue;
    }
    if (result.skills.length >= SKILL_COUNT_LIMIT) {
      result.diagnostics.push({
        path: skill.path,
        code: 'skill-limit',
        message: `Only ${SKILL_COUNT_LIMIT} skills are indexed; this skill was skipped`,
      });
      continue;
    }
    if (formatSkillsIndex([...result.skills, skill]).length > SKILLS_INDEX_LIMIT) {
      result.diagnostics.push({
        path: skill.path,
        code: 'index-limit',
        message: `Skills index limit (${SKILLS_INDEX_LIMIT} bytes) exceeded; this skill was skipped`,
      });
      continue;
    }

    names.add(skill.name);
    result.skills.push(skill);
  }

  return result;
}

function resolveSkillCandidate(
  skillsDir: string,
  entry: fs.Dirent
): { file: string; source: WorkspaceSkillSource } | null {
  const entryPath = path.join(skillsDir, entry.name);
  let isDirectory = entry.isDirectory();
  if (entry.isSymbolicLink()) {
    try {
      isDirectory = fs.statSync(entryPath).isDirectory();
    } catch {
      return null;
    }
  }
  if (isDirectory) {
    return { file: path.join(entryPath, 'SKILL.md'), source: 'directory' };
  }
  if (entry.isFile() || entry.isSymbolicLink()) {
    if (!entry.name.endsWith('.md')) return null;
    return { file: entryPath, source: 'file' };
  }
  return null;
}

function readSkill(
  rootReal: string,
  candidate: string,
  source: WorkspaceSkillSource,
  diagnostics: WorkspaceSkillDiagnostic[]
): WorkspaceSkill | null {
  let real: string;
  try {
    real = fs.realpathSync(candidate);
  } catch {
    return null;
  }
  const relative = relativePath(rootReal, real);
  if (!isInsideWorkspace(rootReal, real)) {
    diagnostics.push({
      path: relativePath(rootReal, candidate),
      code: 'outside-workspace',
      message: 'Skill file resolves outside the workspace',
    });
    return null;
  }

  let stat: fs.Stats;
  let buffer: Buffer;
  try {
    stat = fs.statSync(real);
    if (!stat.isFile()) return null;
    buffer = fs.readFileSync(real);
  } catch {
    diagnostics.push({
      path: relative,
      code: 'unreadable',
      message: 'Skill file could not be read',
    });
    return null;
  }

  if (buffer.includes(0)) {
    diagnostics.push({ path: relative, code: 'binary', message: 'Skill file is not UTF-8 text' });
    return null;
  }

  const frontmatter = parseSkillFrontmatter(buffer.toString('utf8'));
  if (!frontmatter) {
    diagnostics.push({
      path: relative,
      code: 'missing-frontmatter',
      message: 'Skill file has no frontmatter block',
    });
    return null;
  }

  const name = frontmatter.name?.trim() ?? '';
  if (!name) {
    diagnostics.push({ path: relative, code: 'missing-name', message: 'Skill name is required' });
    return null;
  }
  if (!isValidSkillName(name)) {
    diagnostics.push({
      path: relative,
      code: 'invalid-name',
      message: `Skill name must be lowercase alphanumeric words joined by single hyphens (max ${SKILL_NAME_LIMIT} characters)`,
    });
    return null;
  }

  const description = frontmatter.description?.trim() ?? '';
  if (!description) {
    diagnostics.push({
      path: relative,
      code: 'missing-description',
      message: 'Skill description is required',
    });
    return null;
  }
  if (description.length > SKILL_DESCRIPTION_LIMIT) {
    diagnostics.push({
      path: relative,
      code: 'description-too-long',
      message: `Skill description exceeds ${SKILL_DESCRIPTION_LIMIT} characters`,
    });
    return null;
  }

  const bodyBytes = Buffer.byteLength(frontmatter.body, 'utf8');
  if (bodyBytes > SKILL_BODY_LIMIT) {
    diagnostics.push({
      path: relative,
      code: 'body-too-large',
      message: `Skill body exceeds ${SKILL_BODY_LIMIT} bytes`,
    });
    return null;
  }

  return { name, description, path: relative, source, bodyBytes };
}

function relativePath(rootReal: string, target: string): string {
  const relative = path.relative(rootReal, target);
  return relative ? relative.split(path.sep).join('/') : '.';
}
