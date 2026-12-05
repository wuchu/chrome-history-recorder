import { describe, expect, it } from 'vitest';
import { BrowserTabModel, canCloseTab } from '../src/browser/tab-model';

function setup(): BrowserTabModel {
  const model = new BrowserTabModel();
  model.add({ id: 'page-1', closable: true });
  model.add({ id: 'page-2', closable: true });
  model.add({ id: 'page-3', closable: true });
  return model;
}

describe('BrowserTabModel', () => {
  it('tracks order and the first active tab', () => {
    const model = new BrowserTabModel();
    model.add({ id: 'page-1', closable: true });
    model.add({ id: 'page-2', closable: true });

    expect(model.list().map((tab) => tab.id)).toEqual(['page-1', 'page-2']);
    expect(model.activeId).toBe('page-1');
    expect(model.activate('page-2')).toBe(true);
    expect(model.activeId).toBe('page-2');
    expect(model.activate('missing')).toBe(false);
    expect(model.getActive()?.id).toBe('page-2');
  });

  it('keeps the last page tab pinned', () => {
    const model = new BrowserTabModel();
    model.add({ id: 'page-1', closable: true });
    expect(model.canClose('page-1')).toBe(false);
    expect(model.remove('page-1')).toBeNull();
  });

  it('closes page tabs while at least one remains', () => {
    const model = setup();

    expect(model.canClose('page-1')).toBe(true);
    expect(model.remove('page-1')?.removed.id).toBe('page-1');
    expect(model.list().map((tab) => tab.id)).toEqual(['page-2', 'page-3']);
  });

  it('closing the active tab selects the nearest remaining tab', () => {
    const model = setup();
    expect(model.activate('page-2')).toBe(true);

    const removal = model.remove('page-2');
    expect(removal?.removed.id).toBe('page-2');
    expect(removal?.activeId).toBe('page-3');
    expect(model.activeId).toBe('page-3');

    expect(model.activate('page-1')).toBe(true);
    expect(model.remove('page-1')?.activeId).toBe('page-3');
  });

  it('keeps the active tab when an inactive tab closes', () => {
    const model = setup();
    model.activate('page-2');

    const removal = model.remove('page-1');
    expect(removal?.activeId).toBe('page-2');
    expect(model.activeId).toBe('page-2');
  });

  it('rejects duplicate ids and non-closable tabs', () => {
    const model = setup();
    expect(() => model.add({ id: 'page-1', closable: true })).toThrow(/already exists/);
    model.add({ id: 'pinned-agent', closable: false });
    expect(model.canClose('pinned-agent')).toBe(false);
  });
});

describe('canCloseTab', () => {
  const record = { id: 'page-1', closable: true };

  it('allows closing the sole non-blank tab', () => {
    expect(canCloseTab(record, 1, false)).toBe(true);
  });

  it('protects the sole blank tab', () => {
    expect(canCloseTab(record, 1, true)).toBe(false);
  });

  it('allows any closable tab while others remain', () => {
    expect(canCloseTab(record, 2, true)).toBe(true);
    expect(canCloseTab(record, 2, false)).toBe(true);
  });

  it('rejects non-closable or missing records', () => {
    expect(canCloseTab({ id: 'pinned', closable: false }, 2, false)).toBe(false);
    expect(canCloseTab(null, 2, false)).toBe(false);
  });
});
