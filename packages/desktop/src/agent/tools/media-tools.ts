import type { OneShotSaveResult } from '../../capture/one-shot';
import type { MediaCandidate, PageScanResult } from '../../capture/types';
import { domainFromUrl, type BrowserPolicy } from '../policy';
import type { PiToolContent, PiToolHandler, PiToolManifest, PiToolResult } from '../pi/protocol';

const DEFAULT_CANDIDATE_LIMIT = 30;
const DEFAULT_THUMBNAIL_LIMIT = 4;
const DEFAULT_THUMBNAIL_DIMENSION = 256;
const MAX_SAVE_IDS = 20;

export interface CandidateThumbnail {
  data: string;
  mimeType: 'image/png' | 'image/jpeg';
  width: number;
  height: number;
}

export interface MediaPage {
  getUrl(): string;
  scanImageCandidates(): Promise<PageScanResult>;
  scanVideoCandidates(): Promise<MediaCandidate[]>;
  loadThumbnail(
    candidate: MediaCandidate,
    maxDimension: number
  ): Promise<CandidateThumbnail | null>;
}

export interface LibraryBackend {
  request<T = unknown>(
    method: string,
    params?: Record<string, unknown>,
    timeoutMs?: number
  ): Promise<{ success: boolean; data?: T; error?: string }>;
  thumbnailUrl(hash: string, size?: 'small' | 'medium' | 'large'): string;
  fileUrl(hash: string, download?: boolean): string;
}

export interface MediaToolOptions {
  getPage: (tabId?: string | null) => MediaPage | null;
  saveCandidates: (
    candidates: MediaCandidate[],
    tabId?: string | null
  ) => Promise<OneShotSaveResult>;
  library?: () => LibraryBackend | null;
  policy?: BrowserPolicy;
  onSaved?: (runId: string, counts: { saved: number; skipped: number; failed: number }) => void;
  maxThumbnailDimension?: number;
}

export interface MediaToolSet {
  manifests: PiToolManifest[];
  handlers: Record<string, PiToolHandler>;
}

interface LibraryFile {
  hash: string;
  mime_type: string;
  size: number;
  source_url: string | null;
  source_domain: string | null;
  captured_at: string;
  ai_filename: string | null;
  tags: string | null;
  category: string;
  confidence: number;
  is_starred: number;
  user_notes: string | null;
}

interface LibraryListResult {
  items: LibraryFile[];
  total: number;
  hasMore: boolean;
  nextCursor?: string;
}

const MEDIA_TOOL_MANIFESTS: PiToolManifest[] = [
  {
    name: 'list_candidates',
    label: 'List media candidates',
    description:
      'Scan the resolved page tab for image and video candidates. Returns IDs, URLs, dimensions, and optional thumbnail images for vision decisions.',
    kind: 'observe',
    promptSnippet: 'list_candidates: list page media with thumbnails',
    promptGuidelines: [
      'Call list_candidates before saving. Use the returned IDs with save_candidates.',
    ],
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['all', 'image', 'video'] },
        max: { type: 'integer', minimum: 1, maximum: 100 },
        thumbnails: { type: 'boolean' },
        maxThumbnails: { type: 'integer', minimum: 0, maximum: 10 },
        tabId: {
          type: 'string',
          description: 'Optional page tab ID; defaults to the active tab',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'save_candidates',
    label: 'Save media candidates',
    description:
      'Save candidates returned by list_candidates. Uses the existing capture pipeline and VFS/file sink. Does not accept arbitrary URLs.',
    kind: 'capture',
    promptSnippet: 'save_candidates: save chosen candidate IDs',
    promptGuidelines: ['Only save IDs returned by the most recent list_candidates call.'],
    parameters: {
      type: 'object',
      properties: {
        ids: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          maxItems: MAX_SAVE_IDS,
        },
      },
      required: ['ids'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_library',
    label: 'Search media library',
    description:
      'Search existing media in the VFS library by text, MIME type, tag, or source domain. Returns metadata and thumbnail/file URLs.',
    kind: 'observe',
    promptSnippet: 'search_library: search existing captured media',
    promptGuidelines: ['Use search_library to avoid duplicates or to find earlier captures.'],
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        mimeType: { type: 'string', enum: ['image', 'video'] },
        tag: { type: 'string' },
        sourceDomain: { type: 'string' },
        limit: { type: 'integer', minimum: 1, maximum: 50 },
        offset: { type: 'integer', minimum: 0, maximum: 10000 },
        orderBy: {
          type: 'string',
          enum: ['captured_at', 'size', 'confidence', 'ai_filename', 'category', 'classified_at'],
        },
        order: { type: 'string', enum: ['asc', 'desc'] },
      },
      additionalProperties: false,
    },
  },
];

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function optionalString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function optionalBoolean(record: Record<string, unknown>, key: string, fallback: boolean): boolean {
  return typeof record[key] === 'boolean' ? record[key] : fallback;
}

