import { Component, type ReactNode } from 'react';
import { useI18n } from '../i18n';
import CopilotApp from './CopilotApp';

function ChatFallback({ message }: { message: string }) {
  const { t } = useI18n();
  return (
    <div className="copilot-fallback" data-testid="copilot-error">
      {t('chat.loadFailed', { message })}
    </div>
  );
}

class ChatErrorBoundary extends Component<{ children: ReactNode }, { message: string | null }> {
  state = { message: null as string | null };

  static getDerivedStateFromError(error: unknown): { message: string } {
    return { message: String(error) };
  }

  componentDidCatch(error: unknown): void {
    console.error('[copilot-ui]', error);
  }

  render(): ReactNode {
    if (this.state.message) {
      return <ChatFallback message={this.state.message} />;
    }
    return this.props.children;
  }
}

export function ChatPanel() {
  return (
    <ChatErrorBoundary>
      <CopilotApp />
    </ChatErrorBoundary>
  );
}
