/**
 * Vision Client
 *
 * OpenAI-compatible chat-completions client for local vision models. Runs in
 * the app process and reads media through an injected `MediaReader` backed by
 * the in-process VFSAPI. Any loopback server that implements
 * `/v1/chat/completions` (Ollama, LM Studio, llama.cpp, vLLM) is supported.
 */

import {
  DEFAULT_PROMPT_TEMPLATES,
  renderTemplate,
  resolveTemplate,
  type PromptTemplates,
} from './prompt-templates';
import { encodeBase64Async } from './base64';
import { evaluateMediaEligibility, isNativeVisionMimeType, normalizeMimeType } from './eligibility';
import { UnprocessableMediaError } from './errors';
import { AsyncSemaphore } from './semaphore';

/**
 * Media access needed by the classifier. Implemented by the app with VFSAPI.
 */
export interface MediaReader {
  /** Metadata for a hash, without reading the media bytes. */
  getMediaInfo(hash: string): { mimeType: string } | null;
  /** Image formats the bundled thumbnail decoder can actually read. */
  getDecodableImageMimeTypes(): string[];
  getThumbnail(
    hash: string,
    size: 'small' | 'medium' | 'large'
  ): Promise<{ buffer: Buffer | Uint8Array | number[]; mimeType: string } | null>;
  getFile(hash: string): { buffer: Buffer | Uint8Array | number[]; mimeType: string } | null;
  getTagVocabulary(limit: number): string[];
}

/**
 * Tag-focused classification result produced by a single vision call.
 */
export interface TagClassificationResult {
  tags: string[];
  aliases: Record<string, string>;
  confidence: number;
  model: string;
}

/**
 * Rename result produced by a single vision call.
 */
export interface RenameResult {
  suggestedName: string;
  model: string;
}

/**
 * Per-request vision target supplied by the calling automation task.
 */
export interface VisionRequestTarget {
  /** Provider base URL; `/v1` is appended when the path does not already end with it. */
  baseUrl: string;
  model: string;
}

/**
 * Vision Client configuration
 */
export interface VisionClientConfig {
  promptTemplates?: PromptTemplates;
  timeout?: number;
  media: MediaReader;
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: { content?: string } | null;
  }>;
}

/**
 * Build the tag classification prompt from a user-editable template. The
 * vocabulary is a bounded top-N window; the model may reuse an existing
 * canonical tag or declare a new one.
 */
function buildTagsPrompt(vocabulary: string[], template?: string): string {
  const vocab = vocabulary.map((tag) => tag.trim()).filter(Boolean);
  const vocabBlock =
    vocab.length > 0
      ? `已有标签（含义相同或相近时，直接复用已有标签名，不要创造近义词）：\n${vocab.join('、')}`
      : '当前词表为空，可以自由创建标签。';
  return renderTemplate(resolveTemplate(template, DEFAULT_PROMPT_TEMPLATES.classify), {
    vocabulary: vocabBlock,
  });
}

/**
 * Build the independent rename prompt from a user-editable template.
 */
function buildRenamePrompt(template?: string): string {
  return resolveTemplate(template, DEFAULT_PROMPT_TEMPLATES.rename);
}

/**
 * Sanitize filename
 */
function sanitizeFilename(name: string): string {
  return (
    name
      .replace(/[/\\:*?"<>|]/g, '')
      .replace(/\s+/g, '_')
      .trim()
      .slice(0, 50) || 'unnamed'
  );
}

/**
 * Normalize a provider base URL to the OpenAI-compatible API root.
 */
function normalizeVisionBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error('Vision base URL is required');
  }
  return /\/v1$/i.test(trimmed) ? trimmed : `${trimmed}/v1`;
}

/**
 * Convert a buffer returned by the in-process VFS into an ArrayBuffer.
 */
function normalizeFileBuffer(
  buffer: Buffer | Uint8Array | number[] | { type?: string; data?: number[] }
): ArrayBuffer {
  if (Array.isArray(buffer)) {
    return new Uint8Array(buffer).buffer as ArrayBuffer;
  }

  if (buffer && typeof buffer === 'object' && Array.isArray((buffer as { data?: number[] }).data)) {
    return new Uint8Array((buffer as { data: number[] }).data).buffer as ArrayBuffer;
  }

  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer as ArrayLike<number>);
  if (bytes.length === 0) {
    throw new Error('VFS returned empty or invalid file buffer');
  }

  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  return copy.buffer as ArrayBuffer;
}

/**
 * Normalize media bytes, reporting an invalid payload as permanent.
 */
