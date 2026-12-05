import { describe, expect, it } from 'vitest';
import { loadWindowOrderAddon } from '../src/window/window-order';

describe('loadWindowOrderAddon', () => {
  it('reports the missing native addon without throwing', () => {
    const result = loadWindowOrderAddon({
      platform: 'darwin',
      resolvePath: () => null,
    });

    expect(result.addon).toBeNull();
    expect(result.reason).toContain('not built');
  });

  it('falls back off macOS', () => {
    const result = loadWindowOrderAddon({
      platform: 'linux',
      resolvePath: () => '/tmp/window_order.node',
    });

    expect(result.addon).toBeNull();
    expect(result.reason).toBe('macOS only');
  });
});
