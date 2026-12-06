import { type OllamaClient } from 'ai';
import type { VFSAPI } from 'vfs';
import type { EventBus } from './event-bus';
export declare const PROCESS_MEDIA_BATCH_LIMIT = 50;
export type ProcessMediaAction = 'classify' | 'rename';
export interface ProcessMediaParams {
    hashes?: unknown;
    actions?: unknown;
    vision?: unknown;
}
export interface ProcessMediaResult {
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
export interface ProcessMediaDependencies {
    api: VFSAPI;
    ai: OllamaClient;
    events: EventBus;
}
export declare function processMediaBatch(dependencies: ProcessMediaDependencies, params: ProcessMediaParams): Promise<ProcessMediaSummary>;
//# sourceMappingURL=media-processing.d.ts.map