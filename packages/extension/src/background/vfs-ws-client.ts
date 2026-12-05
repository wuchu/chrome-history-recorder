/**
 * VFS WebSocket Client
 *
 * Communicates with the app backend over WebSocket. The client is intentionally
 * thin: it relays RPC and events, while the app owns scheduling and AI.
 */

import type {
  ExtensionConfig,
  MediaArchiveConfigUpdate,
  MediaArchiveStatus,
  OllamaModel,
  SchedulerStatus,
  WorkspaceConfigInfo,
  WorkspacePathUpdateResult,
} from '../shared/extension-runtime';
import { debugEventLog } from '../shared/debug';
import { PROFILE_MISMATCH_CLOSE_CODE, formatProfileMismatch, wsUrl } from '../shared/profile';

/**
 * VFS WebSocket Client configuration
 */
export interface VFSWebSocketClientConfig {
  url?: string;
  reconnectInterval?: number;
  maxReconnectAttempts?: number;
  requestTimeout?: number;
}

/**
 * VFS Response type
 */
export interface VFSResponse<T = unknown> {
  id?: number;
  success: boolean;
  data?: T;
  error?: string;
}

/**
 * VFS File metadata
 */
export interface VFSFileMetadata {
  hash: string;
  blob_ext: string;
  mime_type: string;
  size: number;
  source_url: string | null;
  source_domain: string | null;
  captured_at: string;
  category: string;
  ai_filename: string | null;
  tags: string | null;
  confidence: number;
  classified_at: string | null;
  model_used: string | null;
  is_starred: number;
  user_notes: string | null;
  is_deleted: number;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * VFS List query
 */
export interface VFSListQuery {
  category?: string;
  tag?: string;
  q?: string;
  terms?: string[];
  excludeTerms?: string[];
  mimeType?: 'image' | 'video';
  sourceDomain?: string;
  sourceDomains?: string[];
  capturedFrom?: string;
  capturedTo?: string;
  starred?: boolean;
  classifyStatus?: VFSTaskStatus;
  tags?: string[];
  tagMode?: 'and' | 'or';
  tagGroups?: string[][];
  limit?: number;
  offset?: number;
  cursor?: string;
  orderBy?:
    | 'captured_at'
    | 'size'
    | 'confidence'
    | 'ai_filename'
    | 'category'
    | 'classified_at'
    | 'deleted_at';
  order?: 'asc' | 'desc';
  status?: 'active' | 'trashed' | 'all';
}

export interface VFSSourceDomainCount {
  domain: string;
  count: number;
}

/**
 * Task type for the unified AI task engine.
 */
export type VFSTaskType = 'classify' | 'rename' | (string & {});

export type VFSTaskStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'skipped';

export interface VFSTask {
  id: number;
  task_type: VFSTaskType;
  target_hash: string;
  status: VFSTaskStatus;
  priority: number;
  attempts: number;
  max_attempts: number;
  next_run_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
}

export interface VFSTaskSummary {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  skipped: number;
  total: number;
}

export interface VFSTagRecord {
  id: number;
  name: string;
  label: string | null;
  usage_count: number;
  created_by: string;
  is_pinned: number;
  created_at: string;
  updated_at: string;
}

/**
 * VFS Queue status
 */
export interface VFSQueueStatus extends VFSTaskSummary {
  byType?: Record<string, VFSTaskSummary>;
}

export interface SyncBlobsToIndexResult {
  scanned: number;
  indexed: number;
  skippedExisting: number;
  skippedUnsupported: number;
  skippedInvalidHash: number;
  errors: Array<{ path: string; reason: string }>;
}

/**
 * WebSocket connection state
 */
export type ConnectionState = 'connected' | 'connecting' | 'disconnected';

/**
 * VFS WebSocket Client class
 */
export class VFSWebSocketClient {
  private url: string;
  private reconnectInterval: number;
  private maxReconnectAttempts: number;
  private requestTimeout: number;
  private ws: WebSocket | null = null;
  private connectionState: ConnectionState = 'disconnected';
  private reconnectAttempts: number = 0;
  private pendingRequests: Map<
    number,
    {
      resolve: (value: unknown) => void;
      reject: (reason: unknown) => void;
    }
  > = new Map();
  private nextRequestId: number = 0;
  private onDisconnectCallbacks: Array<(error: string) => void> = [];
  private onConnectCallbacks: Array<() => void> = [];
  private onEventCallbacks: Array<(event: string, data: unknown) => void> = [];
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private serverProfile: string | null = null;
  private profileMismatch: string | null = null;

