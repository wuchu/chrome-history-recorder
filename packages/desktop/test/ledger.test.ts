import { describe, expect, it } from 'vitest';
import { BufferLedger, coverageBytes, mergeRanges, missingRanges } from '../src/capture/ledger';

describe('range helpers', () => {
  it('merges adjacent and overlapping ranges', () => {
    expect(
      mergeRanges([
        { start: 10, end: 20 },
        { start: 0, end: 5 },
        { start: 4, end: 12 },
      ])
    ).toEqual([{ start: 0, end: 20 }]);
  });

  it('computes coverage and gaps', () => {
    const ranges = [
      { start: 0, end: 9 },
      { start: 20, end: 29 },
    ];
    expect(coverageBytes(ranges)).toBe(20);
    expect(missingRanges(ranges, 30)).toEqual([{ start: 10, end: 19 }]);
  });
});

describe('BufferLedger', () => {
  it('assembles a complete resource', () => {
    const ledger = new BufferLedger();
    ledger.setTotal(6);
    ledger.addChunk(0, Buffer.from('abc'));
    ledger.addChunk(3, Buffer.from('def'));

    expect(ledger.isComplete).toBe(true);
    expect(ledger.assemble()?.toString()).toBe('abcdef');
  });

  it('reports missing chunks', () => {
    const ledger = new BufferLedger();
    ledger.setTotal(10);
    ledger.addChunk(0, Buffer.from('abc'));

    expect(ledger.isComplete).toBe(false);
    expect(ledger.assemble()).toBeNull();
    expect(ledger.missing()).toEqual([{ start: 3, end: 9 }]);
  });
});
