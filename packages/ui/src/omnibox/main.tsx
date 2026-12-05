import { createRoot } from 'react-dom/client';
import { DesktopThemeProvider } from '../theme';
import { OmniboxPanel } from './OmniboxPanel';
import './styles.css';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <DesktopThemeProvider>
      <OmniboxPanel />
    </DesktopThemeProvider>
  );
}
