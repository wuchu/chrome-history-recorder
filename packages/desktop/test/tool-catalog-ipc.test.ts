import type { IpcMainInvokeEvent } from 'electron';
import { describe, expect, it } from 'vitest';
import type { ToolCatalogSnapshot } from '../src/ipc/contract';
import { createToolCatalogIpcHandlers, sanitizeDisabledTools } from '../src/tool-catalog/ipc';

const event = {} as IpcMainInvokeEvent;

function setup(options: { trusted?: boolean; disabled?: string[] } = {}) {
  let disabled = [...(options.disabled ?? [])];
  const broadcasts: ToolCatalogSnapshot[] = [];
  const handlers = createToolCatalogIpcHandlers({
    getDisabled: () => disabled,
    setDisabled: (next) => {
      disabled = next;
    },
    isTrusted: () => options.trusted !== false,
    broadcast: (snapshot) => broadcasts.push(snapshot),
  });
  return { handlers, broadcasts, getDisabled: () => disabled };
}

describe('sanitizeDisabledTools', () => {
  it('keeps known names, drops unknown names, and dedupes', () => {
    expect(
      sanitizeDisabledTools({ disabledTools: ['navigate', 'bash', 'navigate', 42] })
    ).toBeNull();
    expect(sanitizeDisabledTools({ disabledTools: ['navigate', 'bash', 'navigate'] })).toEqual([
      'navigate',
    ]);
    expect(sanitizeDisabledTools({ disabledTools: [] })).toEqual([]);
  });

  it('drops retired Chrome bridge tool names', () => {
    expect(
      sanitizeDisabledTools({
        disabledTools: ['chrome_capture_start', 'chrome_tabs_list', 'navigate'],
      })
    ).toEqual(['navigate']);
  });

  it('rejects invalid payloads', () => {
    expect(sanitizeDisabledTools(null)).toBeNull();
    expect(sanitizeDisabledTools([])).toBeNull();
    expect(sanitizeDisabledTools({})).toBeNull();
    expect(sanitizeDisabledTools({ disabledTools: 'navigate' })).toBeNull();
  });
});

describe('createToolCatalogIpcHandlers', () => {
  it('lists tools with enabled state and rejects untrusted callers', () => {
    const { handlers } = setup({ disabled: ['navigate'] });
    const result = handlers.list(event);
    expect(result.ok).toBe(true);
    expect(result.catalog?.tools).toHaveLength(23);
    expect(result.catalog?.tools.find((tool) => tool.name === 'navigate')?.enabled).toBe(false);
    expect(result.catalog?.tools.find((tool) => tool.name === 'write_file')?.access).toBe('write');

    const untrusted = setup({ trusted: false });
    expect(untrusted.handlers.list(event)).toEqual({ ok: false, error: 'untrusted' });
    expect(untrusted.handlers.update(event, { disabledTools: [] })).toEqual({
      ok: false,
      error: 'untrusted',
    });
  });

  it('persists sanitized updates and broadcasts', () => {
    const { handlers, broadcasts, getDisabled } = setup();
    const result = handlers.update(event, {
      disabledTools: ['write_file', 'unknown', 'chrome_capture_start', 'write_file'],
    });
    expect(result.ok).toBe(true);
    expect(getDisabled()).toEqual(['write_file']);
    expect(result.catalog?.tools.find((tool) => tool.name === 'write_file')?.enabled).toBe(false);
    expect(broadcasts).toHaveLength(1);
    expect(broadcasts[0]?.disabledTools).toEqual(['write_file']);
  });

  it('rejects invalid updates without changing state', () => {
    const { handlers, broadcasts, getDisabled } = setup({ disabled: ['navigate'] });
    expect(handlers.update(event, { disabledTools: 'navigate' })).toEqual({
      ok: false,
      error: 'invalid-input',
    });
    expect(getDisabled()).toEqual(['navigate']);
    expect(broadcasts).toHaveLength(0);
  });
});
