/**
 * Deterministic development fixtures.
 *
 * The same sharp version and inputs produce identical bytes, so seeding twice
 * deduplicates by content hash. BMP is encoded by hand because sharp has no
 * BMP output (we render raw pixels and write an uncompressed 24-bit file).
 */

import fs from 'node:fs';
import path from 'node:path';

import sharp from 'sharp';

export interface GeneratedFixture {
  /** Slug used in the seeded filename and source URL. */
  slug: string;
  mimeType: string;
  buffer: Buffer;
  label: string;
  width?: number;
  height?: number;
  capturedAt: string;
  sourceUrl: string;
  kind: 'image' | 'video' | 'audio';
}

const BASE_DATE = Date.UTC(2026, 4, 1, 10, 0, 0);
const FIXTURE_DIR = path.resolve(process.cwd(), 'packages', 'desktop', 'fixtures');

interface ImageSpec {
  slug: string;
  label: string;
  format: 'jpeg' | 'png' | 'webp' | 'gif';
  width: number;
  height: number;
  background: string;
  foreground: string;
}

const IMAGE_SPECS: ImageSpec[] = [
  {
    slug: 'sunset',
    label: 'Sunset Over Water',
    format: 'jpeg',
    width: 1600,
    height: 1000,
    background: '#f97316',
    foreground: '#1e293b',
  },
  {
    slug: 'forest',
    label: 'Misty Forest',
    format: 'jpeg',
    width: 1200,
    height: 800,
    background: '#166534',
    foreground: '#f0fdf4',
  },
  {
    slug: 'city',
    label: 'City Skyline',
    format: 'png',
    width: 1000,
    height: 1000,
    background: '#1d4ed8',
    foreground: '#e0e7ff',
  },
  {
    slug: 'diagram',
    label: 'Architecture Diagram',
    format: 'png',
    width: 900,
    height: 600,
    background: '#f8fafc',
    foreground: '#0f172a',
  },
  {
    slug: 'gradient',
    label: 'Gradient Study',
    format: 'webp',
    width: 1400,
    height: 900,
    background: '#7c3aed',
    foreground: '#f5f3ff',
  },
  {
    slug: 'texture',
    label: 'Texture Swatch',
    format: 'webp',
    width: 800,
    height: 800,
    background: '#0f766e',
    foreground: '#ecfeff',
  },
  {
    slug: 'animation',
    label: 'Animated Placeholder',
    format: 'gif',
    width: 400,
    height: 300,
    background: '#be123c',
    foreground: '#fff1f2',
  },
  {
    slug: 'sticker',
    label: 'Sticker',
    format: 'jpeg',
    width: 300,
    height: 200,
    background: '#facc15',
    foreground: '#422006',
  },
];

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function svgFor(spec: ImageSpec): Buffer {
  const fontSize = Math.max(28, Math.round(spec.width / 18));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${spec.width}" height="${spec.height}">
  <rect width="100%" height="100%" fill="${spec.background}"/>
  <rect x="${spec.width * 0.08}" y="${spec.height * 0.08}" width="${spec.width * 0.84}" height="${spec.height * 0.84}" fill="none" stroke="${spec.foreground}" stroke-width="6"/>
  <text x="50%" y="48%" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="${fontSize}" font-weight="700" fill="${spec.foreground}">${escapeXml(spec.label)}</text>
  <text x="50%" y="60%" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="${Math.round(fontSize * 0.45)}" fill="${spec.foreground}">${spec.width}x${spec.height} ${spec.format.toUpperCase()}</text>
</svg>`;
  return Buffer.from(svg);
}

function encodeBmp(width: number, height: number, rgba: Buffer): Buffer {
  const rowSize = Math.ceil((width * 3) / 4) * 4;
  const pixelSize = rowSize * height;
  const fileSize = 54 + pixelSize;
  const buffer = Buffer.alloc(fileSize);

  buffer.write('BM', 0, 'ascii');
  buffer.writeUInt32LE(fileSize, 2);
  buffer.writeUInt32LE(54, 10);
  buffer.writeUInt32LE(40, 14);
  buffer.writeInt32LE(width, 18);
  buffer.writeInt32LE(height, 22);
  buffer.writeUInt16LE(1, 26);
  buffer.writeUInt16LE(24, 28);
  buffer.writeUInt32LE(0, 30);
  buffer.writeUInt32LE(pixelSize, 34);
  buffer.writeInt32LE(2835, 38);
  buffer.writeInt32LE(2835, 42);
  buffer.writeUInt32LE(0, 46);
  buffer.writeUInt32LE(0, 50);

  // BMP stores rows bottom-up as BGR with each row padded to 4 bytes.
  for (let y = 0; y < height; y += 1) {
    const sourceRow = height - 1 - y;
    let offset = 54 + y * rowSize;
    for (let x = 0; x < width; x += 1) {
      const index = (sourceRow * width + x) * 4;
      buffer[offset] = rgba[index + 2];
      buffer[offset + 1] = rgba[index + 1];
      buffer[offset + 2] = rgba[index];
      offset += 3;
    }
  }
  return buffer;
}

async function renderSpec(spec: ImageSpec): Promise<Buffer> {
  const svg = svgFor(spec);
  switch (spec.format) {
    case 'jpeg':
      return sharp(svg).jpeg({ quality: 82, chromaSubsampling: '4:4:4' }).toBuffer();
    case 'png':
      return sharp(svg).png({ compressionLevel: 9, adaptiveFiltering: false }).toBuffer();
    case 'webp':
      return sharp(svg).webp({ quality: 80, effort: 4 }).toBuffer();
    case 'gif':
      return sharp(svg).gif().toBuffer();
  }
}

async function renderBmp(): Promise<Buffer> {
  const width = 320;
  const height = 200;
  const label = 'BMP Fixture';
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <rect width="100%" height="100%" fill="#dc2626"/>
      <text x="50%" y="50%" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="28" fill="#fff7ed">${label}</text>
    </svg>`
  );
  const { data } = await sharp(svg).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return encodeBmp(width, height, data);
}

