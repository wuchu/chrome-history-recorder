import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Col,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Spin,
  Switch,
  Tag,
  Typography,
  message,
} from 'antd';
import { useDesktopEvent } from '../../bridge/hooks';
import type {
  BackendState,
  CrashRecordView,
  DiagnosticsReport,
  SearchEngineId,
  SessionInfo,
} from '../../bridge/types';
import { ConsolePage } from '../../console/ConsolePage';
import { useConsoleData } from '../../console/hooks/useConsoleData';
import { useI18n, I18N_COVERAGE_COMPLETE } from '../../i18n';
import { useDesktopTheme, type ThemeMode } from '../../theme';
import { AiSettingsPane } from './AiSettingsPane';
import { SettingsTabs } from './SettingsTabs';
import { MediaStorageCard } from './MediaStorageCard';
import {
  DEFAULT_MAX_VIDEO_SIZE,
  MAX_VIDEO_SIZE_LIMIT,
  MIN_VIDEO_SIZE_LIMIT,
  SUPPORTED_VIDEO_MIME_TYPES,
  type ExtensionConfig,
  type VideoCaptureMode,
  type WorkspaceConfigInfo,
} from '../../console/types';
import type { Locale, MessageKey, MessageParams } from 'i18n';

const api = window.desktop;
const { Text, Paragraph } = Typography;

const WORKSPACE_SOURCE_LABELS: Record<WorkspaceConfigInfo['source'], MessageKey> = {
  cli: 'settings.workspaceSource.cli',
  env: 'settings.workspaceSource.env',
  config: 'settings.workspaceSource.config',
  default: 'settings.workspaceSource.default',
};

const VIDEO_TYPE_OPTIONS = SUPPORTED_VIDEO_MIME_TYPES.map((type) => ({
  value: type,
  label: type,
}));

const SEARCH_ENGINE_OPTIONS: Array<{ value: SearchEngineId; labelKey: MessageKey }> = [
  { value: 'google', labelKey: 'settings.searchEngine.google' },
  { value: 'bing', labelKey: 'settings.searchEngine.bing' },
  { value: 'duckduckgo', labelKey: 'settings.searchEngine.duckduckgo' },
  { value: 'baidu', labelKey: 'settings.searchEngine.baidu' },
];

const MIN_VIDEO_SIZE_MB = MIN_VIDEO_SIZE_LIMIT / (1024 * 1024);
const MAX_VIDEO_SIZE_MB = MAX_VIDEO_SIZE_LIMIT / (1024 * 1024);
const DEFAULT_MAX_VIDEO_SIZE_MB = DEFAULT_MAX_VIDEO_SIZE / (1024 * 1024);

const BACKEND_STATUS_LABELS: Record<string, MessageKey> = {
  stopped: 'settings.backend.stopped',
  starting: 'settings.backend.starting',
  running: 'settings.backend.running',
  unavailable: 'settings.backend.unavailable',
  restarting: 'settings.backend.restarting',
};

type Translator = (key: MessageKey, params?: MessageParams) => string;

function formatBackendState(state: BackendState | null, t: Translator): string {
  if (!state) return t('settings.backendUnavailable');
  const statusKey = BACKEND_STATUS_LABELS[state.status];
  return [statusKey ? t(statusKey) : state.status, state.workspacePath, state.error]
    .filter(Boolean)
    .join(' · ');
}

export function SettingsPage() {
  return (
    <ConsolePage titleKey="page.title.settings">
      <SettingsSurface />
    </ConsolePage>
  );
}

