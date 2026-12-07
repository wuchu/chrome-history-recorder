import { createRoot } from 'react-dom/client';
import { AppProviders, DocumentTitle } from '../i18n';
import { ChatPanel } from './ChatPanel';
import '../chat/styles.css';
import './page.css';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <AppProviders>
      <DocumentTitle titleKey="page.title.chat" />
      <ChatPanel />
    </AppProviders>
  );
}
