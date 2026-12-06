import type { VisionClient, VisionRequestTarget } from './vision/client';
import { isUnprocessableMediaError } from './vision/errors';
import type { VFSAPI } from 'vfs';
import { MediaEligibilityGate } from './media-eligibility';
import type { EventBus } from './event-bus';

export const PROCESS_MEDIA_BATCH_LIMIT = 50;

type ProcessMediaAction = 'classify' | 'rename';

export interface ProcessMediaParams {
  hashes?: unknown;
  actions?: unknown;
  vision?: unknown;
}

interface ProcessMediaResult {
  hash: string;
  status: 'processed' | 'skipped' | 'failed';
  actions: ProcessMediaAction[];
  tags?: string[];
  filename?: string;
  reason?: string;
}

export interface ProcessMediaSummary {
  requested: number;
  included: number;
  processed: number;
  skipped: number;
  failed: number;
  results: ProcessMediaResult[];
}

interface ProcessMediaDependencies {
  api: VFSAPI;
  vision: VisionClient;
  events: EventBus;
}

function uniqueHashes(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const hash = entry.trim();
    if (hash) seen.add(hash);
  }
  return [...seen];
}

function uniqueActions(raw: unknown): ProcessMediaAction[] {
  if (!Array.isArray(raw) || raw.length === 0) return ['classify', 'rename'];
  const actions = new Set<ProcessMediaAction>();
  for (const entry of raw) {
    if (entry === 'classify' || entry === 'rename') actions.add(entry);
  }
  return [...actions];
}

function parseVisionTarget(raw: unknown): VisionRequestTarget | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'object') throw new Error('vision must be an object');
  const record = raw as Record<string, unknown>;
  const model = typeof record.model === 'string' ? record.model.trim() : '';
  const baseUrl =
    typeof record.baseUrl === 'string' ? record.baseUrl.trim().replace(/\/+$/, '') : '';
  if (!model || !baseUrl) throw new Error('vision baseUrl and model are required');

  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error('vision baseUrl is invalid');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('vision baseUrl must be http(s)');
  }
  const hostname = url.hostname.toLowerCase();
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(hostname)) {
    throw new Error('vision baseUrl must be a local loopback address');
  }
  return { baseUrl, model };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function processMediaBatch(
  dependencies: ProcessMediaDependencies,
  params: ProcessMediaParams
): Promise<ProcessMediaSummary> {
  const { api, vision: visionClient, events } = dependencies;
  const requestedHashes = uniqueHashes(params.hashes);
  const actions = uniqueActions(params.actions);
  const hashes = requestedHashes.slice(0, PROCESS_MEDIA_BATCH_LIMIT);
  if (hashes.length === 0) throw new Error('hashes is required');
  if (actions.length === 0) throw new Error('actions must contain classify or rename');
  const vision = parseVisionTarget(params.vision);
  if (!vision) throw new Error('vision baseUrl and model are required');

  const gate = new MediaEligibilityGate(api);
  const results: ProcessMediaResult[] = [];
  let tagsChanged = false;

  for (const hash of hashes) {
    const metadata = api.getMetadata(hash);
    if (!metadata) {
      results.push({ hash, status: 'skipped', actions, reason: 'media not found' });
      continue;
    }
    if (metadata.is_deleted === 1) {
      results.push({ hash, status: 'skipped', actions, reason: 'media is in the trash' });
      continue;
    }
    const eligibility = gate.evaluate(hash);
    if (!eligibility?.eligible) {
      results.push({
        hash,
        status: 'skipped',
        actions,
        reason: eligibility?.message ?? 'media is not eligible for AI processing',
      });
      continue;
    }

    const result: ProcessMediaResult = { hash, status: 'processed', actions };
    for (const action of actions) {
      try {
        if (action === 'classify') {
          const classification = await visionClient.classifyTagsByHash(hash, vision);
          if (classification.tags.length === 0) throw new Error('AI returned no tags');
          const applied = api.applyClassification({
            hash,
            tags: classification.tags,
            aliases: classification.aliases,
            confidence: classification.confidence,
            modelUsed: classification.model,
          });
          result.tags = applied.tags;
          tagsChanged = true;
        } else {
          const rename = await visionClient.renameByHash(hash, vision);
          if (!rename.suggestedName || rename.suggestedName === hash) {
            throw new Error('AI returned no usable filename');
          }
          api.updateMetadata({ hash, updates: { ai_filename: rename.suggestedName } });
          result.filename = rename.suggestedName;
        }
      } catch (error) {
        result.status = isUnprocessableMediaError(error) ? 'skipped' : 'failed';
        result.reason = errorMessage(error);
      }
    }
    results.push(result);
  }

  if (tagsChanged) events.emit('tags:updated', {});

  const counts = { processed: 0, skipped: 0, failed: 0 };
  for (const result of results) counts[result.status] += 1;
  return {
    requested: requestedHashes.length,
    included: hashes.length,
    ...counts,
    results,
  };
}
