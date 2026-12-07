/**
 * MediaDetail Component
 *
 * Image viewer for captured media items.
 */

import { memo, useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  CloseOutlined,
  DeleteOutlined,
  DownloadOutlined,
  LeftOutlined,
  MoreOutlined,
  RightOutlined,
  StarFilled,
  StarOutlined,
} from '@ant-design/icons';
import { Dropdown } from 'antd';
import { useI18n } from '../../../i18n';
import { downloadMedia } from '../../runtime';
import { buildVfsDownloadUrl, buildVfsFileUrl, buildVfsThumbnailUrl } from '../utils/media';
import styles from './MediaDetail.module.css';

interface MediaDetailData {
  hash: string;
  filename?: string;
  mimeType: string;
  size: number;
  url?: string;
  sourceUrl?: string;
  thumbnailUrl?: string;
  capturedAt?: string;
  date?: string;
  timestamp?: string;
  category?: string;
  ai_filename?: string;
  confidence?: number;
  tags?: string | string[];
  classified_at?: string;
  model_used?: string;
  outputPath?: string;
  deletedAt?: string;
  isStarred?: boolean;
}

interface MediaDetailProps {
  item: MediaDetailData | null;
  onClose: () => void;
  onDelete?: (hash: string) => void;
  onDeleteRequest?: (hash: string) => void;
  /** `trash` swaps management actions for restore / permanent delete. */
  mode?: 'library' | 'trash';
  onRestore?: (hash: string) => void;
  onPurgeRequest?: (hash: string) => void;
  onToggleStar?: (hash: string, starred: boolean) => void;
  onDownload?: (item: MediaDetailData) => void;
  onNavigate?: (direction: 'prev' | 'next') => void;
  hasPrev?: boolean;
  hasNext?: boolean;
}

