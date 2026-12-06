import { describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  DEFAULT_APP_CONFIG,
  DEFAULT_TASK_CONCURRENCY,
  DEFAULT_VIDEO_CAPTURE_MODE,
  DEFAULT_VIDEO_CAPTURE_MODE_BY_HOST,
  MAX_TASK_CONCURRENCY,
  MIN_TASK_CONCURRENCY,
  migrateLegacyScheduling,
  normalizeAppConfig,
  normalizeVideoCaptureModeByHost,
  type AppConfig,
} from '../src/types';
import { ConfigStore } from '../src/config-store';

function configWith(overrides: Partial<AppConfig>): AppConfig {
  return { ...DEFAULT_APP_CONFIG, ...overrides };
}

describe('media storage configuration', () => {
  it('defaults to the workspace blob root', () => {
    expect(DEFAULT_APP_CONFIG.mediaStoragePath).toBe('');
  });

  it('fills the field when loading a legacy configuration', () => {
    const legacy = { ...DEFAULT_APP_CONFIG } as Partial<AppConfig>;
    delete legacy.mediaStoragePath;

    const normalized = normalizeAppConfig(legacy as AppConfig);

    expect(normalized.mediaStoragePath).toBe('');
  });

  it('trims the path', () => {
    const normalized = normalizeAppConfig(configWith({ mediaStoragePath: '  /Volumes/media  ' }));

    expect(normalized.mediaStoragePath).toBe('/Volumes/media');
  });

  it('migrates a legacy archive target into the media storage path', () => {
    const migrated = migrateLegacyScheduling({
      mediaArchiveTargetPath: '  /Volumes/archive  ',
      mediaArchiveEnabled: true,
      mediaArchiveIntervalMinutes: 15,
      mediaArchiveConcurrency: 4,
    });

    expect(migrated.mediaStoragePath).toBe('/Volumes/archive');
    expect('mediaArchiveTargetPath' in migrated).toBe(false);
    expect('mediaArchiveEnabled' in migrated).toBe(false);
    expect('mediaArchiveIntervalMinutes' in migrated).toBe(false);
    expect('mediaArchiveConcurrency' in migrated).toBe(false);
  });

  it('prefers an explicit media storage path over the legacy target', () => {
    const migrated = migrateLegacyScheduling({
      mediaArchiveTargetPath: '/Volumes/old',
      mediaStoragePath: '/Volumes/new',
    });

    expect(migrated.mediaStoragePath).toBe('/Volumes/new');
  });
});

describe('task concurrency configuration', () => {
  it('defaults each concurrency to one and both AI task types to paused', () => {
    expect(DEFAULT_APP_CONFIG.ollamaMaxConcurrency).toBe(DEFAULT_TASK_CONCURRENCY);
    expect(DEFAULT_APP_CONFIG.classifyConcurrency).toBe(DEFAULT_TASK_CONCURRENCY);
    expect(DEFAULT_APP_CONFIG.renameConcurrency).toBe(DEFAULT_TASK_CONCURRENCY);
    expect(DEFAULT_APP_CONFIG.classifyPaused).toBe(true);
    expect(DEFAULT_APP_CONFIG.renamePaused).toBe(true);
  });

  it('clamps per-task concurrency into the supported range', () => {
    const normalized = normalizeAppConfig(
      configWith({
        ollamaMaxConcurrency: 0,
        classifyConcurrency: 99,
        renameConcurrency: 3.9,
      })
    );

    expect(normalized.ollamaMaxConcurrency).toBe(MIN_TASK_CONCURRENCY);
    expect(normalized.classifyConcurrency).toBe(MAX_TASK_CONCURRENCY);
    expect(normalized.renameConcurrency).toBe(3);
  });

  it('migrates legacy global scheduling fields', () => {
    const migrated = migrateLegacyScheduling({
      classificationConcurrency: 4,
      classificationPaused: false,
    });

    expect(migrated.ollamaMaxConcurrency).toBe(4);
    expect(migrated.classifyPaused).toBe(false);
    expect(migrated.renamePaused).toBe(false);
    expect('classificationConcurrency' in migrated).toBe(false);
    expect('classificationPaused' in migrated).toBe(false);
  });

  it('prefers new fields over legacy fields', () => {
    const migrated = migrateLegacyScheduling({
      classificationConcurrency: 4,
      classificationPaused: true,
      ollamaMaxConcurrency: 2,
      classifyPaused: false,
      renamePaused: false,
    });

    expect(migrated.ollamaMaxConcurrency).toBe(2);
    expect(migrated.classifyPaused).toBe(false);
    expect(migrated.renamePaused).toBe(false);
  });

  it('does not let defaults shadow a legacy running state', () => {
    const migrated = migrateLegacyScheduling({ classificationPaused: false });
    const normalized = normalizeAppConfig({
      ...DEFAULT_APP_CONFIG,
      ...migrated,
    } as AppConfig);

    expect(normalized.classifyPaused).toBe(false);
    expect(normalized.renamePaused).toBe(false);
  });

  it('loads a legacy config.json and persists only new scheduling fields', () => {
    const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'app-config-migration-'));
    try {
      fs.writeFileSync(
        path.join(workspace, 'config.json'),
        JSON.stringify({
          ollamaEndpoint: 'http://localhost:11434',
          classificationConcurrency: 4,
          classificationPaused: false,
        })
      );

      const store = new ConfigStore(workspace);
      const loaded = store.load();

      expect(loaded.ollamaMaxConcurrency).toBe(4);
      expect(loaded.classifyPaused).toBe(false);
      expect(loaded.renamePaused).toBe(false);

      store.update({ language: 'en-US' });
      const persisted = JSON.parse(
        fs.readFileSync(path.join(workspace, 'config.json'), 'utf-8')
      ) as Record<string, unknown>;
      expect(persisted.ollamaMaxConcurrency).toBe(4);
      expect(persisted.classificationConcurrency).toBeUndefined();
      expect(persisted.classificationPaused).toBeUndefined();
    } finally {
      fs.rmSync(workspace, { recursive: true, force: true });
    }
  });
});

