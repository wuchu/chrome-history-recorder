import { createRoot } from 'react-dom/client';
import { AppProviders, DocumentTitle } from '../i18n';
import { OmniboxPanel } from './OmniboxPanel';
import './styles.css';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <AppProviders>
      <DocumentTitle titleKey="page.title.omnibox" />
      <OmniboxPanel />
    </AppProviders>
  );
}
