import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type SyntheticEvent,
} from 'react';
import {
  Alert,
  Button,
  Input,
  Modal,
  Select,
  Space,
  Spin,
  Typography,
  message,
  type InputRef,
} from 'antd';
import { CloseOutlined } from '@ant-design/icons';
import {
  downloadMedia,
  getSourceDomains,
  listTags,
  onLibraryToolbarCommand,
  publishLibraryToolbar,
  reconnectVFS,
  setFileStarred,
} from '../runtime';
import type { LibraryView, SourceDomainCount, VFSTagRecord } from '../types';
import MediaDetail from './components/MediaDetail';
import VirtualMasonryGrid from './components/VirtualMasonryGrid';
import {
  useCombinedMedia,
  useHistoricalImages,
  useMediaEvents,
  type BackgroundEvent,
  type CombinedMediaItem,
} from './hooks';

import { appStyles } from './styles';
import { buildVfsDownloadUrl } from './utils/media';
import {
  ExportCancelledError,
  ExportLimitError,
  exportMedia,
  type ExportProgress,
} from '../media-export';
import {
  applyMediaSearchSuggestion,
  clearRecentSearches,
  findActiveMediaQueryToken,
  loadRecentSearches,
  parseMediaQuery,
  removeMediaSearchChip,
  saveRecentSearch,
  type MediaSearchChip,
} from '../media-search-query';
import {
  getMediaSearchSuggestions,
  getNoResultActions,
  type MediaSearchSuggestion,
  type MediaSearchSuggestionKind,
} from '../media-search-suggestions';
import styles from './MediaLibrary.module.css';
import { useI18n } from '../../i18n';
import type { MessageKey } from 'i18n';

const { Text } = Typography;

type SortValue =
  | 'captured_at:desc'
  | 'captured_at:asc'
  | 'size:desc'
  | 'size:asc'
  | 'confidence:desc'
  | 'ai_filename:asc';

const SORT_OPTIONS: { value: SortValue; labelKey: MessageKey }[] = [
  { value: 'captured_at:desc', labelKey: 'library.sort.newest' },
  { value: 'captured_at:asc', labelKey: 'library.sort.oldest' },
  { value: 'size:desc', labelKey: 'library.sort.largest' },
  { value: 'size:asc', labelKey: 'library.sort.smallest' },
  { value: 'confidence:desc', labelKey: 'library.sort.confidence' },
  { value: 'ai_filename:asc', labelKey: 'library.sort.filename' },
];

const VIEW_STORAGE_KEY = 'media-library-query-v1';
const LEGACY_STORAGE_KEY = 'media-library-filters-v1';

const SUGGESTION_GROUP_LABELS: Record<MediaSearchSuggestionKind, MessageKey> = {
  tag: 'library.group.tag',
  site: 'library.group.site',
  type: 'library.group.type',
  status: 'library.group.status',
  date: 'library.group.date',
  starred: 'library.group.starred',
  recent: 'library.group.recent',
  quick: 'library.group.quick',
};

interface StoredView {
  rawQuery: string;
  sort: SortValue;
}

function isSortValue(value: unknown): value is SortValue {
  return SORT_OPTIONS.some((option) => option.value === value);
}

function tagToken(name: string): string {
  return /\s/.test(name) ? `tag:"${name.replace(/"/g, '')}"` : `tag:${name}`;
}

function migrateLegacyFilters(raw: string): StoredView | null {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;
    const tokens: string[] = [];

    if (typeof parsed.q === 'string' && parsed.q.trim()) {
      tokens.push(parsed.q.trim());
    }

    const tags = Array.isArray(parsed.tags)
      ? parsed.tags.filter((tag): tag is string => typeof tag === 'string')
      : [];
    if (tags.length > 1 && parsed.tagMode === 'or') {
      tokens.push(`tag:${tags.join('|')}`);
    } else {
      for (const tag of tags) tokens.push(tagToken(tag));
    }

    if (tags.length === 0 && typeof parsed.activeTag === 'string' && parsed.activeTag !== 'all') {
      const name = parsed.activeTag.startsWith('system:')
        ? parsed.activeTag.slice('system:'.length)
        : parsed.activeTag;
      tokens.push(tagToken(name));
    }

    if (parsed.mimeType === 'image' || parsed.mimeType === 'video') {
      tokens.push(`type:${parsed.mimeType}`);
    }
    if (typeof parsed.sourceDomain === 'string' && parsed.sourceDomain) {
      tokens.push(`site:${parsed.sourceDomain}`);
    }
    if (
      parsed.datePreset === 'today' ||
      parsed.datePreset === '7d' ||
      parsed.datePreset === '30d' ||
      parsed.datePreset === '90d'
    ) {
      tokens.push(`date:${parsed.datePreset}`);
    }
    if (parsed.starred === true) {
      tokens.push('starred');
    }
    if (typeof parsed.classifyStatus === 'string' && parsed.classifyStatus) {
      tokens.push(`status:${parsed.classifyStatus}`);
    }

    return {
      rawQuery: tokens.join(' ').trim(),
      sort: isSortValue(parsed.sort) ? parsed.sort : 'captured_at:desc',
    };
  } catch {
    return null;
  }
}

