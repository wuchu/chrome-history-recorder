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
 * The agent tab is pinned (never closable), and the last page tab cannot be
 * closed. Closing the active tab selects the nearest remaining tab.
 */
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
    const record = this.get(id);
    if (!record || !record.closable) return false;
    return this.records.length > 1;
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
