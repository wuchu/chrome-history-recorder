import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Col,
  Collapse,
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
import type { BackendState, SearchEngineId, SessionInfo } from '../../bridge/types';
import { ConsolePage } from '../../console/ConsolePage';
import { useConsoleData } from '../../console/hooks/useConsoleData';
import { useDesktopTheme, type ThemeMode } from '../../theme';
import {
  DEFAULT_MAX_VIDEO_SIZE,
  MAX_VIDEO_SIZE_LIMIT,
  MIN_VIDEO_SIZE_LIMIT,
  SUPPORTED_VIDEO_MIME_TYPES,
  type ExtensionConfig,
  type VideoCaptureMode,
  type WorkspaceConfigInfo,
} from '../../console/types';

const api = window.desktop;
const { Text, Paragraph } = Typography;

const LANGUAGE_OPTIONS = [
  { value: 'zh-CN', label: '中文' },
  { value: 'en-US', label: 'English' },
];

const WORKSPACE_SOURCE_LABELS: Record<WorkspaceConfigInfo['source'], string> = {
  cli: '启动参数 (--workspace)',
  env: '环境变量 (VFS_WORKSPACE)',
  config: 'launcher 配置',
  default: '默认值',
};

const VIDEO_TYPE_OPTIONS = SUPPORTED_VIDEO_MIME_TYPES.map((type) => ({
  value: type,
  label: type,
}));

const SEARCH_ENGINE_OPTIONS: Array<{ value: SearchEngineId; label: string }> = [
  { value: 'google', label: 'Google' },
  { value: 'bing', label: 'Bing' },
  { value: 'duckduckgo', label: 'DuckDuckGo' },
  { value: 'baidu', label: '百度' },
];

const MIN_VIDEO_SIZE_MB = MIN_VIDEO_SIZE_LIMIT / (1024 * 1024);
const MAX_VIDEO_SIZE_MB = MAX_VIDEO_SIZE_LIMIT / (1024 * 1024);
const DEFAULT_MAX_VIDEO_SIZE_MB = DEFAULT_MAX_VIDEO_SIZE / (1024 * 1024);

const BACKEND_STATUS_LABELS: Record<string, string> = {
  stopped: '已停止',
  starting: '启动中…',
  running: '运行中',
  unavailable: '不可用',
  restarting: '重启中…',
};

