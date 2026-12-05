#!/usr/bin/env node
/**
 * Verifies the generated icon assets and, when the extension has been built,
 * that its manifest declares every icon at the expected size.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const masterSvg = path.join(repoRoot, 'packages/desktop/build/icon.svg');
const desktopPng = path.join(repoRoot, 'packages/desktop/build/icon.png');
const extensionIconDir = path.join(repoRoot, 'packages/extension/public/icon');
const extensionSizes = [16, 32, 48, 96, 128];
const builtExtensionDir = path.join(repoRoot, 'packages/extension/.wxt/chrome-mv3');
const builtManifest = path.join(builtExtensionDir, 'manifest.json');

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

function expectedIconMap() {
  return Object.fromEntries(extensionSizes.map((size) => [String(size), `icon/${size}.png`]));
}

async function checkBuiltManifest() {
  let manifest;
  try {
    manifest = JSON.parse(await fs.readFile(builtManifest, 'utf8'));
  } catch {
    console.log('[icons:check] skip built extension manifest (not built yet)');
    return;
  }

  const errorsBefore = errors.length;
  const expected = expectedIconMap();
  for (const key of ['icons', 'action.default_icon']) {
    const actual =
      key === 'icons' ? manifest.icons : manifest.action && manifest.action.default_icon;
    if (!actual || typeof actual !== 'object') {
      errors.push(`built manifest: missing ${key}`);
      continue;
    }
    for (const [size, file] of Object.entries(expected)) {
      if (actual[size] !== file) {
        errors.push(`built manifest: ${key}[${size}] expected "${file}", got "${actual[size]}"`);
      }
    }
  }

  for (const file of Object.values(expected)) {
    const absolute = path.join(builtExtensionDir, file);
    try {
      await fs.access(absolute);
    } catch {
      errors.push(`built extension: missing ${file}`);
    }
  }
  if (errors.length === errorsBefore) {
    console.log('[icons:check] ok  built extension manifest declares 16/32/48/96/128');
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
    for (const size of extensionSizes) {
      await checkPng(sharp, path.join(extensionIconDir, `${size}.png`), size);
    }
    await checkBuiltManifest();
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
