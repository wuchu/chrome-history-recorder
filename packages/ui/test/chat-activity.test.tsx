// @vitest-environment jsdom
import { act, type ComponentProps, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChatTurnView } from 'desktop/ipc/contract';
import { Composer, type ComposerProps } from '../src/chat/Composer';
import { TurnActivityBubble } from '../src/chat/TurnActivity';
import type { TurnActivity } from '../src/chat/view-model';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function turn(overrides: Partial<ChatTurnView> = {}): ChatTurnView {
  return {
    id: 'turn-1',
    threadId: 'main',
    userMessageId: 'msg-1',
    runId: 'run-1',
    status: 'running',
    createdAt: 1,
    endedAt: null,
    run: null,
    tools: [],
    ...overrides,
  } as ChatTurnView;
}

function run(status: string, counts: Partial<Record<string, number>> = {}) {
  return {
    status,
    savedCount: counts.saved ?? 0,
    skippedCount: counts.skipped ?? 0,
    failedCount: counts.failed ?? 0,
  } as unknown as ChatTurnView['run'];
}

let root: Root | null = null;
let container: HTMLDivElement | null = null;

function render(element: ReactNode) {
  if (!container) {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  }
  act(() => {
    root!.render(element);
  });
  return container;
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  container = null;
});

function bubble(
  activity: TurnActivity | null,
  overrides: Partial<ComponentProps<typeof TurnActivityBubble>> = {}
) {
  return (
    <TurnActivityBubble
      activity={activity}
      sending={false}
      text=""
      reasoning=""
      queuedCount={0}
      {...overrides}
    />
  );
}

describe('TurnActivityBubble', () => {
  it('shows thinking while a running turn is live after send resolves', () => {
    const view = render(bubble({ kind: 'live', turn: turn() }));
    expect(
      view.querySelector('[data-testid="chat-streaming"]')?.getAttribute('data-activity')
    ).toBe('running');
    expect(view.querySelector('.chat-thinking')?.textContent).toBe('正在思考…');
  });

  it('keeps streaming text visible without the sending flag', () => {
    const view = render(bubble({ kind: 'live', turn: turn() }, { text: '部分回复' }));
    expect(view.querySelector('.chat-assistant-text')?.textContent).toBe('部分回复');
    expect(view.querySelector('.chat-thinking')).toBeNull();
  });

  it('renders reasoning while streaming', () => {
    const view = render(bubble({ kind: 'live', turn: turn() }, { reasoning: '先观察页面' }));
    expect(view.querySelector('details.chat-reasoning')?.textContent).toContain('先观察页面');
  });

  it('shows the queued state with the queued count', () => {
    const queuedTurn = turn({ status: 'queued', runId: null, run: null });
    const view = render(
      bubble({ kind: 'queued', turn: queuedTurn, count: 3 }, { text: '上一轮文本' })
    );
    expect(
      view.querySelector('[data-testid="chat-streaming"]')?.getAttribute('data-activity')
    ).toBe('queued');
    expect(view.querySelector('.chat-thinking')?.textContent).toContain('排队 3');
    expect(view.querySelector('.chat-assistant-text')).toBeNull();
    expect(view.querySelector('[data-testid="chat-timeline"]')).toBeNull();
  });

  it('labels paused and waiting-for-takeover turns', () => {
    const view = render(bubble({ kind: 'live', turn: turn({ status: 'paused' }) }));
    expect(view.querySelector('.chat-thinking')?.textContent).toBe('已暂停');
    render(bubble({ kind: 'live', turn: turn({ status: 'waiting_for_user' }) }));
    expect(view.querySelector('.chat-thinking')?.textContent).toBe('等待你接管页面…');
  });

  it('shows the run status line with saved and queued counts', () => {
    const view = render(
      bubble(
        { kind: 'live', turn: turn({ run: run('running', { saved: 2, skipped: 1 }) }) },
        { queuedCount: 1 }
      )
    );
    const status = view.querySelector('.chat-status-line')?.textContent ?? '';
    expect(status).toContain('运行中');
    expect(status).toContain('保存 2');
    expect(status).toContain('排队 1');
  });

  it('falls back to a sending state before the first snapshot', () => {
    const view = render(bubble(null, { sending: true }));
    expect(
      view.querySelector('[data-testid="chat-streaming"]')?.getAttribute('data-activity')
    ).toBe('sending');
    expect(view.querySelector('.chat-thinking')?.textContent).toBe('正在发送…');
  });

  it('renders nothing without activity or an in-flight send', () => {
    const view = render(bubble(null));
    expect(view.innerHTML).toBe('');
  });
});

describe('Composer busy state', () => {
  const onSend = vi.fn();

  function composer(overrides: Partial<ComposerProps> = {}) {
    return (
      <Composer
        draft="hello"
        onDraft={() => undefined}
        onSend={onSend}
        onStop={() => undefined}
        busy={false}
        available
        permissionMode="auto"
        onPermissionMode={() => undefined}
        providerId={null}
        modelId={null}
        models={[]}
        modelsLoading={false}
        onModel={() => undefined}
        {...overrides}
      />
    );
  }

  it('shows stop while a turn is live and send otherwise', () => {
    const busy = render(composer({ busy: true }));
    expect(busy.querySelector('[data-testid="chat-stop"]')).not.toBeNull();
    expect(busy.querySelector('[data-testid="chat-send"]')).toBeNull();

    act(() => root?.unmount());
    container?.remove();
    root = null;
    container = null;

    const idle = render(composer({ busy: false }));
    expect(idle.querySelector('[data-testid="chat-send"]')).not.toBeNull();
    expect(idle.querySelector('[data-testid="chat-stop"]')).toBeNull();
  });

  it('keeps submitting while busy so messages queue', async () => {
    onSend.mockClear();
    const view = render(composer({ busy: true }));
    const textarea = view.querySelector<HTMLTextAreaElement>('[data-testid="chat-input"]')!;
    expect(textarea.disabled).toBe(false);
    await act(async () => {
      textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(onSend).toHaveBeenCalledTimes(1);
  });
});
