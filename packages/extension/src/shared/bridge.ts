/**
 * Chrome bridge wire protocol (extension side).
 *
 * Kept in sync with `packages/desktop/src/chrome-bridge/protocol.ts`. The
 * extension is a loopback CDP/tab bridge only: JSON metadata and binary body
 * frames travel over a single WebSocket to the desktop host.
 */

import type { ExtensionProfile } from './profile';

export const BRIDGE_PROTOCOL_VERSION = 1 as const;
export const BRIDGE_CHUNK_BYTES = 256 * 1024;
export const BRIDGE_WINDOW_BYTES = 4 * 1024 * 1024;
export const BRIDGE_MAX_BODY_BYTES = 512 * 1024 * 1024;
export const BRIDGE_REQUEST_TIMEOUT_MS = 15_000;

const BRIDGE_PORTS: Record<ExtensionProfile, number> = {
  production: 18768,
  development: 18778,
  test: 18778,
};

export function bridgeUrl(profile: ExtensionProfile): string {
  return `ws://127.0.0.1:${BRIDGE_PORTS[profile]}/`;
}

export type BridgeErrorCode =
  | 'disconnected'
  | 'detached'
  | 'debugger-unavailable'
  | 'restricted-page'
  | 'timeout'
  | 'too-large'
  | 'unsupported-command'
  | 'unknown-method'
  | 'invalid-handshake'
  | 'version-mismatch'
  | 'profile-mismatch'
  | 'fetch-failed'
  | 'blob-revoked'
  | 'internal';

export interface BridgeError {
  code: BridgeErrorCode;
  message: string;
}

export interface BridgeLimits {
  chunkBytes: number;
  windowBytes: number;
  maxBodyBytes: number;
  requestTimeoutMs: number;
}

export interface BridgeHello {
  t: 'hello';
  protocolVersion: number;
  profile: ExtensionProfile;
  chromeVersion: string;
}

export interface BridgeWelcome {
  t: 'welcome';
  protocolVersion: number;
  profile: ExtensionProfile;
  limits: BridgeLimits;
}

export interface BridgeFatal {
  t: 'fatal';
  error: BridgeError;
}

export interface BridgeRequestMessage {
  t: 'req';
  id: number;
  method: string;
  params?: Record<string, unknown>;
}

export interface BridgeResponseMessage {
  t: 'res';
  id: number;
  ok: boolean;
  result?: unknown;
  error?: BridgeError;
}

export interface BridgeEventMessage {
  t: 'evt';
  event: string;
  sessionId?: string;
  params?: unknown;
}

export interface BridgeAckMessage {
  t: 'ack';
  streamId: number;
  bytes: number;
}

export type BridgeTextMessage =
  | BridgeHello
  | BridgeWelcome
  | BridgeFatal
  | BridgeRequestMessage
  | BridgeResponseMessage
  | BridgeEventMessage
  | BridgeAckMessage;

export const BRIDGE_FORWARDED_EVENTS = [
  'Network.responseReceived',
  'Network.dataReceived',
  'Network.loadingFinished',
  'Network.loadingFailed',
] as const;

export const FRAME_FLAG_START = 1;
export const FRAME_FLAG_CHUNK = 2;
export const FRAME_FLAG_END = 4;
export const FRAME_FLAG_ERROR = 8;

/** `[4B big-endian stream id][1B flags][payload]` */
export function encodeBridgeFrame(
  streamId: number,
  flags: number,
  payload: Uint8Array
): ArrayBuffer {
  const frame = new Uint8Array(5 + payload.length);
  const view = new DataView(frame.buffer);
  view.setUint32(0, streamId >>> 0, false);
  view.setUint8(4, flags & 0xff);
  frame.set(payload, 5);
  return frame.buffer;
}

export function bridgeError(code: BridgeErrorCode, message: string): BridgeError {
  return { code, message };
}

export function errorFromUnknown(error: unknown, code: BridgeErrorCode = 'internal'): BridgeError {
  return bridgeError(code, error instanceof Error ? error.message : String(error));
}

/** Strip payload fields from CDP events; bodies travel only on body streams. */
export function metadataEventParams(method: string, params: unknown): unknown {
  if (!params || typeof params !== 'object') return {};
  if (method === 'Network.dataReceived') {
    const record = params as Record<string, unknown>;
    return {
      requestId: record.requestId,
      dataLength: record.dataLength,
      encodedDataLength: record.encodedDataLength,
      timestamp: record.timestamp,
    };
  }
  return params;
}