function loadInitialView(): StoredView {
  try {
    const stored = sessionStorage.getItem(VIEW_STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as Partial<StoredView>;
      return {
        rawQuery: typeof parsed.rawQuery === 'string' ? parsed.rawQuery : '',
        sort: isSortValue(parsed.sort) ? parsed.sort : 'captured_at:desc',
      };
    }
  } catch {
    // Fall through to the legacy view or defaults.
  }

  try {
    const legacy = sessionStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacy) {
      const migrated = migrateLegacyFilters(legacy);
      if (migrated) {
        sessionStorage.setItem(VIEW_STORAGE_KEY, JSON.stringify(migrated));
        sessionStorage.removeItem(LEGACY_STORAGE_KEY);
        return migrated;
      }
    }
  } catch {
    // Ignore malformed legacy state.
  }

  return { rawQuery: '', sort: 'captured_at:desc' };
}

function splitSort(sort: SortValue): {
  orderBy: 'captured_at' | 'size' | 'confidence' | 'ai_filename';
  order: 'asc' | 'desc';
} {
  const [orderBy, order] = sort.split(':') as [
    'captured_at' | 'size' | 'confidence' | 'ai_filename',
    'asc' | 'desc',
  ];
  return { orderBy, order };
}

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  let index = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const current = items[index];
      index += 1;
      results.push(await worker(current));
    }
  });
  await Promise.all(runners);
  return results;
}

function suggestionLabel(suggestion: MediaSearchSuggestion): string {
  switch (suggestion.kind) {
    case 'tag':
      return `# ${suggestion.label}`;
    case 'site':
      return `🌐 ${suggestion.label}`;
    case 'recent':
      return `🕘 ${suggestion.label}`;
    case 'type':
      return `🖼 ${suggestion.label}`;
    case 'status':
      return `⚙ ${suggestion.label}`;
    case 'date':
      return `🕒 ${suggestion.label}`;
    case 'starred':
      return `⭐ ${suggestion.label}`;
    case 'quick':
      return `⚡ ${suggestion.label}`;
  }
}

const TRASH_REFRESH_EVENTS = new Set([
  'file:trashed',
  'file:restored',
  'file:purged',
  'trash:emptied',
  'trash:restored-all',
]);

interface MediaLibraryProps {
  view?: LibraryView;
  onViewChange?: (view: LibraryView) => void;
}

interface TrashStats {
  files: number;
  size: number;
}

/**
 * Global media library for the Options console.
 *
 * Owns browse, search, curation, export, and the trash view. Capture control
 * and the live session cockpit stay in the Side Panel.
 */
