import { describe, expect, it } from 'vitest';
import type { OneShotSaveResult } from '../src/capture/one-shot';
import type { MediaCandidate, PageScanResult } from '../src/capture/types';
import {
  createMediaTools,
  type LibraryBackend,
  type MediaPage,
} from '../src/agent/tools/media-tools';
import type { PiToolContext, PiToolHandler, PiToolResult } from '../src/agent/pi/protocol';

class FakeMediaPage implements MediaPage {
  imageCandidates: MediaCandidate[] = [
    {
      id: 'img:cat',
      kind: 'img',
      url: 'https://example.com/cat.jpg',
      pageUrl: 'https://example.com/',
      width: 800,
      height: 600,
      label: 'cat',
    },
    {
      id: 'poster:clip',
      kind: 'poster',
      url: 'https://example.com/poster.jpg',
      pageUrl: 'https://example.com/',
      width: 640,
      height: 360,
    },
  ];
  videoCandidates: MediaCandidate[] = [
    {
      id: 'video:clip',
      kind: 'video',
      url: 'https://example.com/clip.mp4',
      posterUrl: 'https://example.com/poster.jpg',
      pageUrl: 'https://example.com/',
      width: 1280,
      height: 720,
      label: 'clip',
    },
  ];
  thumbnailCalls: string[] = [];

  getUrl(): string {
    return 'https://example.com/';
  }

  async scanImageCandidates(): Promise<PageScanResult> {
    return {
      candidates: this.imageCandidates,
      totalFound: this.imageCandidates.length,
      skippedSmall: 0,
      skippedSvg: 0,
      skippedIframes: 0,
      capped: 0,
    };
  }

  async scanVideoCandidates(): Promise<MediaCandidate[]> {
    return this.videoCandidates;
  }

  async loadThumbnail(
    candidate: MediaCandidate,
    maxDimension: number
  ): Promise<{ data: string; mimeType: 'image/jpeg'; width: number; height: number } | null> {
    this.thumbnailCalls.push(candidate.id);
    return {
      data: 'dGh1bWI=',
      mimeType: 'image/jpeg',
      width: maxDimension,
      height: maxDimension,
    };
  }
}

class FakeLibrary implements LibraryBackend {
  calls: Array<{ method: string; params?: Record<string, unknown> }> = [];
  response: { success: boolean; data?: unknown; error?: string } = {
    success: true,
    data: {
      items: [
        {
          hash: 'abc123',
          mime_type: 'image/jpeg',
          size: 1234,
          source_url: 'https://example.com/cat.jpg',
          source_domain: 'example.com',
          captured_at: '2026-12-01T00:00:00.000Z',
          ai_filename: 'cat.jpg',
          tags: '["cat","video"]',
          category: 'image',
          confidence: 0.9,
          is_starred: 1,
          user_notes: null,
        },
      ],
      total: 1,
      hasMore: false,
    },
  };

  async request<T = unknown>(
    method: string,
    params?: Record<string, unknown>
  ): Promise<{ success: boolean; data?: T; error?: string }> {
    this.calls.push({ method, params });
    return this.response as { success: boolean; data?: T; error?: string };
  }

  thumbnailUrl(hash: string, size: 'small' | 'medium' | 'large' = 'medium'): string {
    return `http://thumb/${hash}?size=${size}`;
  }

  fileUrl(hash: string, download = false): string {
    return `http://file/${hash}${download ? '?download=1' : ''}`;
  }
}

const DEFAULT_SAVE: OneShotSaveResult = {
  saved: 1,
  duplicate: 0,
  failed: 0,
  skipped: 1,
  items: [
    {
      candidateId: 'video:clip',
      hash: 'saved-hash',
      path: 'http://file/saved-hash',
      size: 100,
      mimeType: 'video/mp4',
      sourceUrl: 'https://example.com/clip.mp4',
      pageUrl: 'https://example.com/',
      duplicate: false,
    },
  ],
};

function setup(
  options: {
    page?: FakeMediaPage | null;
    backend?: LibraryBackend | null;
    saveResult?: OneShotSaveResult;
  } = {}
) {
  const page = options.page === undefined ? new FakeMediaPage() : options.page;
  const saves: MediaCandidate[][] = [];
  const savedCounts: Array<{
    runId: string;
    counts: { saved: number; skipped: number; failed: number };
  }> = [];

  const tools = createMediaTools({
    getPage: () => page,
    saveCandidates: async (candidates) => {
      saves.push(candidates);
      return options.saveResult ?? DEFAULT_SAVE;
    },
    library: () => options.backend ?? null,
    onSaved: (runId, counts) => savedCounts.push({ runId, counts }),
  });

  let toolCall = 0;
  const context = (): PiToolContext => ({
    runId: 'run-1',
    toolCallId: `call-${++toolCall}`,
    signal: new AbortController().signal,
  });

  const run = async (name: string, args: Record<string, unknown>): Promise<PiToolResult> => {
    const handler: PiToolHandler | undefined = tools.handlers[name];
    if (!handler) throw new Error(`missing handler ${name}`);
    return handler(args, context());
  };

  return { page, tools, saves, savedCounts, run };
}

