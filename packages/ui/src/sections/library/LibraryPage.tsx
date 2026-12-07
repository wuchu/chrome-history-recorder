import { useCallback, useState } from 'react';
import { ConsolePage } from '../../console/ConsolePage';
import { MediaLibrary } from '../../console/media/MediaLibrary';
import type { LibraryView } from '../../console/types';

const LIBRARY_VIEW_STORAGE_KEY = 'desktop-library-view-v1';

function readStoredView(): LibraryView {
  try {
    return sessionStorage.getItem(LIBRARY_VIEW_STORAGE_KEY) === 'trash' ? 'trash' : 'active';
  } catch {
    return 'active';
  }
}

export function LibraryPage() {
  const [view, setView] = useState<LibraryView>(readStoredView);

  const handleViewChange = useCallback((next: LibraryView) => {
    setView(next);
    try {
      sessionStorage.setItem(LIBRARY_VIEW_STORAGE_KEY, next);
    } catch {
      // Session storage is optional; the in-memory view still works.
    }
  }, []);

  return (
    <ConsolePage className="console-pageBleed" titleKey="page.title.library">
      <MediaLibrary view={view} onViewChange={handleViewChange} />
    </ConsolePage>
  );
}
