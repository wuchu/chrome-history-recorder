import React from 'react';
import { createRoot } from 'react-dom/client';
import CopilotApp from './CopilotApp';
import './styles.css';

class ChatErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { message: string | null }
> {
  state = { message: null as string | null };

  static getDerivedStateFromError(error: unknown): { message: string } {
    return { message: String(error) };
  }

  componentDidCatch(error: unknown): void {
    console.error('[copilot-ui]', error);
  }

  render(): React.ReactNode {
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

const rootElement = document.getElementById('copilot-root');
if (rootElement) {
  createRoot(rootElement).render(
    <ChatErrorBoundary>
      <CopilotApp />
    </ChatErrorBoundary>
  );
}
