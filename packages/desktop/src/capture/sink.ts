import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { mimeToExtension } from './filters';
import type { CaptureSink, SaveMediaInput, SavedMedia } from './types';

export interface BackendUploadClient {
  upload(input: {
    bytes: Buffer;
    mimeType: string;
    sourceUrl?: string;
    capturedAt?: string;
  }): Promise<{ hash: string; duplicate: boolean; size: number; mimeType?: string }>;
  fileUrl(hash: string): string;
}

export class VfsCaptureSink implements CaptureSink {
  constructor(private readonly client: BackendUploadClient) {}

  async save(input: SaveMediaInput): Promise<SavedMedia> {
    const result = await this.client.upload({
      bytes: input.bytes,
      mimeType: input.mimeType,
      sourceUrl: input.sourceUrl,
      capturedAt: input.capturedAt,
    });

    return {
      hash: result.hash,
      size: result.size,
      mimeType: result.mimeType ?? input.mimeType,
      path: this.client.fileUrl(result.hash),
      duplicate: result.duplicate,
    };
  }
}

export class FileCaptureSink implements CaptureSink {
  constructor(private readonly outDir: string) {}

  async save(input: SaveMediaInput): Promise<SavedMedia> {
    const hash = crypto.createHash('sha256').update(input.bytes).digest('hex');
    const extension = mimeToExtension(input.mimeType);
    const filePath = path.join(this.outDir, `${hash}.${extension}`);

    await fs.mkdir(this.outDir, { recursive: true });

    let duplicate = false;
    try {
      // Exclusive create makes concurrent saves of the same content
      // deterministic: exactly one caller writes, the others see EEXIST.
      await fs.writeFile(filePath, input.bytes, { flag: 'wx' });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      duplicate = true;
    }

    return {
      hash,
      size: input.bytes.length,
      mimeType: input.mimeType,
      path: filePath,
      duplicate,
    };
  }
}
