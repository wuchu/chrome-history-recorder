import { Component, type ReactNode } from 'react';
import CopilotApp from './CopilotApp';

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
      return (
        <div className="copilot-fallback" data-testid="copilot-error">
          Copilot 界面加载失败：{this.state.message}
        </div>
      );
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
