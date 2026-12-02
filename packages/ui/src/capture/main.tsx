import { createRoot } from 'react-dom/client';
import { DesktopTheme } from '../theme';
import { CapturePanel } from './CapturePanel';
import '../styles/shell.css';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <DesktopTheme>
      <CapturePanel />
    </DesktopTheme>
  );
}