  constructor(config: VFSWebSocketClientConfig = {}) {
    this.url = config.url ?? wsUrl();
    this.reconnectInterval = config.reconnectInterval ?? 5000;
    this.maxReconnectAttempts = config.maxReconnectAttempts ?? 10;
    this.requestTimeout = config.requestTimeout ?? 30000;
  }

  /**
   * Connect to WebSocket Server
   */
  connect(): void {
    if (this.connectionState === 'connected' || this.connectionState === 'connecting') {
      return;
    }
    // A profile mismatch is terminal: never reconnect until the user explicitly
    // retries (see `retry()`), otherwise the extension would loop against the
    // wrong data set.
    if (this.profileMismatch) {
      return;
    }

    this.connectionState = 'connecting';
    this.clearReconnectTimer();

    try {
      this.ws = new WebSocket(this.url);

      this.ws.onopen = () => {
        this.handleConnect();
      };

      this.ws.onmessage = (event) => {
        this.handleMessage(event.data);
      };

      this.ws.onclose = (event) => {
        if (event.code === PROFILE_MISMATCH_CLOSE_CODE) {
          const message = formatProfileMismatch(event.reason);
          this.profileMismatch = message;
          console.error(`[VFSWebSocketClient] Profile mismatch, retry required: ${message}`);
          this.handleDisconnect(message, false);
          return;
        }
        this.handleDisconnect('WebSocket closed');
      };

      this.ws.onerror = (error) => {
        console.error('[VFSWebSocketClient] WebSocket error:', error);
        this.handleDisconnect('WebSocket error');
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error('[VFSWebSocketClient] Connection failed:', message);
      this.handleDisconnect(message);
    }
  }

  /**
   * Profile reported by the backend after a successful handshake.
   */
  getServerProfile(): string | null {
    return this.serverProfile;
  }

  /**
   * Terminal profile-mismatch message, or null when the connection is healthy.
   */
  getProfileMismatch(): string | null {
    return this.profileMismatch;
  }

  /**
   * Manual retry after a profile mismatch (or any other terminal failure).
   */
  retry(): void {
    this.profileMismatch = null;
    this.reconnectAttempts = 0;
    this.disconnect();
    this.connect();
  }

  /**
   * Disconnect from WebSocket Server
   */
  disconnect(): void {
    this.clearReconnectTimer();
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      // Detach handlers so the intentional close cannot schedule a reconnect
      // or clobber the state of a socket opened immediately afterwards.
      ws.onopen = null;
      ws.onmessage = null;
      ws.onclose = null;
      ws.onerror = null;
      ws.close();
    }
    this.connectionState = 'disconnected';
    this.serverProfile = null;
  }

  /**
   * Check if connected
   */
  isConnected(): boolean {
    return this.connectionState === 'connected' && this.ws !== null;
  }

  /**
   * Get connection state
   */
  getConnectionState(): ConnectionState {
    return this.connectionState;
  }

  /**
   * Send message to WebSocket Server
   */
  async send<T>(method: string, params?: Record<string, unknown>): Promise<T> {
    if (!this.isConnected() || !this.ws) {
      throw new Error('VFS WebSocket Client not connected');
    }

    const id = this.nextRequestId++;
    const request = { id, method, params };

    return new Promise<T>((resolve, reject) => {
      this.pendingRequests.set(id, {
        resolve: (value: unknown) => resolve(value as T),
        reject,
      });
      this.ws!.send(JSON.stringify(request));

      // Timeout
      setTimeout(() => {
        if (this.pendingRequests.has(id)) {
          this.pendingRequests.delete(id);
          reject(new Error('Request timeout'));
        }
      }, this.requestTimeout);
    });
  }

  /**
   * Handle WebSocket connect
   */
  private handleConnect(): void {
    const previousState = this.connectionState;
    this.connectionState = 'connected';
    this.reconnectAttempts = 0;
    const timestamp = new Date().toISOString();
    console.log(`[VFSWebSocketClient] ✓ Connected at ${timestamp}`);
    console.log(`[VFSWebSocketClient] Connection state changed: ${previousState} -> connected`);
    console.log(
      `[VFSWebSocketClient] Triggering ${this.onConnectCallbacks.length} onConnect callback(s)...`
    );
    for (const callback of this.onConnectCallbacks) {
      callback();
    }
    console.log(`[VFSWebSocketClient] onConnect callbacks triggered`);
  }