function SettingsSurface() {
  const { t, locale, changeLocale } = useI18n();
  const [messageApi, contextHolder] = message.useMessage();
  const [modal, modalContextHolder] = Modal.useModal();
  const theme = useDesktopTheme();
  const {
    config,
    serviceStatus,
    workspaceInfo,
    workspaceLoading,
    loading,
    saving,
    error,
    refreshAll,
    reconnectVfsService,
    saveConfig,
    syncMediaIndex,
    clearMediaIndex,
    refreshWorkspaceConfig,
    saveWorkspacePath,
    mediaStorageInfo,
    refreshMediaStorageInfo,
    saveMediaStoragePath,
  } = useConsoleData();

  const [maxVideoSizeMb, setMaxVideoSizeMb] = useState<number>(DEFAULT_MAX_VIDEO_SIZE_MB);
  const [videoModeHostDraft, setVideoModeHostDraft] = useState('');
  const [workspaceDraft, setWorkspaceDraft] = useState('');
  const [backendState, setBackendState] = useState<BackendState | null>(null);

  useEffect(() => {
    let cancelled = false;
    void api
      .backendGetState()
      .then((state) => {
        if (!cancelled) setBackendState(state);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useDesktopEvent(api.onBackendState, setBackendState);

  useEffect(() => {
    setMaxVideoSizeMb(Math.round(config.maxVideoSize / (1024 * 1024)));
  }, [config.maxVideoSize]);

  useEffect(() => {
    setVideoModeHostDraft(
      Object.entries(config.videoCaptureModeByHost ?? {})
        .map(([host, mode]) => `${host}=${mode}`)
        .join('\n')
    );
  }, [config.videoCaptureModeByHost]);

  useEffect(() => {
    setWorkspaceDraft(workspaceInfo?.pendingPath ?? workspaceInfo?.path ?? '');
  }, [workspaceInfo]);

  useEffect(() => {
    if (error) messageApi.error(error);
  }, [error, messageApi]);

  const workspaceOverride = workspaceInfo?.source === 'cli' || workspaceInfo?.source === 'env';

  const saveSetting = async (
    updates: Partial<ExtensionConfig>,
    key: string,
    successText: string
  ) => {
    await saveConfig(updates, key);
    messageApi.success(successText);
  };

  const handleRefreshWorkspace = async () => {
    try {
      await refreshWorkspaceConfig();
      messageApi.success(t('settings.workspaceRefreshed'));
    } catch (refreshError) {
      const text =
        refreshError instanceof Error ? refreshError.message : t('settings.workspaceRefreshFailed');
      messageApi.error(text);
    }
  };

  const handleCopyWorkspacePath = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      messageApi.success(t('settings.pathCopied'));
    } catch {
      messageApi.error(t('settings.copyFailed'));
    }
  };

  const handleWorkspaceSave = () => {
    if (!workspaceInfo) return;
    const nextPath = workspaceDraft.trim();
    if (!nextPath || nextPath === workspaceInfo.path) return;

    modal.confirm({
      title: t('settings.changeWorkspaceTitle'),
      content: (
        <Space direction="vertical" size={6}>
          <Text>{t('settings.changeWorkspaceContent')}</Text>
          <Text type="secondary">{t('settings.changeWorkspaceEmptyHint')}</Text>
          <Text type="secondary">
            {t('settings.changeWorkspaceKeepHint', { path: workspaceInfo.path })}
          </Text>
        </Space>
      ),
      okText: t('common.save'),
      cancelText: t('common.cancel'),
      onOk: async () => {
        try {
          await saveWorkspacePath(nextPath);
          messageApi.success(t('settings.workspaceSaved'));
        } catch (saveError) {
          messageApi.error(
            saveError instanceof Error ? saveError.message : t('settings.workspaceSaveFailed')
          );
        }
      },
    });
  };

  const handleVideoCaptureToggle = async (checked: boolean) => {
    await saveSetting(
      { captureVideos: checked },
      'videoCapture',
      checked ? t('settings.videoCaptureEnabled') : t('settings.videoCaptureDisabled')
    );
  };

  const handleMaxVideoSizeSave = async () => {
    const value = Math.floor(maxVideoSizeMb);
    if (!Number.isFinite(value) || value < MIN_VIDEO_SIZE_MB || value > MAX_VIDEO_SIZE_MB) {
      messageApi.error(
        t('settings.videoSizeRange', { min: MIN_VIDEO_SIZE_MB, max: MAX_VIDEO_SIZE_MB })
      );
      setMaxVideoSizeMb(Math.round(config.maxVideoSize / (1024 * 1024)));
      return;
    }

    if (value * 1024 * 1024 === config.maxVideoSize) return;
    await saveSetting(
      { maxVideoSize: value * 1024 * 1024 },
      'videoCapture',
      t('settings.videoSizeSaved')
    );
  };

  const handleVideoFormatsChange = async (types: string[]) => {
    if (types.length === 0) {
      messageApi.warning(t('settings.keepOneVideoFormat'));
      return;
    }
    await saveSetting(
      { enabledVideoTypes: types },
      'videoCapture',
      t('settings.videoFormatsSaved')
    );
  };

  const handleVideoCaptureModeChange = async (mode: VideoCaptureMode) => {
    await saveSetting({ videoCaptureMode: mode }, 'videoCaptureMode', t('settings.videoModeSaved'));
  };

  const handleFillGapsToggle = async (checked: boolean) => {
    await saveSetting(
      { videoAssemblyFillGaps: checked },
      'videoAssemblyFillGaps',
      checked ? t('settings.fillGapsEnabled') : t('settings.fillGapsDisabled')
    );
  };

  const handleVideoModeHostSave = async () => {
    const next: Record<string, VideoCaptureMode> = {};
    for (const rawLine of videoModeHostDraft.split('\n')) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;

      const [rawHost, rawMode] = line.split('=').map((part) => part.trim());
      const host = (rawHost ?? '').toLowerCase().replace(/^\*?\./, '');
      if (!host) {
        messageApi.error(t('settings.hostParseFailed', { line }));
        return;
      }
      if (rawMode !== 'buffer-only' && rawMode !== 're-download') {
        messageApi.error(t('settings.hostModeInvalid', { host }));
        return;
      }
      next[host] = rawMode;
    }

    await saveSetting(
      { videoCaptureModeByHost: next },
      'videoCaptureModeByHost',
      t('settings.hostOverridesSaved')
    );
  };

  const handleSyncMediaIndex = async () => {
    try {
      const result = await syncMediaIndex();
      const errorText =
        result.errors.length > 0 ? t('settings.syncErrors', { count: result.errors.length }) : '';
      messageApi.success(
        t('settings.syncDone', {
          indexed: result.indexed,
          skipped: result.skippedExisting,
        }) + errorText
      );
    } catch (syncError) {
      const text = syncError instanceof Error ? syncError.message : t('settings.syncFailed');
      messageApi.error(text);
    }
  };

  const handleClearIndex = async () => {
    try {
      await clearMediaIndex();
      messageApi.success(t('settings.indexCleared'));
    } catch (clearError) {
      const text =
        clearError instanceof Error ? clearError.message : t('settings.clearIndexFailed');
      messageApi.error(text);
    }
  };

  const dataProfile = workspaceInfo?.profile ?? backendState?.profile;
  const dataHomePath = workspaceInfo?.dataHomePath ?? backendState?.dataHomePath;
  const markerTone =
    workspaceInfo?.markerError != null
      ? 'error'
      : workspaceInfo?.markerProfile == null
        ? 'warning'
        : workspaceInfo.markerProfile === dataProfile
          ? 'success'
          : 'error';
  const markerText =
    workspaceInfo?.markerError != null
      ? t('settings.markerReadFailed', { error: workspaceInfo.markerError })
      : workspaceInfo?.markerProfile == null
        ? t('settings.markerMissing')
        : workspaceInfo.markerProfile === dataProfile
          ? t('settings.markerMatches', { profile: workspaceInfo.markerProfile })
          : t('settings.markerMismatch', {
              marker: workspaceInfo.markerProfile,
              profile: dataProfile ?? '',
            });

  return (
    <>
      {contextHolder}
      {modalContextHolder}
      <Spin spinning={loading} tip={t('settings.loadingConfig')}>
        <SettingsTabs
          general={
            <>
              <DesktopSettingsCard notify={(kind, text) => messageApi[kind](text)} />
              <Card className="options-card" title={t('settings.appearance')}>
                <div className="status-row">
                  <Space direction="vertical" size={2}>
                    <Text strong>{t('settings.theme')}</Text>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      {t('settings.themeDescription')}
                    </Text>
                  </Space>
                  <Select
                    value={theme.mode}
                    onChange={(value: ThemeMode) => theme.changeTheme(value)}
                    style={{ width: 200 }}
                    options={[
                      { value: 'system', label: t('settings.theme.system') },
                      { value: 'light', label: t('settings.theme.light') },
                      { value: 'dark', label: t('settings.theme.dark') },
                    ]}
                  />
                </div>
                {I18N_COVERAGE_COMPLETE && (
                  <div className="status-row">
                    <Space direction="vertical" size={2}>
                      <Text strong>{t('settings.language')}</Text>
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        {t('settings.languageDescription')}
                      </Text>
                    </Space>
                    <Select
                      value={locale}
                      onChange={(value: Locale) => void changeLocale(value)}
                      style={{ width: 200 }}
                      options={[
                        { value: 'zh-CN', label: t('settings.language.zhCN') },
                        { value: 'en', label: t('settings.language.en') },
                      ]}
                    />
                  </div>
                )}
              </Card>
            </>
          }
          ai={<AiSettingsPane />}
          capture={
            <>
              <Card className="options-card" title={t('settings.videoCapture')}>
                <Form layout="vertical">
                  <Form.Item label={t('settings.enableVideoCapture')}>
                    <Switch
                      checked={config.captureVideos}
                      loading={saving.videoCapture}
                      onChange={handleVideoCaptureToggle}
                      checkedChildren={t('settings.on')}
                      unCheckedChildren={t('settings.off')}
                    />
                  </Form.Item>

                  <Form.Item
                    label={t('settings.maxVideoSize')}
                    extra={t('settings.maxVideoSizeExtra', {
                      min: MIN_VIDEO_SIZE_MB,
                      max: MAX_VIDEO_SIZE_MB,
                    })}
                  >
                    <InputNumber
                      min={MIN_VIDEO_SIZE_MB}
                      max={MAX_VIDEO_SIZE_MB}
                      step={10}
                      value={maxVideoSizeMb}
                      addonAfter="MB"
                      style={{ width: 200 }}
                      onChange={(value) =>
                        setMaxVideoSizeMb(
                          typeof value === 'number' ? value : DEFAULT_MAX_VIDEO_SIZE_MB
                        )
                      }
                      onBlur={handleMaxVideoSizeSave}
                      onPressEnter={handleMaxVideoSizeSave}
                    />
                  </Form.Item>
                </Form>
              </Card>
              <Card className="options-card" title={t('settings.videoCaptureAdvanced')}>
                <Paragraph type="secondary" style={{ marginBottom: 16 }}>
                  {t('settings.advancedDescription')}
                </Paragraph>
                <Form layout="vertical">
                  <Form.Item
                    label={t('settings.captureFormats')}
                    extra={t('settings.captureFormatsExtra')}
                  >
                    <Select
                      mode="multiple"
                      value={config.enabledVideoTypes}
                      options={VIDEO_TYPE_OPTIONS}
                      loading={saving.videoCapture}
                      onChange={(types) => void handleVideoFormatsChange(types)}
                      placeholder={t('settings.chooseOneFormat')}
                    />
                  </Form.Item>

                  <Form.Item
                    label={t('settings.defaultCaptureMode')}
                    extra={t('settings.defaultCaptureModeExtra')}
                  >
                    <Select
                      value={config.videoCaptureMode}
                      loading={saving.videoCapture}
                      onChange={(mode) =>
                        void handleVideoCaptureModeChange(mode as VideoCaptureMode)
                      }
                      options={[
                        { value: 're-download', label: t('settings.mode.redownload') },
                        { value: 'buffer-only', label: t('settings.mode.bufferOnly') },
                      ]}
                    />
                  </Form.Item>

                  <Form.Item
                    label={t('settings.hostOverrides')}
                    extra={t('settings.hostOverridesExtra')}
                  >
                    <Input.TextArea
                      rows={3}
                      value={videoModeHostDraft}
                      onChange={(event) => setVideoModeHostDraft(event.target.value)}
                      onBlur={() => void handleVideoModeHostSave()}
                      placeholder={'douyin.com=buffer-only\ndouyinvod.com=buffer-only'}
                    />
                  </Form.Item>

                  <Form.Item label={t('settings.fillGaps')} extra={t('settings.fillGapsExtra')}>
                    <Switch
                      checked={config.videoAssemblyFillGaps === true}
                      loading={saving.videoCapture}
                      onChange={(checked) => void handleFillGapsToggle(checked)}
                      checkedChildren={t('settings.on')}
                      unCheckedChildren={t('settings.off')}
                    />
                  </Form.Item>
                </Form>
              </Card>
            </>
          }
          storage={
            <>
              <MediaStorageCard
                info={mediaStorageInfo}
                saving={saving.mediaStorage}
                onRefresh={() => void refreshMediaStorageInfo()}
                onSave={saveMediaStoragePath}
                onRestart={() => api.backendRestart()}
              />
              <Card className="options-card" title={t('settings.dataProfile')}>
                {!workspaceInfo ? (
                  <Text type="secondary">{t('settings.profileUnavailable')}</Text>
                ) : (
                  <Space direction="vertical" size={6} className="full-width">
                    <div className="status-row">
                      <Text strong>{t('settings.profile')}</Text>
                      <Tag color={dataProfile === 'production' ? 'green' : 'orange'}>
                        {dataProfile ?? '—'}
                      </Tag>
                    </div>
                    <div className="status-row">
                      <Text strong>{t('settings.dataDirectory')}</Text>
                      <Text code>{dataHomePath ?? '—'}</Text>
                    </div>
                    <div className="status-row">
                      <Text strong>{t('settings.workspace')}</Text>
                      <Text code>{workspaceInfo.path}</Text>
                    </div>
                    <div className="status-row">
                      <Text strong>{t('settings.workspaceMarker')}</Text>
                      <Tag color={markerTone}>{markerText}</Tag>
                    </div>
                    <div className="status-row">
                      <Text strong>{t('settings.backendPort')}</Text>
                      <Text code>{backendState?.wsUrl ?? '—'}</Text>
                    </div>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      {t('settings.dataNamespaceHint')}
                    </Text>
                  </Space>
                )}
              </Card>
              <Card className="options-card" title={t('settings.workspace')}>
                {!workspaceInfo ? (
                  <Text type="secondary">{t('settings.workspaceUnavailable')}</Text>
                ) : (
                  <Space direction="vertical" size={4}>
                    <Text type="secondary">{t('settings.currentPath')}</Text>
                    <Text code>{workspaceInfo.path}</Text>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      {t('settings.workspacePathHint')}
                    </Text>
                  </Space>
                )}
              </Card>
              <Card
                className="options-card"
                title={t('settings.storageWorkspace')}
                extra={
                  <Button loading={workspaceLoading} onClick={() => void handleRefreshWorkspace()}>
                    {t('common.refresh')}
                  </Button>
                }
              >
                {!workspaceInfo ? (
                  <Alert
                    type="info"
                    showIcon
                    message={t('settings.backendNotConnected')}
                    description={t('settings.backendNotConnectedWorkspaceDesc')}
                  />
                ) : (
                  <Form layout="vertical">
                    <Form.Item label={t('settings.currentPath')}>
                      <Space.Compact className="full-width">
                        <Input readOnly value={workspaceInfo.path} />
                        <Button onClick={() => void handleCopyWorkspacePath(workspaceInfo.path)}>
                          {t('settings.copy')}
                        </Button>
                      </Space.Compact>
                    </Form.Item>

                    {workspaceInfo.pendingPath && (
                      <Alert
                        type="warning"
                        showIcon
                        style={{ marginBottom: 16 }}
                        message={t('settings.pendingPath', { path: workspaceInfo.pendingPath })}
                        description={t('settings.pendingPathDesc')}
                      />
                    )}

                    <Form.Item
                      label={t('settings.pathSource')}
                      extra={t('settings.defaultPath', { path: workspaceInfo.defaultPath })}
                    >
                      <Text>{t(WORKSPACE_SOURCE_LABELS[workspaceInfo.source])}</Text>
                    </Form.Item>

                    <Form.Item
                      label={t('settings.changeWorkspace')}
                      extra={
                        workspaceOverride
                          ? t('settings.workspaceOverrideHint')
                          : t('settings.workspaceInputHint')
                      }
                    >
                      <Space.Compact className="full-width">
                        <Input
                          value={workspaceDraft}
                          disabled={workspaceOverride}
                          placeholder={t('settings.workspaceExample')}
                          onChange={(event) => setWorkspaceDraft(event.target.value)}
                          onPressEnter={handleWorkspaceSave}
                        />
                        <Button
                          type="primary"
                          loading={saving.workspace}
                          disabled={
                            workspaceOverride ||
                            !workspaceDraft.trim() ||
                            workspaceDraft.trim() === workspaceInfo.path
                          }
                          onClick={handleWorkspaceSave}
                        >
                          {t('common.save')}
                        </Button>
                      </Space.Compact>
                    </Form.Item>

                    {workspaceOverride && (
                      <Alert
                        type="info"
                        showIcon
                        message={t('settings.workspaceFromStartup')}
                        description={t('settings.workspaceFromStartupDesc')}
                      />
                    )}
                  </Form>
                )}
              </Card>
              <Card className="options-card" title={t('settings.mediaIndex')}>
                <div className="status-row">
                  <Space direction="vertical" size={2}>
                    <Text strong>{t('settings.originalMediaIndex')}</Text>
                    <Badge
                      status={serviceStatus.vfsConnected ? 'success' : 'error'}
                      text={
                        serviceStatus.vfsConnected
                          ? t('shell.vfsConnected')
                          : t('shell.vfsDisconnected')
                      }
                    />
                  </Space>
                  <Space>
                    <Popconfirm
                      title={t('settings.clearIndex')}
                      description={t('settings.clearIndexContent')}
                      onConfirm={() => void handleClearIndex()}
                      okText={t('settings.clear')}
                      cancelText={t('common.cancel')}
                    >
                      <Button
                        danger
                        loading={saving.clearIndex}
                        disabled={!serviceStatus.vfsConnected}
                      >
                        {t('settings.clearIndexAction')}
                      </Button>
                    </Popconfirm>
                    <Button
                      type="primary"
                      loading={saving.syncBlobsToIndex}
                      disabled={!serviceStatus.vfsConnected}
                      onClick={() => void handleSyncMediaIndex()}
                    >
                      {t('settings.syncBlobs')}
                    </Button>
                  </Space>
                </div>
              </Card>
            </>
          }
          diagnostics={
            <>
              <Card
                className="options-card"
                title={t('settings.serviceStatus')}
                extra={
                  <Button onClick={() => void refreshAll()}>{t('settings.refreshAll')}</Button>
                }
              >
                <Row gutter={[16, 16]}>
                  <Col xs={24} md={12}>
                    <div className="status-row">
                      <Space direction="vertical" size={2}>
                        <Text strong>VFS WebSocket</Text>
                        <Badge
                          status={serviceStatus.vfsConnected ? 'success' : 'error'}
                          text={
                            serviceStatus.vfsConnected
                              ? t('settings.connected')
                              : t('settings.disconnected')
                          }
                        />
                      </Space>
                      <Button
                        loading={saving.vfsReconnect}
                        onClick={() => void reconnectVfsService()}
                      >
                        {t('settings.reconnectVfs')}
                      </Button>
                    </div>
                  </Col>
                </Row>
              </Card>
              <DiagnosticsCard />
            </>
          }
        />
      </Spin>
    </>
  );
}

interface DesktopSettingsCardProps {
  notify: (kind: 'success' | 'error', text: string) => void;
}

function DesktopSettingsCard({ notify }: DesktopSettingsCardProps) {
  const { t } = useI18n();
  const [profile, setProfile] = useState<'shared' | 'isolated'>('shared');
  const [agentPartition, setAgentPartition] = useState('');
  const [launchAtLogin, setLaunchAtLogin] = useState(false);
  const [searchEngine, setSearchEngine] = useState<SearchEngineId>('google');
  const [backend, setBackend] = useState<BackendState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void api
      .sessionGetInfo()
      .then((info: SessionInfo | null) => {
        if (cancelled || !info) return;
        setProfile(info.profile);
        setAgentPartition(info.agentPartition);
      })
      .catch(() => undefined);
    void api
      .appGetPreferences()
      .then((prefs) => {
        if (cancelled || !prefs) return;
        setLaunchAtLogin(prefs.launchAtLogin === true);
        setSearchEngine(prefs.searchEngine ?? 'google');
      })
      .catch(() => undefined);
    void api
      .backendGetState()
      .then((state) => {
        if (!cancelled) setBackend(state);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useDesktopEvent(api.onBackendState, setBackend);

  const changeProfile = async (next: 'shared' | 'isolated') => {
    setBusy('profile');
    try {
      const result = await api.sessionSetProfile(next);
      if (result?.ok && result.info) {
        setProfile(result.info.profile);
        setAgentPartition(result.info.agentPartition);
        notify(
          'success',
          next === 'shared' ? t('settings.switchedShared') : t('settings.switchedIsolated')
        );
      } else {
        notify('error', result?.error || t('settings.sessionSwitchFailed'));
      }
    } catch (error) {
      notify('error', String(error));
    } finally {
      setBusy(null);
    }
  };

  const clearLogin = async () => {
    if (!window.confirm(t('settings.clearLoginConfirm'))) return;
    setBusy('clear');
    try {
      const result = await api.clearSiteData();
      if (result?.ok) notify('success', t('settings.sharedLoginCleared'));
      else notify('error', result?.error || t('settings.clearFailed'));
    } catch (error) {
      notify('error', String(error));
    } finally {
      setBusy(null);
    }
  };

  const toggleLaunchAtLogin = async (enabled: boolean) => {
    setLaunchAtLogin(enabled);
    try {
      const result = await api.appSetLaunchAtLogin(enabled);
      if (!result?.ok) {
        setLaunchAtLogin(!enabled);
        notify('error', result?.error || t('settings.launchAtLoginFailed'));
      }
    } catch (error) {
      setLaunchAtLogin(!enabled);
      notify('error', String(error));
    }
  };

  const changeSearchEngine = async (engine: SearchEngineId) => {
    const previous = searchEngine;
    setSearchEngine(engine);
    try {
      const result = await api.omniboxSetSearchEngine(engine);
      if (result?.ok) notify('success', t('settings.searchEngineSaved'));
      else {
        setSearchEngine(previous);
        notify('error', result?.error || t('settings.searchEngineSaveFailed'));
      }
    } catch (error) {
      setSearchEngine(previous);
      notify('error', String(error));
    }
  };

  const clearBrowsingHistory = async () => {
    if (!window.confirm(t('settings.clearHistoryConfirm'))) return;
    setBusy('history');
    try {
      const result = await api.omniboxClearHistory();
      if (result?.ok) notify('success', t('settings.historyCleared'));
      else notify('error', result?.error || t('settings.historyClearFailed'));
    } catch (error) {
      notify('error', String(error));
    } finally {
      setBusy(null);
    }
  };

  const restartBackend = async () => {
    setBusy('backend');
    try {
      const result = await api.backendRestart();
      setBackend(result?.state ?? null);
      notify(
        result?.ok ? 'success' : 'error',
        result?.ok ? t('settings.backendRestarted') : t('settings.restartFailed')
      );
    } catch (error) {
      notify('error', String(error));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="options-card" title={t('settings.desktop')}>
      <Space direction="vertical" size="middle" className="full-width">
        <div className="status-row">
          <Space direction="vertical" size={2}>
            <Text strong>{t('settings.session')}</Text>
            <Text type="secondary" style={{ fontSize: 12 }}>
              {t('settings.sessionDescription')}
            </Text>
          </Space>
          <Space>
            <Button
              type={profile === 'shared' ? 'primary' : 'default'}
              loading={busy === 'profile'}
              onClick={() => void changeProfile('shared')}
            >
              {t('settings.sharedLogin')}
            </Button>
            <Button
              type={profile === 'isolated' ? 'primary' : 'default'}
              loading={busy === 'profile'}
              onClick={() => void changeProfile('isolated')}
            >
              {t('settings.isolatedSession')}
            </Button>
          </Space>
        </div>
        <div className="status-row">
          <Text code>{agentPartition || '—'}</Text>
          <Button danger loading={busy === 'clear'} onClick={() => void clearLogin()}>
            {t('settings.clearSharedLogin')}
          </Button>
        </div>
        <div className="status-row">
          <Text strong>{t('settings.launchAtLogin')}</Text>
          <Switch
            checked={launchAtLogin}
            onChange={(checked) => void toggleLaunchAtLogin(checked)}
          />
        </div>
        <div className="status-row">
          <Space direction="vertical" size={2}>
            <Text strong>{t('settings.searchEngine')}</Text>
            <Text type="secondary" style={{ fontSize: 12 }}>
              {t('settings.searchEngineDescription')}
            </Text>
          </Space>
          <Select
            value={searchEngine}
            options={SEARCH_ENGINE_OPTIONS.map((option) => ({
              value: option.value,
              label: t(option.labelKey),
            }))}
            style={{ width: 140 }}
            onChange={(value) => void changeSearchEngine(value as SearchEngineId)}
          />
        </div>
        <div className="status-row">
          <Space direction="vertical" size={2}>
            <Text strong>{t('settings.browsingHistory')}</Text>
            <Text type="secondary" style={{ fontSize: 12 }}>
              {t('settings.browsingHistoryDescription')}
            </Text>
          </Space>
          <Button danger loading={busy === 'history'} onClick={() => void clearBrowsingHistory()}>
            {t('settings.clearBrowsingHistory')}
          </Button>
        </div>
        <div className="status-row">
          <Space direction="vertical" size={2}>
            <Text strong>{t('settings.backend')}</Text>
            <Text type="secondary" style={{ fontSize: 12 }}>
              {formatBackendState(backend, t)}
            </Text>
          </Space>
          <Button loading={busy === 'backend'} onClick={() => void restartBackend()}>
            {t('settings.restartBackend')}
          </Button>
        </div>
      </Space>
    </Card>
  );
}

const DIAGNOSTICS_CRASH_PREVIEW = 5;

function crashSummary(crash: CrashRecordView): string {
  const head = `${crash.ts} · ${crash.processRole}/${crash.kind}`;
  if (crash.errorName && crash.message) return `${head} · ${crash.errorName}: ${crash.message}`;
  if (crash.message) return `${head} · ${crash.message}`;
  if (crash.reason) {
    return `${head} · ${crash.reason}${crash.exitCode != null ? ` (exit ${crash.exitCode})` : ''}`;
  }
  return head;
}

function buildDiagnosticsClipboardText(report: DiagnosticsReport, t: Translator): string {
  const lines: string[] = [
    `${t('settings.diagnostics.appVersion')}: ${report.appVersion}`,
    `${t('settings.diagnostics.runtime')}: electron ${report.electron} · node ${report.node} · chrome ${report.chrome}`,
    `${t('settings.diagnostics.arch')}: ${report.arch}`,
    `${t('settings.diagnostics.profile')}: ${report.profile}`,
    `${t('settings.diagnostics.dataHome')}: ${report.dataHomePath}`,
    `${t('settings.diagnostics.workspace')}: ${report.workspacePath ?? '—'}`,
    `${t('settings.diagnostics.logsDir')}: ${report.logsDir}`,
    `${t('settings.serviceStatus')}: ${formatBackendState(report.backendState, t)}`,
    '',
    `${t('settings.diagnostics.recentErrors')}:`,
  ];
  if (report.recentCrashes.length === 0) {
    lines.push(`  ${t('settings.diagnostics.recentErrorsEmpty')}`);
  } else {
    for (const crash of report.recentCrashes) {
      lines.push(`  ${crashSummary(crash)}`);
      if (crash.stack) lines.push(`    ${crash.stack.replace(/\n/gm, '\n    ')}`);
    }
  }
  return lines.join('\n');
}

function DiagnosticsCard() {
  const { t } = useI18n();
  const [messageApi, contextHolder] = message.useMessage();
  const [report, setReport] = useState<DiagnosticsReport | null>(null);
  const [expanded, setExpanded] = useState(false);

  const refresh = useCallback(() => {
    void api
      .getDiagnostics()
      .then(setReport)
      .catch(() => setReport(null));
  }, []);

  useEffect(refresh, [refresh]);

  const copyReport = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(buildDiagnosticsClipboardText(report, t));
      messageApi.success(t('settings.diagnostics.copied'));
    } catch {
      messageApi.error(t('settings.copyFailed'));
    }
  };

  const openLogs = async () => {
    const result = await api.openLogsDir();
    if (!result.ok) {
      messageApi.error(result.error ?? t('settings.copyFailed'));
    }
  };

  const crashes = report?.recentCrashes ?? [];
  const shownCrashes = expanded ? crashes : crashes.slice(0, DIAGNOSTICS_CRASH_PREVIEW);

  return (
    <Card
      className="options-card"
      title={t('settings.tab.diagnostics')}
      extra={
        <Space>
          <Button size="small" onClick={refresh}>
            {t('settings.refreshAll')}
          </Button>
          <Button size="small" onClick={() => void openLogs()} disabled={!report}>
            {t('settings.diagnostics.openLogs')}
          </Button>
          <Button size="small" type="primary" onClick={() => void copyReport()} disabled={!report}>
            {t('settings.diagnostics.copyReport')}
          </Button>
        </Space>
      }
    >
      {contextHolder}
      <Descriptions
        size="small"
        column={1}
        colon={false}
        labelStyle={{ width: 140 }}
        items={[
          {
            key: 'appVersion',
            label: t('settings.diagnostics.appVersion'),
            children: report?.appVersion ?? '—',
          },
          {
            key: 'runtime',
            label: t('settings.diagnostics.runtime'),
            children: report
              ? `electron ${report.electron} · node ${report.node} · chrome ${report.chrome}`
              : '—',
          },
          {
            key: 'arch',
            label: t('settings.diagnostics.arch'),
            children: report?.arch ?? '—',
          },
          {
            key: 'profile',
            label: t('settings.diagnostics.profile'),
            children: report?.profile ?? '—',
          },
          {
            key: 'dataHome',
            label: t('settings.diagnostics.dataHome'),
            children: report?.dataHomePath ?? '—',
          },
          {
            key: 'workspace',
            label: t('settings.diagnostics.workspace'),
            children: report?.workspacePath ?? '—',
          },
          {
            key: 'logsDir',
            label: t('settings.diagnostics.logsDir'),
            children: report?.logsDir ?? '—',
          },
        ]}
      />
      <div style={{ marginTop: 12 }}>
        <Text strong>{t('settings.diagnostics.recentErrors')}</Text>
        {crashes.length === 0 ? (
          <div>
            <Text type="secondary">{t('settings.diagnostics.recentErrorsEmpty')}</Text>
          </div>
        ) : (
          <Space direction="vertical" size={4} style={{ width: '100%', marginTop: 4 }}>
            {shownCrashes.map((crash, index) => (
              <Paragraph
                key={`${crash.ts}-${index}`}
                type="secondary"
                style={{ marginBottom: 0, whiteSpace: 'pre-wrap', fontSize: 12 }}
              >
                {crashSummary(crash)}
              </Paragraph>
            ))}
            {crashes.length > DIAGNOSTICS_CRASH_PREVIEW && (
              <Button
                size="small"
                type="link"
                style={{ paddingInline: 0 }}
                onClick={() => setExpanded((value) => !value)}
              >
                {expanded ? t('settings.diagnostics.showLess') : t('settings.diagnostics.showMore')}
              </Button>
            )}
          </Space>
        )}
      </div>
    </Card>
  );
}