function fixtureTime(index: number): string {
  return new Date(BASE_DATE + index * 19 * 60 * 60 * 1000).toISOString();
}

function bundledFile(name: string): Buffer {
  const filePath = path.join(FIXTURE_DIR, name);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Bundled fixture missing: ${filePath}`);
  }
  return fs.readFileSync(filePath);
}

export async function generateFixtures(): Promise<GeneratedFixture[]> {
  const fixtures: GeneratedFixture[] = [];

  for (const [index, spec] of IMAGE_SPECS.entries()) {
    fixtures.push({
      slug: spec.slug,
      mimeType: `image/${spec.format}`,
      buffer: await renderSpec(spec),
      label: spec.label,
      width: spec.width,
      height: spec.height,
      capturedAt: fixtureTime(index),
      sourceUrl: `https://images.example.com/${spec.slug}.${spec.format}`,
      kind: 'image',
    });
  }

  fixtures.push({
    slug: 'bmp-sample',
    mimeType: 'image/bmp',
    buffer: await renderBmp(),
    label: 'BMP Fixture',
    width: 320,
    height: 200,
    capturedAt: fixtureTime(IMAGE_SPECS.length),
    sourceUrl: 'https://images.example.com/bmp-sample.bmp',
    kind: 'image',
  });

  const videos = [
    { slug: 'sample-video', file: 'sample.mp4', label: 'Sample Video' },
    { slug: 'video-only', file: 'video-only.mp4', label: 'Video Only' },
  ];
  for (const [index, video] of videos.entries()) {
    fixtures.push({
      slug: video.slug,
      mimeType: 'video/mp4',
      buffer: bundledFile(video.file),
      label: video.label,
      capturedAt: fixtureTime(IMAGE_SPECS.length + 1 + index),
      sourceUrl: `https://video.example.com/${video.file}`,
      kind: 'video',
    });
  }

  fixtures.push({
    slug: 'audio-only',
    mimeType: 'audio/mp4',
    buffer: bundledFile('audio-only.m4a'),
    label: 'Audio Only',
    capturedAt: fixtureTime(IMAGE_SPECS.length + 3),
    sourceUrl: 'https://audio.example.com/audio-only.m4a',
    kind: 'audio',
  });

  return fixtures;
}
