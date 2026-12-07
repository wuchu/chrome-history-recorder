import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  clearIndex,
  deleteTag,
  getConfig,
  getMediaStorageInfo,
  getWorkspaceConfig,
  listTags,
  loadServiceStatus,
  mergeTags,
  reconnectVFS,
  refreshMediaBaseUrl,
  renameTag,
  setTagPinned,
  setMediaStoragePath,
  setWorkspacePath,
  syncBlobsToIndex,
  updateConfig,
} from '../runtime';
import {
  DEFAULT_EXTENSION_CONFIG,
  type ExtensionConfig,
  type MediaStorageInfo,
  type PromptTemplates,
  type ServiceStatus,
  type SyncBlobsToIndexResult,
  type VFSTagRecord,
  type WorkspaceConfigInfo,
  type WorkspacePathUpdateResult,
} from '../types';
import { useConsoleBackendEvent } from '../events';
import { workspaceErrorMessage } from '../workspace-errors';
import { useI18n } from '../../i18n';

const DEFAULT_CONFIG: ExtensionConfig = {
  ...DEFAULT_EXTENSION_CONFIG,
  enabledVideoTypes: [...DEFAULT_EXTENSION_CONFIG.enabledVideoTypes],
};

const DEFAULT_SERVICE_STATUS: ServiceStatus = {
  vfsConnected: false,
};

/**
 * Console data store shared by the tags, tasks, and settings sections.
 *
 * Each desktop section owns its own instance (sections are separate views),
 * so cross-section freshness is driven by backend events rather than shared
 * React state.
 */