function optionalInteger(
  record: Record<string, unknown>,
  key: string,
  fallback: number,
  min: number,
  max: number
): number {
  const value = record[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

function requirePage(
  getPage: (tabId?: string | null) => MediaPage | null,
  tabId?: string | null
): MediaPage {
  const page = getPage(tabId);
  if (!page) throw new Error('No matching page tab is available');
  return page;
}

function candidateArea(candidate: MediaCandidate): number {
  return (candidate.width ?? 0) * (candidate.height ?? 0);
}

function parseTags(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((tag): tag is string => typeof tag === 'string')
      : [];
  } catch {
    return [];
  }
}

function filenameFromUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const name = url.pathname.split('/').filter(Boolean).pop();
    return name ? decodeURIComponent(name) : url.hostname;
  } catch {
    return null;
  }
}

function buildCandidateText(candidates: MediaCandidate[], thumbnailIds: string[]): string {
  const list = candidates.map((candidate) => ({
    id: candidate.id,
    kind: candidate.kind,
    url: candidate.url,
    posterUrl: candidate.posterUrl ?? null,
    width: candidate.width ?? null,
    height: candidate.height ?? null,
    label: candidate.label ?? null,
    mimeType: candidate.mimeType ?? null,
  }));

  const thumbnailLine =
    thumbnailIds.length > 0
      ? `Thumbnails follow in this order: ${thumbnailIds.join(', ')}`
      : 'No thumbnails were attached.';

  return `Candidates (${list.length}):\n${JSON.stringify(list, null, 2)}\n${thumbnailLine}`;
}

/**
 * Media and library tools. Saving only accepts candidate IDs from the latest
 * list_candidates call; arbitrary URLs are never accepted.
 */
