import { createRoot } from 'react-dom/client';
import { DesktopThemeProvider } from '../theme';
import { CapturePanel } from './CapturePanel';
import '../styles/shell.css';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <DesktopThemeProvider>
      <CapturePanel />
    </DesktopThemeProvider>
  );
}