  /**
   * Handle incoming message
   */
  private handleMessage(data: string): void {
    try {
      const message = JSON.parse(data);

      // Handle connection confirmation
      if (message.type === 'connected') {
        this.profileMismatch = null;
        this.serverProfile = typeof message.profile === 'string' ? message.profile : null;
        console.log(
          '[VFSWebSocketClient] Connection confirmed:',
          message.timestamp,
          this.serverProfile ? `(profile ${this.serverProfile})` : ''
        );
        return;
      }

      // Handle heartbeat
      if (message.type === 'heartbeat') {
        return;
      }

      // Handle events
      if (message.type === 'event') {
        for (const callback of this.onEventCallbacks) {
          callback(message.event, message.data);
        }
        return;
      }

      // Handle API response
      const id = message.id;
      if (id === undefined) return;

      const pending = this.pendingRequests.get(id);
      if (!pending) return;

      this.pendingRequests.delete(id);

      if (message.success) {
        pending.resolve(message.data);
      } else {
        pending.reject(new Error(message.error ?? 'Unknown error'));
      }
    } catch (error) {
      console.error('[VFSWebSocketClient] Message parse error:', error);
    }
  }

  /**
   * Handle disconnect
   */
  private handleDisconnect(reason: string, reconnect = true): void {
    const previousState = this.connectionState;
    this.connectionState = 'disconnected';
    this.ws = null;
    this.serverProfile = null;

    const timestamp = new Date().toISOString();
    console.error(`[VFSWebSocketClient] Disconnected at ${timestamp}: ${reason}`);
    console.log(`[VFSWebSocketClient] Connection state changed: ${previousState} -> disconnected`);
    console.log(
      `[VFSWebSocketClient] Triggering ${this.onDisconnectCallbacks.length} onDisconnect callback(s)...`
    );
    for (const callback of this.onDisconnectCallbacks) {
      callback(reason);
    }

    // Reject all pending requests
    for (const [id, pending] of this.pendingRequests) {
      pending.reject(new Error('WebSocket disconnected'));
      this.pendingRequests.delete(id);
    }

    // Schedule reconnect unless the failure is terminal (profile mismatch).
    if (reconnect) {
      this.scheduleReconnect();
    }
  }

  /**
   * Schedule reconnect
   */
  private scheduleReconnect(): void {
    this.clearReconnectTimer();

    if (this.profileMismatch) {
      console.error('[VFSWebSocketClient] Profile mismatch is terminal; waiting for manual retry');
      return;
    }

    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error('[VFSWebSocketClient] Max reconnect attempts reached');
      return;
    }

    this.reconnectAttempts++;
    console.log(
      `[VFSWebSocketClient] Reconnecting in ${this.reconnectInterval}ms (attempt ${this.reconnectAttempts})`
    );

    this.reconnectTimer = setTimeout(() => {
      this.connect();
    }, this.reconnectInterval);
  }

  /**
   * Clear reconnect timer
   */
  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  /**
   * Add disconnect callback
   */
  onDisconnect(callback: (error: string) => void): void {
    this.onDisconnectCallbacks.push(callback);
    console.log(
      `[VFSWebSocketClient] Added onDisconnect callback, total: ${this.onDisconnectCallbacks.length}`
    );
  }

  /**
   * Add connect callback
   */
  onConnect(callback: () => void): void {
    this.onConnectCallbacks.push(callback);
    console.log(
      `[VFSWebSocketClient] Added onConnect callback, total: ${this.onConnectCallbacks.length}`
    );
  }

  /**
   * Add event callback
   */
  onEvent(callback: (event: string, data: unknown) => void): void {
    this.onEventCallbacks.push(callback);
    console.log(
      `[VFSWebSocketClient] Added onEvent callback, total: ${this.onEventCallbacks.length}`
    );
  }

  // API Methods (same signature as VFSClient)

