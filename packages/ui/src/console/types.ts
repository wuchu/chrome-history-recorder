/**
 * Desktop console data contracts.
 *
 * These types intentionally mirror the extension's runtime contracts so the
 * ported console components keep their behavior, but they are owned by the
 * `ui` package and must never be imported from `packages/extension`.
 */

export interface PromptTemplates {
  classify?: string;
  rename?: string;
}

export const DEFAULT_PROMPT_TEMPLATES: Required<PromptTemplates> = {
  classify: `识别这张图片，生成 3 到 8 个描述图片内容的标签。
{{vocabulary}}

输出要求：
- 每行一个标签，不要编号、不要解释、不要标点。
- 复用已有标签时直接输出标签名。
- 词表中没有的新概念，输出 NEW:标签名。
- 标签使用小写，2-6 个字。`.trim(),
  rename: `观察这张图片，为它生成一个简洁生动的文件名（不含扩展名）。
风格要求：根据图片内容和氛围，自动选择最合适的描述风格。
文件名控制在 15-25 个字以内。
只输出文件名本身，不要引号、扩展名或任何解释。`.trim(),
};

export type VideoCaptureMode = 'buffer-only' | 're-download';

export const DEFAULT_VIDEO_CAPTURE_MODE: VideoCaptureMode = 're-download';

export const DEFAULT_VIDEO_CAPTURE_MODE_BY_HOST: Record<string, VideoCaptureMode> = {
  'douyin.com': 'buffer-only',
  'douyinvod.com': 'buffer-only',
  'v.douyin.com': 'buffer-only',
};

/** Tag definition for user-defined and system tags. */
export interface TagDefinition {
  id: string;
  name: string;
  label: string;
  isSystem: boolean;
  sortOrder: number;
}

export const MIN_VIDEO_SIZE_LIMIT = 1 * 1024 * 1024;
export const MAX_VIDEO_SIZE_LIMIT = 2 * 1024 * 1024 * 1024;
export const DEFAULT_MAX_VIDEO_SIZE = 200 * 1024 * 1024;
export const DEFAULT_ENABLED_VIDEO_TYPES = ['video/mp4', 'video/webm'];

export const SUPPORTED_VIDEO_MIME_TYPES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-msvideo',
  'video/ogg',
  'video/x-matroska',
];

export interface ExtensionConfig {
  ollamaEndpoint: string;
  visionModel?: string;
  language: string;
  promptTemplates?: PromptTemplates;
  ollamaMaxConcurrency: number;
  classifyConcurrency: number;
  renameConcurrency: number;
  classifyPaused: boolean;
  renamePaused: boolean;
  maxFileSize: number;
  captureVideos: boolean;
  maxVideoSize: number;
  enabledVideoTypes: string[];
  videoCaptureMode: VideoCaptureMode;
  videoCaptureModeByHost: Record<string, VideoCaptureMode>;
  videoAssemblyFillGaps: boolean;
  mediaArchiveEnabled: boolean;
  mediaArchiveTargetPath: string;
  mediaArchiveIntervalMinutes: number;
  mediaArchiveConcurrency: number;
}

export const DEFAULT_EXTENSION_CONFIG: ExtensionConfig = {
  ollamaEndpoint: 'http://localhost:11434',
  language: 'zh-CN',
  ollamaMaxConcurrency: 1,
  classifyConcurrency: 1,
  renameConcurrency: 1,
  classifyPaused: true,
  renamePaused: true,
  maxFileSize: 50 * 1024 * 1024,
  captureVideos: true,
  maxVideoSize: DEFAULT_MAX_VIDEO_SIZE,
  enabledVideoTypes: [...DEFAULT_ENABLED_VIDEO_TYPES],
  videoCaptureMode: DEFAULT_VIDEO_CAPTURE_MODE,
  videoCaptureModeByHost: { ...DEFAULT_VIDEO_CAPTURE_MODE_BY_HOST },
  videoAssemblyFillGaps: true,
  mediaArchiveEnabled: false,
  mediaArchiveTargetPath: '',
  mediaArchiveIntervalMinutes: 5,
  mediaArchiveConcurrency: 1,
};

export interface OllamaModel {
  name: string;
  modifiedAt?: string;
  size?: number;
  family?: string;
  parameterSize?: string;
  quantizationLevel?: string;
}

export interface SchedulerTaskTypeStatus {
  state: 'running' | 'paused';
  processing: number;
  concurrency: number;
}

export interface SchedulerStatus {
  state: 'running' | 'paused';
  running: boolean;
  processing: number;
  byType: Record<string, SchedulerTaskTypeStatus>;
}

export interface WorkspaceConfigInfo {
  path: string;
  defaultPath: string;
  source: 'cli' | 'env' | 'config' | 'default';
  profile?: 'production' | 'development' | 'test';
  dataHomePath?: string;
  markerProfile?: 'production' | 'development' | 'test' | null;
  markerError?: string;
  pendingPath?: string;
}

export interface WorkspacePathUpdateResult {
  success: boolean;
  restartRequired: boolean;
  pendingPath: string;
}

export interface MediaArchiveStatus {
  enabled: boolean;
  targetPath: string;
  intervalMinutes: number;
  concurrency: number;
  running: boolean;
  lastRunAt?: string;
  pendingCount: number;
  failedCount: number;
  lastError?: string;
}

export interface MediaArchiveConfigUpdate {
  enabled?: boolean;
  targetPath?: string;
  intervalMinutes?: number;
  concurrency?: number;
}

export type TaskType = 'classify' | 'rename' | (string & {});

export type TaskStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'skipped';

export interface TaskItem {
  id: number;
  task_type: TaskType;
  target_hash: string;
  status: TaskStatus;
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

export interface TaskTypeSummary {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  skipped: number;
  total: number;
}

export interface QueueStatus extends TaskTypeSummary {
  scheduler?: SchedulerStatus;
  byType?: Record<string, TaskTypeSummary>;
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

export interface ServiceStatus {
  vfsConnected: boolean;
  ollamaAvailable: boolean;
}

export interface MediaStats {
  totalFiles: number;
  totalSize: number;
  images: number;
  videos: number;
  byCategory: Record<string, number>;
  trashFiles: number;
  trashSize: number;
}

export type LibraryView = 'active' | 'trash';

export interface SyncBlobsToIndexResult {
  scanned: number;
  indexed: number;
  skippedExisting: number;
  skippedUnsupported: number;
  skippedInvalidHash: number;
  errors: Array<{ path: string; reason: string }>;
}

export interface TagCounts {
  all: number;
  [tag: string]: number;
}

export interface MediaListQuery {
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
  classifyStatus?: TaskStatus;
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

export interface MediaListResult<T = unknown> {
  items: T[];
  total: number;
  hasMore: boolean;
  nextCursor?: string;
}

export interface SourceDomainCount {
  domain: string;
  count: number;
}
