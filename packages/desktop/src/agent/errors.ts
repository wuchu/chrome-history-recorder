export type AgentTerminalErrorCode =
  | 'page-failure-limit'
  | 'navigation-failed'
  | 'runtime-error'
  | 'tool-failed';

export class AgentTerminalError extends Error {
  readonly code: AgentTerminalErrorCode;

  constructor(code: AgentTerminalErrorCode, message: string) {
    super(message);
    this.name = 'AgentTerminalError';
    this.code = code;
  }
}

export function isAbortError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === 'AbortError' || /run paused|run stopped|aborted/i.test(error.message);
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Retry only failures that can plausibly succeed on a second request. Policy,
 * URL validation, and aborts are never retried.
 */
export function isTransientNavigationError(error: unknown): boolean {
  if (isAbortError(error)) return false;
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /(ERR_TIMED_OUT|ERR_CONNECTION_|ERR_NETWORK_|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_ADDRESS_UNREACHABLE|ERR_EMPTY_RESPONSE|ERR_SOCKET_NOT_CONNECTED|Navigation timed out|ECONNRESET|ETIMEDOUT)/i.test(
    text
  );
}