describe('video capture mode configuration', () => {
  it('defaults to re-download with Douyin overrides', () => {
    expect(DEFAULT_APP_CONFIG.videoCaptureMode).toBe(DEFAULT_VIDEO_CAPTURE_MODE);
    expect(DEFAULT_APP_CONFIG.videoCaptureModeByHost).toEqual(DEFAULT_VIDEO_CAPTURE_MODE_BY_HOST);
    expect(DEFAULT_APP_CONFIG.videoCaptureModeByHost['douyin.com']).toBe('buffer-only');
  });

  it('rejects unknown modes and falls back to the global default', () => {
    const normalized = normalizeAppConfig(
      configWith({ videoCaptureMode: 'unknown' as unknown as AppConfig['videoCaptureMode'] })
    );
    expect(normalized.videoCaptureMode).toBe(DEFAULT_VIDEO_CAPTURE_MODE);
  });

  it('normalizes host suffixes and drops invalid entries', () => {
    const normalized = normalizeVideoCaptureModeByHost({
      '*.Example.COM': 'buffer-only',
      '.douyin.com': 're-download',
      invalid: 'sometimes',
      '': 'buffer-only',
    });

    expect(normalized).toEqual({
      'example.com': 'buffer-only',
      'douyin.com': 're-download',
    });
  });

  it('defaults optional gap filling to on and preserves an explicit opt-out', () => {
    expect(DEFAULT_APP_CONFIG.videoAssemblyFillGaps).toBe(true);
    expect(
      normalizeAppConfig(configWith({ videoAssemblyFillGaps: false })).videoAssemblyFillGaps
    ).toBe(false);

    const legacy = { ...DEFAULT_APP_CONFIG } as Partial<AppConfig>;
    delete legacy.videoAssemblyFillGaps;
    expect(normalizeAppConfig(legacy as AppConfig).videoAssemblyFillGaps).toBe(true);

    expect(
      normalizeAppConfig(configWith({ videoAssemblyFillGaps: 'yes' as unknown as boolean }))
        .videoAssemblyFillGaps
    ).toBe(true);
  });

  it('accepts an empty override map', () => {
    expect(normalizeVideoCaptureModeByHost({})).toEqual({});
  });

  it('falls back to the built-in overrides for non-object values', () => {
    expect(normalizeVideoCaptureModeByHost(null)).toEqual(DEFAULT_VIDEO_CAPTURE_MODE_BY_HOST);
    expect(normalizeVideoCaptureModeByHost('douyin.com')).toEqual(
      DEFAULT_VIDEO_CAPTURE_MODE_BY_HOST
    );
  });
});