describe('createMediaTools', () => {
  it('exposes candidate, save, and library tools', () => {
    const { tools } = setup();
    const names = tools.manifests.map((tool) => tool.name).sort();

    expect(names).toEqual(['list_candidates', 'save_candidates', 'search_library']);
    expect(tools.manifests.find((tool) => tool.name === 'list_candidates')?.kind).toBe('observe');
    expect(tools.manifests.find((tool) => tool.name === 'save_candidates')?.kind).toBe('capture');
    expect(tools.manifests.find((tool) => tool.name === 'search_library')?.kind).toBe('observe');
  });

  it('lists candidates with thumbnails, caches IDs, and saves them', async () => {
    const { page, savedCounts, saves, run } = setup();

    const listed = await run('list_candidates', { max: 10, maxThumbnails: 2 });
    expect(listed.content).toHaveLength(3);
    expect(listed.content.filter((item) => item.type === 'image')).toHaveLength(2);

    const details = listed.details as {
      candidates: MediaCandidate[];
    };
    expect(details.candidates.map((candidate) => candidate.id)).toEqual([
      'video:clip',
      'img:cat',
      'poster:clip',
    ]);
    expect(page.thumbnailCalls).toEqual(['video:clip', 'img:cat']);

    const saved = await run('save_candidates', { ids: ['img:cat'] });
    expect(saves).toHaveLength(1);
    expect(saves[0]?.map((candidate) => candidate.id)).toEqual(['img:cat']);
    expect(saved.details).toMatchObject({ saved: 1, duplicate: 0, failed: 0, skipped: 1 });
    expect(savedCounts).toEqual([{ runId: 'run-1', counts: { saved: 1, skipped: 1, failed: 0 } }]);
  });

  it('filters videos and can omit thumbnails', async () => {
    const { page, run } = setup();

    const videos = await run('list_candidates', { kind: 'video' });
    const details = videos.details as { candidates: MediaCandidate[] };
    expect(details.candidates).toHaveLength(1);
    expect(details.candidates[0]?.id).toBe('video:clip');

    page.thumbnailCalls = [];
    const noThumbs = await run('list_candidates', { thumbnails: false });
    expect(noThumbs.content).toHaveLength(1);
    expect(page.thumbnailCalls).toEqual([]);
  });

  it('requires list_candidates and known IDs before saving', async () => {
    const beforeList = setup();
    await expect(beforeList.run('save_candidates', { ids: ['img:cat'] })).rejects.toThrow(
      /list_candidates/
    );

    const { run } = setup();
    await run('list_candidates', {});
    await expect(run('save_candidates', { ids: [] })).rejects.toThrow(/non-empty/);
    await expect(run('save_candidates', { ids: ['missing'] })).rejects.toThrow(/Unknown/);
    await expect(run('save_candidates', { ids: [] })).rejects.toThrow(/non-empty/);
  });

  it('searches the library with mapped query parameters', async () => {
    const backend = new FakeLibrary();
    const { run } = setup({ backend });

    const result = await run('search_library', {
      query: 'cat',
      mimeType: 'image',
      tag: 'cute',
      sourceDomain: 'example.com',
      limit: 5,
      offset: 2,
      orderBy: 'captured_at',
      order: 'desc',
    });

    expect(backend.calls).toEqual([
      {
        method: 'listFiles',
        params: {
          limit: 5,
          offset: 2,
          status: 'active',
          orderBy: 'captured_at',
          order: 'desc',
          q: 'cat',
          mimeType: 'image',
          tag: 'cute',
          sourceDomain: 'example.com',
        },
      },
    ]);

    const text = result.content[0]?.type === 'text' ? result.content[0].text : '';
    expect(text).toContain('cat.jpg');
    expect(text).toContain('http://thumb/abc123?size=small');
    expect(text).toContain('http://file/abc123');

    const details = result.details as {
      total: number;
      items: Array<{ tags: string[]; starred: boolean }>;
    };
    expect(details.total).toBe(1);
    expect(details.items[0]?.tags).toEqual(['cat', 'video']);
    expect(details.items[0]?.starred).toBe(true);
  });

  it('reports library failures and invalid filters', async () => {
    const noBackend = setup();
    await expect(noBackend.run('search_library', {})).rejects.toThrow(/unavailable/);

    const backend = new FakeLibrary();
    backend.response = { success: false, error: 'backend-disconnected' };
    const failed = setup({ backend });
    await expect(failed.run('search_library', {})).rejects.toThrow(/backend-disconnected/);

    const invalid = setup({ backend: new FakeLibrary() });
    await expect(invalid.run('search_library', { mimeType: 'audio' as never })).rejects.toThrow(
      /image or video/
    );
  });

  it('reports a missing agent page', async () => {
    const { run } = setup({ page: null });
    await expect(run('list_candidates', {})).rejects.toThrow(/No matching page tab/);
  });
});
