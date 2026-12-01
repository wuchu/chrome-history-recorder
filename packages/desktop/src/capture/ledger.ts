export interface Range {
  start: number;
  end: number;
}

export function mergeRanges(ranges: Range[]): Range[] {
  const sorted = ranges
    .filter((range) => range.end >= range.start)
    .sort((a, b) => a.start - b.start);

  const merged: Range[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (!last || range.start > last.end + 1) {
      merged.push({ ...range });
    } else {
      last.end = Math.max(last.end, range.end);
    }
  }
  return merged;
}

export function coverageBytes(ranges: Range[]): number {
  return mergeRanges(ranges).reduce((sum, range) => sum + (range.end - range.start + 1), 0);
}

export function missingRanges(ranges: Range[], total: number): Range[] {
  const merged = mergeRanges(ranges);
  const gaps: Range[] = [];
  let cursor = 0;

  for (const range of merged) {
    if (range.start > cursor) gaps.push({ start: cursor, end: range.start - 1 });
    cursor = Math.max(cursor, range.end + 1);
  }
  if (cursor < total) gaps.push({ start: cursor, end: total - 1 });
  return gaps.filter((gap) => gap.end >= gap.start);
}

/**
 * Offset-aware buffer assembly for one media resource.
 */
export class BufferLedger {
  private totalSize: number | undefined;
  private parts = new Map<number, Buffer>();
  private ranges: Range[] = [];

  setTotal(total: number): void {
    if (total > 0) this.totalSize = total;
  }

  get total(): number | undefined {
    return this.totalSize;
  }

  get coverage(): number {
    return coverageBytes(this.ranges);
  }

  get isComplete(): boolean {
    return this.totalSize !== undefined && this.coverage >= this.totalSize;
  }

  addChunk(start: number, bytes: Buffer): void {
    if (bytes.length === 0) return;
    this.parts.set(start, Buffer.from(bytes));
    this.ranges.push({ start, end: start + bytes.length - 1 });
    if (this.totalSize === undefined) this.totalSize = start + bytes.length;
  }

  missing(): Range[] {
    if (this.totalSize === undefined) return [];
    return missingRanges(this.ranges, this.totalSize);
  }

  assemble(): Buffer | null {
    if (this.totalSize === undefined || !this.isComplete) return null;
    const output = Buffer.alloc(this.totalSize);
    for (const [start, bytes] of this.parts) {
      bytes.copy(output, start);
    }
    return output;
  }

  snapshot(): { total?: number; coverage: number; ranges: Range[] } {
    return { total: this.totalSize, coverage: this.coverage, ranges: [...this.ranges] };
  }
}
