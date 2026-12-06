import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VisionClient, type MediaReader, type VisionRequestTarget } from '../src/vision/client';
import { isUnprocessableMediaError } from '../src/vision/errors';

const DECODABLE = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/tiff'];

const TARGET: VisionRequestTarget = {
  baseUrl: 'http://localhost:11434/v1',
  model: 'llava:7b',
};

const media: MediaReader = {
  getMediaInfo: () => ({ mimeType: 'image/jpeg' }),
  getDecodableImageMimeTypes: () => DECODABLE,
  getThumbnail: async () => ({ buffer: Buffer.from([1, 2, 3]), mimeType: 'image/jpeg' }),
  getFile: () => ({ buffer: Buffer.from([1, 2, 3]), mimeType: 'image/jpeg' }),
  getTagVocabulary: () => ['cat', 'dog'],
};

interface ChatContentPart {
  type: string;
  text?: string;
  image_url?: { url?: string };
}

interface ChatBody {
  model: string;
  messages: Array<{ content: ChatContentPart[] }>;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

function chatBodyOf(init?: RequestInit): ChatBody {
  return JSON.parse(String(init?.body)) as ChatBody;
}

function promptOf(init?: RequestInit): string {
  return chatBodyOf(init).messages?.[0]?.content?.[0]?.text ?? '';
}

/**
 * Call the private vision request directly so queue-order tests do not depend
 * on media preparation timing.
 */
function callChat(
  client: VisionClient,
  prompt: string,
  target: VisionRequestTarget = TARGET
): Promise<string> {
  const internal = client as unknown as {
    callVision(
      prompt: string,
      buffer: ArrayBuffer,
      mimeType: string,
      target: VisionRequestTarget
    ): Promise<string>;
  };
  return internal.callVision(prompt, new ArrayBuffer(1), 'image/jpeg', target);
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async (url: string | URL, init?: RequestInit) => {
    if (String(url).endsWith('/v1/chat/completions')) {
      const prompt = promptOf(init);
      if (prompt.includes('文件名')) {
        return jsonResponse({ choices: [{ message: { content: '一只猫' } }] });
      }
      return jsonResponse({ choices: [{ message: { content: 'cat\nNEW:fluffy' } }] });
    }
    return new Response('', { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('VisionClient', () => {
  it('classifies through the injected media reader and vocabulary', async () => {
    const client = new VisionClient({ media });

    const result = await client.classifyTagsByHash('hash-1', TARGET);

    expect(result.tags).toEqual(['cat', 'fluffy']);
    expect(result.model).toBe('llava:7b');

    const chatCall = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith('/v1/chat/completions')
    );
    expect(chatCall).toBeDefined();
    const body = chatBodyOf(chatCall?.[1] as RequestInit);
    expect(body.model).toBe('llava:7b');
    expect(promptOf(chatCall?.[1] as RequestInit)).toContain('cat、dog');
    expect(body.messages[0].content[1]).toEqual({
      type: 'image_url',
      image_url: { url: `data:image/jpeg;base64,${Buffer.from([1, 2, 3]).toString('base64')}` },
    });
  });

  it('produces a sanitized rename result', async () => {
    const client = new VisionClient({ media });

    await expect(client.renameByHash('hash-2', TARGET)).resolves.toEqual({
      suggestedName: '一只猫',
      model: 'llava:7b',
    });
  });

  it('appends /v1 to a base URL without it', async () => {
    const client = new VisionClient({ media });

    const result = await client.classifyTagsByHash('hash-target', {
      baseUrl: 'http://localhost:9999',
      model: 'qwen2.5-vl',
    });

    expect(result.model).toBe('qwen2.5-vl');
    const chatCall = fetchMock.mock.calls.find(([url]) =>
      String(url).startsWith('http://localhost:9999/v1/chat/completions')
    );
    expect(chatCall).toBeDefined();
    expect(chatBodyOf(chatCall?.[1] as RequestInit).model).toBe('qwen2.5-vl');
  });

  it('applies updated prompt templates to later requests', async () => {
    const client = new VisionClient({ media });
    client.updatePromptTemplates({ rename: '只输出一个文件名' });

    await client.renameByHash('hash-template', TARGET);

    const chatCall = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith('/v1/chat/completions')
    );
    expect(promptOf(chatCall?.[1] as RequestInit)).toBe('只输出一个文件名');
  });

  it('falls back to the original file when thumbnails fail', async () => {
    const failingMedia: MediaReader = {
      getMediaInfo: () => ({ mimeType: 'image/png' }),
      getDecodableImageMimeTypes: () => DECODABLE,
      getThumbnail: async () => {
        throw new Error('thumbnail unavailable');
      },
      getFile: () => ({ buffer: Buffer.from([9, 8, 7]), mimeType: 'image/png' }),
      getTagVocabulary: () => [],
    };
    const client = new VisionClient({ media: failingMedia });

    const result = await client.classifyTagsByHash('hash-3', TARGET);
    expect(result.tags).toEqual(['cat', 'fluffy']);
    const chatCall = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith('/v1/chat/completions')
    );
    const body = chatBodyOf(chatCall?.[1] as RequestInit);
    expect(body.messages[0].content[1].image_url?.url).toBe(
      `data:image/png;base64,${Buffer.from([9, 8, 7]).toString('base64')}`
    );
  });

  it('skips unsupported formats before calling the vision service', async () => {
    const icoMedia: MediaReader = {
      getMediaInfo: () => ({ mimeType: 'image/x-icon' }),
      getDecodableImageMimeTypes: () => DECODABLE,
      getThumbnail: async () => null,
      getFile: () => ({ buffer: Buffer.from([1, 2, 3]), mimeType: 'image/x-icon' }),
      getTagVocabulary: () => [],
    };
    const client = new VisionClient({ media: icoMedia });

    await expect(client.classifyTagsByHash('ico-hash', TARGET)).rejects.toMatchObject({
      name: 'UnprocessableMediaError',
      reason: 'unsupported-format',
    });
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/chat/completions'))).toBe(
      false
    );
  });

  it('reports a video without a representative frame as permanent', async () => {
    const videoMedia: MediaReader = {
      getMediaInfo: () => ({ mimeType: 'video/mp4' }),
      getDecodableImageMimeTypes: () => DECODABLE,
      getThumbnail: async () => null,
      getFile: () => ({ buffer: Buffer.from([1, 2, 3]), mimeType: 'video/mp4' }),
      getTagVocabulary: () => [],
    };
    const client = new VisionClient({ media: videoMedia });

    await expect(client.renameByHash('video-hash', TARGET)).rejects.toMatchObject({
      name: 'UnprocessableMediaError',
      reason: 'no-representative-frame',
    });
  });

  it('reports invalid media bytes as permanent', async () => {
    const emptyMedia: MediaReader = {
      getMediaInfo: () => ({ mimeType: 'image/jpeg' }),
      getDecodableImageMimeTypes: () => DECODABLE,
      getThumbnail: async () => null,
      getFile: () => ({ buffer: Buffer.alloc(0), mimeType: 'image/jpeg' }),
      getTagVocabulary: () => [],
    };
    const client = new VisionClient({ media: emptyMedia });

    await expect(client.classifyTagsByHash('empty-hash', TARGET)).rejects.toMatchObject({
      name: 'UnprocessableMediaError',
      reason: 'invalid-media',
    });
  });

  it('keeps missing media as a transient error', async () => {
    const missingMedia: MediaReader = {
      getMediaInfo: () => null,
      getDecodableImageMimeTypes: () => DECODABLE,
      getThumbnail: async () => null,
      getFile: () => null,
      getTagVocabulary: () => [],
    };
    const client = new VisionClient({ media: missingMedia });

    const error = await client.classifyTagsByHash('missing-hash', TARGET).catch((caught) => caught);
    expect(error).toBeInstanceOf(Error);
    expect(isUnprocessableMediaError(error)).toBe(false);
  });

  it('limits concurrent vision requests to one', async () => {
    const client = new VisionClient({ media });

    const gates: Deferred<Response>[] = [];
    fetchMock.mockImplementation(async () => {
      const gate = deferred<Response>();
      gates.push(gate);
      return gate.promise;
    });

    const first = callChat(client, 'FIRST');
    const second = callChat(client, 'SECOND');

    await vi.waitFor(() => expect(gates).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(gates).toHaveLength(1);

    gates[0].resolve(jsonResponse({ choices: [{ message: { content: 'ok' } }] }));
    await expect(first).resolves.toBe('ok');

    await vi.waitFor(() => expect(gates).toHaveLength(2));
    gates[1].resolve(jsonResponse({ choices: [{ message: { content: 'ok' } }] }));
    await expect(second).resolves.toBe('ok');
  });

  it('admits queued requests in arrival order', async () => {
    const client = new VisionClient({ media });

    const prompts: string[] = [];
    const gates: Deferred<Response>[] = [];
    fetchMock.mockImplementation(async (_url: string | URL, init?: RequestInit) => {
      prompts.push(promptOf(init));
      const gate = deferred<Response>();
      gates.push(gate);
      return gate.promise;
    });

    const first = callChat(client, 'FIRST');
    const second = callChat(client, 'SECOND');

    await vi.waitFor(() => expect(gates).toHaveLength(1));
    gates[0].resolve(jsonResponse({ choices: [{ message: { content: 'ok' } }] }));
    await first;

    await vi.waitFor(() => expect(gates).toHaveLength(2));
    expect(prompts).toEqual(['FIRST', 'SECOND']);
    gates[1].resolve(jsonResponse({ choices: [{ message: { content: 'ok' } }] }));
    await second;
  });

  it('starts the request timeout only after a slot is acquired', async () => {
    const client = new VisionClient({ media });

    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');
    const gates: Deferred<Response>[] = [];
    fetchMock.mockImplementation(async () => {
      const gate = deferred<Response>();
      gates.push(gate);
      return gate.promise;
    });

    const first = callChat(client, 'FIRST');
    await vi.waitFor(() => expect(gates).toHaveLength(1));
    expect(timeoutSpy).toHaveBeenCalledTimes(1);

    const second = callChat(client, 'SECOND');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(timeoutSpy).toHaveBeenCalledTimes(1);

    gates[0].resolve(jsonResponse({ choices: [{ message: { content: 'ok' } }] }));
    await first;

    await vi.waitFor(() => expect(gates).toHaveLength(2));
    expect(timeoutSpy).toHaveBeenCalledTimes(2);

    gates[1].resolve(jsonResponse({ choices: [{ message: { content: 'ok' } }] }));
    await second;
  });

  it('releases the slot when a request fails', async () => {
    const client = new VisionClient({ media });

    let calls = 0;
    fetchMock.mockImplementation(async () => {
      calls += 1;
      if (calls === 1) return new Response('boom', { status: 500 });
      return jsonResponse({ choices: [{ message: { content: 'ok' } }] });
    });

    const first = callChat(client, 'FIRST');
    const second = callChat(client, 'SECOND');

    await expect(first).rejects.toThrow('Vision API error: 500');
    await expect(second).resolves.toBe('ok');
    expect(calls).toBe(2);
  });

  it('maps a 400 to actionable image-support guidance', async () => {
    const client = new VisionClient({ media });
    fetchMock.mockResolvedValue(new Response('no image', { status: 400 }));

    await expect(client.classifyTagsByHash('hash-400', TARGET)).rejects.toThrow(
      /可能不支持图片输入/
    );
  });

  it('maps a 404 to actionable model guidance', async () => {
    const client = new VisionClient({ media });
    fetchMock.mockResolvedValue(new Response('not found', { status: 404 }));

    await expect(client.classifyTagsByHash('hash-404', TARGET)).rejects.toThrow(/视觉模型/);
  });
});
