/**
 * Local suggestion and recommendation helpers for the unified search bar.
 *
 * Suggestions are derived from the tag vocabulary, source-domain counts, and
 * recent searches. They never rewrite the user's text on their own.
 */

import { SOURCE_LOCALE, translate } from 'i18n';
import type { MessageKey } from 'i18n';
import {
  applyMediaSearchSuggestion,
  normalizeSearchValue,
  removeMediaSearchChip,
  tokenizeMediaQuery,
  type ParsedMediaQuery,
  type Translate,
} from './media-search-query';

/** Suggestion copy falls back to the source catalog when no caller provides `t`. */
const sourceT: Translate = (key, params) => translate(SOURCE_LOCALE, key, params);

interface TagSuggestionSource {
  name: string;
  label?: string | null;
  usage_count?: number;
  is_pinned?: number;
}

interface DomainSuggestionSource {
  domain: string;
  count: number;
}

export interface MediaSearchSuggestionContext {
  tags: TagSuggestionSource[];
  domains: DomainSuggestionSource[];
  recentSearches: string[];
}

export type MediaSearchSuggestionKind =
  | 'tag'
  | 'site'
  | 'type'
  | 'status'
  | 'date'
  | 'starred'
  | 'recent'
  | 'quick';

export interface MediaSearchSuggestion {
  id: string;
  kind: MediaSearchSuggestionKind;
  label: string;
  detail?: string;
  insertText: string;
  replaceAll?: boolean;
  score: number;
}

interface NoResultAction {
  id: string;
  label: string;
  nextQuery: string;
}

type ActiveQualifier =
  | 'tag'
  | 'site'
  | 'type'
  | 'status'
  | 'date'
  | 'starred'
  | 'is'
  | 'after'
  | 'before';

const ACTIVE_QUALIFIERS: Record<string, ActiveQualifier> = {
  tag: 'tag',
  '\u6807\u7b7e': 'tag',
  site: 'site',
  '\u7ad9\u70b9': 'site',
  '\u6765\u6e90': 'site',
  type: 'type',
  '\u7c7b\u578b': 'type',
  status: 'status',
  '\u72b6\u6001': 'status',
  date: 'date',
  '\u65f6\u95f4': 'date',
  starred: 'starred',
  '\u6536\u85cf': 'starred',
  is: 'is',
  after: 'after',
  '\u4e4b\u540e': 'after',
  before: 'before',
  '\u4e4b\u524d': 'before',
};

interface QuickFilter {
  id: string;
  kind: 'quick';
  labelKey: MessageKey;
  insertText: string;
  score: number;
}

const QUICK_FILTERS: QuickFilter[] = [
  {
    id: 'quick:image',
    kind: 'quick',
    labelKey: 'mediaSearch.quick.images',
    insertText: 'type:image',
    score: 1,
  },
  {
    id: 'quick:video',
    kind: 'quick',
    labelKey: 'mediaSearch.quick.videos',
    insertText: 'type:video',
    score: 1,
  },
  {
    id: 'quick:starred',
    kind: 'quick',
    labelKey: 'mediaSearch.starredOnly',
    insertText: 'starred',
    score: 1,
  },
  {
    id: 'quick:7d',
    kind: 'quick',
    labelKey: 'mediaSearch.date.last7d',
    insertText: 'date:7d',
    score: 1,
  },
  {
    id: 'quick:uncategorized',
    kind: 'quick',
    labelKey: 'mediaSearch.quick.uncategorized',
    insertText: 'tag:uncategorized',
    score: 1,
  },
  {
    id: 'quick:failed',
    kind: 'quick',
    labelKey: 'mediaSearch.quick.failed',
    insertText: 'status:failed',
    score: 1,
  },
];

interface StaticSuggestion {
  id: string;
  kind: MediaSearchSuggestionKind;
  labelKey: MessageKey;
  insertText: string;
  score: number;
}

const TYPE_SUGGESTIONS: StaticSuggestion[] = [
  {
    id: 'type:image',
    kind: 'type',
    labelKey: 'mediaSearch.type.image',
    insertText: 'type:image',
    score: 1,
  },
  {
    id: 'type:video',
    kind: 'type',
    labelKey: 'mediaSearch.type.video',
    insertText: 'type:video',
    score: 1,
  },
];

