import { isSearchEngineId, type SearchEngineId } from '../ipc/contract';

export interface SearchEngineDefinition {
  id: SearchEngineId;
  label: string;
  template: string;
}

export const SEARCH_ENGINES: Record<SearchEngineId, SearchEngineDefinition> = {
  google: {
    id: 'google',
    label: 'Google',
    template: 'https://www.google.com/search?q={query}',
  },
  bing: {
    id: 'bing',
    label: 'Bing',
    template: 'https://www.bing.com/search?q={query}',
  },
  duckduckgo: {
    id: 'duckduckgo',
    label: 'DuckDuckGo',
    template: 'https://duckduckgo.com/?q={query}',
  },
  baidu: {
    id: 'baidu',
    label: '百度',
    template: 'https://www.baidu.com/s?wd={query}',
  },
};

export const DEFAULT_SEARCH_ENGINE: SearchEngineId = 'google';

export function normalizeSearchEngine(raw: unknown): SearchEngineId {
  return isSearchEngineId(raw) ? raw : DEFAULT_SEARCH_ENGINE;
}

export function searchTemplateFor(engine: SearchEngineId): string {
  return SEARCH_ENGINES[engine]?.template ?? SEARCH_ENGINES[DEFAULT_SEARCH_ENGINE].template;
}

export function searchEngineLabel(engine: SearchEngineId): string {
  return SEARCH_ENGINES[engine]?.label ?? SEARCH_ENGINES[DEFAULT_SEARCH_ENGINE].label;
}
