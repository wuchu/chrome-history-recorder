#!/usr/bin/env node
/**
 * Hard-coded interface literal guard.
 *
 * Counts lines containing CJK characters in files that render user-visible
 * interface copy, and compares the per-file counts against `i18n-baseline.json`.
 * A count may fall freely; an increase fails, so a migrated file can never
 * silently regress. Regenerate the baseline with `--write` after a migration.
 *
 * CSS is excluded: the only Chinese in stylesheets is comments.
 * Test files are excluded: they intentionally assert Chinese copy, and the
 * localization design keeps the `zh-CN` catalog as the test default.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baselinePath = path.join(rootDir, 'i18n-baseline.json');

const SCAN_ROOTS = ['packages/ui/src', 'packages/ui/pages', 'packages/desktop/src'];
const EXTENSIONS = new Set(['.ts', '.tsx', '.html']);
const IGNORED_SEGMENTS = new Set(['node_modules', 'dist', 'build', 'test', 'tests', '__tests__']);
const CJK = /\p{Script=Han}/u;

function walk(dir, out) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED_SEGMENTS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (EXTENSIONS.has(path.extname(entry.name)) && !/\.test\./.test(entry.name)) {
      out.push(full);
    }
  }
}

function countCjkLines(file) {
  const text = fs.readFileSync(file, 'utf8');
  let count = 0;
  for (const line of text.split('\n')) if (CJK.test(line)) count += 1;
  return count;
}

function scan() {
  const files = [];
  for (const root of SCAN_ROOTS) walk(path.join(rootDir, root), files);
  const counts = {};
  for (const file of files.sort()) {
    const relative = path.relative(rootDir, file).split(path.sep).join('/');
    const count = countCjkLines(file);
    if (count > 0) counts[relative] = count;
  }
  return counts;
}

const current = scan();
const total = Object.values(current).reduce((sum, n) => sum + n, 0);
const writeMode = process.argv.includes('--write');

if (writeMode) {
  const payload = {
    $comment:
      'Baseline for scripts/check-i18n-literals.mjs. Counts may fall; an increase fails. Regenerate with: node scripts/check-i18n-literals.mjs --write',
    total,
    files: current,
  };
  fs.writeFileSync(baselinePath, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(`i18n baseline written: ${Object.keys(current).length} files, ${total} lines`);
  process.exit(0);
}

const baseline = fs.existsSync(baselinePath)
  ? JSON.parse(fs.readFileSync(baselinePath, 'utf8'))
  : { total: 0, files: {} };
const allowed = baseline.files ?? {};

const regressions = [];
for (const [file, count] of Object.entries(current)) {
  const budget = allowed[file] ?? 0;
  if (count > budget) regressions.push({ file, count, budget });
}

if (regressions.length > 0) {
  console.error('Hard-coded interface literals increased:');
  for (const { file, count, budget } of regressions) {
    console.error(`  ${file}: ${count} line(s), baseline allows ${budget}`);
  }
  console.error(
    `\nMove the new copy into packages/i18n/src/locales/ or update the baseline explicitly.`
  );
  process.exit(1);
}

const migrated = Object.entries(allowed).filter(([file, budget]) => (current[file] ?? 0) < budget);
const baselineTotal =
  typeof baseline.total === 'number'
    ? baseline.total
    : Object.values(allowed).reduce((s, n) => s + n, 0);
console.log(
  `i18n literals: ${total}/${baselineTotal} lines remaining in ${Object.keys(current).length} file(s)` +
    (migrated.length > 0
      ? ` (${migrated.length} file(s) below baseline — run --write to ratchet)`
      : '')
);
