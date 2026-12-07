/**
 * Catalog parity check.
 *
 * Fails when the zh-CN and en catalogs diverge, when an English value contains
 * Chinese characters, when a source value is empty, or when a plural override
 * names an unknown key. Keys that no source file references are reported as
 * warnings (they matter at close-out, not while a phase is in flight).
 *
 * Run with tsx so the TypeScript catalogs are read directly and `pnpm lint`
 * does not depend on a prior build.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { en, enPlurals, zh } from '../packages/i18n/src/index';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_ROOTS = ['packages/ui/src', 'packages/ui/pages', 'packages/desktop/src'];
const EXTENSIONS = new Set(['.ts', '.tsx', '.html']);
const IGNORED = new Set(['node_modules', 'dist', 'build', 'test', 'tests', '__tests__']);

const zhKeys = Object.keys(zh);
const enKeys = Object.keys(en);
const errors: string[] = [];
const warnings: string[] = [];

const missingInEn = zhKeys.filter((key) => !(key in en));
const extraInEn = enKeys.filter((key) => !(key in zh));
if (missingInEn.length > 0) errors.push(`missing in en: ${missingInEn.join(', ')}`);
if (extraInEn.length > 0) errors.push(`present in en but not zh: ${extraInEn.join(', ')}`);

for (const key of zhKeys) {
  const value = (zh as Record<string, string>)[key];
  if (!value || value.trim().length === 0) errors.push(`empty zh value: ${key}`);
}
for (const key of enKeys) {
  const value = (en as Record<string, string>)[key];
  if (/\p{Script=Han}/u.test(value)) errors.push(`Chinese characters in en value: ${key}`);
}

for (const pluralKey of Object.keys(enPlurals)) {
  const base = pluralKey.replace(/\.(zero|one|two|few|many|other)$/, '');
  if (!(base in zh)) errors.push(`plural override without a base key: ${pluralKey}`);
}

function walk(dir: string, out: string[]): void {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (EXTENSIONS.has(path.extname(entry.name)) && !/\.test\./.test(entry.name)) {
      out.push(full);
    }
  }
}

const files: string[] = [];
for (const root of SOURCE_ROOTS) walk(path.join(rootDir, root), files);
const haystack = files.map((file) => fs.readFileSync(file, 'utf8')).join('\n');

const unused = zhKeys.filter(
  (key) => !haystack.includes(`'${key}'`) && !haystack.includes(`"${key}"`)
);
if (unused.length > 0)
  warnings.push(
    `${unused.length} catalog key(s) not referenced yet: ${unused.slice(0, 12).join(', ')}${unused.length > 12 ? ' …' : ''}`
  );

for (const warning of warnings) console.warn(`i18n: ${warning}`);
if (errors.length > 0) {
  console.error('i18n catalog parity failed:');
  for (const error of errors) console.error(`  ${error}`);
  process.exit(1);
}
console.log(`i18n catalog parity ok: ${zhKeys.length} key(s) in zh-CN and en`);
