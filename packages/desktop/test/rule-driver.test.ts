import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AgentRunManager } from '../src/agent/run-manager';
import { AgentRunStore } from '../src/agent/run-store';
import { RuleBasedAgentDriver } from '../src/agent/rule-driver';
import type { MediaPage } from '../src/agent/tools/media-tools';
import type { OneShotSaveResult } from '../src/capture/one-shot';
import type { MediaCandidate } from '../src/capture/types';

function pageWith(candidates: MediaCandidate[], videos: MediaCandidate[] = []): MediaPage {
  return {
    getUrl: () => 'https://example.com/',
    scanImageCandidates: async () => ({
      candidates,
      totalFound: candidates.length,
      skippedSmall: 0,
      skippedSvg: 0,
      skippedIframes: 0,
      capped: 0,
    }),
    scanVideoCandidates: async () => videos,
    loadThumbnail: async () => null,
  };
}

const SAVE_RESULT: OneShotSaveResult = {
  saved: 2,
  duplicate: 0,
  skipped: 0,
  failed: 0,
  items: [],
};

const stores: AgentRunStore[] = [];
const managers: AgentRunManager[] = [];
const tempDirs: string[] = [];

function setup(
  options: {
    page?: MediaPage | null;
    saveResult?: OneShotSaveResult;
    saveError?: Error;
  } = {}
) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rule-driver-'));
  tempDirs.push(dir);
  let nextId = 0;
  const store = new AgentRunStore({
    databasePath: path.join(dir, 'agent-runs.db'),
    Database,
    idFactory: () => `run-${++nextId}`,
  });
  stores.push(store);
  const manager = new AgentRunManager({ store });
  managers.push(manager);

  const page = options.page === undefined ? pageWith([]) : options.page;
  const saved: MediaCandidate[][] = [];
  const navigated: string[] = [];
  const driver = new RuleBasedAgentDriver({
    manager,
    getPage: () => page,
    navigate: async (url) => {
      navigated.push(url);
    },
    saveCandidates: async (candidates) => {
      saved.push(candidates);
      if (options.saveError) throw options.saveError;
      return options.saveResult ?? SAVE_RESULT;
    },
    maxCandidates: 2,
  });
  manager.setDriver(driver);

  return { store, manager, driver, saved, navigated };
}

afterEach(() => {
  for (const manager of managers.splice(0)) manager.dispose();
  for (const store of stores.splice(0)) {
    try {
      store.close();
    } catch {
      // Ignore double-close.
    }
  }
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('RuleBasedAgentDriver', () => {
  it('navigates, picks keyword matches, saves, and completes', async () => {
    const cat: MediaCandidate = {
      id: 'img:cat',
      kind: 'img',
      url: 'https://example.com/cat.jpg',
      pageUrl: 'https://example.com/',
      width: 100,
      height: 100,
      label: 'cat video',
    };
    const dog: MediaCandidate = {
      id: 'img:dog',
      kind: 'img',
      url: 'https://example.com/dog.jpg',
      pageUrl: 'https://example.com/',
      width: 2000,
      height: 2000,
      label: 'dog photo',
    };
    const kitten: MediaCandidate = {
      id: 'img:kitten',
      kind: 'img',
      url: 'https://example.com/kitten.jpg',
      pageUrl: 'https://example.com/',
      width: 500,
      height: 500,
      label: 'cat kitten',
    };
    const { manager, saved, navigated } = setup({ page: pageWith([dog, cat, kitten]) });

    const run = await manager.start({
      goal: 'save cat videos',
      targetUrl: 'https://example.com/cats',
    });

    expect(navigated).toEqual(['https://example.com/cats']);
    expect(saved).toHaveLength(1);
    expect(saved[0]?.map((candidate) => candidate.id)).toEqual(['img:kitten', 'img:cat']);

    const finished = manager.getRun(run.id);
    expect(finished?.status).toBe('completed');
    expect(finished?.terminalReason).toBe('rule-fallback');
    expect(finished?.savedCount).toBe(2);

    const steps = manager.listSteps(run.id);
    expect(steps.map((step) => step.kind)).toEqual(['navigate', 'observe', 'capture']);
    expect(steps[2]?.decision).toBe('save');
    expect(steps[2]?.confidence).toBe(0.5);
    expect(steps[2]?.reason).toBe('rule: keyword match');
  });

  it('uses the largest media when no keyword matches', async () => {
    const small: MediaCandidate = {
      id: 'img:small',
      kind: 'img',
      url: 'https://example.com/small.jpg',
      pageUrl: 'https://example.com/',
      width: 100,
      height: 100,
    };
    const large: MediaCandidate = {
      id: 'img:large',
      kind: 'img',
      url: 'https://example.com/large.jpg',
      pageUrl: 'https://example.com/',
      width: 1600,
      height: 900,
    };
    const { manager, saved } = setup({ page: pageWith([small, large]) });

    const run = await manager.start({ goal: 'xylophone' });
    expect(saved[0]?.map((candidate) => candidate.id)).toEqual(['img:large', 'img:small']);
    const steps = manager.listSteps(run.id);
    expect(steps.at(-1)?.reason).toBe('rule: largest media');
    expect(manager.getRun(run.id)?.savedCount).toBe(2);
  });

  it('completes without saving when the page has no candidates', async () => {
    const { manager, saved } = setup({ page: pageWith([]) });

    const run = await manager.start({ goal: 'goal' });
    expect(saved).toEqual([]);
    const finished = manager.getRun(run.id);
    expect(finished?.status).toBe('completed');
    expect(finished?.terminalReason).toBe('rule-fallback: no candidates');
    expect(manager.listSteps(run.id).map((step) => step.kind)).toEqual(['observe']);
  });

  it('ignores candidates without a fetchable URL', async () => {
    const { manager, saved } = setup({
      page: pageWith([
        {
          id: 'video:no-url',
          kind: 'video',
          url: '',
          posterUrl: 'https://example.com/poster.jpg',
          pageUrl: 'https://example.com/',
        },
        {
          id: 'img:omitted',
          kind: 'img',
          url: 'data:[omitted]',
          pageUrl: 'https://example.com/',
        },
      ]),
    });

    const run = await manager.start({ goal: 'goal' });
    expect(saved).toEqual([]);
    expect(manager.getRun(run.id)?.status).toBe('completed');
  });

  it('fails when no agent page exists', async () => {
    const { manager } = setup({ page: null });

    const run = await manager.start({ goal: 'goal' });
    const finished = manager.getRun(run.id);
    expect(finished?.status).toBe('failed');
    expect(finished?.lastError).toContain('No agent page');
  });

  it('fails when saving throws', async () => {
    const { manager } = setup({
      page: pageWith([
        {
          id: 'img:cat',
          kind: 'img',
          url: 'https://example.com/cat.jpg',
          pageUrl: 'https://example.com/',
        },
      ]),
      saveError: new Error('sink offline'),
    });

    const run = await manager.start({ goal: 'goal' });
    const finished = manager.getRun(run.id);
    expect(finished?.status).toBe('failed');
    expect(finished?.lastError).toContain('sink offline');
  });
});
