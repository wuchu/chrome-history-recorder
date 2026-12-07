import type { AgentRunEvent, AgentRunManager } from '../agent/run-manager';
import type { AgentProviderSettings } from '../agent/providers/config';
import type { CopilotManager } from '../copilot/copilot-manager';
import type { ChatStore } from '../copilot/chat-store';
import type { AutomationTaskStore } from './task-store';
import { nt } from '../native-i18n';
import type {
  AutomationRunOutcome,
  AutomationTask,
  AutomationTaskView,
  AutomationTriggerKind,
  CapturedTriggerContext,
} from './types';

interface AutomationServiceOptions {
  store: AutomationTaskStore;
  chat: ChatStore;
  manager: AgentRunManager;
  copilot: CopilotManager;
  getSettings: () => AgentProviderSettings | null;
  checkProvider: (task: AutomationTask) => string | null;
  onChanged?: () => void;
  now?: () => number;
}

function formatAutomationGoal(
  task: AutomationTask,
  trigger: AutomationTriggerKind,
  context?: CapturedTriggerContext | null
): string {
  const lines: string[] = [`[Automation task: ${task.name}]`, `[Trigger: ${trigger}]`];
  if (context) {
    lines.push(`[Event: ${context.event}]`);
    lines.push(`captured: ${context.total}, included: ${context.files.length}`);
    for (const file of context.files) {
      lines.push(
        `- hash=${file.hash} mime=${file.mimeType ?? 'unknown'} size=${file.size ?? 'unknown'} domain=${file.sourceDomain ?? 'unknown'} capturedAt=${file.capturedAt ?? 'unknown'}`
      );
    }
  }
  lines.push('', task.prompt);
  return lines.join('\n');
}

export class AutomationService {
  private readonly store: AutomationTaskStore;
  private readonly chat: ChatStore;
  private readonly manager: AgentRunManager;
  private readonly copilot: CopilotManager;
  private readonly getSettings: () => AgentProviderSettings | null;
  private readonly checkProvider: (task: AutomationTask) => string | null;
  private readonly onChanged?: () => void;
  private readonly now: () => number;

  constructor(options: AutomationServiceOptions) {
    this.store = options.store;
    this.chat = options.chat;
    this.manager = options.manager;
    this.copilot = options.copilot;
    this.getSettings = options.getSettings;
    this.checkProvider = options.checkProvider;
    this.onChanged = options.onChanged;
    this.now = options.now ?? Date.now;
  }

  isAgentBusy(): boolean {
    return this.manager.getBlockingRun() !== null;
  }

  isTaskRunning(threadId: string): boolean {
    const blocking = this.manager.getBlockingRun();
    if (!blocking) return false;
    return this.chat.turnForRun(blocking.id)?.threadId === threadId;
  }

  async run(
    taskId: string,
    trigger: AutomationTriggerKind,
    context?: CapturedTriggerContext | null
  ): Promise<AutomationRunOutcome> {
    const task = this.store.get(taskId);
    if (!task) return { ok: false, reason: 'not-found' };
    if (!task.enabled) return { ok: false, reason: 'disabled' };

    const blocking = this.manager.getBlockingRun();
    if (blocking) {
      const turn = this.chat.turnForRun(blocking.id);
      if (turn?.threadId === task.threadId) return { ok: false, reason: 'already-running' };
      return { ok: false, reason: 'busy' };
    }

    const unavailable = this.checkProvider(task);
    if (unavailable) {
      return { ok: false, reason: 'provider-unavailable', error: unavailable };
    }

    try {
      const turn = await this.copilot.sendMessageToThread(
        task.threadId,
        formatAutomationGoal(task, trigger, context),
        {
          origin: 'automation',
          taskId: task.id,
          taskName: task.name,
          trigger,
          triggerContext: context ?? null,
        }
      );
      this.broadcast();
      return { ok: true, reason: 'ok', threadId: task.threadId, turnId: turn.id };
    } catch (error) {
      this.broadcast();
      return { ok: false, reason: 'busy', error: String(error) };
    }
  }

  recordSkip(task: AutomationTask, reason: string): void {
    this.chat.appendMessage(
      {
        role: 'system',
        content: nt('automation.skipped', { name: task.name, reason }),
      },
      task.threadId
    );
    this.broadcast();
  }

  handleRunEvent(event: AgentRunEvent): void {
    const taskId = event.run.metadata?.taskId;
    if (typeof taskId === 'string') this.broadcast();
  }

  listViews(): AutomationTaskView[] {
    const settings = this.getSettings();
    return this.store.list().map((task) => {
      const provider = settings?.providers.find((entry) => entry.id === task.providerId);
      const model = provider?.models.find((entry) => entry.id === task.modelId);
      const latest = this.chat.listTurns(1, task.threadId)[0] ?? null;
      const latestMessage = this.chat.listMessages(1, null, task.threadId)[0] ?? null;
      const turnAt = latest ? (latest.endedAt ?? latest.createdAt ?? null) : null;
      // A skip is the only system message appended to an automation thread, so
      // the role is a locale-independent marker (the body is localized text).
      const skipped =
        latestMessage?.role === 'system'
          ? { status: 'skipped', at: latestMessage.createdAt }
          : null;
      const lastRun =
        skipped && (turnAt === null || skipped.at > turnAt)
          ? skipped
          : latest
            ? { status: latest.status, at: turnAt }
            : null;
      return {
        ...task,
        providerName: provider?.name ?? task.providerId,
        modelName: model?.name ?? task.modelId,
        lastRun,
      };
    });
  }

  private broadcast(): void {
    this.onChanged?.();
  }

  nowMs(): number {
    return this.now();
  }
}
