import { describe, expect, it } from 'vitest';
import type { OneShotSaveResult } from '../src/capture/one-shot';
import type { MediaCandidate, PageScanResult } from '../src/capture/types';
import {
  createMediaTools,
  type LibraryBackend,
  type MediaPage,
} from '../src/agent/tools/media-tools';
import type { PiToolContext, PiToolHandler, PiToolResult } from '../src/agent/pi/protocol';
import { AGENT_TOOL_SURFACE_NAMES, toolAccess } from '../src/agent/tools/catalog';
import { READ_ONLY_AGENT_TOOL_NAMES } from '../src/agent/policy';
import type { MediaVisionTarget } from '../src/agent/providers/vision';

const DEFAULT_VISION_TARGET: MediaVisionTarget = {
  endpoint: 'http://localhost:11434',
  model: 'llava:7b',
};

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
  calls: Array<{ method: string; params?: Record<string, unknown>; timeoutMs?: number }> = [];
  responses: Record<string, { success: boolean; data?: unknown; error?: string }> = {};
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
    params?: Record<string, unknown>,
    timeoutMs?: number
  ): Promise<{ success: boolean; data?: T; error?: string }> {
    this.calls.push({ method, params, timeoutMs });
    return (this.responses[method] ?? this.response) as {
      success: boolean;
      data?: T;
      error?: string;
    };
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
    resolveVisionTarget?: (runId: string) => MediaVisionTarget;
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
    resolveVisionTarget: options.resolveVisionTarget ?? (() => DEFAULT_VISION_TARGET),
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

    expect(names).toEqual([
      'list_candidates',
      'note_media',
      'process_media',
      'rename_media',
      'save_candidates',
      'search_library',
      'star_media',
      'tag_media',
    ]);
    expect(tools.manifests.find((tool) => tool.name === 'list_candidates')?.kind).toBe('observe');
    expect(tools.manifests.find((tool) => tool.name === 'save_candidates')?.kind).toBe('capture');
    expect(tools.manifests.find((tool) => tool.name === 'search_library')?.kind).toBe('observe');
    expect(tools.manifests.find((tool) => tool.name === 'process_media')?.kind).toBe('system');
    expect(toolAccess('process_media')).toBe('write');
    expect(READ_ONLY_AGENT_TOOL_NAMES.has('process_media')).toBe(true);
    expect(AGENT_TOOL_SURFACE_NAMES.has('process_media')).toBe(true);
    expect(AGENT_TOOL_SURFACE_NAMES.has('search_library')).toBe(true);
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

  it('renames, tags, stars, and notes library items', async () => {
    const backend = new FakeLibrary();
    const file = {
      hash: 'abc123',
      mime_type: 'image/jpeg',
      size: 1234,
      source_url: 'https://example.com/cat.jpg',
      source_domain: 'example.com',
      captured_at: '2026-12-01T00:00:00.000Z',
      ai_filename: 'cat.jpg',
      tags: '["cat"]',
      category: 'image',
      confidence: 0.9,
      is_starred: 0,
      user_notes: null,
    };
    backend.responses.updateMetadata = {
      success: true,
      data: { success: true, updatedMetadata: { ...file, ai_filename: 'kitten.jpg' } },
    };
    backend.responses.removeFileTags = { success: true, data: { tags: [] } };
    backend.responses.addFileTags = { success: true, data: { tags: ['cat', 'cute'] } };
    backend.responses.setFileStarred = {
      success: true,
      data: { ...file, is_starred: 1 },
    };
    backend.responses.updateFileNotes = {
      success: true,
      data: { ...file, user_notes: 'keep' },
    };
    const { run } = setup({ backend });

    await expect(
      run('rename_media', { hash: 'abc123', filename: 'kitten.jpg' })
    ).resolves.toMatchObject({ details: { filename: 'kitten.jpg' } });
    await expect(
      run('tag_media', { hash: 'abc123', addTags: ['cute'], removeTags: ['video'] })
    ).resolves.toMatchObject({ details: { tags: ['cat', 'cute'] } });
    await expect(run('star_media', { hash: 'abc123', starred: true })).resolves.toMatchObject({
      details: { starred: true },
    });
    await expect(run('note_media', { hash: 'abc123', notes: 'keep' })).resolves.toMatchObject({
      details: { notes: 'keep' },
    });

    expect(backend.calls.map((call) => call.method)).toEqual([
      'updateMetadata',
      'removeFileTags',
      'addFileTags',
      'setFileStarred',
      'updateFileNotes',
    ]);
    expect(backend.calls[0]?.params).toEqual({
      hash: 'abc123',
      updates: { ai_filename: 'kitten.jpg' },
    });
  });

  it('validates metadata tool input and missing items', async () => {
    const noBackend = setup();
    await expect(
      noBackend.run('rename_media', { hash: 'abc123', filename: 'x.jpg' })
    ).rejects.toThrow(/unavailable/);

    const backend = new FakeLibrary();
    const { run } = setup({ backend });
    await expect(run('rename_media', { hash: '', filename: 'x.jpg' })).rejects.toThrow(
      /hash is required/
    );
    await expect(run('rename_media', { hash: 'abc123', filename: 'a/b.jpg' })).rejects.toThrow(
      /path separators/
    );
    await expect(run('tag_media', { hash: 'abc123' })).rejects.toThrow(/addTags or removeTags/);
    await expect(
      run('tag_media', { hash: 'abc123', addTags: ['x'], removeTags: 'bad' as never })
    ).rejects.toThrow(/must be an array/);
    await expect(run('star_media', { hash: 'abc123', starred: 'yes' as never })).rejects.toThrow(
      /boolean/
    );

    backend.responses.setFileStarred = { success: true, data: null };
    await expect(run('star_media', { hash: 'missing', starred: true })).rejects.toThrow(
      /not found/
    );
  });

  it('reports a missing agent page', async () => {
    const { run } = setup({ page: null });
    await expect(run('list_candidates', {})).rejects.toThrow(/No matching page tab/);
  });

  it('processes captured media through the app batch RPC', async () => {
    const backend = new FakeLibrary();
    backend.responses.processMedia = {
      success: true,
      data: {
        requested: 3,
        included: 2,
        processed: 1,
        skipped: 1,
        failed: 0,
        results: [
          { hash: 'a', status: 'processed', actions: ['classify'], tags: ['cat'] },
          { hash: 'b', status: 'skipped', actions: ['classify'], reason: 'media is in the trash' },
        ],
      },
    };
    const { run } = setup({ backend });

    const result = await run('process_media', {
      hashes: ['a', 'a', 'b', 'c'],
      actions: ['classify'],
    });

    expect(backend.calls[0]).toEqual({
      method: 'processMedia',
      params: {
        hashes: ['a', 'b', 'c'],
        actions: ['classify'],
        vision: DEFAULT_VISION_TARGET,
      },
      timeoutMs: 600_000,
    });
    expect(result.content[0]).toMatchObject({ type: 'text' });
    expect((result.content[0] as { text: string }).text).toContain(
      'Processed 1, skipped 1, failed 0'
    );
    expect((result.content[0] as { text: string }).text).toContain('media is in the trash');
  });

  it('defaults process_media to both actions and validates input', async () => {
    const backend = new FakeLibrary();
    backend.responses.processMedia = {
      success: true,
      data: {
        requested: 1,
        included: 1,
        processed: 1,
        skipped: 0,
        failed: 0,
        results: [{ hash: 'a', status: 'processed', actions: ['classify', 'rename'] }],
      },
    };
    const { run } = setup({ backend });

    await run('process_media', { hashes: ['a'] });
    expect(backend.calls[0]?.params).toEqual({
      hashes: ['a'],
      actions: ['classify', 'rename'],
      vision: DEFAULT_VISION_TARGET,
    });

    await expect(run('process_media', { hashes: [] })).rejects.toThrow(/hashes is required/);
    await expect(run('process_media', { hashes: ['a'], actions: ['other'] })).rejects.toThrow(
      /classify or rename/
    );

    backend.responses.processMedia = { success: false, error: 'backend down' };
    await expect(run('process_media', { hashes: ['a'] })).rejects.toThrow(/backend down/);
  });

  it('rejects a non-local vision target before calling the backend', async () => {
    const backend = new FakeLibrary();
    const { run } = setup({
      backend,
      resolveVisionTarget: () => {
        throw new Error('媒体识别仅支持本地模型，请为该任务选择本地 Ollama 提供商。');
      },
    });

    await expect(run('process_media', { hashes: ['a'] })).rejects.toThrow(/仅支持本地模型/);
    expect(backend.calls).toHaveLength(0);
  });

  it('adds a vision-model hint when a text-only model fails', async () => {
    const backend = new FakeLibrary();
    backend.responses.processMedia = {
      success: true,
      data: {
        requested: 1,
        included: 1,
        processed: 0,
        skipped: 0,
        failed: 1,
        results: [
          { hash: 'a', status: 'failed', actions: ['classify'], reason: 'model rejected image' },
        ],
      },
    };
    const { run } = setup({
      backend,
      resolveVisionTarget: () => ({ endpoint: 'http://localhost:11434', model: 'llama3:8b' }),
    });

    const result = await run('process_media', { hashes: ['a'], actions: ['classify'] });
    expect((result.content[0] as { text: string }).text).toContain('可能不支持图像输入');
  });
});
