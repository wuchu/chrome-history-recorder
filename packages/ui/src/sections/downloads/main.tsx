import { createRoot } from 'react-dom/client';
import { DesktopTheme } from '../../theme';
import { DownloadsPage } from './DownloadsPage';
import '../../styles/pages.css';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <DesktopTheme>
      <DownloadsPage />
    </DesktopTheme>
  );
}
