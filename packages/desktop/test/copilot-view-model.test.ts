import { describe, expect, it } from 'vitest';
import {
  activeTurnOf,
  contextText,
  toolDescription,
  toolStatus,
  turnStatusLine,
} from '../renderer/chat/view-model';
import type { ChatToolCard, ChatTurnView, CopilotState } from '../src/ipc/contract';

function tool(status: string): ChatToolCard {
  return {
    id: 'tool-1',
    stepId: 'step-1',
    kind: 'capture',
    title: 'Saved cat',
    status,
    decision: 'save',
    reason: 'matches goal',
    confidence: 0.9,
    url: 'https://example.com/cat.jpg',
    message: null,
    createdAt: 1,
    data: null,
  };
}

function state(overrides: Partial<CopilotState> = {}): CopilotState {
  return {
    available: true,
    thread: { id: 'main', title: 'Copilot', createdAt: 1, updatedAt: 1 },
    messages: [],
    turns: [],
    activeTurnId: null,
    provider: {
      activeProvider: 'ollama',
      modelId: 'mock',
      baseUrl: 'http://localhost:11434/v1',
      ollamaAvailable: true,
      degraded: false,
      reason: null,
      checkedAt: 1,
    },
    activeTab: {
      id: 'tab-1',
      title: 'Example',
      url: 'https://example.com/',
      loading: false,
      canGoBack: false,
      canGoForward: false,
      error: null,
      active: true,
      closable: false,
      owner: 'user',
    },
    agentTargetTab: null,
    tabs: [],
    queuedCount: 0,
    ...overrides,
  };
}

describe('copilot view model', () => {
  it('maps tool status/description safely', () => {
    expect(toolStatus(tool('failed'))).toBe('error');
    expect(toolStatus(tool('started'))).toBe('loading');
    expect(toolStatus(tool('completed'))).toBe('success');
    expect(toolStatus(tool('skipped'))).toBe('abort');
    expect(toolDescription(tool('completed'))).toContain('matches goal');
    expect(toolDescription(tool('completed'))).toContain('0.9');
  });

  it('selects the active turn or the latest non-terminal run', () => {
    const running = {
      id: 'turn-1',
      threadId: 'main',
      userMessageId: 'm1',
      runId: 'run-1',
      status: 'running',
      createdAt: 1,
      endedAt: null,
      run: { status: 'running', savedCount: 1, skippedCount: 0, failedCount: 0 },
      tools: [],
    } as unknown as ChatTurnView;
    const completed = {
      ...running,
      id: 'turn-2',
      run: { status: 'completed', savedCount: 2, skippedCount: 0, failedCount: 0 },
    } as ChatTurnView;
    expect(activeTurnOf(state({ turns: [completed, running] }))?.id).toBe('turn-1');
    expect(activeTurnOf(state({ turns: [completed], activeTurnId: 'turn-2' }))?.id).toBe('turn-2');
  });

  it('builds context and status text', () => {
    const base = state();
    expect(contextText(base)).toContain('Example');
    expect(contextText(base)).toContain('Ollama');
    const backgroundState = state({
      activeTab: { ...base.activeTab!, id: 'tab-2', title: '媒体库' },
      agentTargetTab: { ...base.activeTab!, title: 'Example' },
    });
    expect(contextText(backgroundState)).toContain('AI 目标：Example');

    const turn = {
      id: 'turn-1',
      threadId: 'main',
      userMessageId: 'm1',
      runId: 'run-1',
      status: 'running',
      createdAt: 1,
      endedAt: null,
      run: {
        status: 'running',
        savedCount: 3,
        skippedCount: 1,
        failedCount: 0,
      },
      tools: [],
    } as unknown as ChatTurnView;
    expect(turnStatusLine(turn, 2)).toContain('运行中');
    expect(turnStatusLine(turn, 2)).toContain('保存 3');
    expect(turnStatusLine(turn, 2)).toContain('排队 2');
  });
});
