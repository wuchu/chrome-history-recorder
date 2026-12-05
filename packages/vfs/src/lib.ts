/**
 * VFS Library Entry
 *
 * Stable library surface consumed by the app. The transport servers are
 * exported so the app can start them, while `VFSAPI` remains the file and
 * task contract shared by the app's scheduler, the AI package, and the
 * extension over WebSocket/HTTP.
 */

export {
  VFSAPI,
  UploadTooLargeError,
  UploadEmptyError,
  InvalidMediaError,
  type SaveFileResult,
  type BlobPathInfo,
  type SyncBlobsToIndexError,
  type SyncBlobsToIndexResult,
} from './api';
export {
  SQLiteDatabase,
  ensureWorkspace,
  type FileMetadata,
  type MetadataUpdate,
  type ListQuery,
  type ListFilesCreatedAfterParams,
  type EnqueueTaskParams,
  type TaskType,
  type TaskStatus,
  type TaskItem,
  type QueueStatus,
  type TagRecord,
  type ApplyClassificationParams,
} from './sqlite';
export {
  BlobStorage,
  calculateHash,
  getExtensionFromMimeType,
  getMimeTypeFromExtension,
} from './blob';
export { ThumbnailStorage, type ThumbnailSize } from './thumbnail';
export {
  createDispatcher,
  type VFSRequest,
  type VFSResponse,
  type ExternalHandler,
} from './dispatcher';
export {
  VFSSWebSocketServer,
  createWebSocketServer,
  PROFILE_MISMATCH_CLOSE_CODE,
  type WebSocketServerConfig,
} from './websocket-server';
export {
  VFSHTTPServer,
  createHTTPServer,
  DEFAULT_MAX_UPLOAD_SIZE,
  type HTTPServerConfig,
} from './http-server';
export {
  AssemblyManager,
  AssemblyCapacityError,
  AssemblyIncompleteError,
  AssemblyInvalidError,
  AssemblyNotFoundError,
  AssemblyUnauthorizedError,
  DEFAULT_ASSEMBLY_MAX_BYTES,
  type AssemblyCreateInput,
  type AssemblyJobHandle,
  type AssemblyManagerOptions,
} from './assembly';
export {
  parseArgs,
  getDefaultWorkspacePath,
  expandPath,
  type VFSConfig,
  type WorkspaceSource,
  type DefaultWorkspaceOptions,
} from './config';
export {
  DATA_HOME_DIR_NAME,
  DATA_HOME_LAYOUT_VERSION,
  WORKSPACE_MARKER_FILE,
  DATA_PROFILES,
  ProfileIsolationError,
  isDataProfile,
  resolveProfile,
  expandHomePath,
  resolveDataHome,
  profilePaths,
  defaultPorts,
  readDataHomeLayout,
  ensureDataHome,
  readProfileManifest,
  ensureProfileData,
  readWorkspaceMarker,
  writeWorkspaceMarker,
  resolveForContainment,
  assertWorkspaceAdmitted,
  type DataProfile,
  type DataProfileSource,
  type ProductFace,
  type ProfileErrorCode,
  type ProfileContext,
  type DataHomeLayout,
  type ProfileManifest,
  type ProfilePaths,
  type DefaultPorts,
  type WorkspaceMarker,
  type WorkspaceAdmissionOptions,
  type WorkspaceAdmissionResult,
} from './profile';
