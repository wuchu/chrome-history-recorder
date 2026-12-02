import { createRoot } from 'react-dom/client';
import { TasksPage } from './TasksPage';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(<TasksPage />);
}
