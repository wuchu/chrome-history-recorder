// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApprovalCard } from '../src/chat/ApprovalCard';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const approval = {
  id: 'approval-1',
  title: '工具调用需要确认',
  source: 'Copilot',
  toolName: 'observe',
  arguments: '{"url":"https://example.com"}',
};

let root: Root | null = null;
let container: HTMLDivElement | null = null;

function render(onResolve: Parameters<typeof ApprovalCard>[0]['onResolve']) {
  if (!container) {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  }
  act(() => {
    root!.render(<ApprovalCard approval={approval} onResolve={onResolve} />);
  });
  return container;
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  container = null;
});

describe('ApprovalCard', () => {
  it('renders the request with closed arguments and both actions', () => {
    const view = render(vi.fn());
    expect(view.querySelector('.chat-approval-title')?.textContent).toBe('工具调用需要确认');
    expect(view.querySelector('.chat-approval-tool')?.textContent).toBe('observe');
    expect(view.querySelector('details.chat-approval-args')?.hasAttribute('open')).toBe(false);
    expect(view.querySelector('[data-testid="chat-approval-allow"]')).not.toBeNull();
    expect(view.querySelector('[data-testid="chat-approval-deny"]')).not.toBeNull();
  });

  it('resolves allow and disables both actions while in flight', async () => {
    let settle: (() => void) | null = null;
    const onResolve = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          settle = resolve;
        })
    );
    const view = render(onResolve);
    const allow = view.querySelector<HTMLButtonElement>('[data-testid="chat-approval-allow"]')!;
    const deny = view.querySelector<HTMLButtonElement>('[data-testid="chat-approval-deny"]')!;

    await act(async () => {
      allow.click();
    });
    expect(onResolve).toHaveBeenCalledWith('approval-1', 'allow');
    expect(allow.disabled).toBe(true);
    expect(deny.disabled).toBe(true);

    await act(async () => {
      settle?.();
    });
    expect(allow.disabled).toBe(false);
    expect(deny.disabled).toBe(false);
  });

  it('resolves deny', async () => {
    const onResolve = vi.fn(async () => undefined);
    const view = render(onResolve);
    const deny = view.querySelector<HTMLButtonElement>('[data-testid="chat-approval-deny"]')!;
    await act(async () => {
      deny.click();
    });
    expect(onResolve).toHaveBeenCalledWith('approval-1', 'deny');
  });

  it('renders nothing when no approval is pending', () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root!.render(<ApprovalCard approval={null} onResolve={vi.fn()} />);
    });
    expect(container.innerHTML).toBe('');
  });
});