const STATUS_SUGGESTIONS: StaticSuggestion[] = [
  {
    id: 'status:pending',
    kind: 'status',
    labelKey: 'mediaSearch.status.pending',
    insertText: 'status:pending',
    score: 1,
  },
  {
    id: 'status:processing',
    kind: 'status',
    labelKey: 'mediaSearch.status.processing',
    insertText: 'status:processing',
    score: 1,
  },
  {
    id: 'status:completed',
    kind: 'status',
    labelKey: 'mediaSearch.status.completed',
    insertText: 'status:completed',
    score: 1,
  },
  {
    id: 'status:failed',
    kind: 'status',
    labelKey: 'mediaSearch.status.failed',
    insertText: 'status:failed',
    score: 1,
  },
  {
    id: 'status:skipped',
    kind: 'status',
    labelKey: 'mediaSearch.status.skipped',
    insertText: 'status:skipped',
    score: 1,
  },
];

const DATE_SUGGESTIONS: StaticSuggestion[] = [
  {
    id: 'date:today',
    kind: 'date',
    labelKey: 'mediaSearch.date.today',
    insertText: 'date:today',
    score: 1,
  },
  {
    id: 'date:7d',
    kind: 'date',
    labelKey: 'mediaSearch.date.last7d',
    insertText: 'date:7d',
    score: 1,
  },
  {
    id: 'date:30d',
    kind: 'date',
    labelKey: 'mediaSearch.date.last30d',
    insertText: 'date:30d',
    score: 1,
  },
  {
    id: 'date:90d',
    kind: 'date',
    labelKey: 'mediaSearch.date.last90d',
    insertText: 'date:90d',
    score: 1,
  },
];

function scoreCandidate(query: string, candidate: string): number {
  const normalizedQuery = normalizeSearchValue(query);
  const normalizedCandidate = normalizeSearchValue(candidate);
  if (!normalizedQuery) return 1;
  if (!normalizedCandidate) return 0;
  if (normalizedCandidate === normalizedQuery) return 1000;
  if (normalizedCandidate.startsWith(normalizedQuery)) return 800;
  if (normalizedCandidate.includes(normalizedQuery)) return 500;
  return 0;
}

function usageBonus(count: number | undefined): number {
  return Math.min(Math.max(count ?? 0, 0), 100) / 1000;
}

function tagSuggestions(
  query: string,
  context: MediaSearchSuggestionContext,
  t: Translate,
  limit = 5
): MediaSearchSuggestion[] {
  return context.tags
    .map((tag) => {
      const label = tag.label || tag.name;
      const score = Math.max(scoreCandidate(query, tag.name), scoreCandidate(query, label));
      return {
        id: `tag:${tag.name}`,
        kind: 'tag' as const,
        label,
        detail: t('mediaSearch.itemCount', { count: tag.usage_count ?? 0 }),
        insertText: `tag:${tag.name}`,
        score: score + usageBonus(tag.usage_count),
      };
    })
    .filter((suggestion) => suggestion.score > 1)
    .sort((left, right) => right.score - left.score)
    .slice(0, limit);
}

function siteSuggestions(
  query: string,
  context: MediaSearchSuggestionContext,
  t: Translate,
  limit = 4
): MediaSearchSuggestion[] {
  return context.domains
    .map((entry) => ({
      id: `site:${entry.domain}`,
      kind: 'site' as const,
      label: entry.domain,
      detail: t('mediaSearch.itemCount', { count: entry.count }),
      insertText: `site:${entry.domain}`,
      score: scoreCandidate(query, entry.domain) + usageBonus(entry.count),
    }))
    .filter((suggestion) => suggestion.score > 1)
    .sort((left, right) => right.score - left.score)
    .slice(0, limit);
}

function recentSuggestions(
  query: string,
  context: MediaSearchSuggestionContext,
  limit = 5
): MediaSearchSuggestion[] {
  return context.recentSearches
    .map((entry) => ({
      id: `recent:${entry}`,
      kind: 'recent' as const,
      label: entry,
      insertText: entry,
      replaceAll: true,
      score: scoreCandidate(query, entry) + 1,
    }))
    .filter((suggestion) => suggestion.score > 1)
    .slice(0, limit);
}

function quickSuggestions(
  query: string,
  t: Translate,
  limit = QUICK_FILTERS.length
): MediaSearchSuggestion[] {
  return QUICK_FILTERS.map((entry) => {
    const label = t(entry.labelKey);
    return {
      id: entry.id,
      kind: entry.kind,
      label,
      insertText: entry.insertText,
      score: Math.max(scoreCandidate(query, label), scoreCandidate(query, entry.insertText)),
    };
  })
    .filter((suggestion) => !query || suggestion.score > 1)
    .slice(0, limit);
}

