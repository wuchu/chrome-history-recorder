import type {
  BackendEvent,
  BackendInfo,
  BackendState,
  DesktopApi,
  LibraryToolbarCommand,
  LibraryToolbarState,
} from '../bridge/types';
import type {
  ExtensionConfig,
  MediaArchiveConfigUpdate,
  MediaArchiveStatus,
  MediaListQuery,
  MediaListResult,
  MediaStats,
  OllamaModel,
  QueueStatus,
  SchedulerStatus,
  ServiceStatus,
  SourceDomainCount,
  SyncBlobsToIndexResult,
  TagCounts,
  TaskItem,
  TaskType,
  VFSTagRecord,
  WorkspaceConfigInfo,
  WorkspacePathUpdateResult,
} from './types';

const DEFAULT_MEDIA_BASE_URL = 'http://localhost:18766';
let mediaBaseUrl = DEFAULT_MEDIA_BASE_URL;

/**
 * Resolve the desktop bridge lazily so modules stay importable in tests and
 * non-desktop environments.
 */
function api(): DesktopApi {
  const bridge = (globalThis as { desktop?: DesktopApi }).desktop;
  if (!bridge) throw new Error('desktop bridge unavailable');
  return bridge;
}

interface BackendEnvelope<T> {
  success?: boolean;
  data?: T;
  error?: string;
}

/**
 * Call a backend RPC method through the typed desktop bridge and unwrap the
 * transport envelopes. Every console data read/write goes through this
 * function so host differences stay in one place.
 */
async function request<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
  const response = await api().backendRequest(method, params);
  if (!response || !response.ok || !response.result) {
    throw new Error(response?.error || '后端不可用');
  }

  const result = response.result as BackendEnvelope<T>;
  if (result.success === false) {
    throw new Error(result.error || '后端请求失败');
  }

  return result.data as T;
}

function voidRequest(method: string, params: Record<string, unknown> = {}): Promise<void> {
  return request<void>(method, params).then(() => undefined);
}

export function getMediaBaseUrl(): string {
  return mediaBaseUrl;
}

export async function refreshMediaBaseUrl(): Promise<string> {
  try {
    const info = await api().backendGetInfo();
    if (info?.httpBaseUrl) mediaBaseUrl = info.httpBaseUrl.replace(/\/+$/, '');
  } catch {
    // Keep the fallback so thumbnails can still resolve once the backend starts.
  }
  return mediaBaseUrl;
}

export function backendState(): Promise<BackendState | null> {
  return api().backendGetState();
}

export function backendInfo(): Promise<BackendInfo | null> {
  return api().backendGetInfo();
}

export function onBackendEvent(handler: (event: BackendEvent) => void): () => void {
  return api().onBackendEvent(handler);
}

export function publishLibraryToolbar(state: LibraryToolbarState): Promise<{ ok: boolean }> {
  return api().libraryToolbarPublish(state);
}

export function onLibraryToolbarCommand(
  handler: (command: LibraryToolbarCommand) => void
): () => void {
  return api().onLibraryToolbarCommand(handler);
}

export function getConfig(): Promise<ExtensionConfig> {
  return request<ExtensionConfig>('getConfig');
}

export async function updateConfig(updates: Partial<ExtensionConfig>): Promise<void> {
  await voidRequest('updateConfig', { updates });
}

export function getWorkspaceConfig(): Promise<WorkspaceConfigInfo> {
  return request<WorkspaceConfigInfo>('getWorkspaceConfig');
}

export function setWorkspacePath(path: string): Promise<WorkspacePathUpdateResult> {
  return request<WorkspacePathUpdateResult>('setWorkspacePath', { path });
}

export function getMediaArchiveStatus(): Promise<MediaArchiveStatus> {
  return request<MediaArchiveStatus>('getMediaArchiveStatus');
}

export function updateMediaArchiveConfig(
  update: MediaArchiveConfigUpdate
): Promise<MediaArchiveStatus> {
  return request<MediaArchiveStatus>('updateMediaArchiveConfig', { ...update });
}

export function runMediaArchiveNow(): Promise<MediaArchiveStatus> {
  return request<MediaArchiveStatus>('runMediaArchiveNow');
}

export function listOllamaModels(): Promise<{
  models: OllamaModel[];
  selectedModel?: string;
  changed?: boolean;
}> {
  return request('listOllamaModels');
}

export async function checkOllamaHealth(): Promise<boolean> {
  const result = await request<{ available?: boolean }>('checkOllamaHealth');
  return Boolean(result?.available);
}

export async function isVFSConnected(): Promise<boolean> {
  const state = await api().backendGetState();
  return state?.status === 'running';
}

export async function reconnectVFS(): Promise<void> {
  // The desktop host owns the backend lifecycle. Refresh the state so callers
  // observe reconnection after an automatic restart.
  await api().backendGetState();
}

export async function loadServiceStatus(): Promise<ServiceStatus> {
  const [vfsConnected, ollamaAvailable] = await Promise.all([
    isVFSConnected(),
    checkOllamaHealth().catch(() => false),
  ]);
  return { vfsConnected, ollamaAvailable };
}

export function syncBlobsToIndex(): Promise<SyncBlobsToIndexResult> {
  return request('syncBlobsToIndex');
}

