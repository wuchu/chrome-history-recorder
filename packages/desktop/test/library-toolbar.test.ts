import { describe, expect, test } from 'vitest';
import { sanitizeLibraryToolbarCommand, sanitizeLibraryToolbarState } from '../src/ipc/contract';

describe('sanitizeLibraryToolbarState', () => {
  test('accepts a valid state and floors counts', () => {
    expect(
      sanitizeLibraryToolbarState({
        ready: true,
        view: 'trash',
        total: 12.9,
        trashCount: 3,
        trashSize: 1024,
        vfsConnected: true,
      })
    ).toEqual({
      ready: true,
      view: 'trash',
      total: 12,
      trashCount: 3,
      trashSize: 1024,
      vfsConnected: true,
    });
  });

  test('rejects malformed or incomplete states', () => {
    expect(sanitizeLibraryToolbarState(null)).toBeNull();
    expect(
      sanitizeLibraryToolbarState({
        ready: true,
        view: 'other',
        total: 1,
        trashCount: 0,
        trashSize: 0,
        vfsConnected: true,
      })
    ).toBeNull();
    expect(
      sanitizeLibraryToolbarState({
        ready: true,
        view: 'active',
        total: -1,
        trashCount: 0,
        trashSize: 0,
        vfsConnected: true,
      })
    ).toBeNull();
    expect(
      sanitizeLibraryToolbarState({
        ready: true,
        view: 'active',
        total: 1,
        trashCount: 0,
        trashSize: 0,
      })
    ).toBeNull();
  });
});

describe('sanitizeLibraryToolbarCommand', () => {
  test('accepts set-view commands', () => {
    expect(sanitizeLibraryToolbarCommand({ type: 'set-view', view: 'trash' })).toEqual({
      type: 'set-view',
      view: 'trash',
    });
  });

  test('rejects unknown commands and views', () => {
    expect(sanitizeLibraryToolbarCommand({ type: 'restore-all' })).toBeNull();
    expect(sanitizeLibraryToolbarCommand({ type: 'set-view', view: 'other' })).toBeNull();
    expect(sanitizeLibraryToolbarCommand('set-view')).toBeNull();
  });
});
