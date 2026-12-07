import { createRoot } from 'react-dom/client';
import { AppProviders, DocumentTitle } from '../i18n';
import { CapturePanel } from './CapturePanel';
import '../styles/shell.css';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <AppProviders>
      <DocumentTitle titleKey="page.title.capture" />
      <CapturePanel />
    </AppProviders>
  );
}