function normalizeMediaBuffer(
  buffer: Buffer | Uint8Array | number[] | { type?: string; data?: number[] },
  mimeType: string,
  hash: string
): ArrayBuffer {
  try {
    return normalizeFileBuffer(buffer);
  } catch {
    throw new UnprocessableMediaError(
      'invalid-media',
      `Media bytes are invalid for ${mimeType || 'unknown type'} file ${hash}`,
      { hash }
    );
  }
}

/**
 * Parse an AI tag response.
 */
function parseTagsResult(content: string): string[] {
  const tags: string[] = [];
  const seen = new Set<string>();

  const push = (raw: string) => {
    let value = raw.trim();
    value = value.replace(/^[-*•\d.)\s]+/, '').trim();
    value = value.replace(/^tags?\s*[:：]\s*/i, '').trim();
    value = value.replace(/^new\s*[:：]\s*/i, '').trim();
    value = value.replace(/^["'`]+|["'`]+$/g, '').trim();
    value = value.replace(/[。.;；,，]+$/g, '').trim();
    if (!value || value.length > 40) return;
    if (/^(输出|格式|要求|示例|标签|note|output|format|rules?)/i.test(value)) return;
    const key = value.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    tags.push(value);
  };

  const jsonArray = content.match(/\[[\s\S]*\]/);
  if (jsonArray) {
    try {
      const parsed = JSON.parse(jsonArray[0]);
      if (Array.isArray(parsed)) {
        parsed.filter((tag): tag is string => typeof tag === 'string').forEach(push);
        if (tags.length > 0) return tags.slice(0, 12);
      }
    } catch {
      // fall through to line parsing
    }
  }

  const jsonObject = content.match(/\{[\s\S]*\}/);
  if (jsonObject) {
    try {
      const parsed = JSON.parse(jsonObject[0]);
      if (Array.isArray(parsed.tags)) {
        parsed.tags.filter((tag: unknown): tag is string => typeof tag === 'string').forEach(push);
        if (tags.length > 0) return tags.slice(0, 12);
      }
    } catch {
      // fall through to line parsing
    }
  }

  for (const line of content.split('\n')) {
    const cleaned = line.trim();
    if (!cleaned) continue;
    const parts = cleaned.split(/[,，、|]/);
    if (parts.length > 1) {
      parts.forEach(push);
    } else {
      push(cleaned);
    }
  }

  return tags.slice(0, 12);
}

/**
 * Parse an AI rename response into a sanitized display filename.
 */
function parseRenameResult(content: string, hash: string): string {
  const firstLine = content
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!firstLine) return hash;

  const cleaned = firstLine
    .replace(/^文件名\s*[:：]\s*/i, '')
    .replace(/^filename\s*[:：]\s*/i, '')
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\.(jpe?g|png|gif|webp|avif|mp4|webm|mov)$/i, '')
    .trim();

  const sanitized = sanitizeFilename(cleaned);
  return sanitized === 'unnamed' ? hash : sanitized;
}

/**
 * Vision Client
 */
export class VisionClient {
  private config: VisionClientConfig;
  private media: MediaReader;
  private readonly semaphore: AsyncSemaphore;

  constructor(config: VisionClientConfig) {
    this.config = {
      promptTemplates: config.promptTemplates,
      timeout: config.timeout ?? 60000,
      media: config.media,
    };
    this.media = config.media;
    this.semaphore = new AsyncSemaphore(1);
  }

  /**
   * Update the user-editable prompt templates.
   */
  updatePromptTemplates(promptTemplates?: PromptTemplates): void {
    this.config = { ...this.config, promptTemplates };
  }

