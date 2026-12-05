import type { DataProfile } from 'vfs';

export type BackendStatus = 'stopped' | 'starting' | 'running' | 'unavailable' | 'restarting';

export type BackendClientState = 'connecting' | 'connected' | 'disconnected';

export interface BackendState {
  status: BackendStatus;
  wsUrl: string;
  httpBaseUrl: string;
  profile?: DataProfile;
  dataHomePath?: string;
  workspacePath?: string;
  pid?: number;
  error?: string;
  restarts: number;
}

export interface BackendEvent {
  event: string;
  data: unknown;
  timestamp?: string;
}

export interface BackendRequestResult<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface BackendInfo {
  wsUrl: string;
  httpBaseUrl: string;
  profile?: DataProfile;
  dataHomePath?: string;
  workspacePath?: string;
}

export interface UploadInput {
  bytes: Buffer;
  mimeType: string;
  sourceUrl?: string;
  capturedAt?: string;
}

export interface UploadResult {
  hash: string;
  duplicate: boolean;
  restored?: boolean;
  size: number;
  mimeType?: string;
}