function normalizeTagList(tags: string | string[] | undefined): string[] {
  if (!tags) return [];
  if (Array.isArray(tags)) return tags;
  try {
    const parsed = JSON.parse(tags);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * MediaDetail modal component
 */
const MediaDetail = memo(function MediaDetail({
  item,
  onClose,
  onDelete,
  onDeleteRequest,
  mode = 'library',
  onRestore,
  onPurgeRequest,
  onToggleStar,
  onDownload,
  onNavigate,
  hasPrev = false,
  hasNext = false,
}: MediaDetailProps) {
  const { t, format } = useI18n();
  const modalRef = useRef<HTMLDivElement>(null);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [videoAspect, setVideoAspect] = useState<string | null>(null);

  const handleBackdropClick = useCallback(
    (e: React.MouseEvent) => {
      if (e.target === modalRef.current) {
        onClose();
      }
    },
    [onClose]
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowLeft' && hasPrev) {
        onNavigate?.('prev');
      } else if (e.key === 'ArrowRight' && hasNext) {
        onNavigate?.('next');
      }
    };

    if (item) {
      document.addEventListener('keydown', handleKeyDown);
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [item, onClose, onNavigate, hasPrev, hasNext]);

  useEffect(() => {
    setImageLoaded(false);
    setImageError(false);
    setVideoError(false);
    setDetailsOpen(false);
    setVideoAspect(null);
  }, [item?.hash]);

  /**
   * Drive the player box from intrinsic video dimensions. Chromium keeps the
   * `<video>` layout box at the poster's intrinsic size until playback paints
   * a frame, so without this the first open shows a tiny player.
   */
  const handleLoadedMetadata = useCallback((e: React.SyntheticEvent<HTMLVideoElement>) => {
    const { videoWidth, videoHeight } = e.currentTarget;
    setVideoAspect(videoWidth > 0 && videoHeight > 0 ? `${videoWidth} / ${videoHeight}` : null);
  }, []);

  if (!item) return null;

  const handleDelete = () => {
    if (mode === 'trash' && onPurgeRequest) {
      onPurgeRequest(item.hash);
      return;
    }
    if (onDeleteRequest) {
      onDeleteRequest(item.hash);
      return;
    }
    if (window.confirm(t('common.confirmDelete'))) {
      onDelete?.(item.hash);
      onClose();
    }
  };

  const imageUrl = buildVfsFileUrl(item.hash);
  const filename = item.ai_filename || item.hash;
  const isImage = item.mimeType.startsWith('image/');
  const tags = normalizeTagList(item.tags);

  const handleDownload = () => {
    if (onDownload) {
      onDownload(item);
      return;
    }
    void downloadMedia(buildVfsDownloadUrl(item.hash), item.ai_filename || undefined);
  };

  const secondaryActions: Array<{ key: string; label: string }> = [];
  if (mode === 'trash' && onRestore) {
    secondaryActions.push({ key: 'restore', label: t('trash.restore') });
  }

  const handleSecondaryAction = (key: string) => {
    if (key === 'restore') {
      onRestore?.(item.hash);
    }
  };

  return (
    <div ref={modalRef} className={styles.modal} onClick={handleBackdropClick}>
      <div className={styles.content}>
        <div className={styles.titleBar} title={filename}>
          {filename}
        </div>

        <div className={styles.viewerStage}>
          {isImage ? (
            <>
              {!imageLoaded && !imageError && (
                <div className={styles.loading}>{t('common.loading')}</div>
              )}
              {imageError && <div className={styles.loading}>{t('common.loadFailed')}</div>}
              <img
                src={imageUrl}
                alt={filename}
                className={`${styles.image} ${imageLoaded ? styles.loaded : ''}`}
                onLoad={() => setImageLoaded(true)}
                onError={() => setImageError(true)}
              />
            </>
          ) : (
            <>
              {videoError ? (
                <div className={styles.videoPlaceholder}>
                  <p>{t('mediaDetail.videoUnsupported')}</p>
                </div>
              ) : (
                <video
                  key={item.hash}
                  src={imageUrl}
                  poster={item.hash ? buildVfsThumbnailUrl(item.hash, 'large') : item.thumbnailUrl}
                  className={`${styles.video} ${videoAspect ? styles.videoSized : ''} ${
                    imageLoaded ? styles.loaded : ''
                  }`}
                  style={videoAspect ? ({ '--video-ar': videoAspect } as CSSProperties) : undefined}
                  controls
                  preload="metadata"
                  playsInline
                  onLoadedMetadata={handleLoadedMetadata}
                  onLoadedData={() => setImageLoaded(true)}
                  onError={() => setVideoError(true)}
                />
              )}
            </>
          )}
        </div>

        <div className={styles.metadata}>
          <div className={styles.metadataHeader}>
            <div className={styles.metadataTitle}>{t('mediaDetail.fileInfo')}</div>
            <button
              type="button"
              className={styles.detailsToggle}
              aria-expanded={detailsOpen}
              onClick={() => setDetailsOpen((open) => !open)}
            >
              {detailsOpen ? t('mediaDetail.detailsHide') : t('mediaDetail.detailsShow')}
            </button>
          </div>
          <div className={styles.metadataRow}>
            <span>{t('mediaDetail.type')}</span>
            <span>{item.mimeType}</span>
          </div>
          <div className={styles.metadataRow}>
            <span>{t('mediaDetail.size')}</span>
            <span>{item.size ? format.bytes(item.size) : '-'}</span>
          </div>
          <div className={styles.metadataRow}>
            <span>{t('mediaDetail.capturedAt')}</span>
            <span>{item.capturedAt ? format.dateTime(item.capturedAt) : '-'}</span>
          </div>
          {tags.length > 0 && (
            <div className={styles.metadataRow}>
              <span>{t('mediaDetail.tags')}</span>
              <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {tags.map((tag) => (
                  <span key={tag}>#{tag.replace(/^system:/, '')}</span>
                ))}
              </span>
            </div>
          )}

          {detailsOpen && (
            <>
              <div className={styles.metadataRow}>
                <span>{t('mediaDetail.hash')}</span>
                <span className={styles.metadataMono}>{item.hash}</span>
              </div>
              {item.deletedAt && (
                <div className={styles.metadataRow}>
                  <span>{t('mediaDetail.deletedAt')}</span>
                  <span>{format.dateTime(item.deletedAt)}</span>
                </div>
              )}
              {item.sourceUrl && (
                <div className={styles.metadataRow}>
                  <span>{t('mediaDetail.source')}</span>
                  <a
                    className={styles.metadataLink}
                    href={item.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    title={item.sourceUrl}
                  >
                    {item.sourceUrl}
                  </a>
                </div>
              )}
              {item.model_used && (
                <div className={styles.metadataRow}>
                  <span>{t('mediaDetail.model')}</span>
                  <span>{item.model_used}</span>
                </div>
              )}
              {typeof item.confidence === 'number' && item.confidence > 0 && (
                <div className={styles.metadataRow}>
                  <span>{t('mediaDetail.confidence')}</span>
                  <span>{Math.round(item.confidence * 100)}%</span>
                </div>
              )}
            </>
          )}
        </div>

        <div className={styles.toolbar}>
          {onNavigate && (
            <>
              <button
                type="button"
                className={styles.refreshButton}
                title={t('mediaDetail.previous')}
                aria-label={t('mediaDetail.previous')}
                disabled={!hasPrev}
                onClick={() => onNavigate('prev')}
              >
                <LeftOutlined aria-hidden="true" />
              </button>
              <button
                type="button"
                className={styles.refreshButton}
                title={t('mediaDetail.next')}
                aria-label={t('mediaDetail.next')}
                disabled={!hasNext}
                onClick={() => onNavigate('next')}
              >
                <RightOutlined aria-hidden="true" />
              </button>
            </>
          )}
          {onToggleStar && (
            <button
              type="button"
              className={styles.refreshButton}
              title={item.isStarred ? t('mediaDetail.unstar') : t('mediaDetail.star')}
              aria-label={item.isStarred ? t('mediaDetail.unstar') : t('mediaDetail.star')}
              onClick={() => onToggleStar(item.hash, !item.isStarred)}
            >
              {item.isStarred ? (
                <StarFilled aria-hidden="true" />
              ) : (
                <StarOutlined aria-hidden="true" />
              )}
            </button>
          )}
          {onDownload && (
            <button
              type="button"
              className={styles.refreshButton}
              title={t('mediaDetail.download')}
              aria-label={t('mediaDetail.download')}
              onClick={handleDownload}
            >
              <DownloadOutlined aria-hidden="true" />
            </button>
          )}
          {secondaryActions.length > 0 && (
            <Dropdown
              trigger={['click']}
              menu={{
                items: secondaryActions,
                onClick: ({ key }) => handleSecondaryAction(key),
              }}
            >
              <button
                type="button"
                className={styles.refreshButton}
                title={t('mediaDetail.more')}
                aria-label={t('mediaDetail.more')}
              >
                <MoreOutlined aria-hidden="true" />
              </button>
            </Dropdown>
          )}
          {(onDelete || onDeleteRequest || (mode === 'trash' && onPurgeRequest)) && (
            <button
              type="button"
              className={styles.deleteButton}
              title={mode === 'trash' ? t('trash.purge') : t('common.delete')}
              aria-label={mode === 'trash' ? t('trash.purge') : t('common.delete')}
              onClick={handleDelete}
            >
              <DeleteOutlined aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className={styles.closeButton}
            title={t('common.close')}
            aria-label={t('common.close')}
            onClick={onClose}
          >
            <CloseOutlined aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
});

export default MediaDetail;
