/**
 * `pnpm dev:seed` — populate the development workspace with deterministic
 * sample media and representative state.
 *
 * Media is ingested through the real VFSAPI path (hash, dedupe, blob layout)
 * so the UI and pipeline behave exactly as they do with captured files.
 */

import fs from 'node:fs';
import path from 'node:path';

import {
  BlobStorage,
  SQLiteDatabase,
  ThumbnailStorage,
  VFSAPI,
  ensureWorkspace,
} from '../../packages/vfs/src/lib';
import { resolveDevPaths, type DevPathsOptions } from './dev-paths';
import { runDevReset } from './dev-reset';
import { runDevSetup } from './dev-setup';
import { generateFixtures, type GeneratedFixture } from './fixtures';

export interface SeedOptions extends DevPathsOptions {
  ai?: boolean;
  reset?: boolean;
  now?: Date;
  isBackendUp?: (url: string) => Promise<boolean>;
  fixtures?: GeneratedFixture[];
}

export interface SeedResult {
  workspace: string;
  fixtures: number;
  saved: number;
  duplicates: number;
  thumbnails: number;
  classified: number;
  queued: number;
  filesBefore: number;
  filesAfter: number;
  blobsBefore: number;
  blobsAfter: number;
  trashFiles: number;
  tags: number;
  ai: boolean;
}

export class SeedError extends Error {
  constructor(message: string, hint?: string) {
    super(hint ? `${message}\n  ${hint}` : message);
    this.name = 'SeedError';
  }
}

async function defaultProbe(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(600) });
    return response.ok;
  } catch {
    return false;
  }
}

async function detectDevBackend(
  ports: { ws: number; http: number },
  probe: (url: string) => Promise<boolean>
): Promise<boolean> {
  const urls = [
    `http://127.0.0.1:${ports.http}/health`,
    `http://127.0.0.1:${ports.ws}/`,
    `http://127.0.0.1:${ports.ws}/health`,
  ];
  for (const url of urls) {
    if (await probe(url)) return true;
  }
  return false;
}

interface ClassificationPlan {
  tags: string[];
  aliases?: Record<string, string>;
  aiFilename?: string;
  category?: string;
  confidence?: number;
}

const PLANS: Record<string, ClassificationPlan> = {
  sunset: {
    tags: ['nature', 'landscape'],
    aliases: { scenery: 'nature' },
    aiFilename: 'sunset-over-water.jpg',
    category: 'nature',
    confidence: 0.94,
  },
  forest: {
    tags: ['nature', 'forest'],
    aiFilename: 'misty-forest.jpg',
    category: 'nature',
    confidence: 0.91,
  },
  city: {
    tags: ['urban', 'architecture'],
    aiFilename: 'city-skyline.png',
    category: 'urban',
    confidence: 0.88,
  },
  diagram: {
    tags: ['diagram', 'work'],
    aliases: { chart: 'diagram' },
    aiFilename: 'architecture-diagram.png',
    category: 'diagram',
    confidence: 0.83,
  },
  gradient: {
    tags: ['abstract', 'gradient'],
    aiFilename: 'gradient-study.webp',
    category: 'abstract',
    confidence: 0.77,
  },
  texture: {
    tags: ['texture', 'pattern'],
    aiFilename: 'texture-swatch.webp',
    category: 'texture',
    confidence: 0.81,
  },
  'sample-video': {
    tags: ['video', 'demo'],
    aiFilename: 'sample-video.mp4',
    category: 'video',
    confidence: 0.86,
  },
};

const MODEL = 'seed-vision:latest';

function countBlobFiles(workspace: string): number {
  const dir = path.join(workspace, 'blobs');
  if (!fs.existsSync(dir)) return 0;
  return fs.readdirSync(dir).filter((name) => !name.startsWith('.')).length;
}

