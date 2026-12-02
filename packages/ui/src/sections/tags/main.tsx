import { createRoot } from 'react-dom/client';
import { TagsPage } from './TagsPage';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(<TagsPage />);
}
