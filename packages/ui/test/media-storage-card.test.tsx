// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MediaStorageCard } from '../src/sections/settings/MediaStorageCard';

let root: Root | null = null;
let host: HTMLDivElement | null = null;

async function renderCard(
  onSave = vi.fn(async () => ({ success: true, restartRequired: true })),
  onRestart = vi.fn(async () => undefined)
) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(
      <MediaStorageCard
        info={{
          path: '/Volumes/NAS/media',
          defaultPath: '/workspace/blobs',
          custom: true,
          available: true,
        }}
        saving={false}
        onRefresh={() => undefined}
        onSave={onSave}
        onRestart={onRestart}
      />
    );
  });
  await act(async () => {
    await Promise.resolve();
  });
  return { onSave, onRestart };
}

function button(label: string): HTMLButtonElement | undefined {
  return Array.from(document.querySelectorAll('button')).find((entry) =>
    entry.textContent?.replace(/\s+/g, '').includes(label)
  );
}

beforeEach(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia =
    window.matchMedia ||
    ((query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList);
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = ResizeObserverStub;
});

afterEach(() => {
  if (root) {
    act(() => root!.unmount());
    root = null;
  }
  host?.remove();
  host = null;
  document.body.innerHTML = '';
});

describe('MediaStorageCard', () => {
  it('shows the current/default paths and the manual migration warning', async () => {
    await renderCard();
    const text = host?.textContent ?? '';
    expect(text).toContain('/Volumes/NAS/media');
    expect(text).toContain('/workspace/blobs');
    expect(text).toContain('已有媒体不会自动搬迁');
    expect(
      (host?.querySelector('input[aria-label="媒体存储目录"]') as HTMLInputElement).value
    ).toBe('/Volumes/NAS/media');
  });

  it('saves the path and prompts for a backend restart', async () => {
    const { onSave, onRestart } = await renderCard();

    await act(async () => {
      button('保存目录')?.click();
    });
    expect(onSave).toHaveBeenCalledWith('/Volumes/NAS/media');

    await act(async () => {
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    const restart = button('立即重启');
    expect(restart).toBeTruthy();

    await act(async () => {
      restart?.click();
      await Promise.resolve();
    });
    expect(onRestart).toHaveBeenCalledTimes(1);
  });
});
