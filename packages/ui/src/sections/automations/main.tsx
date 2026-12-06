import { createRoot } from 'react-dom/client';
import { AutomationsPage } from './AutomationsPage';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(<AutomationsPage />);
}
