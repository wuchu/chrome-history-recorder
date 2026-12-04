import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { HistoryStore } from '../src/browser/history-store';

function createStore(maxRows = 5000) {
  let now = 1_000;
  const store = new HistoryStore({
    databasePath: ':memory:',
    Database,
    now: () => now,
    maxRows,
  });
  return {
    store,
    setNow(value: number) {
      now = value;
    },
  };
}

describe('HistoryStore', () => {
  it('records visits and merges titles on upsert', () => {
    const { store, setNow } = createStore();
    store.recordVisit('https://example.com/', 'Example');
    setNow(2_000);
    store.recordVisit('https://example.com/', '');
    setNow(3_000);
    store.recordVisit('https://example.com/', 'Updated');

    const [entry] = store.recent();
    expect(entry).toMatchObject({
      url: 'https://example.com/',
      title: 'Updated',
      visitCount: 3,
      lastVisit: 3_000,
    });
    store.close();
  });

  it('updates titles without creating entries', () => {
    const { store } = createStore();
    store.recordTitle('https://example.com/', 'Ignored');
    expect(store.recent()).toHaveLength(0);

    store.recordVisit('https://example.com/');
    store.recordTitle('https://example.com/', 'Page title');
    expect(store.recent()[0]?.title).toBe('Page title');
    store.close();
  });

  it('counts direct typed submissions and inserts missing rows', () => {
    const { store } = createStore();
    store.recordTyped('https://typed.example/');
    expect(store.recent()[0]).toMatchObject({
      url: 'https://typed.example/',
      typedCount: 1,
      visitCount: 1,
    });
    store.recordTyped('https://typed.example/');
    expect(store.recent()[0]).toMatchObject({ typedCount: 2 });
    store.close();
  });

  it('matches every query token across title and URL', () => {
    const { store, setNow } = createStore();
    store.recordVisit('https://example.com/docs/start', 'Getting Started');
    setNow(2_000);
    store.recordVisit('https://example.com/blog', 'Release notes');
    setNow(3_000);
    store.recordVisit('https://other.example/docs', 'Other docs');

    expect(store.search('docs').map((entry) => entry.url)).toEqual([
      'https://other.example/docs',
      'https://example.com/docs/start',
    ]);
    expect(store.search('docs start').map((entry) => entry.url)).toEqual([
      'https://example.com/docs/start',
    ]);
    expect(store.search('docs missing')).toHaveLength(0);
    expect(store.search('zzz')).toHaveLength(0);
    store.close();
  });

  it('returns recent entries newest first', () => {
    const { store, setNow } = createStore();
    store.recordVisit('https://a.example/');
    setNow(2_000);
    store.recordVisit('https://b.example/');
    setNow(3_000);
    store.recordVisit('https://c.example/');
    expect(store.recent(2).map((entry) => entry.url)).toEqual([
      'https://c.example/',
      'https://b.example/',
    ]);
    store.close();
  });

  it('removes and clears entries', () => {
    const { store } = createStore();
    store.recordVisit('https://a.example/');
    store.recordVisit('https://b.example/');
    expect(store.remove('https://a.example/')).toBe(true);
    expect(store.remove('https://missing.example/')).toBe(false);
    expect(store.recent()).toHaveLength(1);
    store.clear();
    expect(store.recent()).toHaveLength(0);
    store.close();
  });

  it('prunes the least recently visited rows', () => {
    const { store, setNow } = createStore(2);
    store.recordVisit('https://old.example/');
    setNow(2_000);
    store.recordVisit('https://middle.example/');
    setNow(3_000);
    store.recordVisit('https://new.example/');

    expect(store.recent().map((entry) => entry.url)).toEqual([
      'https://new.example/',
      'https://middle.example/',
    ]);
    store.close();
  });

  it('ignores non-http URLs', () => {
    const { store } = createStore();
    store.recordVisit('file:///etc/passwd');
    store.recordVisit('javascript:alert(1)');
    store.recordTyped('not a url');
    expect(store.recent()).toHaveLength(0);
    store.close();
  });
});
