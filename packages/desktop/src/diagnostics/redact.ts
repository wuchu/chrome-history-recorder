const SENSITIVE_KEY =
  /(cookie|authorization|password|passwd|secret|token|sessionid|sessionid_ss|passport_csrf_token|mstoken|x-signature|signature|a_bogus|api[-_]?key)/i;

const HEADER_PATTERN = /\b((?:set-)?cookie|authorization|proxy-authorization)\s*:\s*[^\r\n]+/gi;
const KEY_VALUE_PATTERN =
  /\b(password|passwd|secret|api[-_]?key|token|sessionid|sessionid_ss|passport_csrf_token)\s*=\s*([^\s&,;]+)/gi;
const QUERY_PATTERN =
  /([?&](?:token|sig|signature|key|auth|session|sessionid|sessionid_ss|cookie|password|passwd|secret|x-signature|mstoken|a_bogus|dy_q|l|expires|expire)=)[^&#\s]*/gi;

/**
 * Redact credential-like values from free-form diagnostic text.
 */
export function redactText(text: string): string {
  return text
    .replace(HEADER_PATTERN, '$1: [redacted]')
    .replace(KEY_VALUE_PATTERN, '$1=[redacted]')
    .replace(QUERY_PATTERN, '$1[redacted]');
}

/**
 * Keep the origin and path for diagnostics but drop the query and fragment,
 * which may carry signed tokens or session identifiers.
 */
export function redactUrl(raw: string): string {
  if (raw.startsWith('data:')) return 'data:[redacted]';
  if (raw.startsWith('blob:')) return raw;

  try {
    const url = new URL(raw);
    const search = url.search ? '?[redacted]' : '';
    const hash = url.hash ? '#[redacted]' : '';
    return `${url.origin}${url.pathname}${search}${hash}`;
  } catch {
    return redactText(raw);
  }
}

function redactValue(value: unknown, key = '', depth = 0): unknown {
  if (depth > 8) return '[redacted]';

  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, key, depth + 1));
  }

  if (value && typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [childKey, childValue] of Object.entries(value)) {
      output[childKey] = redactValue(childValue, childKey, depth + 1);
    }
    return output;
  }

  if (typeof value === 'string') {
    if (key && SENSITIVE_KEY.test(key)) return '[redacted]';
    if (/^(https?:|data:)/i.test(value) || /(url|href|src)$/i.test(key)) {
      return redactUrl(value);
    }
    return redactText(value);
  }

  return value;
}

/**
 * Redact a capture or backend event before it reaches logs, the session feed,
 * or a diagnostics surface.
 */
export function redactEvent<T>(event: T): T {
  return redactValue(event) as T;
}