  /**
   * Save file
   */
  /**
   * Save file.
   *
   * @deprecated The extension ingest path now uses `uploadMedia` (`POST
   * /upload`). This RPC is retained for compatibility with older callers and
   * tests; do not add new capture call sites.
   */
  async saveFile(params: {
    buffer: ArrayBuffer | number[];
    mimeType: string;
    sourceUrl?: string;
    capturedAt?: string;
  }): Promise<{ hash: string; duplicate: boolean; size: number }> {
    // Convert binary data to number[] for JSON serialization.
    const bufferArray = Array.isArray(params.buffer)
      ? params.buffer
      : Array.from(new Uint8Array(params.buffer));
    debugEventLog(
      `[VFSWebSocketClient] Sending saveFile: ${params.mimeType}, ${bufferArray.length} bytes`
    );
    return this.send('saveFile', {
      buffer: bufferArray,
      mimeType: params.mimeType,
      sourceUrl: params.sourceUrl,
      capturedAt: params.capturedAt,
    });
  }

  /**
   * Get file
   */
  async getFile(hash: string): Promise<{
    buffer: number[] | { type?: string; data?: number[] };
    mimeType: string;
    size: number;
    metadata: VFSFileMetadata;
  } | null> {
    return this.send('getFile', { hash });
  }

  /**
   * Trash file (recoverable delete)
   */
  async trashFile(hash: string): Promise<{ success: boolean }> {
    return this.send('trashFile', { hash });
  }

  /**
   * Restore file from the recycle bin
   */
  async restoreFile(hash: string): Promise<{ success: boolean }> {
    return this.send('restoreFile', { hash });
  }

  /**
   * Restore every file in the recycle bin
   */
  async restoreAll(): Promise<{ success: boolean; count: number }> {
    return this.send('restoreAll', {});
  }

  /**
   * Permanently delete a file
   */
  async purgeFile(hash: string): Promise<{ success: boolean }> {
    return this.send('purgeFile', { hash });
  }

  /**
   * Permanently delete every file in the recycle bin
   */
  async emptyTrash(): Promise<{ success: boolean; count: number }> {
    return this.send('emptyTrash', {});
  }

  /**
   * List files
   */
  async listFiles(query?: VFSListQuery): Promise<{
    items: VFSFileMetadata[];
    total: number;
    hasMore: boolean;
    nextCursor?: string;
  }> {
    return this.send('listFiles', { ...(query ?? {}) });
  }

  /**
   * Distinct source domains for the library filter.
   */
  async getSourceDomains(limit = 100): Promise<VFSSourceDomainCount[]> {
    return this.send('getSourceDomains', { limit });
  }

  /**
   * Set a file's star state.
   */
  async setFileStarred(hash: string, starred: boolean): Promise<VFSFileMetadata | null> {
    return this.send('setFileStarred', { hash, starred });
  }

  /**
   * Update a file's user notes.
   */
  async updateFileNotes(hash: string, notes: string): Promise<VFSFileMetadata | null> {
    return this.send('updateFileNotes', { hash, notes });
  }

  /**
   * Add user tags to a file.
   */
  async addFileTags(hash: string, tags: string[]): Promise<{ tags: string[] }> {
    return this.send('addFileTags', { hash, tags });
  }

  /**
   * Remove user tags from a file.
   */
  async removeFileTags(hash: string, tags: string[]): Promise<{ tags: string[] }> {
    return this.send('removeFileTags', { hash, tags });
  }

  /**
   * Update metadata
   */
  async updateMetadata(
    hash: string,
    updates: Partial<VFSFileMetadata>
  ): Promise<{
    success: boolean;
    updatedMetadata?: VFSFileMetadata;
  }> {
    return this.send('updateMetadata', { hash, updates });
  }

  /**
   * Get metadata
   */
  async getMetadata(hash: string): Promise<VFSFileMetadata | null> {
    return this.send('getMetadata', { hash });
  }

  /**
   * Get thumbnail
   */
  async getThumbnail(
    hash: string,
    size?: 'small' | 'medium' | 'large'
  ): Promise<{
    buffer: number[] | { type?: string; data?: number[] };
    mimeType: string;
  } | null> {
    return this.send('getThumbnail', { hash, size });
  }

  /**
   * Get stats
   */
  async getStats(): Promise<{
    totalFiles: number;
    totalSize: number;
    images: number;
    videos: number;
    byCategory: Record<string, number>;
  }> {
    return this.send('getStats');
  }

