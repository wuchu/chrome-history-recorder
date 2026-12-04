import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { isHttpUrl } from './omnibox';

export type DatabaseConstructor = typeof Database;

export interface HistoryEntry {
  url: string;
  title: string;
  visitCount: number;
  typedCount: number;
  lastVisit: number;
}

export interface HistoryStoreOptions {
  databasePath: string;
  Database: DatabaseConstructor;
  now?: () => number;
  maxRows?: number;
}

interface HistoryRow {
  url: string;
  title: string;
  visit_count: number;
  typed_count: number;
  last_visit: number;
}

const DEFAULT_MAX_ROWS = 5000;
const MAX_QUERY_LIMIT = 200;

/**
 * Bounded local browsing history for the omnibox. Lives in Electron's
 * `userData` directory, separate from the media VFS and agent databases.
 */
export class HistoryStore {
  private readonly db: Database.Database;
  private readonly now: () => number;
  private readonly maxRows: number;

  constructor(options: HistoryStoreOptions) {
    if (!options.databasePath) throw new Error('databasePath is required');
    this.now = options.now ?? Date.now;
    this.maxRows = Math.max(1, options.maxRows ?? DEFAULT_MAX_ROWS);

    if (options.databasePath !== ':memory:') {
      fs.mkdirSync(path.dirname(options.databasePath), { recursive: true, mode: 0o700 });
    }

    this.db = new options.Database(options.databasePath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.db.pragma('busy_timeout = 5000');
    this.migrate();

    if (options.databasePath !== ':memory:') {
      try {
        fs.chmodSync(options.databasePath, 0o600);
      } catch {
        // Best effort: SQLite may create the file with the process umask.
      }
    }
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS history (
        url         TEXT PRIMARY KEY,
        title       TEXT NOT NULL DEFAULT '',
        visit_count INTEGER NOT NULL DEFAULT 1,
        typed_count INTEGER NOT NULL DEFAULT 0,
        last_visit  INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS history_last_visit ON history (last_visit DESC);
    `);
  }

  recordVisit(url: string, title = ''): void {
    if (!isHttpUrl(url)) return;
    const now = this.now();
    this.db
      .prepare(
        `INSERT INTO history (url, title, visit_count, typed_count, last_visit)
         VALUES (?, ?, 1, 0, ?)
         ON CONFLICT(url) DO UPDATE SET
           visit_count = history.visit_count + 1,
           last_visit = excluded.last_visit,
           title = CASE WHEN excluded.title <> '' THEN excluded.title ELSE history.title END`
      )
      .run(url, title.trim(), now);
    this.pruneIfNeeded();
  }

  recordTitle(url: string, title: string): void {
    if (!isHttpUrl(url)) return;
    const trimmed = title.trim();
    if (!trimmed) return;
    this.db.prepare('UPDATE history SET title = ? WHERE url = ?').run(trimmed, url);
  }

  recordTyped(url: string): void {
    if (!isHttpUrl(url)) return;
    this.db
      .prepare(
        `INSERT INTO history (url, title, visit_count, typed_count, last_visit)
         VALUES (?, '', 1, 1, ?)
         ON CONFLICT(url) DO UPDATE SET
           typed_count = history.typed_count + 1,
           last_visit = excluded.last_visit`
      )
      .run(url, this.now());
    this.pruneIfNeeded();
  }

  search(query: string, limit = 50): HistoryEntry[] {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const cappedLimit = Math.max(1, Math.min(MAX_QUERY_LIMIT, Math.floor(limit)));

    if (tokens.length === 0) return this.recent(cappedLimit);

    const where = tokens.map(() => '(lower(url) LIKE ? OR lower(title) LIKE ?)').join(' AND ');
    const params = tokens.flatMap((token) => [`%${token}%`, `%${token}%`]);
    const rows = this.db
      .prepare(
        `SELECT url, title, visit_count, typed_count, last_visit
         FROM history
         WHERE ${where}
         ORDER BY last_visit DESC
         LIMIT ?`
      )
      .all(...params, cappedLimit) as HistoryRow[];
    return rows.map(toEntry);
  }

  recent(limit = 8): HistoryEntry[] {
    const cappedLimit = Math.max(1, Math.min(MAX_QUERY_LIMIT, Math.floor(limit)));
    const rows = this.db
      .prepare(
        `SELECT url, title, visit_count, typed_count, last_visit
         FROM history
         ORDER BY last_visit DESC
         LIMIT ?`
      )
      .all(cappedLimit) as HistoryRow[];
    return rows.map(toEntry);
  }

  remove(url: string): boolean {
    return this.db.prepare('DELETE FROM history WHERE url = ?').run(url).changes > 0;
  }

  clear(): void {
    this.db.exec('DELETE FROM history');
  }

  close(): void {
    try {
      this.db.close();
    } catch {
      // Already closed.
    }
  }

  private pruneIfNeeded(): void {
    const row = this.db.prepare('SELECT COUNT(*) AS count FROM history').get() as { count: number };
    if (row.count <= this.maxRows) return;
    this.db
      .prepare(
        `DELETE FROM history
         WHERE url NOT IN (
           SELECT url FROM history ORDER BY last_visit DESC LIMIT ?
         )`
      )
      .run(this.maxRows);
  }
}

function toEntry(row: HistoryRow): HistoryEntry {
  return {
    url: row.url,
    title: row.title,
    visitCount: row.visit_count,
    typedCount: row.typed_count,
    lastVisit: row.last_visit,
  };
}
