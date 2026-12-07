import { createRoot } from 'react-dom/client';
import { AppProviders, DocumentTitle } from '../i18n';
import { Shell } from './Shell';
import '../styles/shell.css';
import '../chat/styles.css';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <AppProviders>
      <DocumentTitle titleKey="page.title.shell" />
      <Shell />
    </AppProviders>
  );
}
