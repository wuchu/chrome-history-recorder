import { describe, expect, it } from 'vitest';
import { resolveOmniboxInput } from '../src/browser/omnibox';
import {
  rankOmniboxSuggestions,
  type OmniboxTabCandidate,
} from '../src/browser/omnibox-suggestions';
import type { HistoryEntry } from '../src/browser/history-store';

const NOW = 1_700_000_000_000;
const DAY = 86_400_000;

function entry(url: string, title: string, overrides: Partial<HistoryEntry> = {}): HistoryEntry {
  return {
    url,
    title,
    visitCount: 1,
    typedCount: 0,
    lastVisit: NOW,
    ...overrides,
  };
}

function tab(overrides: Partial<OmniboxTabCandidate> = {}): OmniboxTabCandidate {
  return {
    id: 'tab-1',
    title: 'Example Tab',
    url: 'https://example.com/',
    active: false,
    ...overrides,
  };
}

describe('rankOmniboxSuggestions', () => {
  it('puts the default search action first', () => {
    const target = resolveOmniboxInput('weather');
    const results = rankOmniboxSuggestions({
      query: 'weather',
      target,
      engine: 'google',
      history: [],
      tabs: [],
      now: NOW,
    });
    expect(results.suggestions[0]).toMatchObject({
      id: 'default',
      kind: 'search',
      title: '搜索 Google: weather',
    });
  });

  it('puts the default URL action first', () => {
    const target = resolveOmniboxInput('example.com');
    const results = rankOmniboxSuggestions({
      query: 'example.com',
      target,
      engine: 'google',
      history: [],
      tabs: [],
      now: NOW,
    });
    expect(results.suggestions[0]).toMatchObject({
      id: 'default',
      kind: 'url',
      url: 'https://example.com/',
      title: '打开 example.com',
    });
  });

  it('does not synthesize a row for about:blank', () => {
    const target = resolveOmniboxInput('about:blank');
    const results = rankOmniboxSuggestions({
      query: 'about:blank',
      target,
      engine: 'google',
      history: [],
      tabs: [],
      now: NOW,
    });
    expect(results.suggestions).toEqual([]);
    expect(results.inline).toBeNull();
  });

  it('suggests matching history with title and URL', () => {
    const target = resolveOmniboxInput('example');
    const results = rankOmniboxSuggestions({
      query: 'example',
      target,
      engine: 'google',
      history: [entry('https://example.com/docs', 'Docs')],
      tabs: [],
      now: NOW,
    });
    expect(results.suggestions.some((item) => item.kind === 'history')).toBe(true);
    const historyRow = results.suggestions.find((item) => item.kind === 'history');
    expect(historyRow).toMatchObject({
      title: 'Docs',
      subtitle: 'example.com/docs',
    });
  });

  it('prefers an open tab over a duplicate history URL', () => {
    const target = resolveOmniboxInput('example');
    const results = rankOmniboxSuggestions({
      query: 'example',
      target,
      engine: 'google',
      history: [entry('https://example.com/', 'Example History')],
      tabs: [tab()],
      now: NOW,
    });
    const matches = results.suggestions.filter((item) => item.url === 'https://example.com/');
    expect(matches).toHaveLength(1);
    expect(matches[0]?.kind).toBe('tab');
    expect(matches[0]?.tabId).toBe('tab-1');
  });

  it('ranks typed and recent history higher', () => {
    const target = resolveOmniboxInput('example');
    const results = rankOmniboxSuggestions({
      query: 'example',
      target,
      engine: 'google',
      history: [
        entry('https://old.example.com/', 'Old Example', {
          typedCount: 0,
          lastVisit: NOW - 30 * DAY,
        }),
        entry('https://new.example.com/', 'New Example', {
          typedCount: 3,
          lastVisit: NOW,
        }),
      ],
      tabs: [],
      now: NOW,
    });
    const historyRows = results.suggestions.filter((item) => item.kind === 'history');
    expect(historyRows[0]?.url).toBe('https://new.example.com/');
  });

  it('requires every token to match', () => {
    const target = resolveOmniboxInput('example docs');
    const results = rankOmniboxSuggestions({
      query: 'example docs',
      target,
      engine: 'google',
      history: [
        entry('https://example.com/docs', 'Docs'),
        entry('https://example.com/blog', 'Blog'),
      ],
      tabs: [],
      now: NOW,
    });
    const historyRows = results.suggestions.filter((item) => item.kind === 'history');
    expect(historyRows.map((item) => item.url)).toEqual(['https://example.com/docs']);
  });

  it('limits the list to eight rows', () => {
    const target = resolveOmniboxInput('site');
    const history = Array.from({ length: 12 }, (_value, index) =>
      entry(`https://site${index}.example/`, `Site ${index}`)
    );
    const results = rankOmniboxSuggestions({
      query: 'site',
      target,
      engine: 'google',
      history,
      tabs: [],
      now: NOW,
    });
    expect(results.suggestions).toHaveLength(8);
  });

  it('shows up to three tabs and five recent entries for an empty query', () => {
    const target = resolveOmniboxInput('');
    const tabs = [
      tab({ id: 't1', url: 'https://a.example/' }),
      tab({ id: 't2', url: 'https://b.example/' }),
      tab({ id: 't3', url: 'https://c.example/' }),
      tab({ id: 't4', url: 'https://d.example/' }),
    ];
    const history = Array.from({ length: 8 }, (_value, index) =>
      entry(`https://h${index}.example/`, `History ${index}`)
    );
    const results = rankOmniboxSuggestions({
      query: '',
      target,
      engine: 'google',
      history,
      tabs,
      now: NOW,
    });
    expect(results.suggestions).toHaveLength(8);
    expect(results.suggestions.filter((item) => item.kind === 'tab')).toHaveLength(3);
    expect(results.suggestions.filter((item) => item.kind === 'history')).toHaveLength(5);
    expect(results.inline).toBeNull();
  });

  it('excludes the active tab from empty-query suggestions', () => {
    const target = resolveOmniboxInput('');
    const results = rankOmniboxSuggestions({
      query: '',
      target,
      engine: 'google',
      history: [],
      tabs: [tab({ active: true })],
      now: NOW,
    });
    expect(results.suggestions).toHaveLength(0);
  });

  it('returns an inline suffix from the best URL prefix', () => {
    const target = resolveOmniboxInput('exa');
    const results = rankOmniboxSuggestions({
      query: 'exa',
      target,
      engine: 'google',
      history: [entry('https://example.com/docs', 'Docs')],
      tabs: [],
      now: NOW,
    });
    expect(results.inline).toBe('mple.com/docs');
  });

  it('does not inline-complete when the query contains spaces', () => {
    const target = resolveOmniboxInput('example docs');
    const results = rankOmniboxSuggestions({
      query: 'example docs',
      target,
      engine: 'google',
      history: [entry('https://example.com/docs', 'Docs')],
      tabs: [],
      now: NOW,
    });
    expect(results.inline).toBeNull();
  });
});