export function clearIndex(): Promise<{ success: boolean }> {
  return request('clearIndex');
}

export function getStats(): Promise<MediaStats> {
  return request('getStats');
}

export async function getQueueStatus(): Promise<QueueStatus> {
  const [queue, scheduler] = await Promise.all([
    request<QueueStatus>('getQueueStatus'),
    request<SchedulerStatus>('getSchedulerStatus').catch(() => undefined),
  ]);
  return { ...queue, scheduler };
}

export function setTaskPaused(taskType: TaskType, paused: boolean): Promise<SchedulerStatus> {
  return request('setTaskPaused', { taskType, paused });
}

export function retryFailedTasks(taskType?: TaskType): Promise<{ count: number }> {
  return request('retryFailedTasks', taskType ? { taskType } : {});
}

export function clearQueue(taskType?: TaskType): Promise<void> {
  return voidRequest('clearQueue', taskType ? { taskType } : {});
}

export function requeueTask(
  taskType: TaskType,
  hash: string
): Promise<{ success: boolean; skipped?: boolean; reason?: string }> {
  return request('requeueTask', { taskType, hash });
}

export async function requeueAllTasks(taskTypes: TaskType[]): Promise<number> {
  let count = 0;
  for (const taskType of taskTypes) {
    const result = await request<{ count?: number }>('requeueAll', { taskType });
    if (typeof result?.count === 'number') count += result.count;
  }
  return count;
}

export function getTasksByHash(hash: string): Promise<TaskItem[]> {
  return request('getTasksByHash', { hash });
}

export function listTags(
  options: { limit?: number; pinnedOnly?: boolean } = {}
): Promise<VFSTagRecord[]> {
  return request('listTags', { ...options });
}

export function getTagVocabulary(limit?: number): Promise<string[]> {
  return request('getTagVocabulary', limit === undefined ? {} : { limit });
}

export function renameTag(id: number, name: string, label?: string): Promise<VFSTagRecord> {
  return request('renameTag', { id, name, label });
}

export function mergeTags(sourceId: number, targetId: number): Promise<VFSTagRecord> {
  return request('mergeTags', { sourceId, targetId });
}

export async function deleteTag(id: number): Promise<boolean> {
  const result = await request<{ success: boolean }>('deleteTag', { id });
  return Boolean(result?.success);
}

export function setTagPinned(id: number, pinned: boolean): Promise<VFSTagRecord | null> {
  return request('setTagPinned', { id, pinned });
}

export function getTagCounts(): Promise<TagCounts> {
  return request('getTagCounts');
}

export function listFiles<T = unknown>(query: MediaListQuery = {}): Promise<MediaListResult<T>> {
  return request('listFiles', query as Record<string, unknown>);
}

export function getSourceDomains(limit = 100): Promise<SourceDomainCount[]> {
  return request('getSourceDomains', { limit });
}

export function setFileStarred<T = unknown>(hash: string, starred: boolean): Promise<T> {
  return request('setFileStarred', { hash, starred });
}

export function updateFileNotes<T = unknown>(hash: string, notes: string): Promise<T> {
  return request('updateFileNotes', { hash, notes });
}

export function addFileTags(hash: string, tags: string[]): Promise<{ tags: string[] }> {
  return request('addFileTags', { hash, tags });
}

export function removeFileTags(hash: string, tags: string[]): Promise<{ tags: string[] }> {
  return request('removeFileTags', { hash, tags });
}

export function trashFile(hash: string): Promise<{ success: boolean; error?: string }> {
  return request('trashFile', { hash });
}

export function restoreFile(hash: string): Promise<{ success: boolean; error?: string }> {
  return request('restoreFile', { hash });
}

export function purgeFile(hash: string): Promise<{ success: boolean; error?: string }> {
  return request('purgeFile', { hash });
}

export function restoreAll(): Promise<{ success: boolean; count: number }> {
  return request('restoreAll');
}

export function emptyTrash(): Promise<{ success: boolean; count: number }> {
  return request('emptyTrash');
}

export async function downloadMedia(
  url: string,
  filename?: string
): Promise<{ ok: boolean; error?: string }> {
  return (await api().download(url, filename)) as { ok: boolean; error?: string };
}

/**
 * Compatibility shim for ported components that still speak the extension's
 * `{ type, ...params }` message shape. Prefer the typed functions above in new
 * code.
 */
export async function sendMessage<T = unknown>(message: Record<string, unknown>): Promise<T> {
  const type = String(message.type ?? '');
  switch (type) {
    case 'getStats':
      return (await getStats()) as T;
    case 'trashFile':
      return (await trashFile(String(message.hash))) as T;
    case 'restoreFile':
      return (await restoreFile(String(message.hash))) as T;
    case 'purgeFile':
      return (await purgeFile(String(message.hash))) as T;
    case 'restoreAll':
      return (await restoreAll()) as T;
    case 'emptyTrash':
      return (await emptyTrash()) as T;
    case 'listFiles': {
      const query = (message.query ?? message) as MediaListQuery;
      return (await listFiles(query)) as T;
    }
    default: {
      const { type: _type, ...params } = message;
      return request<T>(type, params);
    }
  }
}

/** Compatibility alias for callers ported from the extension runtime. */
export const refreshTask = requeueTask;
