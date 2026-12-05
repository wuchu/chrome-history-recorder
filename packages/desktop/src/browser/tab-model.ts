export interface TabRecord {
  id: string;
  closable: boolean;
}

export interface TabRemoval {
  removed: TabRecord;
  activeId: string | null;
}

/**
 * Ordering/active-tab rules for the Home browser tab strip. The strip holds
 * page tabs only; trusted application surfaces are navigation sections and are
 * not part of this model.
 *
 * Pinned tabs are never closable. The model conservatively protects the last
 * page tab; callers that know the tab is not blank may use `canCloseTab` to
 * allow closing it. Closing the active tab selects the nearest remaining tab.
 */
export function canCloseTab(record: TabRecord | null, pageCount: number, blank: boolean): boolean {
  if (!record || !record.closable) return false;
  return pageCount > 1 || !blank;
}

export class BrowserTabModel {
  private readonly records: TabRecord[] = [];
  private currentId: string | null = null;

  add(record: TabRecord): void {
    if (this.records.some((item) => item.id === record.id)) {
      throw new Error(`Tab ${record.id} already exists`);
    }
    this.records.push({ ...record, closable: record.closable });
    if (!this.currentId) this.currentId = record.id;
  }

  list(): TabRecord[] {
    return this.records.map((record) => ({ ...record }));
  }

  get(id: string): TabRecord | null {
    return this.records.find((record) => record.id === id) ?? null;
  }

  get activeId(): string | null {
    return this.currentId;
  }

  getActive(): TabRecord | null {
    return this.currentId ? this.get(this.currentId) : null;
  }

  activate(id: string): boolean {
    if (!this.get(id)) return false;
    this.currentId = id;
    return true;
  }

  pageCount(): number {
    return this.records.length;
  }

  firstPageId(): string | null {
    return this.records[0]?.id ?? null;
  }

  canClose(id: string): boolean {
    return canCloseTab(this.get(id), this.records.length, true);
  }

  remove(id: string): TabRemoval | null {
    if (!this.canClose(id)) return null;
    const index = this.records.findIndex((record) => record.id === id);
    if (index < 0) return null;
    const removed = this.records[index]!;
    this.records.splice(index, 1);
    if (this.currentId === id) {
      const next = this.records[Math.min(index, this.records.length - 1)];
      this.currentId = next?.id ?? null;
    }
    return { removed, activeId: this.currentId };
  }
}