  /**
   * Get workspace config
   */
  async getWorkspaceConfig(): Promise<WorkspaceConfigInfo> {
    return this.send('getWorkspaceConfig');
  }

  /**
   * Persist a new workspace path. Takes effect after the app restarts.
   */
  async setWorkspacePath(path: string): Promise<WorkspacePathUpdateResult> {
    return this.send('setWorkspacePath', { path });
  }

  /**
   * Sync existing workspace blobs into the VFS index
   */
  async syncBlobsToIndex(): Promise<SyncBlobsToIndexResult> {
    return this.send('syncBlobsToIndex');
  }

  /**
   * Media archive status and controls.
   */
  async getMediaArchiveStatus(): Promise<MediaArchiveStatus> {
    return this.send('getMediaArchiveStatus');
  }

  async updateMediaArchiveConfig(update: MediaArchiveConfigUpdate): Promise<MediaArchiveStatus> {
    return this.send('updateMediaArchiveConfig', { ...update });
  }

  async runMediaArchiveNow(): Promise<MediaArchiveStatus> {
    return this.send('runMediaArchiveNow');
  }

  // App RPC: configuration, scheduler, and Ollama live in the backend.

  async getConfig(): Promise<ExtensionConfig> {
    return this.send('getConfig');
  }

  async updateConfig(
    updates: Partial<ExtensionConfig>
  ): Promise<{ success: boolean; config: ExtensionConfig }> {
    return this.send('updateConfig', { updates });
  }

  async migrateConfig(
    config: Partial<ExtensionConfig>
  ): Promise<{ imported: boolean; config: ExtensionConfig }> {
    return this.send('migrateConfig', { config });
  }

  async getSchedulerStatus(): Promise<SchedulerStatus> {
    return this.send('getSchedulerStatus');
  }

  async startClassification(): Promise<SchedulerStatus> {
    return this.send('startClassification');
  }

  async pauseClassification(): Promise<SchedulerStatus> {
    return this.send('pauseClassification');
  }

  async setTaskPaused(taskType: 'classify' | 'rename', paused: boolean): Promise<SchedulerStatus> {
    return this.send('setTaskPaused', { taskType, paused });
  }

  async listOllamaModels(): Promise<{
    models: OllamaModel[];
    selectedModel?: string;
    changed?: boolean;
  }> {
    return this.send('listOllamaModels');
  }

  async checkOllamaHealth(): Promise<{ available: boolean }> {
    return this.send('checkOllamaHealth');
  }

  async isOllamaAvailable(): Promise<{ available: boolean }> {
    return this.send('isOllamaAvailable');
  }

  /**
   * Enqueue classification
   */
  async enqueueClassification(hash: string, priority?: number): Promise<{ success: boolean }> {
    return this.send('enqueueClassification', { hash, priority });
  }

  /**
   * Get queue status
   */
  async getQueueStatus(): Promise<VFSQueueStatus> {
    return this.send('getQueueStatus');
  }

  /**
   * Get pending tasks
   */
  async getPendingTasks(limit?: number): Promise<
    Array<{
      hash: string;
      status: string;
      priority: number;
    }>
  > {
    return this.send('getPendingTasks', { limit });
  }

  /**
   * Update task status
   */
  async updateTaskStatus(
    hash: string,
    status: string,
    error?: string
  ): Promise<{ success: boolean }> {
    return this.send('updateTaskStatus', { hash, status, error });
  }

  /**
   * Retry failed tasks
   */
  async retryFailedTasks(taskType?: VFSTaskType): Promise<{ count: number }> {
    return this.send('retryFailedTasks', { taskType });
  }

  /**
   * Clear queue
   */
  async clearQueue(taskType?: VFSTaskType): Promise<{ success: boolean }> {
    return this.send('clearQueue', { taskType });
  }

  /**
   * Enqueue a typed task (idempotent unless requeue is set).
   */
  async enqueueTask(params: {
    taskType: VFSTaskType;
    hash: string;
    priority?: number;
    maxAttempts?: number;
    requeue?: boolean;
  }): Promise<{ success: boolean }> {
    return this.send('enqueueTask', params);
  }

  /**
   * Atomically claim due tasks.
   */
  async claimTasks(limit: number): Promise<VFSTask[]> {
    return this.send('claimTasks', { limit });
  }

