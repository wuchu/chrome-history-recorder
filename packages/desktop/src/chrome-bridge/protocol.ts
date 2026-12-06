/**
 * Chrome bridge wire protocol (desktop side).
 *
 * The protocol is intentionally small: a JSON hello/welcome handshake, JSON
 * requests/responses with monotonic ids, JSON metadata events, and binary body
 * frames. Byte payloads never travel in JSON.
 */

import type { DataProfile } from 'vfs';

export const BRIDGE_PROTOCOL_VERSION = 1 as const;
export const BRIDGE_CHUNK_BYTES = 256 * 1024;
export const BRIDGE_WINDOW_BYTES = 4 * 1024 * 1024;
export const BRIDGE_MAX_BODY_BYTES = 512 * 1024 * 1024;
export const BRIDGE_REQUEST_TIMEOUT_MS = 15_000;
export const BRIDGE_HANDSHAKE_TIMEOUT_MS = 5_000;

/** Stable extension id derived from the public key baked into the manifest. */
export const BRIDGE_EXTENSION_IDS: readonly string[] = ['lfmegdjjakkinengpiommboppmchfkpe'];

export const BRIDGE_DEFAULT_PORTS: Record<'production' | 'development' | 'test', number> = {
  production: 18768,
  development: 18778,
  test: 18778,
};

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
  profile: DataProfile;
  chromeVersion: string;
}

export interface BridgeWelcome {
  t: 'welcome';
  protocolVersion: number;
  profile: DataProfile;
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

export const BRIDGE_METHODS = [
  'tabs.list',
  'tabs.activate',
  'debugger.attach',
  'debugger.detach',
  'events.subscribe',
  'events.unsubscribe',
  'cdp.send',
  'page.eval',
  'body.open',
] as const;

export type BridgeMethod = (typeof BRIDGE_METHODS)[number];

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

export interface BridgeFrame {
  streamId: number;
  flags: number;
  payload: Buffer;
}

/** `[4B big-endian stream id][1B flags][payload]` */
export function encodeBridgeFrame(streamId: number, flags: number, payload: Buffer): Buffer {
  const header = Buffer.allocUnsafe(5);
  header.writeUInt32BE(streamId >>> 0, 0);
  header.writeUInt8(flags & 0xff, 4);
  return Buffer.concat([header, payload]);
}

export function decodeBridgeFrame(data: Buffer): BridgeFrame | null {
  if (data.length < 5) return null;
  return {
    streamId: data.readUInt32BE(0),
    flags: data.readUInt8(4),
    payload: data.subarray(5),
  };
}

export function isLoopbackAddress(address: string | undefined): boolean {
  if (!address) return false;
  return (
    address === '127.0.0.1' ||
    address === '::1' ||
    address === '::ffff:127.0.0.1' ||
    address.startsWith('127.')
  );
}

export function originExtensionId(origin: string | undefined): string | null {
  if (!origin) return null;
  const match = /^chrome-extension:\/\/([a-p]{32})$/i.exec(origin.trim());
  return match ? match[1].toLowerCase() : null;
}

export function isAllowedOrigin(
  origin: string | undefined,
  allowed = BRIDGE_EXTENSION_IDS
): boolean {
  const id = originExtensionId(origin);
  return id !== null && allowed.includes(id);
}

export function bridgeError(code: BridgeErrorCode, message: string): BridgeError {
  return { code, message };
}

export function errorFromUnknown(error: unknown, code: BridgeErrorCode = 'internal'): BridgeError {
  return bridgeError(code, error instanceof Error ? error.message : String(error));
}