function formatModelSize(size?: number): string | undefined {
  if (!size) return undefined;
  if (size < 1024 * 1024 * 1024) return `${(size / 1024 / 1024).toFixed(0)} MB`;
  return `${(size / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

function formatBackendState(state: BackendState | null): string {
  if (!state) return '后端不可用';
  return [BACKEND_STATUS_LABELS[state.status] || state.status, state.workspacePath, state.error]
    .filter(Boolean)
    .join(' · ');
}

export function SettingsPage() {
  return (
    <ConsolePage>
      <SettingsSurface />
    </ConsolePage>
  );
}

function SettingsSurface() {
  const [messageApi, contextHolder] = message.useMessage();
  const [modal, modalContextHolder] = Modal.useModal();
  const theme = useDesktopTheme();
  const {
    config,
    serviceStatus,
    ollamaModels,
    workspaceInfo,
    workspaceLoading,
    loading,
    saving,
    error,
    refreshAll,
    refreshOllamaModels,
    refreshOllamaHealth,
    reconnectVfsService,
    saveConfig,
    syncMediaIndex,
    clearMediaIndex,
    refreshWorkspaceConfig,
    saveWorkspacePath,
  } = useConsoleData();

  const [endpointDraft, setEndpointDraft] = useState(config.ollamaEndpoint);
  const [maxVideoSizeMb, setMaxVideoSizeMb] = useState<number>(DEFAULT_MAX_VIDEO_SIZE_MB);
  const [videoModeHostDraft, setVideoModeHostDraft] = useState('');
  const [ollamaConcurrencyDraft, setOllamaConcurrencyDraft] = useState<number>(
    config.ollamaMaxConcurrency
  );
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
    setEndpointDraft(config.ollamaEndpoint);
  }, [config.ollamaEndpoint]);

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
    setOllamaConcurrencyDraft(config.ollamaMaxConcurrency);
  }, [config.ollamaMaxConcurrency]);

  useEffect(() => {
    setWorkspaceDraft(workspaceInfo?.pendingPath ?? workspaceInfo?.path ?? '');
  }, [workspaceInfo]);

  useEffect(() => {
    if (error) messageApi.error(error);
  }, [error, messageApi]);

  const workspaceOverride = workspaceInfo?.source === 'cli' || workspaceInfo?.source === 'env';

  const configuredModelAvailable = useMemo(() => {
    if (ollamaModels.length === 0) return true;
    if (!config.visionModel) return false;
    return ollamaModels.some((model) => model.name === config.visionModel);
  }, [config.visionModel, ollamaModels]);

  const saveSetting = async (
    updates: Partial<ExtensionConfig>,
    key: string,
    successText: string
  ) => {
    await saveConfig(updates, key);
    messageApi.success(successText);
  };

  const handleEndpointSave = async () => {
    const nextEndpoint = endpointDraft.trim();
    if (!nextEndpoint || nextEndpoint === config.ollamaEndpoint) return;
    await saveSetting({ ollamaEndpoint: nextEndpoint }, 'ollamaEndpoint', 'Ollama 地址已保存');
    await refreshOllamaHealth();
  };

  const handleOllamaConcurrencySave = async () => {
    const value = Math.floor(ollamaConcurrencyDraft);
    if (!Number.isFinite(value) || value < 1 || value > 8) {
      messageApi.error('Chat 最大并发数需在 1–8 之间');
      setOllamaConcurrencyDraft(config.ollamaMaxConcurrency);
      return;
    }
    if (value === config.ollamaMaxConcurrency) return;
    await saveSetting({ ollamaMaxConcurrency: value }, 'ollamaMaxConcurrency', 'Chat 并发数已保存');
  };

  const handleRefreshModels = async () => {
    try {
      await refreshOllamaModels();
      messageApi.success('模型列表已刷新');
    } catch (refreshError) {
      const text = refreshError instanceof Error ? refreshError.message : '刷新模型失败';
      messageApi.error(text);
    }
  };

  const handleRefreshWorkspace = async () => {
    try {
      await refreshWorkspaceConfig();
      messageApi.success('工作区信息已刷新');
    } catch (refreshError) {
      const text = refreshError instanceof Error ? refreshError.message : '刷新工作区信息失败';
      messageApi.error(text);
    }
  };

  const handleCopyWorkspacePath = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      messageApi.success('路径已复制');
    } catch {
      messageApi.error('复制失败，请手动选择路径');
    }
  };

  const handleWorkspaceSave = () => {
    if (!workspaceInfo) return;
    const nextPath = workspaceDraft.trim();
    if (!nextPath || nextPath === workspaceInfo.path) return;

    modal.confirm({
      title: '更改工作区路径',
      content: (
        <Space direction="vertical" size={6}>
          <Text>保存后需要重启后端进程才会切换工作区。</Text>
          <Text type="secondary">
            如果新目录为空，应用会把它初始化为全新的工作区，Ollama 等配置回到默认值。
          </Text>
          <Text type="secondary">
            当前工作区 {workspaceInfo.path} 的数据和配置会原地保留，不会被移动或删除。
          </Text>
        </Space>
      ),
      okText: '保存',
      cancelText: '取消',
      onOk: async () => {
        try {
          await saveWorkspacePath(nextPath);
          messageApi.success('工作区路径已保存，重启后端后生效');
        } catch (saveError) {
          messageApi.error(saveError instanceof Error ? saveError.message : '保存工作区路径失败');
        }
      },
    });
  };

  const handleModelChange = async (visionModel: string) => {
    await saveSetting({ visionModel }, 'visionModel', `模型已切换为 ${visionModel}`);
  };

  const handleVideoCaptureToggle = async (checked: boolean) => {
    await saveSetting(
      { captureVideos: checked },
      'videoCapture',
      checked ? '已开启视频捕获' : '已关闭视频捕获'
    );
  };

  const handleMaxVideoSizeSave = async () => {
    const value = Math.floor(maxVideoSizeMb);
    if (!Number.isFinite(value) || value < MIN_VIDEO_SIZE_MB || value > MAX_VIDEO_SIZE_MB) {
      messageApi.error(`视频大小上限需在 ${MIN_VIDEO_SIZE_MB}–${MAX_VIDEO_SIZE_MB} MB 之间`);
      setMaxVideoSizeMb(Math.round(config.maxVideoSize / (1024 * 1024)));
      return;
    }

    if (value * 1024 * 1024 === config.maxVideoSize) return;
    await saveSetting({ maxVideoSize: value * 1024 * 1024 }, 'videoCapture', '视频大小上限已保存');
  };

  const handleVideoFormatsChange = async (types: string[]) => {
    if (types.length === 0) {
      messageApi.warning('至少保留一种视频格式');
      return;
    }
    await saveSetting({ enabledVideoTypes: types }, 'videoCapture', '视频格式已保存');
  };

  const handleVideoCaptureModeChange = async (mode: VideoCaptureMode) => {
    await saveSetting({ videoCaptureMode: mode }, 'videoCaptureMode', '视频捕获模式已保存');
  };

  const handleFillGapsToggle = async (checked: boolean) => {
    await saveSetting(
      { videoAssemblyFillGaps: checked },
      'videoAssemblyFillGaps',
      checked ? '已开启缺失区间补齐' : '已关闭缺失区间补齐'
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
        messageApi.error(`无法解析站点覆盖：${line}`);
        return;
      }
      if (rawMode !== 'buffer-only' && rawMode !== 're-download') {
        messageApi.error(`站点 ${host} 的模式必须是 buffer-only 或 re-download`);
        return;
      }
      next[host] = rawMode;
    }

    await saveSetting({ videoCaptureModeByHost: next }, 'videoCaptureModeByHost', '站点覆盖已保存');
  };

  const handleSyncMediaIndex = async () => {
    try {
      const result = await syncMediaIndex();
      const errorText = result.errors.length > 0 ? `，错误 ${result.errors.length} 个` : '';
      messageApi.success(
        `同步完成：新增 ${result.indexed} 个，跳过已存在 ${result.skippedExisting} 个${errorText}`
      );
    } catch (syncError) {
      const text = syncError instanceof Error ? syncError.message : '同步媒体索引失败';
      messageApi.error(text);
    }
  };

  const handleClearIndex = async () => {
    try {
      await clearMediaIndex();
      messageApi.success('索引已清空，可以点击"同步原始媒体到索引"重新建立索引');
    } catch (clearError) {
      const text = clearError instanceof Error ? clearError.message : '清空索引失败';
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
      ? `标记读取失败：${workspaceInfo.markerError}`
      : workspaceInfo?.markerProfile == null
        ? '未标记（开发/测试工作区必须有标记）'
        : workspaceInfo.markerProfile === dataProfile
          ? `已标记为 ${workspaceInfo.markerProfile}`
          : `标记为 ${workspaceInfo.markerProfile}，与当前 ${dataProfile} 不一致`;

  return (
    <>
      {contextHolder}
      {modalContextHolder}
      <Spin spinning={loading} tip="加载配置中...">
        <Space direction="vertical" size="large" className="full-width">
          <DesktopSettingsCard notify={(kind, text) => messageApi[kind](text)} />
          <Card className="options-card" title="数据与 Profile">
            {!workspaceInfo ? (
              <Text type="secondary">未连接后端，无法读取 profile 信息。</Text>
            ) : (
              <Space direction="vertical" size={6} className="full-width">
                <div className="status-row">
                  <Text strong>Profile</Text>
                  <Tag color={dataProfile === 'production' ? 'green' : 'orange'}>
                    {dataProfile ?? '—'}
                  </Tag>
                </div>
                <div className="status-row">
                  <Text strong>数据目录</Text>
                  <Text code>{dataHomePath ?? '—'}</Text>
                </div>
                <div className="status-row">
                  <Text strong>工作区</Text>
                  <Text code>{workspaceInfo.path}</Text>
                </div>
                <div className="status-row">
                  <Text strong>工作区标记</Text>
                  <Tag color={markerTone}>{markerText}</Tag>
                </div>
                <div className="status-row">
                  <Text strong>后端端口</Text>
                  <Text code>{backendState?.wsUrl ?? '—'}</Text>
                </div>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  开发与真实数据使用不同的目录、端口和存储命名空间；开发构建只连接 development
                  后端。
                </Text>
              </Space>
            )}
          </Card>
          <Card className="options-card" title="视频捕获">
            <Form layout="vertical">
              <Form.Item label="启用视频捕获">
                <Switch
                  checked={config.captureVideos}
                  loading={saving.videoCapture}
                  onChange={handleVideoCaptureToggle}
                  checkedChildren="开启"
                  unCheckedChildren="关闭"
                />
              </Form.Item>

              <Form.Item
                label="单个视频大小上限"
                extra={`范围 ${MIN_VIDEO_SIZE_MB}–${MAX_VIDEO_SIZE_MB} MB。超过上限的视频会被跳过。`}
              >
                <InputNumber
                  min={MIN_VIDEO_SIZE_MB}
                  max={MAX_VIDEO_SIZE_MB}
                  step={10}
                  value={maxVideoSizeMb}
                  addonAfter="MB"
                  style={{ width: 200 }}
                  onChange={(value) =>
                    setMaxVideoSizeMb(typeof value === 'number' ? value : DEFAULT_MAX_VIDEO_SIZE_MB)
                  }
                  onBlur={handleMaxVideoSizeSave}
                  onPressEnter={handleMaxVideoSizeSave}
                />
              </Form.Item>
            </Form>
          </Card>

          <Card className="options-card" title="Ollama 设置">
            <div className="status-row" style={{ marginBottom: 16 }}>
              <Space direction="vertical" size={2}>
                <Text strong>Ollama 状态</Text>
                <Badge
                  status={serviceStatus.ollamaAvailable ? 'success' : 'error'}
                  text={serviceStatus.ollamaAvailable ? '可用' : '不可用'}
                />
              </Space>
              <Button loading={saving.ollamaHealth} onClick={() => void refreshOllamaHealth()}>
                检查 Ollama
              </Button>
            </div>

            <Form layout="vertical">
              <Form.Item
                label="Ollama 地址"
                extra="修改后失焦或按 Enter 保存，并用于后续健康检查和分类请求。"
              >
                <Input.Search
                  value={endpointDraft}
                  enterButton="保存"
                  loading={saving.ollamaEndpoint}
                  placeholder="http://localhost:11434"
                  onChange={(event) => setEndpointDraft(event.target.value)}
                  onBlur={() => void handleEndpointSave()}
                  onSearch={() => void handleEndpointSave()}
                />
              </Form.Item>

              <Form.Item
                label="视觉模型"
                validateStatus={
                  config.visionModel && !configuredModelAvailable ? 'warning' : undefined
                }
                help={
                  config.visionModel && !configuredModelAvailable
                    ? `当前配置的模型 ${config.visionModel} 不在已发现的 Ollama 模型中`
                    : undefined
                }
                extra="选择后立即保存。刷新模型只更新列表，不会覆盖当前选择。"
              >
                <Space.Compact className="full-width">
                  <Select
                    className="full-width"
                    showSearch
                    placeholder={!config.visionModel ? '请选择模型' : undefined}
                    value={config.visionModel}
                    loading={saving.visionModel}
                    onChange={(value) => void handleModelChange(value)}
                    optionFilterProp="label"
                    options={[
                      ...(config.visionModel && !configuredModelAvailable
                        ? [{ value: config.visionModel, label: config.visionModel }]
                        : []),
                      ...ollamaModels.map((model) => ({
                        value: model.name,
                        label: model.name,
                        title: model.name,
                      })),
                    ]}
                    optionRender={(option) => {
                      const model = ollamaModels.find((item) => item.name === option.value);
                      const detail = model
                        ? [
                            model.parameterSize,
                            model.quantizationLevel,
                            formatModelSize(model.size),
                          ]
                            .filter(Boolean)
                            .join(' · ')
                        : '当前配置值';
                      return (
                        <Space direction="vertical" size={0}>
                          <span>{option.label}</span>
                          {detail && <span className="model-option-meta">{detail}</span>}
                        </Space>
                      );
                    }}
                  />
                  <Button onClick={() => void handleRefreshModels()}>刷新模型</Button>
                </Space.Compact>
              </Form.Item>

              <Form.Item label="输出语言">
                <Select
                  value={config.language}
                  options={LANGUAGE_OPTIONS}
                  onChange={(language) =>
                    void saveSetting({ language }, 'config', '语言设置已保存')
                  }
                />
              </Form.Item>

              <Form.Item
                label="Chat 最大并发数"
                extra="仅限制 /api/chat 请求；健康检查和模型列表不受此限制。范围 1–8，默认 1。修改后失焦或按 Enter 保存。"
              >
                <InputNumber
                  min={1}
                  max={8}
                  value={ollamaConcurrencyDraft}
                  addonAfter="并发"
                  aria-label="Ollama Chat 最大并发数"
                  style={{ width: 200 }}
                  onChange={(value) =>
                    setOllamaConcurrencyDraft(
                      typeof value === 'number' ? value : config.ollamaMaxConcurrency
                    )
                  }
                  onBlur={() => void handleOllamaConcurrencySave()}
                  onPressEnter={() => void handleOllamaConcurrencySave()}
                />
              </Form.Item>
            </Form>
          </Card>

          <Card className="options-card" title="外观">
            <div className="status-row">
              <Space direction="vertical" size={2}>
                <Text strong>主题</Text>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  跟随系统，或固定为亮色 / 暗色。设置会应用到窗口、媒体库、标签、任务与聊天。
                </Text>
              </Space>
              <Select
                value={theme.mode}
                onChange={(value: ThemeMode) => theme.changeTheme(value)}
                style={{ width: 160 }}
                options={[
                  { value: 'system', label: '主题：跟随系统' },
                  { value: 'light', label: '主题：亮色' },
                  { value: 'dark', label: '主题：暗色' },
                ]}
              />
            </div>
          </Card>

          <Card className="options-card" title="工作区">
            {!workspaceInfo ? (
              <Text type="secondary">未连接后端，无法读取工作区路径。</Text>
            ) : (
              <Space direction="vertical" size={4}>
                <Text type="secondary">当前路径</Text>
                <Text code>{workspaceInfo.path}</Text>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  修改路径请展开下方「高级与诊断」；保存后需要重启后端才会生效。
                </Text>
              </Space>
            )}
          </Card>

          <Collapse
            ghost
            items={[
              {
                key: 'advanced',
                label: '高级与诊断',
                children: (
                  <Space direction="vertical" size="large" className="full-width">
                    <Card
                      className="options-card"
                      title="服务状态"
                      extra={<Button onClick={() => void refreshAll()}>全部刷新</Button>}
                    >
                      <Row gutter={[16, 16]}>
                        <Col xs={24} md={12}>
                          <div className="status-row">
                            <Space direction="vertical" size={2}>
                              <Text strong>VFS WebSocket</Text>
                              <Badge
                                status={serviceStatus.vfsConnected ? 'success' : 'error'}
                                text={serviceStatus.vfsConnected ? '已连接' : '未连接'}
                              />
                            </Space>
                            <Button
                              loading={saving.vfsReconnect}
                              onClick={() => void reconnectVfsService()}
                            >
                              重连 VFS
                            </Button>
                          </div>
                        </Col>
                      </Row>
                    </Card>

                    <Card className="options-card" title="媒体索引维护">
                      <div className="status-row">
                        <Space direction="vertical" size={2}>
                          <Text strong>原始媒体索引</Text>
                          <Badge
                            status={serviceStatus.vfsConnected ? 'success' : 'error'}
                            text={serviceStatus.vfsConnected ? 'VFS 已连接' : 'VFS 未连接'}
                          />
                        </Space>
                        <Space>
                          <Popconfirm
                            title="清空索引"
                            description="确定要清空所有索引吗？物理文件不会被删除，你可以随后重新同步。"
                            onConfirm={() => void handleClearIndex()}
                            okText="清空"
                            cancelText="取消"
                          >
                            <Button
                              danger
                              loading={saving.clearIndex}
                              disabled={!serviceStatus.vfsConnected}
                            >
                              清空索引
                            </Button>
                          </Popconfirm>
                          <Button
                            type="primary"
                            loading={saving.syncBlobsToIndex}
                            disabled={!serviceStatus.vfsConnected}
                            onClick={() => void handleSyncMediaIndex()}
                          >
                            同步原始媒体到索引
                          </Button>
                        </Space>
                      </div>
                    </Card>

                    <Card
                      className="options-card"
                      title="存储与工作空间"
                      extra={
                        <Button
                          loading={workspaceLoading}
                          onClick={() => void handleRefreshWorkspace()}
                        >
                          刷新
                        </Button>
                      }
                    >
                      {!workspaceInfo ? (
                        <Alert
                          type="info"
                          showIcon
                          message="未连接后端"
                          description="连接后端后可以查看和修改 VFS 工作区路径。"
                        />
                      ) : (
                        <Form layout="vertical">
                          <Form.Item label="当前路径">
                            <Space.Compact className="full-width">
                              <Input readOnly value={workspaceInfo.path} />
                              <Button
                                onClick={() => void handleCopyWorkspacePath(workspaceInfo.path)}
                              >
                                复制
                              </Button>
                            </Space.Compact>
                          </Form.Item>

                          {workspaceInfo.pendingPath && (
                            <Alert
                              type="warning"
                              showIcon
                              style={{ marginBottom: 16 }}
                              message={`待生效路径：${workspaceInfo.pendingPath}`}
                              description="重启后端进程后才会切换；当前仍写入上面的当前路径。"
                            />
                          )}

                          <Form.Item
                            label="路径来源"
                            extra={`默认路径：${workspaceInfo.defaultPath}`}
                          >
                            <Text>{WORKSPACE_SOURCE_LABELS[workspaceInfo.source]}</Text>
                          </Form.Item>

                          <Form.Item
                            label="更改工作区"
                            extra={
                              workspaceOverride
                                ? '当前路径由启动参数或环境变量指定，修改设置不会生效。'
                                : '输入绝对路径。保存后需要重启后端才会生效；旧工作区的数据不会被移动或删除。'
                            }
                          >
                            <Space.Compact className="full-width">
                              <Input
                                value={workspaceDraft}
                                disabled={workspaceOverride}
                                placeholder="例如 /Volumes/SSD/vfs-workspace"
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
                                保存
                              </Button>
                            </Space.Compact>
                          </Form.Item>

                          {workspaceOverride && (
                            <Alert
                              type="info"
                              showIcon
                              message="工作区路径由启动配置决定"
                              description="请通过 --workspace 参数或 VFS_WORKSPACE 环境变量修改，然后重启后端。"
                            />
                          )}
                        </Form>
                      )}
                    </Card>

                    <Card className="options-card" title="视频捕获（高级）">
                      <Paragraph type="secondary" style={{ marginBottom: 16 }}>
                        `re-download` 会识别直链视频后重新下载完整文件；`buffer-only`
                        只保存浏览器已经完整缓冲的字节（多段 Range
                        无空洞才算完整），不会二次下载，适合抖音等带签名或防盗链的站点。流媒体分片（MSE/blob）仍不支持。
                      </Paragraph>
                      <Form layout="vertical">
                        <Form.Item
                          label="捕获格式"
                          extra="仅这些 MIME 类型的视频会被识别为下载候选。"
                        >
                          <Select
                            mode="multiple"
                            value={config.enabledVideoTypes}
                            options={VIDEO_TYPE_OPTIONS}
                            loading={saving.videoCapture}
                            onChange={(types) => void handleVideoFormatsChange(types)}
                            placeholder="选择至少一种视频格式"
                          />
                        </Form.Item>

                        <Form.Item
                          label="默认捕获模式"
                          extra="buffer-only 只接受已完整缓冲的内容，不补洞、不重试、不二次下载。"
                        >
                          <Select
                            value={config.videoCaptureMode}
                            loading={saving.videoCapture}
                            onChange={(mode) =>
                              void handleVideoCaptureModeChange(mode as VideoCaptureMode)
                            }
                            options={[
                              { value: 're-download', label: '重新下载（re-download）' },
                              { value: 'buffer-only', label: '只收完整缓冲（buffer-only）' },
                            ]}
                          />
                        </Form.Item>

                        <Form.Item
                          label="按站点覆盖"
                          extra="每行 host=mode，例如 douyin.com=buffer-only。默认已包含抖音相关域名。"
                        >
                          <Input.TextArea
                            rows={3}
                            value={videoModeHostDraft}
                            onChange={(event) => setVideoModeHostDraft(event.target.value)}
                            onBlur={() => void handleVideoModeHostSave()}
                            placeholder={'douyin.com=buffer-only\ndouyinvod.com=buffer-only'}
                          />
                        </Form.Item>

                        <Form.Item
                          label="补齐缺失区间"
                          extra="默认开启。开启后会对缺失区间在页面上下文向同一媒体 URL 发起 Range 请求，可能产生额外网络请求；关闭时只抓取捕获期间实际观察到的字节。"
                        >
                          <Switch
                            checked={config.videoAssemblyFillGaps === true}
                            loading={saving.videoCapture}
                            onChange={(checked) => void handleFillGapsToggle(checked)}
                            checkedChildren="开启"
                            unCheckedChildren="关闭"
                          />
                        </Form.Item>
                      </Form>
                    </Card>
                  </Space>
                ),
              },
            ]}
          />
        </Space>
      </Spin>
    </>
  );
}

interface DesktopSettingsCardProps {
  notify: (kind: 'success' | 'error', text: string) => void;
}

function DesktopSettingsCard({ notify }: DesktopSettingsCardProps) {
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
        notify('success', next === 'shared' ? '已切换到共享登录' : '已切换到独立会话');
      } else {
        notify('error', result?.error || '切换会话失败');
      }
    } catch (error) {
      notify('error', String(error));
    } finally {
      setBusy(null);
    }
  };

  const clearLogin = async () => {
    if (!window.confirm('清除共享登录、Cookie 和站点数据？')) return;
    setBusy('clear');
    try {
      const result = await api.clearSiteData();
      if (result?.ok) notify('success', '已清除共享登录');
      else notify('error', result?.error || '清除失败');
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
        notify('error', result?.error || '更新登录启动失败');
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
      if (result?.ok) notify('success', '搜索引擎已保存');
      else {
        setSearchEngine(previous);
        notify('error', result?.error || '保存搜索引擎失败');
      }
    } catch (error) {
      setSearchEngine(previous);
      notify('error', String(error));
    }
  };

  const clearBrowsingHistory = async () => {
    if (!window.confirm('清除全部浏览历史？此操作不可撤销。')) return;
    setBusy('history');
    try {
      const result = await api.omniboxClearHistory();
      if (result?.ok) notify('success', '浏览历史已清除');
      else notify('error', result?.error || '清除浏览历史失败');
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
      notify(result?.ok ? 'success' : 'error', result?.ok ? '后端已重启' : '重启后端失败');
    } catch (error) {
      notify('error', String(error));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="options-card" title="桌面">
      <Space direction="vertical" size="middle" className="full-width">
        <div className="status-row">
          <Space direction="vertical" size={2}>
            <Text strong>会话</Text>
            <Text type="secondary" style={{ fontSize: 12 }}>
              共享：手动页与 Agent 共用 persist:web；独立：每次运行使用临时 partition。
            </Text>
          </Space>
          <Space>
            <Button
              type={profile === 'shared' ? 'primary' : 'default'}
              loading={busy === 'profile'}
              onClick={() => void changeProfile('shared')}
            >
              共享登录
            </Button>
            <Button
              type={profile === 'isolated' ? 'primary' : 'default'}
              loading={busy === 'profile'}
              onClick={() => void changeProfile('isolated')}
            >
              独立会话
            </Button>
          </Space>
        </div>
        <div className="status-row">
          <Text code>{agentPartition || '—'}</Text>
          <Button danger loading={busy === 'clear'} onClick={() => void clearLogin()}>
            清除共享登录
          </Button>
        </div>
        <div className="status-row">
          <Text strong>登录时启动 Capture Browser</Text>
          <Switch
            checked={launchAtLogin}
            onChange={(checked) => void toggleLaunchAtLogin(checked)}
          />
        </div>
        <div className="status-row">
          <Space direction="vertical" size={2}>
            <Text strong>地址栏搜索引擎</Text>
            <Text type="secondary" style={{ fontSize: 12 }}>
              输入非网址内容时使用该引擎搜索。
            </Text>
          </Space>
          <Select
            value={searchEngine}
            options={SEARCH_ENGINE_OPTIONS}
            style={{ width: 140 }}
            onChange={(value) => void changeSearchEngine(value as SearchEngineId)}
          />
        </div>
        <div className="status-row">
          <Space direction="vertical" size={2}>
            <Text strong>浏览历史</Text>
            <Text type="secondary" style={{ fontSize: 12 }}>
              仅保存在本机，用于地址栏补全。
            </Text>
          </Space>
          <Button danger loading={busy === 'history'} onClick={() => void clearBrowsingHistory()}>
            清除浏览历史
          </Button>
        </div>
        <div className="status-row">
          <Space direction="vertical" size={2}>
            <Text strong>后端</Text>
            <Text type="secondary" style={{ fontSize: 12 }}>
              {formatBackendState(backend)}
            </Text>
          </Space>
          <Button loading={busy === 'backend'} onClick={() => void restartBackend()}>
            重启后端
          </Button>
        </div>
      </Space>
    </Card>
  );
}
