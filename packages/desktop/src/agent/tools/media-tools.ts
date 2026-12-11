import type { OneShotSaveResult } from '../../capture/one-shot';
import type { MediaCandidate, PageScanResult } from '../../capture/types';
import { domainFromUrl, type BrowserPolicy } from '../policy';
import type { PiToolContent, PiToolHandler, PiToolManifest, PiToolResult } from '../pi/protocol';
import { appearsVisionModel, type MediaVisionTarget } from '../providers/vision';
import { nt } from '../../native-i18n';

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

interface MediaToolOptions {
  getPage: (tabId?: string | null) => MediaPage | null;
  saveCandidates: (
    candidates: MediaCandidate[],
    tabId?: string | null
  ) => Promise<OneShotSaveResult>;
  library?: () => LibraryBackend | null;
  policy?: BrowserPolicy;
  onSaved?: (runId: string, counts: { saved: number; skipped: number; failed: number }) => void;
  maxThumbnailDimension?: number;
  resolveVisionTarget?: (runId: string) => MediaVisionTarget;
}

interface MediaToolSet {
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

interface ProcessMediaResultEntry {
  hash: string;
  status: 'processed' | 'skipped' | 'failed';
  actions: Array<'classify' | 'rename'>;
  tags?: string[];
  filename?: string;
  reason?: string;
}

interface ProcessMediaSummary {
  requested: number;
  included: number;
  processed: number;
  skipped: number;
  failed: number;
  results: ProcessMediaResultEntry[];
}

export const PROCESS_MEDIA_TOOL_MANIFEST: PiToolManifest = {
  name: 'process_media',
  label: 'Process captured media',
  description:
    'Run AI tagging and/or renaming for up to 50 captured media hashes. Returns per-hash results and counts; ineligible or trashed media is skipped.',
  kind: 'system',
  promptSnippet: 'process_media: tag or rename captured media hashes',
  promptGuidelines: [
    'Pass hashes from the trigger context, not arbitrary values.',
    'Use actions ["classify"] for tagging and ["rename"] for display filenames.',
  ],
  parameters: {
    type: 'object',
    properties: {
      hashes: {
        type: 'array',
        items: { type: 'string' },
        minItems: 1,
        maxItems: 50,
      },
      actions: {
        type: 'array',
        items: { type: 'string', enum: ['classify', 'rename'] },
        minItems: 1,
        maxItems: 2,
      },
    },
    required: ['hashes'],
    additionalProperties: false,
  },
};

export const MEDIA_TOOL_MANIFESTS: PiToolManifest[] = [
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
  {
    name: 'rename_media',
    label: 'Rename media file',
    description:
      'Rename a media library item by setting its display filename. Use hashes returned by search_library.',
    kind: 'system',
    promptSnippet: 'rename_media: set a library item display name',
    promptGuidelines: ['Only rename items the user explicitly identified.'],
    parameters: {
      type: 'object',
      properties: {
        hash: { type: 'string', description: 'Media hash from search_library' },
        filename: { type: 'string', description: 'New display filename' },
      },
      required: ['hash', 'filename'],
      additionalProperties: false,
    },
  },
  {
    name: 'tag_media',
    label: 'Edit media tags',
    description: 'Add or remove user tags on a media library item. Returns the resulting tag list.',
    kind: 'system',
    promptSnippet: 'tag_media: add or remove tags on a library item',
    promptGuidelines: ['Keep tags short; reuse existing tags when possible.'],
    parameters: {
      type: 'object',
      properties: {
        hash: { type: 'string', description: 'Media hash from search_library' },
        addTags: {
          type: 'array',
          items: { type: 'string' },
          maxItems: 20,
        },
        removeTags: {
          type: 'array',
          items: { type: 'string' },
          maxItems: 20,
        },
      },
      required: ['hash'],
      additionalProperties: false,
    },
  },
  {
    name: 'star_media',
    label: 'Star media',
    description: 'Set or clear the starred flag on a media library item.',
    kind: 'system',
    promptSnippet: 'star_media: star or unstar a library item',
    promptGuidelines: ['Use star_media only when the user asks to favorite an item.'],
    parameters: {
      type: 'object',
      properties: {
        hash: { type: 'string', description: 'Media hash from search_library' },
        starred: { type: 'boolean' },
      },
      required: ['hash', 'starred'],
      additionalProperties: false,
    },
  },
  {
    name: 'note_media',
    label: 'Update media notes',
    description: 'Replace the user notes on a media library item. An empty string clears them.',
    kind: 'system',
    promptSnippet: 'note_media: set a library item note',
    promptGuidelines: ['Notes are user-authored; do not invent facts the user did not provide.'],
    parameters: {
      type: 'object',
      properties: {
        hash: { type: 'string', description: 'Media hash from search_library' },
        notes: { type: 'string', maxLength: 4000 },
      },
      required: ['hash', 'notes'],
      additionalProperties: false,
    },
  },
  PROCESS_MEDIA_TOOL_MANIFEST,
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

const MAX_TAGS_PER_CALL = 20;
const MAX_TAG_LENGTH = 40;
const MAX_NOTES_LENGTH = 4000;
const MAX_FILENAME_LENGTH = 255;

function requireLibrary(options: MediaToolOptions): LibraryBackend {
  const library = options.library?.();
  if (!library) throw new Error('Media library is unavailable');
  return library;
}

function requireHash(record: Record<string, unknown>): string {
  const hash = optionalString(record, 'hash');
  if (!hash) throw new Error('hash is required');
  if (hash.length > 256) throw new Error('hash is invalid');
  return hash;
}

function normalizeTagList(raw: unknown, field: string): string[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new Error(`${field} must be an array`);
  if (raw.length > MAX_TAGS_PER_CALL) {
    throw new Error(`${field} accepts at most ${MAX_TAGS_PER_CALL} tags`);
  }
  const tags = raw.map((tag) => {
    if (typeof tag !== 'string') throw new Error(`${field} must contain strings`);
    const value = tag.trim();
    if (!value) throw new Error(`${field} must not contain empty tags`);
    if (value.length > MAX_TAG_LENGTH) throw new Error('tag is too long');
    return value;
  });
  return [...new Set(tags)];
}

async function requestLibrary<T>(
  library: LibraryBackend,
  method: string,
  params: Record<string, unknown>
): Promise<T> {
  const result = await library.request<T>(method, params);
  if (!result.success) throw new Error(result.error ?? `${method} failed`);
  return result.data as T;
}

function mediaSummary(file: LibraryFile): Record<string, unknown> {
  return {
    hash: file.hash,
    filename: file.ai_filename,
    tags: parseTags(file.tags),
    starred: file.is_starred === 1,
    notes: file.user_notes,
  };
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
      } catch (counterError) {
        // Run counters are best-effort; the saved media is authoritative.
        console.warn('[media-tools] onSaved counter callback threw', counterError);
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

    rename_media: async (args): Promise<PiToolResult> => {
      const record = asRecord(args);
      const hash = requireHash(record);
      const filename = optionalString(record, 'filename');
      if (!filename) throw new Error('filename is required');
      if (filename.length > MAX_FILENAME_LENGTH) throw new Error('filename is too long');
      if (/[\\/\0]/.test(filename)) throw new Error('filename must not contain path separators');
      const data = await requestLibrary<{ success: boolean; updatedMetadata?: LibraryFile }>(
        requireLibrary(options),
        'updateMetadata',
        { hash, updates: { ai_filename: filename } }
      );
      if (!data?.success || !data.updatedMetadata) throw new Error('Media item was not found');
      const summary = mediaSummary(data.updatedMetadata);
      return {
        content: [{ type: 'text', text: `Renamed media:\n${JSON.stringify(summary, null, 2)}` }],
        details: summary,
      };
    },

    tag_media: async (args): Promise<PiToolResult> => {
      const record = asRecord(args);
      const hash = requireHash(record);
      const addTags = normalizeTagList(record.addTags, 'addTags');
      const removeTags = normalizeTagList(record.removeTags, 'removeTags');
      if (addTags.length === 0 && removeTags.length === 0) {
        throw new Error('Provide addTags or removeTags');
      }
      const library = requireLibrary(options);
      let tags: string[] = [];
      if (removeTags.length > 0) {
        const removed = await requestLibrary<{ tags: string[] }>(library, 'removeFileTags', {
          hash,
          tags: removeTags,
        });
        tags = removed.tags ?? [];
      }
      if (addTags.length > 0) {
        const added = await requestLibrary<{ tags: string[] }>(library, 'addFileTags', {
          hash,
          tags: addTags,
        });
        tags = added.tags ?? [];
      }
      const summary = { hash, tags };
      return {
        content: [{ type: 'text', text: `Updated tags:\n${JSON.stringify(summary, null, 2)}` }],
        details: summary,
      };
    },

    star_media: async (args): Promise<PiToolResult> => {
      const record = asRecord(args);
      const hash = requireHash(record);
      if (typeof record.starred !== 'boolean') throw new Error('starred must be a boolean');
      const file = await requestLibrary<LibraryFile | null>(
        requireLibrary(options),
        'setFileStarred',
        {
          hash,
          starred: record.starred,
        }
      );
      if (!file) throw new Error('Media item was not found');
      const summary = mediaSummary(file);
      return {
        content: [{ type: 'text', text: `Updated star:\n${JSON.stringify(summary, null, 2)}` }],
        details: summary,
      };
    },

    note_media: async (args): Promise<PiToolResult> => {
      const record = asRecord(args);
      const hash = requireHash(record);
      if (typeof record.notes !== 'string') throw new Error('notes must be a string');
      if (record.notes.length > MAX_NOTES_LENGTH) throw new Error('notes are too long');
      const file = await requestLibrary<LibraryFile | null>(
        requireLibrary(options),
        'updateFileNotes',
        {
          hash,
          notes: record.notes,
        }
      );
      if (!file) throw new Error('Media item was not found');
      const summary = mediaSummary(file);
      return {
        content: [{ type: 'text', text: `Updated notes:\n${JSON.stringify(summary, null, 2)}` }],
        details: summary,
      };
    },

    process_media: async (args, context): Promise<PiToolResult> => {
      const backend = options.library?.() ?? null;
      if (!backend) throw new Error('Library backend is unavailable');

      const vision = options.resolveVisionTarget?.(context.runId);
      if (!vision) throw new Error(nt('automation.error.processMediaOnly'));

      const record = asRecord(args);
      const rawHashes = Array.isArray(record.hashes) ? record.hashes : [];
      const hashes = [
        ...new Set(
          rawHashes
            .filter((entry): entry is string => typeof entry === 'string')
            .map((entry) => entry.trim())
            .filter(Boolean)
        ),
      ].slice(0, 50);
      if (hashes.length === 0) throw new Error('hashes is required');

      const rawActions = Array.isArray(record.actions) ? record.actions : ['classify', 'rename'];
      const actions = [...new Set(rawActions)].filter(
        (entry): entry is 'classify' | 'rename' => entry === 'classify' || entry === 'rename'
      );
      if (actions.length === 0) throw new Error('actions must contain classify or rename');

      const result = await backend.request<ProcessMediaSummary>(
        'processMedia',
        { hashes, actions, vision },
        600_000
      );
      if (!result.success) throw new Error(result.error ?? 'Media processing failed');
      const summary = result.data;
      if (!summary) throw new Error('Media processing returned no result');

      const lines = [
        `Processed ${summary.processed}, skipped ${summary.skipped}, failed ${summary.failed} ` +
          `(requested ${summary.requested}, included ${summary.included}).`,
      ];
      for (const entry of summary.results) {
        if (entry.status === 'processed') continue;
        lines.push(`- ${entry.hash}: ${entry.status} (${entry.reason ?? 'no reason'})`);
      }
      if (summary.failed > 0 && !appearsVisionModel(vision.model)) {
        lines.push(nt('automation.error.visionModelHint', { model: vision.model }));
      }
      return {
        content: [{ type: 'text', text: lines.join('\n') }],
        details: summary,
      };
    },
  };

  return { manifests: MEDIA_TOOL_MANIFESTS, handlers };
}
