import { createRoot } from 'react-dom/client';
import { SettingsPage } from './SettingsPage';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(<SettingsPage />);
}
