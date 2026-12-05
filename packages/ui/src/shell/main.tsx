import { createRoot } from 'react-dom/client';
import { DesktopThemeProvider } from '../theme';
import { Shell } from './Shell';
import '../styles/shell.css';
import '../chat/styles.css';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <DesktopThemeProvider>
      <Shell />
    </DesktopThemeProvider>
  );
}
