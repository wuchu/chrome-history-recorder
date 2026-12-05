#!/usr/bin/env node
/**
 * Rasterizes the brand master SVG into every icon surface:
 * - packages/desktop/build/icon.png (1024, electron-builder app icon)
 * - packages/extension/public/icon/<size>.png (Chrome extension icon set)
 *
 * The master SVG is the single source of truth; never hand-edit the PNGs.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const masterSvg = path.join(repoRoot, 'packages/desktop/build/icon.svg');
const desktopPng = path.join(repoRoot, 'packages/desktop/build/icon.png');
const extensionIconDir = path.join(repoRoot, 'packages/extension/public/icon');
const extensionSizes = [16, 32, 48, 96, 128];

async function loadSharp() {
  try {
    const mod = await import('sharp');
    return mod.default;
  } catch (error) {
    console.error('[icons] sharp is required to generate icons.');
    console.error('[icons] Install workspace devDependencies first: pnpm install');
    console.error(`[icons] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

async function render(sharp, svg, size, target) {
  await fs.mkdir(path.dirname(target), { recursive: true });
  // Render above the target size, then downsample for clean edges at 16 px.
  await sharp(Buffer.from(svg), { density: 288 })
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toFile(target);
  const { size: bytes } = await fs.stat(target);
  console.log(`[icons] ${path.relative(repoRoot, target)}  ${size}×${size}  ${bytes} B`);
}

async function main() {
  const svg = await fs.readFile(masterSvg, 'utf8');
  const sharp = await loadSharp();

  await render(sharp, svg, 1024, desktopPng);
  for (const size of extensionSizes) {
    await render(sharp, svg, size, path.join(extensionIconDir, `${size}.png`));
  }

  console.log('[icons] done.');
}

main().catch((error) => {
  console.error('[icons] generation failed:', error);
  process.exit(1);
});
