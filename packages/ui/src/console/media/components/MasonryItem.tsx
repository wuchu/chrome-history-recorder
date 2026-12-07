/**
 * MasonryItem Component
 *
 * Renders a single media item in the Masonry grid.
 */

import { memo, useEffect, useRef, useState } from 'react';
import { CheckOutlined, DeleteOutlined, StarFilled, VideoCameraOutlined } from '@ant-design/icons';
import { useI18n } from '../../../i18n';
import type { CombinedMediaItem } from '../hooks/useCombinedMedia';
import { getPrimaryTag } from '../tag-utils';
import { buildVfsThumbnailUrl } from '../utils/media';
import styles from './MasonryItem.module.css';

const GRID_THUMBNAIL_SIZE = 'large';

interface MasonryItemProps {
  item?: CombinedMediaItem;
  onClick?: () => void;
  onDelete?: (hash: string) => void;
  onDeleteRequest?: (hash: string) => void;
  selectionMode?: boolean;
  selected?: boolean;
  onToggleSelect?: (hash: string) => void;
}

/**
 * MasonryItem main component
 */
const MasonryItem = memo(function MasonryItem({
  item,
  onClick,
  onDelete,
  onDeleteRequest,
  selectionMode = false,
  selected = false,
  onToggleSelect,
}: MasonryItemProps) {
  const { t } = useI18n();
  const imageRef = useRef<HTMLImageElement>(null);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageError, setImageError] = useState(false);
  const itemHash = item?.hash;

  useEffect(() => {
    setImageLoaded(false);
    setImageError(false);
  }, [itemHash]);

  // Cached thumbnails can finish loading before React attaches `onLoad`
  // (especially after a remount). Pick that state up directly from the element
  // so cached images never get stranded on the "loading" placeholder.
  useEffect(() => {
    const img = imageRef.current;
    if (!img?.complete) return;
    if (img.naturalWidth > 0) {
      setImageLoaded(true);
    } else {
      setImageError(true);
    }
  }, [itemHash]);

  if (!item?.hash || !item.mimeType) {
    console.warn('[MasonryItem] Invalid media item:', item);
    return null;
  }

  const thumbnailSrc = buildVfsThumbnailUrl(item.hash, GRID_THUMBNAIL_SIZE);
  const isVideo = item.mimeType.startsWith('video/');
  const primaryTag = getPrimaryTag(item.tags);

  const handleImageLoad = () => {
    setImageLoaded(true);
  };

  const handleImageError = () => {
    setImageError(true);
  };

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onDeleteRequest) {
      onDeleteRequest(item.hash);
      return;
    }
    if (onDelete && window.confirm(t('common.confirmDelete'))) {
      onDelete(item.hash);
    }
  };

  const handleActivate = () => {
    if (selectionMode) {
      onToggleSelect?.(item.hash);
      return;
    }
    onClick?.();
  };

  return (
    <div
      className={styles.item}
      role="button"
      tabIndex={0}
      aria-label={selectionMode ? t('mediaItem.select') : t('mediaItem.open')}
      aria-pressed={selectionMode ? selected : undefined}
      style={selected ? { outline: '3px solid #1677ff', outlineOffset: -3 } : undefined}
      onClick={handleActivate}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          handleActivate();
        }
      }}
    >
      <div className={styles.thumbnailWrapper}>
        {!imageLoaded && !imageError && (
          <div className={styles.placeholder}>{t('common.loading')}</div>
        )}
        {imageError && (
          <div className={styles.placeholder}>
            {isVideo ? (
              <span className={styles.videoIcon}>
                <VideoCameraOutlined aria-hidden="true" />
              </span>
            ) : (
              t('common.loadFailed')
            )}
          </div>
        )}
        {/* The grid is virtualized, so only visible items are mounted — lazy
            loading just strands thumbnails that mount in a zero-width pane. */}
        {!imageError && (
          <img
            ref={imageRef}
            src={thumbnailSrc}
            alt=""
            className={`${styles.thumbnail} ${imageLoaded ? styles.loaded : ''}`}
            decoding="async"
            onLoad={handleImageLoad}
            onError={handleImageError}
          />
        )}
        {selectionMode && (
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 6,
              left: 6,
              width: 22,
              height: 22,
              borderRadius: 11,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: selected ? 'var(--link)' : 'rgba(255, 255, 255, 0.9)',
              color: selected ? 'var(--text-on-primary)' : '#555',
              border: '1px solid var(--link)',
              fontSize: 14,
            }}
          >
            {selected ? <CheckOutlined aria-hidden="true" /> : ''}
          </span>
        )}
        {item.isStarred && (
          <span
            title={t('mediaItem.starred')}
            style={{ position: 'absolute', top: 6, right: 32, fontSize: 14 }}
          >
            <StarFilled aria-hidden="true" />
          </span>
        )}
        {primaryTag && <span className={styles.tagBadge}>#{primaryTag}</span>}
        {!selectionMode && (onDelete || onDeleteRequest) && (
          <button
            type="button"
            className={styles.deleteButton}
            onClick={handleDelete}
            aria-label={t('common.delete')}
            title={t('common.delete')}
          >
            <DeleteOutlined aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
});

export default MasonryItem;
