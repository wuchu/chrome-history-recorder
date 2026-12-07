import type { OmniboxSuggestion, SearchEngineId } from '../ipc/contract';
import type { HistoryEntry } from './history-store';
import { friendlyUrl, hostOf, type OmniboxTarget } from './omnibox';
import { searchEngineLabel } from './search-engines';
import { nt } from '../native-i18n';

export interface OmniboxTabCandidate {
  id: string;
  title: string;
  url: string;
  active: boolean;
}

interface RankOmniboxInput {
  query: string;
  target: OmniboxTarget;
  engine: SearchEngineId;
  history: HistoryEntry[];
  tabs: OmniboxTabCandidate[];
  now?: number;
}

interface RankedOmniboxResults {
  suggestions: OmniboxSuggestion[];
  inline: string | null;
}

const MAX_ROWS = 8;
const MAX_EMPTY_TABS = 3;
const MAX_EMPTY_HISTORY = 5;

interface ScoredSuggestion {
  suggestion: OmniboxSuggestion;
  score: number;
}

export function rankOmniboxSuggestions(input: RankOmniboxInput): RankedOmniboxResults {
  const query = input.query.trim();
  const now = input.now ?? Date.now();
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  const suggestions: ScoredSuggestion[] = [];
  const seenUrls = new Set<string>();

  if (!query) {
    for (const tab of input.tabs.filter((entry) => !entry.active && entry.url)) {
      if (suggestions.length >= MAX_EMPTY_TABS) break;
      addUnique(suggestions, seenUrls, {
        suggestion: tabSuggestion(tab),
        score: 100 - suggestions.length,
      });
    }
    for (const entry of input.history) {
      if (suggestions.length >= MAX_EMPTY_TABS + MAX_EMPTY_HISTORY) break;
      addUnique(suggestions, seenUrls, historySuggestion(entry, 0, now));
    }
    return { suggestions: suggestions.map((item) => item.suggestion), inline: null };
  }

  if (input.target.kind === 'url') {
    const title = hostOf(input.target.url) || friendlyUrl(input.target.url);
    suggestions.push({
      suggestion: {
        id: 'default',
        kind: 'url',
        title: nt('omnibox.openUrl', { title }),
        url: input.target.url,
        subtitle: friendlyUrl(input.target.url),
      },
      score: Number.POSITIVE_INFINITY,
    });
    seenUrls.add(input.target.url);
  } else if (input.target.kind === 'search') {
    suggestions.push({
      suggestion: {
        id: 'default',
        kind: 'search',
        title: nt('omnibox.search', { engine: searchEngineLabel(input.engine), query }),
        url: input.target.url,
      },
      score: Number.POSITIVE_INFINITY,
    });
  }

  for (const tab of input.tabs) {
    if (tab.active || !tab.url) continue;
    const score = matchScore(tab.title, tab.url, tokens, query);
    if (score < 0) continue;
    addUnique(suggestions, seenUrls, {
      suggestion: tabSuggestion(tab),
      score: score + 60,
    });
  }

  for (const entry of input.history) {
    const score = matchScore(entry.title, entry.url, tokens, query);
    if (score < 0) continue;
    addUnique(suggestions, seenUrls, historySuggestion(entry, score, now));
  }

  const ranked = suggestions
    .sort((left, right) => right.score - left.score)
    .slice(0, MAX_ROWS)
    .map((item) => item.suggestion);

  return { suggestions: ranked, inline: inlineCompletion(query, ranked) };
}

function addUnique(
  suggestions: ScoredSuggestion[],
  seenUrls: Set<string>,
  scored: ScoredSuggestion
): void {
  const url = scored.suggestion.url;
  if (url) {
    if (seenUrls.has(url)) return;
    seenUrls.add(url);
  }
  suggestions.push(scored);
}

function tabSuggestion(tab: OmniboxTabCandidate): OmniboxSuggestion {
  const title = tab.title || hostOf(tab.url) || tab.url;
  return {
    id: `tab:${tab.id}`,
    kind: 'tab',
    title,
    url: tab.url,
    tabId: tab.id,
    subtitle: friendlyUrl(tab.url),
  };
}

function historySuggestion(
  entry: HistoryEntry,
  matchScoreValue: number,
  now = Date.now()
): ScoredSuggestion {
  const ageDays = Math.max(0, now - entry.lastVisit) / 86_400_000;
  const recency = Math.exp(-ageDays / 7) * 10;
  const frequency = Math.log2(entry.visitCount + 1) * 5;
  const typed = entry.typedCount * 8;
  return {
    suggestion: {
      id: `history:${entry.url}`,
      kind: 'history',
      title: entry.title || hostOf(entry.url) || entry.url,
      url: entry.url,
      subtitle: friendlyUrl(entry.url),
    },
    score: matchScoreValue + recency + frequency + typed,
  };
}

function matchScore(title: string, url: string, tokens: string[], query: string): number {
  const haystack = `${title}\n${url}`.toLowerCase();
  let score = 0;
  for (const token of tokens) {
    if (!haystack.includes(token)) return -1;
    score += 10;
  }

  const lowerQuery = query.toLowerCase();
  const host = hostOf(url).toLowerCase();
  const friendly = friendlyUrl(url).toLowerCase();
  if (host.startsWith(lowerQuery)) score += 40;
  else if (friendly.startsWith(lowerQuery)) score += 25;

  const lowerTitle = title.toLowerCase();
  if (lowerTitle.startsWith(lowerQuery)) score += 20;
  else if (lowerTitle.includes(lowerQuery)) score += 8;

  return score;
}

function inlineCompletion(query: string, suggestions: OmniboxSuggestion[]): string | null {
  if (!query || /\s/.test(query)) return null;
  const lowerQuery = query.toLowerCase();
  for (const suggestion of suggestions) {
    if (suggestion.kind !== 'history' || !suggestion.url) continue;
    const friendly = friendlyUrl(suggestion.url);
    if (friendly.toLowerCase().startsWith(lowerQuery) && friendly.length > query.length) {
      return friendly.slice(query.length);
    }
    if (
      suggestion.url.toLowerCase().startsWith(lowerQuery) &&
      suggestion.url.length > query.length
    ) {
      return suggestion.url.slice(query.length);
    }
  }
  return null;
}
