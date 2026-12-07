import { isSearchEngineId, type SearchEngineId } from '../ipc/contract';
import { nt } from '../native-i18n';
import type { MessageKey } from 'i18n';

interface SearchEngineDefinition {
  id: SearchEngineId;
  labelKey: MessageKey;
  template: string;
}

const SEARCH_ENGINES: Record<SearchEngineId, SearchEngineDefinition> = {
  google: {
    id: 'google',
    labelKey: 'settings.searchEngine.google',
    template: 'https://www.google.com/search?q={query}',
  },
  bing: {
    id: 'bing',
    labelKey: 'settings.searchEngine.bing',
    template: 'https://www.bing.com/search?q={query}',
  },
  duckduckgo: {
    id: 'duckduckgo',
    labelKey: 'settings.searchEngine.duckduckgo',
    template: 'https://duckduckgo.com/?q={query}',
  },
  baidu: {
    id: 'baidu',
    labelKey: 'settings.searchEngine.baidu',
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
  return nt((SEARCH_ENGINES[engine] ?? SEARCH_ENGINES[DEFAULT_SEARCH_ENGINE]).labelKey);
}
