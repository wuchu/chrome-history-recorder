import type { BackendEvent } from '../bridge/types';
import { useDesktopEvent } from '../bridge/hooks';
import { onBackendEvent } from './runtime';

export type ConsoleBackendEvent = BackendEvent;

export const CONFIG_UPDATED = 'config:updated';
export const TAGS_UPDATED = 'tags:updated';
export const QUEUE_UPDATED = 'queue:updated';
export const TASK_SCHEDULER = 'task:scheduler';
export const CLASSIFY_SCHEDULER = 'classify:scheduler';
export const MEDIA_ARCHIVE_STATUS = 'media-archive:status';

const FILE_EVENTS = new Set([
  'file:captured',
  'file:trashed',
  'file:restored',
  'file:purged',
  'trash:emptied',
  'trash:restored-all',
]);

export function isFileChangeEvent(event: string): boolean {
  return FILE_EVENTS.has(event);
}

export function useConsoleBackendEvent(handler: (event: BackendEvent) => void): void {
  useDesktopEvent(onBackendEvent, handler);
}
