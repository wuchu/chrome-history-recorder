/**
 * Desktop console data contracts.
 *
 * These types are owned by the `ui` package and describe the data exchanged
 * with the desktop host.
 */

export interface PromptTemplates {
  classify?: string;
  rename?: string;
}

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
  language: string;
  promptTemplates?: PromptTemplates;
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
  mediaStoragePath: string;
}

/** Configuration plus whether it came from a persisted file (locale detection). */
export interface ConfigStatus {
  config: ExtensionConfig;
  hasPersistedConfig: boolean;
}

export const DEFAULT_EXTENSION_CONFIG: ExtensionConfig = {
  language: 'zh-CN',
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
  mediaStoragePath: '',
};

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

export type WorkspaceErrorCode =
  | 'invalid-path'
  | 'forbidden-path'
  | 'parent-missing'
  | 'not-writable'
  | 'not-a-directory'
  | 'not-a-workspace'
  | 'volume-missing'
  | 'override-active'
  | 'profile-mismatch'
  | 'profile-containment'
  | 'missing-data-home';

export interface WorkspacePathUpdateResult {
  success: boolean;
  restartRequired: boolean;
  pendingPath?: string;
  /** Chinese diagnostic from the app; logs and unknown codes only. */
  error?: string;
  code?: WorkspaceErrorCode;
  params?: Record<string, string>;
}

export interface MediaStorageInfo {
  path: string;
  defaultPath: string;
  custom: boolean;
  available: boolean;
  error?: string;
}

export interface MediaStorageUpdateResult {
  success: boolean;
  mediaStoragePath?: string;
  defaultPath?: string;
  restartRequired?: boolean;
  error?: string;
}

export type TaskStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'skipped';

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
