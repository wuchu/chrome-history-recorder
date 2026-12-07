import { isLocale, SOURCE_LOCALE, translate } from 'i18n';
import type {
  BackendEvent,
  BackendInfo,
  BackendState,
  DesktopApi,
  LibraryToolbarCommand,
  LibraryToolbarState,
} from '../bridge/types';
import type {
  ConfigStatus,
  ExtensionConfig,
  MediaStorageInfo,
  MediaStorageUpdateResult,
  MediaListQuery,
  MediaListResult,
  MediaStats,
  ServiceStatus,
  SourceDomainCount,
  SyncBlobsToIndexResult,
  TagCounts,
  VFSTagRecord,
  WorkspaceConfigInfo,
  WorkspacePathUpdateResult,
} from './types';
import { readLocal } from './preferences';

const DEFAULT_MEDIA_BASE_URL = 'http://localhost:18766';
let mediaBaseUrl = DEFAULT_MEDIA_BASE_URL;

// Keep in sync with `LOCALE_STORAGE_KEY` in the locale provider. This module
// sits below React, so it reads the cached locale instead of the context.
const LOCALE_CACHE_KEY = 'trove.locale';

type TransportErrorKey = 'console.error.backendUnavailable' | 'console.error.backendRequestFailed';

/** Interim: transport errors follow the cached interface locale. */
function transportError(key: TransportErrorKey): string {
  const cached = readLocal(LOCALE_CACHE_KEY);
  return translate(isLocale(cached) ? cached : SOURCE_LOCALE, key);
}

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
    throw new Error(response?.error || transportError('console.error.backendUnavailable'));
  }

  const result = response.result as BackendEnvelope<T>;
  if (result.success === false) {
    throw new Error(result.error || transportError('console.error.backendRequestFailed'));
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

/** Configuration plus whether a config file exists, for one-time locale detection. */
export function getConfigStatus(): Promise<ConfigStatus> {
  return request<ConfigStatus>('getConfigStatus');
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

export function getMediaStorageInfo(): Promise<MediaStorageInfo> {
  return request<MediaStorageInfo>('getMediaStorageInfo');
}

export function setMediaStoragePath(path: string): Promise<MediaStorageUpdateResult> {
  return request<MediaStorageUpdateResult>('setMediaStoragePath', { path });
}

async function isVFSConnected(): Promise<boolean> {
  const state = await api().backendGetState();
  return state?.status === 'running';
}

export async function reconnectVFS(): Promise<void> {
  // The desktop host owns the backend lifecycle. Refresh the state so callers
  // observe reconnection after an automatic restart.
  await api().backendGetState();
}

export async function loadServiceStatus(): Promise<ServiceStatus> {
  return { vfsConnected: await isVFSConnected() };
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
 * Compatibility shim for ported components that still use the legacy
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

/** Compatibility alias for callers using the legacy runtime shape. */
