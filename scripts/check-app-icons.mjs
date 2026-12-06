#!/usr/bin/env node
/**
 * Verifies the generated desktop icon assets.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const masterSvg = path.join(repoRoot, 'packages/desktop/build/icon.svg');
const desktopPng = path.join(repoRoot, 'packages/desktop/build/icon.png');

const errors = [];

async function loadSharp() {
  try {
    const mod = await import('sharp');
    return mod.default;
  } catch (error) {
    errors.push(
      `sharp is required to inspect icons: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

async function checkPng(sharp, file, size, { requireAlpha = false } = {}) {
  try {
    const metadata = await sharp(file).metadata();
    if (metadata.format !== 'png') errors.push(`${file}: expected PNG, got ${metadata.format}`);
    if (metadata.width !== size || metadata.height !== size) {
      errors.push(`${file}: expected ${size}×${size}, got ${metadata.width}×${metadata.height}`);
    }
    if (requireAlpha && !metadata.hasAlpha) errors.push(`${file}: expected an alpha channel`);
    console.log(`[icons:check] ok  ${path.relative(repoRoot, file)}  ${size}×${size}`);
    return metadata;
  } catch (error) {
    errors.push(`${file}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

async function main() {
  try {
    await fs.access(masterSvg);
  } catch {
    errors.push(`missing master SVG: ${path.relative(repoRoot, masterSvg)}`);
  }

  const sharp = await loadSharp();
  if (sharp) {
    await checkPng(sharp, desktopPng, 1024, { requireAlpha: true });
  }

  if (errors.length > 0) {
    console.error(`[icons:check] FAILED (${errors.length} problem(s))`);
    for (const error of errors) console.error(`[icons:check] - ${error}`);
    process.exit(1);
  }
  console.log('[icons:check] all icon assets look good.');
}

main().catch((error) => {
  console.error('[icons:check] unexpected failure:', error);
  process.exit(1);
});