  /**
   * Update a typed task status (supports failure backoff).
   */
  async updateTypedTaskStatus(params: {
    taskType: VFSTaskType;
    hash: string;
    status: VFSTaskStatus;
    error?: string;
    retryDelayMs?: number;
  }): Promise<{ success: boolean }> {
    return this.send('updateTaskStatus', params);
  }

  /**
   * Requeue a single typed task.
   */
  async requeueTask(
    taskType: VFSTaskType,
    hash: string
  ): Promise<{ success: boolean; skipped?: boolean; reason?: string }> {
    return this.send('requeueTask', { taskType, hash });
  }

  /**
   * Requeue all tasks (full rescan), optionally for a single type.
   */
  async requeueAll(taskType?: VFSTaskType): Promise<{ count: number }> {
    return this.send('requeueAll', { taskType });
  }

  /**
   * Recover tasks left processing by a terminated worker.
   */
  async recoverStaleProcessingTasks(): Promise<{ count: number }> {
    return this.send('recoverStaleProcessingTasks');
  }

  /**
   * Get all task rows for a hash.
   */
  async getTasksByHash(hash: string): Promise<VFSTask[]> {
    return this.send('getTasksByHash', { hash });
  }

  /**
   * Apply a classification result (tag vocabulary + file tags + metadata).
   */
  async applyClassification(params: {
    hash: string;
    tags: string[];
    aliases?: Record<string, string>;
    confidence?: number;
    modelUsed?: string;
    classifiedAt?: string;
  }): Promise<{ tags: string[] }> {
    return this.send('applyClassification', params);
  }

  /**
   * Get the bounded tag vocabulary for prompts.
   */
  async getTagVocabulary(limit?: number): Promise<string[]> {
    return this.send('getTagVocabulary', { limit });
  }

  /**
   * Resolve a candidate tag against the alias cache.
   */
  async resolveTagName(candidate: string): Promise<{ name: string | null }> {
    return this.send('resolveTagName', { candidate });
  }

  /**
   * List vocabulary tags.
   */
  async listTags(params: { limit?: number; pinnedOnly?: boolean } = {}): Promise<VFSTagRecord[]> {
    return this.send('listTags', params);
  }

  /**
   * Rename a tag.
   */
  async renameTag(id: number, name: string, label?: string): Promise<VFSTagRecord> {
    return this.send('renameTag', { id, name, label });
  }

  /**
   * Merge one tag into another.
   */
  async mergeTags(sourceId: number, targetId: number): Promise<VFSTagRecord> {
    return this.send('mergeTags', { sourceId, targetId });
  }

  /**
   * Delete a tag.
   */
  async deleteTag(id: number): Promise<{ success: boolean }> {
    return this.send('deleteTag', { id });
  }

  /**
   * Pin or unpin a tag.
   */
  async setTagPinned(id: number, pinned: boolean): Promise<VFSTagRecord | null> {
    return this.send('setTagPinned', { id, pinned });
  }

  /**
   * Get tag counts
   */
  async getTagCounts(): Promise<Record<string, number>> {
    return this.send('getTagCounts');
  }

  /**
   * Clear index
   */
  async clearIndex(): Promise<{ success: boolean }> {
    return this.send('clearIndex');
  }
}

// Singleton instance
let vfsWebSocketClient: VFSWebSocketClient | null = null;

/**
 * Get VFS WebSocket Client singleton
 */
export function getVFSWebSocketClient(): VFSWebSocketClient {
  if (!vfsWebSocketClient) {
    console.log('[VFSWebSocketClient] Creating new singleton instance (via getVFSWebSocketClient)');
    vfsWebSocketClient = new VFSWebSocketClient();
  }
  console.log(
    '[VFSWebSocketClient] Returning singleton instance, connected:',
    vfsWebSocketClient.isConnected()
  );
  return vfsWebSocketClient;
}

/**
 * Initialize VFS WebSocket Client
 */
export function initVFSWebSocketClient(config?: VFSWebSocketClientConfig): VFSWebSocketClient {
  console.log(
    '[VFSWebSocketClient] initVFSWebSocketClient called, creating new singleton instance'
  );
  vfsWebSocketClient = new VFSWebSocketClient(config);
  console.log('[VFSWebSocketClient] Singleton instance created, connecting...');
  vfsWebSocketClient.connect();
  console.log('[VFSWebSocketClient] connect() called');
  return vfsWebSocketClient;
}
