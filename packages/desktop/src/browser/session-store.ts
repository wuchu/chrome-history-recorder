export interface BrowserSessionState {
  version: 2;
  pages: string[];
  activePageIndex: number;
}

const MAX_PAGES = 20;

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function serializeBrowserSession(
  pages: string[],
  activePageIndex: number
): BrowserSessionState {
  const valid = pages.filter(isHttpUrl).slice(0, MAX_PAGES);
  const index =
    valid.length === 0 ? 0 : Math.max(0, Math.min(valid.length - 1, Math.trunc(activePageIndex)));
  return { version: 2, pages: valid, activePageIndex: index };
}

export function parseBrowserSession(raw: unknown): BrowserSessionState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if ((record.version !== 1 && record.version !== 2) || !Array.isArray(record.pages)) {
    return null;
  }
  const pages = record.pages
    .filter((value): value is string => typeof value === 'string' && isHttpUrl(value))
    .slice(0, MAX_PAGES);
  if (pages.length === 0) return null;
  const rawIndex = typeof record.activePageIndex === 'number' ? record.activePageIndex : 0;
  const activePageIndex = Math.max(0, Math.min(pages.length - 1, Math.trunc(rawIndex)));
  return { version: 2, pages, activePageIndex };
}