export function useConsoleData() {
  const { t } = useI18n();
  const [config, setConfig] = useState<ExtensionConfig>(DEFAULT_CONFIG);
  const [serviceStatus, setServiceStatus] = useState<ServiceStatus>(DEFAULT_SERVICE_STATUS);
  const [tags, setTags] = useState<VFSTagRecord[]>([]);
  const [workspaceInfo, setWorkspaceInfo] = useState<WorkspaceConfigInfo | null>(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [mediaStorageInfo, setMediaStorageInfo] = useState<MediaStorageInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingKeys, setSavingKeys] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);

  const setSaving = useCallback((key: string, saving: boolean) => {
    setSavingKeys((prev) => {
      const next = new Set(prev);
      if (saving) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  const refreshConfig = useCallback(async () => {
    const nextConfig = await getConfig();
    setConfig(nextConfig);
    return nextConfig;
  }, []);

  const refreshServiceStatus = useCallback(async () => {
    const nextStatus = await loadServiceStatus();
    setServiceStatus(nextStatus);
    return nextStatus;
  }, []);

  const refreshTags = useCallback(async () => {
    const nextTags = await listTags({ limit: 500 });
    setTags(nextTags);
    return nextTags;
  }, []);

  const refreshWorkspaceConfig = useCallback(async () => {
    setWorkspaceLoading(true);
    try {
      const info = await getWorkspaceConfig();
      setWorkspaceInfo(info);
      return info;
    } finally {
      setWorkspaceLoading(false);
    }
  }, []);

  const refreshMediaStorageInfo = useCallback(async () => {
    const info = await getMediaStorageInfo();
    setMediaStorageInfo(info);
    return info;
  }, []);

  const saveMediaStoragePath = useCallback(
    async (path: string) => {
      setSaving('mediaStorage', true);
      setError(null);
      try {
        const result = await setMediaStoragePath(path);
        if (!result.success) throw new Error(result.error ?? t('mediaStorage.saveFailed'));
        await refreshMediaStorageInfo();
        return result;
      } finally {
        setSaving('mediaStorage', false);
      }
    },
    [refreshMediaStorageInfo, setSaving, t]
  );

  const saveWorkspacePath = useCallback(
    async (nextPath: string): Promise<WorkspacePathUpdateResult> => {
      setSaving('workspace', true);
      try {
        const result = await setWorkspacePath(nextPath);
        if (!result.success) throw new Error(workspaceErrorMessage(result, t));
        const info = await getWorkspaceConfig();
        setWorkspaceInfo(info);
        return result;
      } finally {
        setSaving('workspace', false);
      }
    },
    [setSaving, t]
  );

  const initialize = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await refreshMediaBaseUrl();
      await Promise.all([refreshConfig(), refreshServiceStatus()]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : t('console.error.loadConfig'));
    } finally {
      setLoading(false);
    }

    // Non-critical data loads after the page is already interactive.
    try {
      await refreshTags();
    } catch (tagsError) {
      console.warn('[Console] Failed to load tag vocabulary:', tagsError);
    }
    try {
      await refreshWorkspaceConfig();
    } catch (workspaceError) {
      console.warn('[Console] Failed to load workspace config:', workspaceError);
      setWorkspaceInfo(null);
    }
    try {
      await refreshMediaStorageInfo();
    } catch (storageError) {
      console.warn('[Console] Failed to load media storage info:', storageError);
      setMediaStorageInfo(null);
    }
  }, [
    refreshConfig,
    refreshMediaStorageInfo,
    refreshServiceStatus,
    refreshTags,
    refreshWorkspaceConfig,
    t,
  ]);

  const saveConfig = useCallback(
    async (updates: Partial<ExtensionConfig>, key = 'config') => {
      const previousConfig = config;
      const nextConfig = { ...config, ...updates };
      setConfig(nextConfig);
      setSaving(key, true);
      setError(null);
      try {
        await updateConfig(updates);
        await refreshConfig();
      } catch (saveError) {
        setConfig(previousConfig);
        const message =
          saveError instanceof Error ? saveError.message : t('console.error.saveConfig');
        setError(message);
        throw saveError;
      } finally {
        setSaving(key, false);
      }
    },
    [config, refreshConfig, setSaving, t]
  );

  const savePromptTemplate = useCallback(
    async (key: keyof PromptTemplates, value: string | undefined) => {
      const nextTemplates = { ...config.promptTemplates, [key]: value || undefined };
      await saveConfig({ promptTemplates: nextTemplates }, 'promptTemplates');
    },
    [config.promptTemplates, saveConfig]
  );

  const resetPromptTemplate = useCallback(
    async (key: keyof PromptTemplates) => {
      const nextTemplates = { ...config.promptTemplates, [key]: undefined };
      await saveConfig({ promptTemplates: nextTemplates }, 'promptTemplates');
    },
    [config.promptTemplates, saveConfig]
  );

  const reconnectVfsService = useCallback(async () => {
    setSaving('vfsReconnect', true);
    try {
      await reconnectVFS();
      await refreshServiceStatus();
    } finally {
      setSaving('vfsReconnect', false);
    }
  }, [refreshServiceStatus, setSaving]);

  const syncMediaIndex = useCallback(async (): Promise<SyncBlobsToIndexResult> => {
    setSaving('syncBlobsToIndex', true);
    try {
      return await syncBlobsToIndex();
    } finally {
      setSaving('syncBlobsToIndex', false);
    }
  }, [setSaving]);

  const clearMediaIndex = useCallback(async (): Promise<{ success: boolean }> => {
    setSaving('clearIndex', true);
    try {
      return await clearIndex();
    } finally {
      setSaving('clearIndex', false);
    }
  }, [setSaving]);

  const renameTagAction = useCallback(
    async (id: number, name: string, label?: string): Promise<VFSTagRecord> => {
      setSaving('tags', true);
      try {
        const updated = await renameTag(id, name, label);
        await refreshTags();
        return updated;
      } finally {
        setSaving('tags', false);
      }
    },
    [refreshTags, setSaving]
  );

  const mergeTagAction = useCallback(
    async (sourceId: number, targetId: number): Promise<VFSTagRecord> => {
      setSaving('tags', true);
      try {
        const merged = await mergeTags(sourceId, targetId);
        await refreshTags();
        return merged;
      } finally {
        setSaving('tags', false);
      }
    },
    [refreshTags, setSaving]
  );

  const deleteTagAction = useCallback(
    async (id: number): Promise<void> => {
      setSaving('tags', true);
      try {
        await deleteTag(id);
        await refreshTags();
      } finally {
        setSaving('tags', false);
      }
    },
    [refreshTags, setSaving]
  );

  const setTagPinnedAction = useCallback(
    async (id: number, pinned: boolean): Promise<void> => {
      setSaving('tags', true);
      try {
        await setTagPinned(id, pinned);
        await refreshTags();
      } finally {
        setSaving('tags', false);
      }
    },
    [refreshTags, setSaving]
  );

  useEffect(() => {
    void initialize();
  }, [initialize]);

  // Keep a section current when another section changes shared backend state.
  useConsoleBackendEvent((event) => {
    switch (event.event) {
      case 'config:updated':
        void refreshConfig().catch(() => undefined);
        break;
      case 'tags:updated':
        void refreshTags().catch(() => undefined);
        break;
      default:
        break;
    }
  });

  const saving = useMemo(
    () => ({
      config: savingKeys.has('config'),
      promptTemplates: savingKeys.has('promptTemplates'),
      classifyConcurrency: savingKeys.has('classifyConcurrency'),
      renameConcurrency: savingKeys.has('renameConcurrency'),
      classifyPaused: savingKeys.has('classifyPaused'),
      renamePaused: savingKeys.has('renamePaused'),
      videoCapture: savingKeys.has('videoCapture'),
      serviceStatus: savingKeys.has('serviceStatus'),
      vfsReconnect: savingKeys.has('vfsReconnect'),
      syncBlobsToIndex: savingKeys.has('syncBlobsToIndex'),
      clearIndex: savingKeys.has('clearIndex'),
      tags: savingKeys.has('tags'),
      workspace: savingKeys.has('workspace'),
      mediaStorage: savingKeys.has('mediaStorage'),
    }),
    [savingKeys]
  );

  return {
    config,
    serviceStatus,
    tags,
    workspaceInfo,
    workspaceLoading,
    mediaStorageInfo,
    loading,
    saving,
    error,
    refreshAll: initialize,
    refreshConfig,
    refreshServiceStatus,
    refreshTags,
    refreshWorkspaceConfig,
    reconnectVfsService,
    saveConfig,
    savePromptTemplate,
    resetPromptTemplate,
    saveWorkspacePath,
    refreshMediaStorageInfo,
    saveMediaStoragePath,
    syncMediaIndex,
    clearMediaIndex,
    renameTag: renameTagAction,
    mergeTags: mergeTagAction,
    deleteTag: deleteTagAction,
    setTagPinned: setTagPinnedAction,
  };
}