export function MediaLibrary({ view = 'active', onViewChange }: MediaLibraryProps) {
  const { t } = useI18n();
  const isTrash = view === 'trash';
  const [initialView] = useState(loadInitialView);
  const [queryDraft, setQueryDraft] = useState(initialView.rawQuery);
  const [rawQuery, setRawQuery] = useState(initialView.rawQuery);
  const [sort, setSort] = useState<SortValue>(initialView.sort);
  const [cursor, setCursor] = useState<number | null>(null);
  const [composing, setComposing] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const inputRef = useRef<InputRef>(null);

  const sortOptions = useMemo(
    () => SORT_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) })),
    [t]
  );

  const [selectedItem, setSelectedItem] = useState<CombinedMediaItem | null>(null);
  const [loadedView, setLoadedView] = useState<LibraryView>(view);
  const [tagVocabulary, setTagVocabulary] = useState<VFSTagRecord[]>([]);
  const [sourceDomains, setSourceDomains] = useState<SourceDomainCount[]>([]);
  const [trashStats, setTrashStats] = useState<TrashStats>({ files: 0, size: 0 });
  const [trashBusy, setTrashBusy] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedHashes, setSelectedHashes] = useState<Set<string>>(new Set());
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const trashRefreshTimerRef = useRef<number | null>(null);
  const refreshHistoricalRef = useRef<() => void>(() => {});
  const refreshTrashStatsRef = useRef<() => void>(() => {});
  const parsed = useMemo(() => parseMediaQuery(rawQuery, { t }), [rawQuery, t]);
  const suggestionContext = useMemo(
    () => ({ tags: tagVocabulary, domains: sourceDomains, recentSearches }),
    [tagVocabulary, sourceDomains, recentSearches]
  );
  const activeToken = useMemo(
    () => findActiveMediaQueryToken(queryDraft, cursor ?? queryDraft.length),
    [queryDraft, cursor]
  );
  const suggestions = useMemo(
    () => (composing ? [] : getMediaSearchSuggestions(activeToken.text, suggestionContext, t)),
    [composing, activeToken.text, suggestionContext, t]
  );
  const suggestionKey = suggestions.map((suggestion) => suggestion.id).join('|');
  const suggestionsVisible = focused && !dismissed && suggestions.length > 0;
  const safeHighlighted = Math.min(highlighted, Math.max(suggestions.length - 1, 0));
  const noResultActions = useMemo(
    () => getNoResultActions(parsed, suggestionContext, t),
    [parsed, suggestionContext, t]
  );

  useEffect(() => {
    setHighlighted(0);
  }, [suggestionKey]);

  useEffect(() => {
    void loadRecentSearches().then(setRecentSearches);
  }, []);

  useEffect(() => {
    if (composing) return;
    const timer = setTimeout(() => setRawQuery(queryDraft), 250);
    return () => clearTimeout(timer);
  }, [queryDraft, composing]);

  useEffect(() => {
    try {
      sessionStorage.setItem(VIEW_STORAGE_KEY, JSON.stringify({ rawQuery, sort }));
    } catch {
      // The library still works when session storage is unavailable.
    }
  }, [rawQuery, sort]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const inField =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      const focusShortcut =
        (event.key === '/' && !inField) ||
        ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k');
      if (!focusShortcut) return;
      event.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const loadTags = useCallback(async () => {
    try {
      const tags = await listTags({ limit: 500 });
      setTagVocabulary(Array.isArray(tags) ? tags : []);
    } catch (error) {
      console.error('[MediaLibrary] Failed to load tag vocabulary:', error);
    }
  }, []);

  const handleBackgroundEvent = useCallback(
    (event: BackgroundEvent) => {
      if (event.type === 'tags:updated') {
        const data = event.data as { tags?: unknown } | null | undefined;
        if (Array.isArray(data?.tags)) {
          setTagVocabulary(data.tags as VFSTagRecord[]);
          return;
        }
        // Legacy payload-less event: fall back to one debounced fetch.
        void loadTags();
        return;
      }

      if (!TRASH_REFRESH_EVENTS.has(event.type)) return;

      if (!isTrash) {
        refreshTrashStatsRef.current();
        return;
      }

      if (trashRefreshTimerRef.current !== null) {
        window.clearTimeout(trashRefreshTimerRef.current);
      }
      trashRefreshTimerRef.current = window.setTimeout(() => {
        trashRefreshTimerRef.current = null;
        refreshHistoricalRef.current();
        refreshTrashStatsRef.current();
      }, 200);
    },
    [isTrash, loadTags]
  );

  const { events, vfsConnected, sendMessage } = useMediaEvents({
    collectEvents: !isTrash,
    onEvent: handleBackgroundEvent,
  });

  const loadTrashStats = useCallback(async () => {
    try {
      const response = (await sendMessage({ type: 'getStats' })) as
        | { success?: boolean; data?: { trashSize?: number; trashFiles?: number } }
        | { trashSize?: number; trashFiles?: number }
        | null;
      const data = response && 'data' in response && response.data ? response.data : response;
      setTrashStats({
        files: (data as { trashFiles?: number } | null)?.trashFiles ?? 0,
        size: (data as { trashSize?: number } | null)?.trashSize ?? 0,
      });
    } catch (error) {
      console.error('[MediaLibrary] Failed to load trash statistics:', error);
    }
  }, [sendMessage]);

  useEffect(() => {
    refreshTrashStatsRef.current = () => void loadTrashStats();
  }, [loadTrashStats]);

  useEffect(() => {
    return () => {
      if (trashRefreshTimerRef.current !== null) {
        window.clearTimeout(trashRefreshTimerRef.current);
      }
    };
  }, []);

  const { orderBy, order } = splitSort(sort);
  const historical = useHistoricalImages({
    limit: 50,
    autoLoad: true,
    terms: parsed.terms.length > 0 ? parsed.terms : undefined,
    excludeTerms: parsed.excludeTerms.length > 0 ? parsed.excludeTerms : undefined,
    tags: parsed.tags.length > 0 ? parsed.tags : undefined,
    tagMode: parsed.tags.length > 0 ? 'and' : undefined,
    tagGroups: parsed.tagGroups.length > 0 ? parsed.tagGroups : undefined,
    sourceDomains: parsed.sourceDomains.length > 0 ? parsed.sourceDomains : undefined,
    mimeType: parsed.mimeType,
    capturedFrom: parsed.capturedFrom,
    capturedTo: parsed.capturedTo,
    starred: parsed.starred,
    classifyStatus: parsed.classifyStatus,
    status: isTrash ? 'trashed' : 'active',
    orderBy: isTrash ? 'deleted_at' : orderBy,
    order: isTrash ? 'desc' : order,
  });

  useEffect(() => {
    refreshHistoricalRef.current = historical.refresh;
  }, [historical.refresh]);

  const hasAppliedQuery = parsed.chips.length > 0;
  const hasQueryText = rawQuery.trim().length > 0;
  const liveEvents = useMemo(
    () => (!isTrash && !hasAppliedQuery ? events : []),
    [isTrash, hasAppliedQuery, events]
  );

  const combinedMedia = useCombinedMedia({
    historicalItems: historical.items,
    backgroundEvents: liveEvents,
  });

  const viewReady = loadedView === view;
  const filteredMedia = viewReady ? combinedMedia.items : [];
  const total = viewReady
    ? historical.total + (!isTrash && !hasAppliedQuery ? combinedMedia.newItemCount : 0)
    : 0;
  const trashCount = isTrash ? total : trashStats.files;

  const loadSourceDomains = useCallback(async () => {
    try {
      const domains = await getSourceDomains(100);
      setSourceDomains(Array.isArray(domains) ? domains : []);
    } catch (error) {
      console.error('[MediaLibrary] Failed to load source domains:', error);
    }
  }, []);

  useEffect(() => {
    void loadTags();
    void loadSourceDomains();
    void loadTrashStats();
  }, [loadTags, loadSourceDomains, loadTrashStats]);

  const filterSignature = `${view}\u0000${rawQuery}\u0000${sort}`;
  useEffect(() => {
    setSelectedHashes(new Set());
  }, [filterSignature]);

  useEffect(() => {
    setLoadedView(view);
    setSelectionMode(false);
    setSelectedHashes(new Set());
    setSelectedItem(null);
  }, [view]);

  const prevConnectedRef = useRef<boolean | null>(null);
  const refreshHistorical = historical.refresh;
  useEffect(() => {
    const previous = prevConnectedRef.current;
    if (previous !== null && !previous && vfsConnected) {
      refreshHistorical();
      void loadTags();
      void loadSourceDomains();
    }
    prevConnectedRef.current = vfsConnected;
  }, [vfsConnected, refreshHistorical, loadTags, loadSourceDomains]);

  const lastEvent = events.length > 0 ? events[events.length - 1] : null;
  useEffect(() => {
    if (isTrash || !hasAppliedQuery || !lastEvent) return;
    if (
      ![
        'file:captured',
        'file:trashed',
        'file:restored',
        'classify:complete',
        'file:classified',
        'rename:complete',
        'task:completed',
      ].includes(lastEvent.type)
    ) {
      return;
    }
    const timer = setTimeout(() => refreshHistorical(), 500);
    return () => clearTimeout(timer);
  }, [isTrash, hasAppliedQuery, lastEvent, refreshHistorical]);

  useEffect(() => {
    if (!selectedItem) return;
    const next = filteredMedia.find((item) => item.hash === selectedItem.hash);
    if (!next) {
      setSelectedItem(null);
      return;
    }
    if (next !== selectedItem) {
      setSelectedItem(next);
    }
  }, [filteredMedia, selectedItem]);

  const handleDelete = useCallback(
    async (hash: string) => {
      try {
        await sendMessage({ type: 'trashFile', hash });
        if (selectedItem?.hash === hash) setSelectedItem(null);
        void loadTags();
        void loadTrashStats();
      } catch (error) {
        console.error('[MediaLibrary] Failed to move item to trash:', error);
        message.error(t('library.trashFailed'));
      }
    },
    [selectedItem, sendMessage, loadTags, loadTrashStats, t]
  );

  const requestDelete = useCallback(
    (hash: string) => {
      Modal.confirm({
        title: t('library.trashTitle'),
        content: t('library.trashContent'),
        okText: t('library.trashOk'),
        okType: 'danger',
        cancelText: t('common.cancel'),
        onOk: () => handleDelete(hash),
      });
    },
    [handleDelete, t]
  );

  const handleRestore = useCallback(
    async (hash: string) => {
      try {
        const result = await sendMessage({ type: 'restoreFile', hash });
        if (!rpcSucceeded(result)) {
          message.error(t('library.restoreFailed'));
          return;
        }
        if (selectedItem?.hash === hash) setSelectedItem(null);
        refreshHistorical();
        void loadTrashStats();
        message.success(t('library.restored'));
      } catch (error) {
        console.error('[MediaLibrary] Failed to restore item:', error);
        message.error(t('library.restoreFailed'));
      }
    },
    [selectedItem, sendMessage, refreshHistorical, loadTrashStats, t]
  );

  const handlePurge = useCallback(
    async (hash: string) => {
      setTrashBusy(true);
      try {
        const result = await sendMessage({ type: 'purgeFile', hash });
        if (!rpcSucceeded(result)) {
          message.error(t('library.purgeFailed'));
          return;
        }
        if (selectedItem?.hash === hash) setSelectedItem(null);
        refreshHistorical();
        void loadTrashStats();
        message.success(t('library.purged'));
      } catch (error) {
        console.error('[MediaLibrary] Failed to purge item:', error);
        message.error(t('library.purgeFailed'));
      } finally {
        setTrashBusy(false);
      }
    },
    [selectedItem, sendMessage, refreshHistorical, loadTrashStats, t]
  );

  const requestPurge = useCallback(
    (hash: string) => {
      Modal.confirm({
        title: t('library.purgeTitle'),
        content: t('library.purgeContent'),
        okText: t('library.purgeOk'),
        okType: 'danger',
        cancelText: t('common.cancel'),
        onOk: () => handlePurge(hash),
      });
    },
    [handlePurge, t]
  );

  const handleRestoreAll = useCallback(() => {
    if (total === 0) return;
    Modal.confirm({
      title: t('library.restoreAllTitle'),
      content: t('library.restoreAllContent', { count: total }),
      okText: t('library.restoreAll'),
      cancelText: t('common.cancel'),
      onOk: async () => {
        setTrashBusy(true);
        try {
          const result = (await sendMessage({ type: 'restoreAll' })) as {
            success?: boolean;
            count?: number;
          } | null;
          if (!result?.success) {
            message.error(t('library.restoreAllFailed'));
            return;
          }
          refreshHistorical();
          void loadTrashStats();
          message.success(t('library.restoredCount', { count: result.count ?? 0 }));
        } catch (error) {
          console.error('[MediaLibrary] Failed to restore all:', error);
          message.error(t('library.restoreAllFailed'));
        } finally {
          setTrashBusy(false);
        }
      },
    });
  }, [total, sendMessage, refreshHistorical, loadTrashStats, t]);

  const handleEmptyTrash = useCallback(() => {
    if (total === 0) return;
    Modal.confirm({
      title: t('library.emptyTrashTitle'),
      content: t('library.emptyTrashContent', { count: total }),
      okText: t('library.emptyTrash'),
      okType: 'danger',
      cancelText: t('common.cancel'),
      onOk: async () => {
        setTrashBusy(true);
        try {
          const result = (await sendMessage({ type: 'emptyTrash' })) as {
            success?: boolean;
            count?: number;
          } | null;
          if (!result?.success) {
            message.error(t('library.emptyTrashFailed'));
            return;
          }
          refreshHistorical();
          void loadTrashStats();
          message.success(t('library.purgedCount', { count: result.count ?? 0 }));
        } catch (error) {
          console.error('[MediaLibrary] Failed to empty trash:', error);
          message.error(t('library.emptyTrashFailed'));
        } finally {
          setTrashBusy(false);
        }
      },
    });
  }, [total, sendMessage, refreshHistorical, loadTrashStats, t]);

  const toggleSelect = useCallback((hash: string) => {
    setSelectedHashes((prev) => {
      const next = new Set(prev);
      if (next.has(hash)) next.delete(hash);
      else next.add(hash);
      return next;
    });
  }, []);

  const selectedItems = useMemo(
    () => filteredMedia.filter((item) => selectedHashes.has(item.hash)),
    [filteredMedia, selectedHashes]
  );

  const handleBulkTrash = useCallback(() => {
    if (selectedItems.length === 0) return;
    Modal.confirm({
      title: t('library.bulkTrashTitle'),
      content: t('library.bulkTrashContent', { count: selectedItems.length }),
      okText: t('library.trashOk'),
      okType: 'danger',
      cancelText: t('common.cancel'),
      onOk: async () => {
        let failed = 0;
        await mapLimit(selectedItems, 4, async (item) => {
          try {
            await sendMessage({ type: 'trashFile', hash: item.hash });
          } catch (error) {
            failed += 1;
            console.error('[MediaLibrary] Batch trash failed:', item.hash, error);
          }
        });
        setSelectedHashes(new Set());
        void loadTags();
        void loadTrashStats();
        if (failed > 0) {
          message.warning(t('library.bulkTrashFailed', { count: failed }));
        } else {
          message.success(t('library.bulkTrashed', { count: selectedItems.length }));
        }
      },
    });
  }, [selectedItems, sendMessage, loadTags, loadTrashStats, t]);

  const handleBulkRestore = useCallback(() => {
    if (selectedItems.length === 0) return;
    Modal.confirm({
      title: t('library.bulkRestoreTitle'),
      content: t('library.bulkRestoreContent', { count: selectedItems.length }),
      okText: t('trash.restore'),
      cancelText: t('common.cancel'),
      onOk: async () => {
        setTrashBusy(true);
        let failed = 0;
        try {
          await mapLimit(selectedItems, 4, async (item) => {
            try {
              const result = await sendMessage({ type: 'restoreFile', hash: item.hash });
              if (!rpcSucceeded(result)) failed += 1;
            } catch (error) {
              failed += 1;
              console.error('[MediaLibrary] Batch restore failed:', item.hash, error);
            }
          });
          setSelectedHashes(new Set());
          refreshHistorical();
          void loadTrashStats();
          if (failed > 0) message.warning(t('library.bulkRestoreFailed', { count: failed }));
          else message.success(t('library.bulkRestored', { count: selectedItems.length }));
        } finally {
          setTrashBusy(false);
        }
      },
    });
  }, [selectedItems, sendMessage, refreshHistorical, loadTrashStats, t]);

  const handleBulkPurge = useCallback(() => {
    if (selectedItems.length === 0) return;
    Modal.confirm({
      title: t('library.bulkPurgeTitle'),
      content: t('library.bulkPurgeContent', { count: selectedItems.length }),
      okText: t('library.purgeOk'),
      okType: 'danger',
      cancelText: t('common.cancel'),
      onOk: async () => {
        setTrashBusy(true);
        let failed = 0;
        try {
          await mapLimit(selectedItems, 4, async (item) => {
            try {
              const result = await sendMessage({ type: 'purgeFile', hash: item.hash });
              if (!rpcSucceeded(result)) failed += 1;
            } catch (error) {
              failed += 1;
              console.error('[MediaLibrary] Batch purge failed:', item.hash, error);
            }
          });
          setSelectedHashes(new Set());
          refreshHistorical();
          void loadTrashStats();
          if (failed > 0) message.warning(t('library.bulkPurgeFailed', { count: failed }));
          else message.success(t('library.bulkPurged', { count: selectedItems.length }));
        } finally {
          setTrashBusy(false);
        }
      },
    });
  }, [selectedItems, sendMessage, refreshHistorical, loadTrashStats, t]);

  const handleBulkExport = useCallback(async () => {
    if (selectedItems.length === 0) return;
    const controller = new AbortController();
    exportAbortRef.current = controller;
    setExporting(true);
    setExportProgress({ completed: 0, total: selectedItems.length, currentName: '' });
    try {
      const result = await exportMedia(selectedItems, {
        signal: controller.signal,
        onProgress: setExportProgress,
      });
      const failureText =
        result.failures.length > 0
          ? t('library.exportReadFailed', { count: result.failures.length })
          : '';
      message.success(t('library.exported', { count: result.exported }) + failureText);
    } catch (error) {
      if (error instanceof ExportCancelledError) {
        message.info(t('library.exportCancelled'));
      } else if (error instanceof ExportLimitError) {
        message.warning(error.message);
      } else {
        const text = error instanceof Error ? error.message : t('library.exportFailed');
        message.error(text);
      }
    } finally {
      setExporting(false);
      setExportProgress(null);
      exportAbortRef.current = null;
    }
  }, [selectedItems, t]);

  const handleCancelExport = useCallback(() => {
    exportAbortRef.current?.abort();
  }, []);

  const handleToggleStar = useCallback(
    async (hash: string, starred: boolean) => {
      try {
        await setFileStarred(hash, starred);
        historical.updateItem(hash, { isStarred: starred });
        void loadTags();
      } catch (error) {
        console.error('[MediaLibrary] Failed to update star state:', error);
        message.error(t('library.starFailed'));
      }
    },
    [historical, loadTags, t]
  );

  const handleNavigate = useCallback(
    (direction: 'prev' | 'next') => {
      if (!selectedItem) return;
      const index = filteredMedia.findIndex((item) => item.hash === selectedItem.hash);
      if (index < 0) return;
      const nextIndex = direction === 'prev' ? index - 1 : index + 1;
      if (nextIndex < 0 || nextIndex >= filteredMedia.length) return;
      setSelectedItem(filteredMedia[nextIndex]);
    },
    [filteredMedia, selectedItem]
  );

  const selectedIndex = selectedItem
    ? filteredMedia.findIndex((item) => item.hash === selectedItem.hash)
    : -1;

  const showInitialLoading = (!viewReady || historical.loading) && filteredMedia.length === 0;

  useEffect(() => {
    void publishLibraryToolbar({
      ready: true,
      view,
      total,
      trashCount,
      trashSize: trashStats.size,
      vfsConnected,
    }).catch(() => undefined);
  }, [view, total, trashCount, trashStats.size, vfsConnected]);

  useEffect(
    () =>
      onLibraryToolbarCommand((command) => {
        if (command.type === 'set-view' && command.view !== view) {
          onViewChange?.(command.view);
        }
      }),
    [onViewChange, view]
  );

  const applyQuery = useCallback((next: string, options: { saveRecent?: boolean } = {}) => {
    setQueryDraft(next);
    setRawQuery(next);
    setDismissed(true);
    if (options.saveRecent && next.trim()) {
      void saveRecentSearch(next).then(setRecentSearches);
    }
  }, []);

  const handleQueryChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    setQueryDraft(event.target.value);
    setCursor(event.target.selectionStart ?? null);
    setDismissed(false);
  }, []);

  const handleCursorUpdate = useCallback((event: SyntheticEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    setCursor(input.selectionStart ?? null);
  }, []);

  const applySuggestion = useCallback(
    (suggestion: MediaSearchSuggestion) => {
      const next = applyMediaSearchSuggestion(
        queryDraft,
        activeToken,
        suggestion.insertText,
        suggestion.replaceAll
      );
      applyQuery(next, { saveRecent: true });
      window.requestAnimationFrame(() => {
        const input = inputRef.current;
        if (!input) return;
        input.focus();
        input.setSelectionRange(next.length, next.length);
      });
    },
    [activeToken, applyQuery, queryDraft]
  );

  const commitQuery = useCallback(() => {
    applyQuery(queryDraft, { saveRecent: true });
  }, [applyQuery, queryDraft]);

  const clearQuery = useCallback(() => {
    setQueryDraft('');
    setRawQuery('');
    setDismissed(true);
  }, []);

  const removeChip = useCallback(
    (chip: MediaSearchChip) => {
      const next = removeMediaSearchChip(rawQuery, chip);
      setQueryDraft(next);
      setRawQuery(next);
    },
    [rawQuery]
  );

  const handleClearRecentSearches = useCallback(() => {
    void clearRecentSearches();
    setRecentSearches([]);
  }, []);

  const handleSearchKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLInputElement>) => {
      if (composing) return;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setDismissed(false);
        setHighlighted((index) => Math.min(index + 1, Math.max(suggestions.length - 1, 0)));
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setHighlighted((index) => Math.max(index - 1, 0));
        return;
      }
      if (event.key === 'Enter') {
        if (suggestionsVisible && suggestions[safeHighlighted]) {
          event.preventDefault();
          applySuggestion(suggestions[safeHighlighted]);
        } else {
          commitQuery();
        }
        return;
      }
      if (event.key === 'Tab') {
        if (suggestionsVisible && suggestions[safeHighlighted]) {
          event.preventDefault();
          applySuggestion(suggestions[safeHighlighted]);
        }
        return;
      }
      if (event.key === 'Escape') {
        if (suggestionsVisible) {
          event.preventDefault();
          setDismissed(true);
        } else if (queryDraft) {
          event.preventDefault();
          clearQuery();
        }
      }
    },
    [
      applySuggestion,
      clearQuery,
      commitQuery,
      composing,
      queryDraft,
      safeHighlighted,
      suggestions,
      suggestionsVisible,
    ]
  );

  return (
    <div className={styles.library}>
      {isTrash && (
        <div className={styles.header}>
          <Space wrap>
            <Button size="small" onClick={handleRestoreAll} disabled={trashBusy || total === 0}>
              {t('library.restoreAll')}
            </Button>
            <Button
              size="small"
              danger
              onClick={handleEmptyTrash}
              disabled={trashBusy || total === 0}
            >
              {t('library.emptyTrash')}
            </Button>
          </Space>
        </div>
      )}

      {!vfsConnected && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          message={t('library.vfsDisconnected')}
          description={t('library.vfsDisconnectedDesc')}
          action={
            <Button size="small" onClick={() => void reconnectVFS()}>
              {t('library.reconnect')}
            </Button>
          }
        />
      )}

      {historical.error && (
        <Alert type="error" showIcon style={{ marginBottom: 12 }} message={historical.error} />
      )}

      <div className={`${appStyles.panel} ${styles.mediaSurface}`}>
        <div className={styles.searchRow}>
          <div className={styles.searchWrap}>
            <Input
              ref={inputRef}
              allowClear
              value={queryDraft}
              disabled={!vfsConnected}
              placeholder={t('library.searchPlaceholder')}
              aria-label={t('library.searchAria')}
              onChange={handleQueryChange}
              onKeyDown={handleSearchKeyDown}
              onKeyUp={handleCursorUpdate}
              onClick={handleCursorUpdate}
              onSelect={handleCursorUpdate}
              onFocus={() => {
                setFocused(true);
                setDismissed(false);
              }}
              onBlur={() => setFocused(false)}
              onCompositionStart={() => setComposing(true)}
              onCompositionEnd={(event) => {
                setComposing(false);
                setQueryDraft(event.currentTarget.value);
                setCursor(event.currentTarget.selectionStart ?? null);
                setDismissed(false);
              }}
            />

            {suggestionsVisible && (
              <div
                className={styles.suggestions}
                role="listbox"
                aria-label={t('library.suggestionsAria')}
                onMouseDown={(event) => event.preventDefault()}
              >
                {!queryDraft.trim() && (
                  <div className={styles.suggestionHeader}>
                    <span>{t('library.recommended')}</span>
                    {recentSearches.length > 0 && (
                      <button
                        type="button"
                        className={styles.suggestionClear}
                        onClick={handleClearRecentSearches}
                      >
                        {t('library.clearRecent')}
                      </button>
                    )}
                  </div>
                )}

                {suggestions.map((suggestion, index) => {
                  const showGroup = index === 0 || suggestions[index - 1].kind !== suggestion.kind;
                  return (
                    <Fragment key={suggestion.id}>
                      {showGroup && (
                        <div className={styles.suggestionGroup}>
                          {t(SUGGESTION_GROUP_LABELS[suggestion.kind])}
                        </div>
                      )}
                      <button
                        type="button"
                        role="option"
                        aria-selected={index === safeHighlighted}
                        className={`${styles.suggestionItem} ${
                          index === safeHighlighted ? styles.suggestionActive : ''
                        }`}
                        onMouseEnter={() => setHighlighted(index)}
                        onClick={() => applySuggestion(suggestion)}
                      >
                        <span className={styles.suggestionLabel}>
                          {suggestionLabel(suggestion)}
                        </span>
                        {suggestion.detail && (
                          <span className={styles.suggestionDetail}>{suggestion.detail}</span>
                        )}
                      </button>
                    </Fragment>
                  );
                })}

                <div className={styles.suggestionFooter}>{t('library.suggestionFooter')}</div>
              </div>
            )}
          </div>

          {!isTrash && (
            <Select
              value={sort}
              options={sortOptions}
              aria-label={t('library.sortLabel')}
              style={{ width: 132, flex: '0 0 132px' }}
              onChange={(value: SortValue) => setSort(value)}
            />
          )}
          <Button onClick={historical.refresh} loading={historical.loading}>
            {t('common.refresh')}
          </Button>
          <Button
            disabled={!vfsConnected}
            onClick={() => {
              setSelectionMode((prev) => !prev);
              setSelectedHashes(new Set());
            }}
          >
            {selectionMode ? t('library.exitSelection') : t('library.enterSelection')}
          </Button>
        </div>

        {parsed.chips.length > 0 && (
          <div className={styles.appliedRow}>
            {parsed.chips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                className={styles.chip}
                title={t('library.removeChip', { label: chip.label })}
                onClick={() => removeChip(chip)}
              >
                {chip.label}
                <CloseOutlined aria-hidden="true" />
              </button>
            ))}
            <Button size="small" type="link" onClick={clearQuery}>
              {t('library.clearAll')}
            </Button>
            <Text type="secondary" className={styles.resultCount}>
              {t('library.foundCount', { count: total })}
            </Text>
          </div>
        )}

        {selectionMode && (
          <div className={styles.selectionBar}>
            <Text strong>{t('library.selectedCount', { count: selectedHashes.size })}</Text>
            <Button
              size="small"
              onClick={() => setSelectedHashes(new Set(filteredMedia.map((item) => item.hash)))}
            >
              {t('library.selectAllCurrent', { count: filteredMedia.length })}
            </Button>
            <Button size="small" onClick={() => setSelectedHashes(new Set())}>
              {t('library.clearSelection')}
            </Button>
            {isTrash ? (
              <>
                <Button
                  size="small"
                  disabled={!selectedHashes.size || trashBusy}
                  onClick={handleBulkRestore}
                >
                  {t('library.restoreSelected')}
                </Button>
                <Button
                  size="small"
                  danger
                  disabled={!selectedHashes.size || trashBusy}
                  onClick={handleBulkPurge}
                >
                  {t('library.purgeSelected')}
                </Button>
              </>
            ) : (
              <>
                <Button
                  size="small"
                  danger
                  disabled={!selectedHashes.size}
                  onClick={handleBulkTrash}
                >
                  {t('library.trashOk')}
                </Button>
                <Button
                  size="small"
                  type="primary"
                  disabled={!selectedHashes.size || exporting}
                  loading={exporting}
                  onClick={() => void handleBulkExport()}
                >
                  {t('library.export')}
                </Button>
                {exporting && (
                  <Button size="small" onClick={handleCancelExport}>
                    {t('library.cancelExport')}
                  </Button>
                )}
              </>
            )}
          </div>
        )}

        {exportProgress && (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 8 }}
            message={t('library.exporting', {
              completed: exportProgress.completed,
              total: exportProgress.total,
              name: exportProgress.currentName,
            })}
          />
        )}

        {showInitialLoading ? (
          <div className={styles.loading}>
            <Spin tip={isTrash ? t('library.loadingTrash') : t('library.loadingMedia')} />
          </div>
        ) : (
          <VirtualMasonryGrid
            items={filteredMedia}
            onLoadMore={historical.loadMore}
            onItemClick={setSelectedItem}
            onItemDeleteRequest={isTrash ? requestPurge : requestDelete}
            hasMore={historical.hasMore}
            loading={historical.loading}
            selectionMode={selectionMode}
            selectedHashes={selectedHashes}
            onToggleSelect={toggleSelect}
            emptyMessage={
              isTrash
                ? t('library.emptyTrashEmpty')
                : hasQueryText
                  ? t('library.emptyNoMatch')
                  : t('library.emptyNoMedia')
            }
            emptyAction={
              hasQueryText ? (
                <div className={styles.noResults}>
                  <Text type="secondary">{t('library.noMatchHint')}</Text>
                  <Space wrap>
                    {noResultActions.map((action) => (
                      <Button
                        key={action.id}
                        size="small"
                        onClick={() => applyQuery(action.nextQuery)}
                      >
                        {action.label}
                      </Button>
                    ))}
                  </Space>
                </div>
              ) : isTrash ? (
                <Text type="secondary">{t('library.trashEmptyHint')}</Text>
              ) : (
                <Text type="secondary">{t('library.noMediaHint')}</Text>
              )
            }
          />
        )}
      </div>

      {viewReady && selectedItem && isTrash && (
        <MediaDetail
          item={selectedItem}
          mode="trash"
          onClose={() => setSelectedItem(null)}
          onRestore={handleRestore}
          onPurgeRequest={requestPurge}
          onNavigate={handleNavigate}
          hasPrev={selectedIndex > 0}
          hasNext={selectedIndex >= 0 && selectedIndex < filteredMedia.length - 1}
        />
      )}

      {viewReady && selectedItem && !isTrash && (
        <MediaDetail
          item={selectedItem}
          onClose={() => setSelectedItem(null)}
          onDeleteRequest={requestDelete}
          onToggleStar={handleToggleStar}
          onDownload={(item) => {
            void downloadMedia(buildVfsDownloadUrl(item.hash), item.ai_filename || undefined);
          }}
          onNavigate={handleNavigate}
          hasPrev={selectedIndex > 0}
          hasNext={selectedIndex >= 0 && selectedIndex < filteredMedia.length - 1}
        />
      )}
    </div>
  );
}

function rpcSucceeded(response: unknown): boolean {
  if (!response || typeof response !== 'object') return false;
  const record = response as {
    success?: boolean;
    data?: { success?: boolean } | null;
  };
  return record.data?.success ?? record.success ?? false;
}

export default MediaLibrary;
