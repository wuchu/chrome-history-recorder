import { createRoot } from 'react-dom/client';
import { DesktopThemeProvider } from '../theme';
import { ChatPanel } from './ChatPanel';
import '../chat/styles.css';
import './page.css';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <DesktopThemeProvider>
      <ChatPanel />
    </DesktopThemeProvider>
  );
}