export function createMediaTools(options: MediaToolOptions): MediaToolSet {
  const maxThumbnailDimension = options.maxThumbnailDimension ?? DEFAULT_THUMBNAIL_DIMENSION;
  const candidateCache = new Map<
    string,
    { tabId: string | null; candidates: Map<string, MediaCandidate> }
  >();

  const handlers: Record<string, PiToolHandler> = {
    list_candidates: async (args, context): Promise<PiToolResult> => {
      const record = asRecord(args);
      const kindFilter = optionalString(record, 'kind') ?? 'all';
      if (!['all', 'image', 'video'].includes(kindFilter)) {
        throw new Error('kind must be all, image, or video');
      }
      const max = optionalInteger(record, 'max', DEFAULT_CANDIDATE_LIMIT, 1, 100);
      const includeThumbnails = optionalBoolean(record, 'thumbnails', true);
      const maxThumbnails = optionalInteger(
        record,
        'maxThumbnails',
        DEFAULT_THUMBNAIL_LIMIT,
        0,
        10
      );

      const tabId = optionalString(record, 'tabId');
      const page = requirePage(options.getPage, tabId);
      if (options.policy?.isMediaUrlAllowed && !options.policy.isMediaUrlAllowed(page.getUrl())) {
        throw new Error('Current page is blocked by domain policy');
      }
      await options.policy?.pace(domainFromUrl(page.getUrl()), context.signal);
      const imageScan = await page.scanImageCandidates();
      const videoCandidates = await page.scanVideoCandidates();

      const seen = new Set<string>();
      let candidates: MediaCandidate[] = [];
      for (const candidate of [...imageScan.candidates, ...videoCandidates]) {
        if (seen.has(candidate.id)) continue;
        seen.add(candidate.id);
        if (kindFilter === 'image' && candidate.kind === 'video') continue;
        if (kindFilter === 'video' && candidate.kind !== 'video') continue;
        candidates.push(candidate);
      }

      if (options.policy?.isMediaUrlAllowed) {
        const isAllowed = options.policy.isMediaUrlAllowed.bind(options.policy);
        candidates = candidates.filter((candidate) => {
          const urls = [candidate.url, candidate.posterUrl].filter((url): url is string =>
            Boolean(url)
          );
          return urls.length > 0 && urls.every((url) => isAllowed(url));
        });
      }

      candidates.sort((a, b) => candidateArea(b) - candidateArea(a));
      candidates = candidates.slice(0, max);

      candidateCache.set(context.runId, {
        tabId,
        candidates: new Map(candidates.map((candidate) => [candidate.id, candidate])),
      });

      const content: PiToolContent[] = [];
      const thumbnailIds: string[] = [];
      const thumbnails: Array<{ id: string; width: number; height: number; mimeType: string }> = [];

      if (includeThumbnails) {
        for (const candidate of candidates) {
          if (thumbnailIds.length >= maxThumbnails) break;
          const thumbnail = await page.loadThumbnail(candidate, maxThumbnailDimension);
          if (!thumbnail) continue;
          content.push({
            type: 'image',
            data: thumbnail.data,
            mimeType: thumbnail.mimeType,
          });
          thumbnailIds.push(candidate.id);
          thumbnails.push({
            id: candidate.id,
            width: thumbnail.width,
            height: thumbnail.height,
            mimeType: thumbnail.mimeType,
          });
        }
      }

      return {
        content: [{ type: 'text', text: buildCandidateText(candidates, thumbnailIds) }, ...content],
        details: {
          candidates,
          thumbnails,
          scan: {
            totalFound: imageScan.totalFound,
            skippedSmall: imageScan.skippedSmall,
            skippedSvg: imageScan.skippedSvg,
            skippedIframes: imageScan.skippedIframes,
            capped: imageScan.capped,
          },
        },
      };
    },

    save_candidates: async (args, context): Promise<PiToolResult> => {
      const record = asRecord(args);
      if (!Array.isArray(record.ids) || record.ids.length === 0) {
        throw new Error('ids must be a non-empty array');
      }
      const ids = [
        ...new Set(
          record.ids
            .filter((id): id is string => typeof id === 'string')
            .map((id) => id.trim())
            .filter((id) => id.length > 0)
        ),
      ];
      if (ids.length === 0) throw new Error('ids must contain non-empty strings');
      if (ids.length > MAX_SAVE_IDS) throw new Error(`at most ${MAX_SAVE_IDS} ids can be saved`);

      const cache = candidateCache.get(context.runId);
      if (!cache) throw new Error('Call list_candidates before save_candidates');
      const missing = ids.filter((id) => !cache.candidates.has(id));
      if (missing.length > 0) {
        throw new Error(`Unknown candidate ids: ${missing.join(', ')}`);
      }

      const selected = ids.map((id) => cache.candidates.get(id) as MediaCandidate);
      if (options.policy?.isMediaUrlAllowed) {
        const isAllowed = options.policy.isMediaUrlAllowed.bind(options.policy);
        const blocked = selected.find((candidate) => {
          const urls = [candidate.url, candidate.posterUrl].filter((url): url is string =>
            Boolean(url)
          );
          return urls.length === 0 || urls.some((url) => !isAllowed(url));
        });
        if (blocked) throw new Error(`Candidate ${blocked.id} is blocked by domain policy`);
      }

      const domains = [
        ...new Set(
          selected
            .map((candidate) => domainFromUrl(candidate.pageUrl))
            .filter((domain): domain is string => Boolean(domain))
        ),
      ];
      for (const domain of domains) {
        await options.policy?.pace(domain, context.signal);
      }
      const result = await options.saveCandidates(selected, cache.tabId);

      try {
        options.onSaved?.(context.runId, {
          saved: result.saved,
          skipped: result.skipped,
          failed: result.failed,
        });
      } catch {
        // Run counters are best-effort; the saved media is authoritative.
      }

      const summary =
        `Saved ${result.saved}, duplicate ${result.duplicate}, ` +
        `skipped ${result.skipped}, failed ${result.failed}.`;
      return {
        content: [
          {
            type: 'text',
            text: `${summary}\n${JSON.stringify(result.items ?? [], null, 2)}`,
          },
        ],
        details: { ...result },
      };
    },

    search_library: async (args): Promise<PiToolResult> => {
      const backend = options.library?.() ?? null;
      if (!backend) throw new Error('Library backend is unavailable');

      const record = asRecord(args);
      const queryText = optionalString(record, 'query');
      if (queryText && queryText.length > 200) throw new Error('query is too long');
      const mimeType = optionalString(record, 'mimeType');
      if (mimeType && mimeType !== 'image' && mimeType !== 'video') {
        throw new Error('mimeType must be image or video');
      }
      const tag = optionalString(record, 'tag');
      if (tag && tag.length > 40) throw new Error('tag is too long');
      const sourceDomain = optionalString(record, 'sourceDomain');
      if (sourceDomain && sourceDomain.length > 200) {
        throw new Error('sourceDomain is too long');
      }
      const limit = optionalInteger(record, 'limit', 20, 1, 50);
      const offset = optionalInteger(record, 'offset', 0, 0, 10_000);
      const orderBy = optionalString(record, 'orderBy') ?? 'captured_at';
      const allowedOrder = [
        'captured_at',
        'size',
        'confidence',
        'ai_filename',
        'category',
        'classified_at',
      ];
      if (!allowedOrder.includes(orderBy)) throw new Error('unsupported orderBy');
      const order = optionalString(record, 'order') === 'asc' ? 'asc' : 'desc';

      const query: Record<string, unknown> = {
        limit,
        offset,
        status: 'active',
        orderBy,
        order,
        ...(queryText ? { q: queryText } : {}),
        ...(mimeType ? { mimeType } : {}),
        ...(tag ? { tag } : {}),
        ...(sourceDomain ? { sourceDomain } : {}),
      };

      const result = await backend.request<LibraryListResult>('listFiles', query);
      if (!result.success) {
        throw new Error(result.error ?? 'Library search failed');
      }
      const data = result.data;
      if (!data || !Array.isArray(data.items)) {
        throw new Error('Library returned an invalid result');
      }

      const items = data.items.map((file) => ({
        hash: file.hash,
        filename: file.ai_filename ?? filenameFromUrl(file.source_url) ?? file.hash,
        mimeType: file.mime_type,
        size: file.size,
        capturedAt: file.captured_at,
        category: file.category,
        confidence: file.confidence,
        starred: file.is_starred === 1,
        tags: parseTags(file.tags),
        sourceDomain: file.source_domain,
        sourceUrl: file.source_url,
        thumbnailUrl: backend.thumbnailUrl(file.hash, 'small'),
        fileUrl: backend.fileUrl(file.hash),
      }));

      return {
        content: [
          {
            type: 'text',
            text: `Library results (${data.total}):\n${JSON.stringify(items, null, 2)}`,
          },
        ],
        details: {
          query,
          total: data.total,
          hasMore: data.hasMore === true,
          nextCursor: data.nextCursor ?? null,
          items,
        },
      };
    },
  };

  return { manifests: MEDIA_TOOL_MANIFESTS, handlers };
}