  /**
   * Obtain a representative image for a media hash (large thumbnail when
   * available, otherwise the original blob), read in-process.
   *
   * Media that cannot produce a representative image raises a permanent
   * `UnprocessableMediaError`; transient failures keep their original error.
   */
  async getRepresentativeImage(hash: string): Promise<{ buffer: ArrayBuffer; mimeType: string }> {
    const info = this.media.getMediaInfo(hash);
    if (!info) {
      // Missing metadata/blob stays transient so a racing upload can recover.
      throw new Error(`File not found: ${hash}`);
    }

    const eligibility = evaluateMediaEligibility({
      mimeType: info.mimeType,
      decodableMimeTypes: this.media.getDecodableImageMimeTypes(),
    });
    if (!eligibility.eligible) {
      throw new UnprocessableMediaError('unsupported-format', `${eligibility.message} (${hash})`, {
        hash,
      });
    }

    try {
      const thumbnail = await this.media.getThumbnail(hash, 'large');
      if (thumbnail) {
        return {
          buffer: normalizeMediaBuffer(thumbnail.buffer, info.mimeType, hash),
          mimeType: thumbnail.mimeType,
        };
      }
    } catch (error) {
      if (error instanceof UnprocessableMediaError) {
        throw error;
      }
      console.warn('[VisionClient] Failed to get thumbnail, falling back to original file:', error);
    }

    const file = this.media.getFile(hash);
    if (!file) {
      throw new Error(`File not found: ${hash}`);
    }

    const fileMime = normalizeMimeType(file.mimeType || info.mimeType);

    // Sending raw video bytes to a vision model fails with a misleading
    // "Failed to load image" error. Report the real problem instead.
    if (fileMime.startsWith('video/')) {
      throw new UnprocessableMediaError(
        'no-representative-frame',
        `No representative frame available for video ${hash}; thumbnail generation failed or the video is invalid`,
        { hash }
      );
    }

    // Eligible non-native formats (for example TIFF) must go through the
    // thumbnail path. Reaching here means the decoder rejected the bytes.
    if (!isNativeVisionMimeType(fileMime)) {
      throw new UnprocessableMediaError(
        'invalid-media',
        `No representative thumbnail available for ${fileMime} file ${hash}; the media could not be decoded`,
        { hash }
      );
    }

    return {
      buffer: normalizeMediaBuffer(file.buffer, fileMime, hash),
      mimeType: fileMime,
    };
  }

  /**
   * Send a single vision request to a local OpenAI-compatible endpoint and
   * return the text content.
   */
  private async callVision(
    prompt: string,
    buffer: ArrayBuffer,
    mimeType: string,
    target: VisionRequestTarget
  ): Promise<string> {
    const model = target.model.trim();
    if (!model) {
      throw new Error('Vision model is required');
    }
    const baseUrl = normalizeVisionBaseUrl(target.baseUrl);
    const base64Image = await encodeBase64Async(new Uint8Array(buffer));
    const release = await this.semaphore.acquire();

    try {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: prompt },
                { type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64Image}` } },
              ],
            },
          ],
          stream: false,
        }),
        // Start the timeout after acquiring the slot so queued time does not
        // count against the request budget.
        signal: AbortSignal.timeout(this.config.timeout ?? 60000),
      });

      if (!response.ok) {
        const responseText = await response.text().catch(() => '');
        const detail = responseText ? `: ${responseText}` : '';
        if (response.status === 404) {
          throw new Error(
            `Vision model not found or chat endpoint unavailable for model "${model}"${detail}. ` +
              `请在提供商设置中选择已安装的视觉模型，或运行: ollama pull ${model}`
          );
        }
        if (response.status === 400) {
          throw new Error(
            `Vision request rejected for model "${model}"${detail}. ` +
              '该模型可能不支持图片输入，请选择视觉模型。'
          );
        }
        throw new Error(`Vision API error: ${response.status}${detail}`);
      }

      const data = (await response.json()) as ChatCompletionResponse;
      return data.choices?.[0]?.message?.content ?? '';
    } finally {
      release();
    }
  }

  /**
   * Classification task: one vision call that generates tags and canonicalizes
   * them against the top-N vocabulary.
   */
  async classifyTagsByHash(
    hash: string,
    target: VisionRequestTarget
  ): Promise<TagClassificationResult> {
    let vocabulary: string[] = [];
    try {
      vocabulary = this.media.getTagVocabulary(40);
    } catch (error) {
      console.warn('[VisionClient] Failed to load tag vocabulary, using empty window:', error);
    }

    const { buffer, mimeType } = await this.getRepresentativeImage(hash);
    const content = await this.callVision(
      buildTagsPrompt(vocabulary, this.config.promptTemplates?.classify),
      buffer,
      mimeType,
      target
    );
    const tags = parseTagsResult(content);

    return {
      tags,
      aliases: {},
      confidence: tags.length > 0 ? 0.8 : 0.1,
      model: target.model,
    };
  }

  /**
   * Rename task: one vision call that produces a display filename only.
   */
  async renameByHash(hash: string, target: VisionRequestTarget): Promise<RenameResult> {
    const { buffer, mimeType } = await this.getRepresentativeImage(hash);
    const content = await this.callVision(
      buildRenamePrompt(this.config.promptTemplates?.rename),
      buffer,
      mimeType,
      target
    );
    return {
      suggestedName: parseRenameResult(content, hash),
      model: target.model,
    };
  }
}