function staticSuggestions(
  qualifier: ActiveQualifier,
  query: string,
  t: Translate
): MediaSearchSuggestion[] {
  const source: StaticSuggestion[] =
    qualifier === 'type'
      ? TYPE_SUGGESTIONS
      : qualifier === 'status'
        ? STATUS_SUGGESTIONS
        : qualifier === 'date'
          ? DATE_SUGGESTIONS
          : qualifier === 'starred' || qualifier === 'is'
            ? [
                {
                  id: 'starred:only',
                  kind: 'starred' as const,
                  labelKey: 'mediaSearch.starredOnly',
                  insertText: 'starred',
                  score: 1,
                },
              ]
            : [];
  return source
    .map((entry) => {
      const label = t(entry.labelKey);
      return {
        id: entry.id,
        kind: entry.kind,
        label,
        insertText: entry.insertText,
        score: Math.max(scoreCandidate(query, label), scoreCandidate(query, entry.insertText)),
      };
    })
    .filter((entry) => !query || entry.score > 1);
}

function detectQualifier(activeText: string): { qualifier: ActiveQualifier; value: string } | null {
  const trimmed = activeText.trim();
  if (trimmed.startsWith('#')) {
    return { qualifier: 'tag', value: trimmed.slice(1) };
  }
  const colonIndex = trimmed.search(/[:\uFF1A]/);
  if (colonIndex < 0) return null;
  const key = normalizeSearchValue(trimmed.slice(0, colonIndex));
  const qualifier = ACTIVE_QUALIFIERS[key];
  if (!qualifier) return null;
  return { qualifier, value: trimmed.slice(colonIndex + 1).trim() };
}

/**
 * Return grouped suggestions for the token currently being typed. An empty
 * active token returns the empty-state recommendation set.
 */
export function getMediaSearchSuggestions(
  activeText: string,
  context: MediaSearchSuggestionContext,
  t: Translate = sourceT
): MediaSearchSuggestion[] {
  const qualifier = detectQualifier(activeText);

  if (qualifier) {
    switch (qualifier.qualifier) {
      case 'tag':
        return tagSuggestions(qualifier.value, context, t);
      case 'site':
        return siteSuggestions(qualifier.value, context, t);
      case 'type':
      case 'status':
      case 'date':
      case 'starred':
      case 'is':
        return staticSuggestions(qualifier.qualifier, qualifier.value, t);
      case 'after':
      case 'before':
        return [];
    }
  }

  const query = activeText.trim();
  if (!query) {
    return [
      ...recentSuggestions('', context, 4),
      ...context.tags.slice(0, 5).map((tag) => ({
        id: `tag:${tag.name}`,
        kind: 'tag' as const,
        label: tag.label || tag.name,
        detail: t('mediaSearch.itemCount', { count: tag.usage_count ?? 0 }),
        insertText: `tag:${tag.name}`,
        score: usageBonus(tag.usage_count),
      })),
      ...context.domains.slice(0, 3).map((entry) => ({
        id: `site:${entry.domain}`,
        kind: 'site' as const,
        label: entry.domain,
        detail: t('mediaSearch.itemCount', { count: entry.count }),
        insertText: `site:${entry.domain}`,
        score: usageBonus(entry.count),
      })),
      ...quickSuggestions('', t, 4),
    ];
  }

  return [
    ...tagSuggestions(query, context, t),
    ...siteSuggestions(query, context, t, 3),
    ...recentSuggestions(query, context, 3),
    ...quickSuggestions(query, t, 4),
  ];
}

/**
 * Suggest recovery actions for an empty result set.
 */
export function getNoResultActions(
  parsed: ParsedMediaQuery,
  context: MediaSearchSuggestionContext,
  t: Translate = sourceT
): NoResultAction[] {
  const actions: NoResultAction[] = parsed.chips.slice(0, 3).map((chip) => ({
    id: `remove:${chip.id}`,
    label: t('mediaSearch.removeChip', { label: chip.label }),
    nextQuery: removeMediaSearchChip(parsed.raw, chip),
  }));

  if (parsed.raw.trim()) {
    actions.push({ id: 'clear-all', label: t('mediaSearch.clearAll'), nextQuery: '' });
  }

  const firstTerm = parsed.terms[0];
  if (firstTerm) {
    const token = tokenizeMediaQuery(parsed.raw).find((entry) => entry.text === firstTerm);
    const matches = [
      ...tagSuggestions(firstTerm, context, t, 2),
      ...siteSuggestions(firstTerm, context, t, 1),
    ];
    for (const match of matches) {
      actions.push({
        id: `try:${match.id}`,
        label: t('mediaSearch.trySuggestion', { query: match.insertText }),
        nextQuery: token
          ? applyMediaSearchSuggestion(parsed.raw, token, match.insertText)
          : match.insertText,
      });
    }
  }

  return actions.slice(0, 5);
}