function mergeConfig(workspace: string): void {
  const configPath = path.join(workspace, 'config.json');
  let existing: Record<string, unknown> = {};
  try {
    if (fs.existsSync(configPath)) {
      existing = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as Record<string, unknown>;
    }
  } catch {
    existing = {};
  }
  const next = {
    ...existing,
    classifyPaused: true,
    renamePaused: true,
    mediaArchiveEnabled: false,
  };
  fs.writeFileSync(configPath, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
  fs.writeFileSync(
    path.join(workspace, '.config-authoritative'),
    `${JSON.stringify({ createdAt: new Date().toISOString() }, null, 2)}\n`,
    { mode: 0o600 }
  );
}

export async function runSeed(options: SeedOptions = {}): Promise<SeedResult> {
  const { home, paths, ports } = resolveDevPaths(options);
  const probe = options.isBackendUp ?? defaultProbe;

  if (await detectDevBackend(ports, probe)) {
    throw new SeedError(
      'The development backend is running; seeding would race with it.',
      'Stop `pnpm dev:extension-app` (or the development desktop instance) and rerun.'
    );
  }

  if (options.reset) {
    if (fs.existsSync(paths.root)) runDevReset(options);
  }

  runDevSetup(options);
  ensureWorkspace(paths.workspacePath, { profile: 'development', dataHome: home });

  const db = new SQLiteDatabase(paths.workspacePath);
  const api = new VFSAPI(
    db,
    new BlobStorage(paths.workspacePath),
    new ThumbnailStorage(paths.workspacePath),
    paths.workspacePath
  );

  try {
    const fixtures = options.fixtures ?? (await generateFixtures());
    const filesBefore = api.getStats().totalFiles;
    const blobsBefore = countBlobFiles(paths.workspacePath);

    const hashes = new Map<string, string>();
    let saved = 0;
    let duplicates = 0;
    for (const fixture of fixtures) {
      const result = api.saveFile({
        buffer: fixture.buffer,
        mimeType: fixture.mimeType,
        sourceUrl: fixture.sourceUrl,
        capturedAt: fixture.capturedAt,
      });
      hashes.set(fixture.slug, result.hash);
      if (result.duplicate) duplicates += 1;
      else saved += 1;
    }

    let thumbnails = 0;
    for (const fixture of fixtures) {
      // Sharp (the thumbnail backend) cannot decode BMP; the file stays in the
      // library as a format-coverage sample without a thumbnail.
      if (fixture.kind === 'audio' || fixture.mimeType === 'image/bmp') continue;
      const hash = hashes.get(fixture.slug);
      if (!hash) continue;
      const thumbnail = await api.getThumbnail({ hash, size: 'medium' });
      if (thumbnail) thumbnails += 1;
    }

    let classified = 0;
    let queued = 0;
    const classifiedAt = new Date(Date.UTC(2026, 4, 3, 8, 0, 0)).toISOString();

    for (const fixture of fixtures) {
      const plan = PLANS[fixture.slug];
      const hash = hashes.get(fixture.slug);
      if (!plan || !hash) continue;

      if (options.ai) {
        api.enqueueTask({ taskType: 'classify', hash, priority: 5 });
        queued += 1;
        continue;
      }

      api.applyClassification({
        hash,
        tags: plan.tags,
        aliases: plan.aliases,
        confidence: plan.confidence,
        modelUsed: MODEL,
        classifiedAt,
      });
      api.updateMetadata({
        hash,
        updates: {
          category: plan.category,
          ai_filename: plan.aiFilename,
        },
      });
      classified += 1;
    }

    // Starred file, notes, and a trashed file for full UI coverage.
    const sunset = hashes.get('sunset');
    if (sunset) api.setFileStarred({ hash: sunset, starred: true });
    const animation = hashes.get('animation');
    if (animation) {
      api.updateFileNotes({ hash: animation, notes: '候选：动画示意图，待人工确认。' });
    }
    const sticker = hashes.get('sticker');
    if (sticker) api.trashFile({ hash: sticker });

    // Task states when running offline (or when --ai enqueued them).
    const forest = hashes.get('forest');
    const city = hashes.get('city');
    const gradient = hashes.get('gradient');
    if (forest && city && gradient) {
      api.enqueueTask({ taskType: 'classify', hash: forest, priority: 7 });
      api.enqueueTask({ taskType: 'classify', hash: city, priority: 6 });
      api.enqueueTask({ taskType: 'classify', hash: gradient, priority: 3 });
      if (!options.ai) {
        api.updateTaskStatus({ taskType: 'classify', hash: forest, status: 'completed' });
        api.updateTaskStatus({
          taskType: 'classify',
          hash: city,
          status: 'failed',
          error: 'Ollama unavailable during seed',
        });
      }
    }

    // Pin two vocabulary tags so the tag manager has representative state.
    for (const tag of api.listTags({ limit: 100 })) {
      if (tag.name === 'nature' || tag.name === 'texture') {
        api.setTagPinned({ id: tag.id, pinned: true });
      }
    }

    mergeConfig(paths.workspacePath);

    const stats = api.getStats();
    const blobsAfter = countBlobFiles(paths.workspacePath);
    const tags = api.listTags({ limit: 200 }).length;

    if (duplicates > 0 && stats.totalFiles !== filesBefore) {
      throw new SeedError(
        `Seeding was not idempotent: ${filesBefore} files before, ${stats.totalFiles} after`
      );
    }
    if (duplicates > 0 && blobsAfter !== blobsBefore) {
      throw new SeedError(
        `Seeding was not idempotent: ${blobsBefore} blobs before, ${blobsAfter} after`
      );
    }

    return {
      workspace: paths.workspacePath,
      fixtures: fixtures.length,
      saved,
      duplicates,
      thumbnails,
      classified,
      queued,
      filesBefore,
      filesAfter: stats.totalFiles,
      blobsBefore,
      blobsAfter,
      trashFiles: stats.trashFiles,
      tags,
      ai: options.ai === true,
    };
  } finally {
    db.close();
  }
}

export function formatSeedResult(result: SeedResult): string {
  return [
    'Development seed complete',
    `  workspace    ${result.workspace}`,
    `  fixtures     ${result.fixtures} (saved ${result.saved}, duplicates ${result.duplicates})`,
    `  thumbnails   ${result.thumbnails}`,
    `  classified   ${result.classified}${result.ai ? ' (AI queued instead)' : ''}`,
    `  queued tasks ${result.queued}`,
    `  files        ${result.filesBefore} -> ${result.filesAfter}`,
    `  blobs        ${result.blobsBefore} -> ${result.blobsAfter}`,
    `  trash        ${result.trashFiles}`,
    `  tags         ${result.tags}`,
    result.ai
      ? '  mode         --ai (classification left for a later Ollama run)'
      : '  mode         offline (classification fields written)',
  ].join('\n');
}
