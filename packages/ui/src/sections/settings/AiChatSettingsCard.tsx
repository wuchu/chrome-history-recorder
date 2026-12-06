import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Tag,
  Typography,
  message,
} from 'antd';
import type {
  AgentConfigSnapshot,
  AgentProviderApiKind,
  AgentProviderDraft,
  AgentProviderSummary,
} from '../../bridge/types';

const api = window.desktop;
const { Text, Paragraph } = Typography;

interface Preset {
  id: string;
  name: string;
  api: AgentProviderApiKind;
  baseUrl: string;
  authHeader: boolean;
  local: boolean;
  models: string;
}

const PRESETS: Preset[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    api: 'openai-completions',
    baseUrl: 'https://api.openai.com/v1',
    authHeader: true,
    local: false,
    models: 'gpt-4.1\ngpt-4o',
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    api: 'anthropic-messages',
    baseUrl: 'https://api.anthropic.com',
    authHeader: false,
    local: false,
    models: 'claude-sonnet-4-5\nclaude-opus-4-1',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    api: 'google-generative-ai',
    baseUrl: 'https://generativelanguage.googleapis.com',
    authHeader: false,
    local: false,
    models: 'gemini-2.5-pro\ngemini-2.5-flash',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    api: 'openai-completions',
    baseUrl: 'https://openrouter.ai/api/v1',
    authHeader: true,
    local: false,
    models: 'openai/gpt-4.1',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    api: 'openai-completions',
    baseUrl: 'https://api.deepseek.com/v1',
    authHeader: true,
    local: false,
    models: 'deepseek-chat\ndeepseek-reasoner',
  },
  {
    id: 'groq',
    name: 'Groq',
    api: 'openai-completions',
    baseUrl: 'https://api.groq.com/openai/v1',
    authHeader: true,
    local: false,
    models: 'llama-3.3-70b-versatile',
  },
  {
    id: 'ollama',
    name: 'Ollama',
    api: 'openai-completions',
    baseUrl: 'http://localhost:11434/v1',
    authHeader: false,
    local: true,
    models: 'qwen2.5:7b',
  },
];

const API_OPTIONS: Array<{ value: AgentProviderApiKind; label: string }> = [
  { value: 'openai-completions', label: 'OpenAI Chat Completions' },
  { value: 'openai-responses', label: 'OpenAI Responses' },
  { value: 'anthropic-messages', label: 'Anthropic Messages' },
  { value: 'google-generative-ai', label: 'Google Generative AI' },
];

const PERSONALITY_OPTIONS = [
  { value: 'assistant', label: '默认助手' },
  { value: 'concise', label: '简洁' },
  { value: 'analyst', label: '分析型' },
  { value: 'friendly', label: '友好' },
  { value: 'custom', label: '自定义' },
];

interface ProviderFormState {
  id: string;
  name: string;
  preset: string;
  api: AgentProviderApiKind;
  baseUrl: string;
  models: string;
  authHeader: boolean;
  consentGranted: boolean;
  secret: string;
}

const EMPTY_FORM: ProviderFormState = {
  id: '',
  name: '',
  preset: 'openai',
  api: 'openai-completions',
  baseUrl: 'https://api.openai.com/v1',
  models: 'gpt-4.1',
  authHeader: true,
  consentGranted: false,
  secret: '',
};

function isLocalUrl(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  } catch {
    return false;
  }
}

function parseModels(value: string): string[] {
  return [
    ...new Set(
      value
        .split(/[\n,]+/)
        .map((entry) => entry.trim())
        .filter(Boolean)
    ),
  ];
}

function formFromProvider(provider: AgentProviderSummary): ProviderFormState {
  return {
    id: provider.id,
    name: provider.name,
    preset: provider.preset ?? 'custom',
    api: provider.api,
    baseUrl: provider.baseUrl,
    models: provider.models.map((model) => model.id).join('\n'),
    authHeader: provider.authHeader !== false,
    consentGranted: provider.consentGranted === true,
    secret: '',
  };
}

function useAgentConfig() {
  const [messageApi, contextHolder] = message.useMessage();
  const [snapshot, setSnapshot] = useState<AgentConfigSnapshot | null>(null);
  const [busy, setBusy] = useState(false);

  const applySnapshot = useCallback((next: AgentConfigSnapshot | undefined) => {
    if (next) setSnapshot(next);
  }, []);

  const reload = useCallback(async () => {
    try {
      const result = await api.agentConfigGet();
      if (result?.ok && result.config) {
        applySnapshot(result.config);
      } else if (!result?.ok) {
        messageApi.error(result?.error ?? '无法读取 AI 配置');
      }
    } catch (error) {
      messageApi.error(String(error));
    }
  }, [applySnapshot, messageApi]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { messageApi, contextHolder, snapshot, applySnapshot, reload, busy, setBusy };
}

export function AiProviderSettingsCard() {
  const { messageApi, contextHolder, snapshot, applySnapshot, busy, setBusy } = useAgentConfig();
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ProviderFormState>(EMPTY_FORM);

  const openAdd = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (provider: AgentProviderSummary) => {
    setEditingId(provider.id);
    setForm(formFromProvider(provider));
    setFormOpen(true);
  };

  const applyPreset = (presetId: string) => {
    const preset = PRESETS.find((entry) => entry.id === presetId);
    if (!preset) {
      setForm((current) => ({ ...current, preset: presetId }));
      return;
    }
    setForm((current) => ({
      ...current,
      preset: preset.id,
      name: preset.name,
      api: preset.api,
      baseUrl: preset.baseUrl,
      models: preset.models,
      authHeader: preset.authHeader,
      consentGranted: preset.local ? false : current.consentGranted,
    }));
  };

  const saveProvider = async () => {
    const id = form.id.trim();
    const modelIds = parseModels(form.models);
    if (!id) {
      messageApi.warning('请填写 Provider ID');
      return;
    }
    if (!/^[A-Za-z0-9._-]+$/.test(id)) {
      messageApi.warning('ID 只能包含字母、数字、. _ -');
      return;
    }
    if (!form.baseUrl.trim()) {
      messageApi.warning('请填写 Base URL');
      return;
    }
    if (modelIds.length === 0) {
      messageApi.warning('至少填写一个模型');
      return;
    }
    const local = isLocalUrl(form.baseUrl);
    const draft: AgentProviderDraft = {
      id,
      name: form.name.trim() || id,
      preset: form.preset === 'custom' ? null : form.preset,
      api: form.api,
      baseUrl: form.baseUrl.trim(),
      models: modelIds.map((modelId) => ({ id: modelId })),
      authHeader: form.authHeader,
      consentGranted: local ? false : form.consentGranted,
    };
    setBusy(true);
    try {
      const result = await api.agentProviderSave(draft);
      if (!result?.ok) {
        messageApi.error(result?.error ?? '保存失败');
        return;
      }
      if (form.secret) {
        const secretResult = await api.agentProviderSetSecret(id, form.secret);
        if (!secretResult?.ok) {
          messageApi.error(secretResult?.error ?? 'API Key 保存失败');
          return;
        }
        applySnapshot(secretResult.config);
      } else {
        applySnapshot(result.config);
      }
      setFormOpen(false);
      messageApi.success('Provider 已保存');
    } catch (error) {
      messageApi.error(String(error));
    } finally {
      setBusy(false);
    }
  };

  const removeProvider = async (id: string) => {
    setBusy(true);
    try {
      const result = await api.agentProviderRemove(id);
      if (!result?.ok) {
        messageApi.error(result?.error ?? '删除失败');
        return;
      }
      applySnapshot(result.config);
      messageApi.success('Provider 已删除');
    } catch (error) {
      messageApi.error(String(error));
    } finally {
      setBusy(false);
    }
  };

  const setActive = async (id: string) => {
    setBusy(true);
    try {
      const result = await api.agentProviderSetActive(id);
      if (!result?.ok) {
        messageApi.error(result?.error ?? '设置失败');
        return;
      }
      applySnapshot(result.config);
    } catch (error) {
      messageApi.error(String(error));
    } finally {
      setBusy(false);
    }
  };

  const testProvider = async (id: string) => {
    setBusy(true);
    try {
      const result = await api.agentProviderTest(id);
      if (result?.reachable) {
        const detected = result.models?.length ? `，发现 ${result.models.length} 个模型` : '';
        messageApi.success(`连接成功${detected}`);
      } else {
        messageApi.error(result?.message ?? result?.error ?? '连接失败');
      }
    } catch (error) {
      messageApi.error(String(error));
    } finally {
      setBusy(false);
    }
  };

  const providers = snapshot?.providers ?? [];
  const localForm = isLocalUrl(form.baseUrl);

  return (
    <>
      {contextHolder}
      <Card
        className="options-card"
        title="AI 提供商"
        data-testid="ai-provider-list"
        extra={
          <Button type="primary" size="small" onClick={openAdd}>
            添加 Provider
          </Button>
        }
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Paragraph type="secondary" style={{ margin: 0 }}>
            聊天与浏览代理使用这里的模型。API Key 只存入 macOS 钥匙串，不会写入配置文件。
          </Paragraph>
          {providers.length === 0 ? (
            <Alert type="info" showIcon message="尚未配置 AI 提供商" />
          ) : (
            providers.map((provider) => (
              <div
                key={provider.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '10px 12px',
                  border: '1px solid var(--line, rgba(128,128,128,0.25))',
                  borderRadius: 8,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <Space size={8} wrap>
                    <Text strong>{provider.name}</Text>
                    {provider.active && <Tag color="blue">默认</Tag>}
                    {provider.local ? <Tag>本地</Tag> : <Tag color="purple">云端</Tag>}
                    <Badge
                      status={provider.available ? 'success' : 'error'}
                      text={provider.available ? '可用' : (provider.reason ?? '不可用')}
                    />
                  </Space>
                  <Paragraph type="secondary" style={{ margin: '4px 0 0', fontSize: 12 }}>
                    {provider.baseUrl} · {provider.api} · {provider.models.length} 个模型 ·{' '}
                    {provider.hasSecret || provider.local ? '已配置密钥' : '缺少密钥'}
                  </Paragraph>
                </div>
                <Space size={4} wrap>
                  <Button
                    size="small"
                    loading={busy}
                    onClick={() => void testProvider(provider.id)}
                  >
                    测试
                  </Button>
                  <Button size="small" onClick={() => openEdit(provider)}>
                    编辑
                  </Button>
                  {!provider.active && (
                    <Button size="small" onClick={() => void setActive(provider.id)}>
                      设为默认
                    </Button>
                  )}
                  <Popconfirm
                    title={`删除 ${provider.name}？`}
                    description="将同时删除钥匙串中的 API Key。"
                    okText="删除"
                    cancelText="取消"
                    onConfirm={() => void removeProvider(provider.id)}
                  >
                    <Button size="small" danger>
                      删除
                    </Button>
                  </Popconfirm>
                </Space>
              </div>
            ))
          )}
        </Space>
      </Card>

      <Modal
        title={editingId ? '编辑 Provider' : '添加 Provider'}
        open={formOpen}
        okText="保存"
        cancelText="取消"
        confirmLoading={busy}
        onOk={() => void saveProvider()}
        onCancel={() => setFormOpen(false)}
        destroyOnClose
      >
        <div data-testid="ai-provider-form">
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <div>
              <Text strong>预设</Text>
              <Select
                style={{ width: '100%', marginTop: 8 }}
                value={form.preset}
                options={[
                  ...PRESETS.map((preset) => ({ value: preset.id, label: preset.name })),
                  { value: 'custom', label: '自定义' },
                ]}
                onChange={applyPreset}
              />
            </div>
            <div>
              <Text strong>Provider ID</Text>
              <Input
                style={{ marginTop: 8 }}
                value={form.id}
                disabled={editingId !== null}
                placeholder="例如 openai-main"
                onChange={(event) => setForm((current) => ({ ...current, id: event.target.value }))}
              />
            </div>
            <div>
              <Text strong>显示名称</Text>
              <Input
                style={{ marginTop: 8 }}
                value={form.name}
                onChange={(event) =>
                  setForm((current) => ({ ...current, name: event.target.value }))
                }
              />
            </div>
            <div>
              <Text strong>API 类型</Text>
              <Select
                style={{ width: '100%', marginTop: 8 }}
                value={form.api}
                options={API_OPTIONS}
                onChange={(value) => setForm((current) => ({ ...current, api: value }))}
              />
            </div>
            <div>
              <Text strong>Base URL</Text>
              <Input
                style={{ marginTop: 8 }}
                value={form.baseUrl}
                onChange={(event) =>
                  setForm((current) => ({ ...current, baseUrl: event.target.value }))
                }
              />
            </div>
            <div>
              <Text strong>模型（每行一个）</Text>
              <Input.TextArea
                style={{ marginTop: 8 }}
                rows={3}
                value={form.models}
                onChange={(event) =>
                  setForm((current) => ({ ...current, models: event.target.value }))
                }
              />
            </div>
            <Space size={16}>
              <Checkbox
                checked={form.authHeader}
                onChange={(event) =>
                  setForm((current) => ({ ...current, authHeader: event.target.checked }))
                }
              >
                Authorization: Bearer
              </Checkbox>
              {!localForm && (
                <Checkbox
                  checked={form.consentGranted}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, consentGranted: event.target.checked }))
                  }
                >
                  允许发送对话与页面上下文到云端
                </Checkbox>
              )}
            </Space>
            <div>
              <Text strong>API Key（只写）</Text>
              <Input.Password
                style={{ marginTop: 8 }}
                value={form.secret}
                placeholder={editingId ? '留空表示不修改' : '粘贴 API Key'}
                onChange={(event) =>
                  setForm((current) => ({ ...current, secret: event.target.value }))
                }
              />
            </div>
          </Space>
        </div>
      </Modal>
    </>
  );
}

export function AiAssistantSettingsCard() {
  const { messageApi, contextHolder, snapshot, applySnapshot, busy, setBusy } = useAgentConfig();
  const [personality, setPersonality] = useState('assistant');
  const [instructions, setInstructions] = useState('');
  const [workingDirDraft, setWorkingDirDraft] = useState('');

  useEffect(() => {
    if (!snapshot) return;
    setPersonality(snapshot.chat.personality.presetId);
    setInstructions(snapshot.chat.personality.instructions ?? '');
    setWorkingDirDraft(snapshot.chat.workingDir ?? '');
  }, [snapshot]);

  const savePersonality = async () => {
    setBusy(true);
    try {
      const result = await api.agentChatConfigSet({
        personality: { presetId: personality, instructions: instructions.trim() || null },
      });
      if (!result?.ok) {
        messageApi.error(result?.error ?? '人格保存失败');
        return;
      }
      applySnapshot(result.config);
      messageApi.success('聊天人格已保存');
    } catch (error) {
      messageApi.error(String(error));
    } finally {
      setBusy(false);
    }
  };

  const saveWorkingDir = async (value: string | null) => {
    setBusy(true);
    try {
      const result = await api.agentChatConfigSet({ workingDir: value });
      if (!result?.ok) {
        messageApi.error(result?.error ?? '工作目录保存失败');
        return;
      }
      applySnapshot(result.config);
      messageApi.success(value ? '工作目录已保存' : '已恢复默认工作目录');
    } catch (error) {
      messageApi.error(String(error));
    } finally {
      setBusy(false);
    }
  };

  const pickWorkingDir = async () => {
    try {
      const result = await api.agentPickWorkspace();
      if (result?.path) setWorkingDirDraft(result.path);
    } catch (error) {
      messageApi.error(String(error));
    }
  };

  return (
    <>
      {contextHolder}
      <Card className="options-card" title="聊天人格" data-testid="ai-personality">
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <div>
            <Text strong>语气预设</Text>
            <Select
              style={{ width: '100%', marginTop: 8 }}
              value={personality}
              options={PERSONALITY_OPTIONS}
              onChange={setPersonality}
            />
          </div>
          <div>
            <Text strong>自定义指令</Text>
            <Input.TextArea
              style={{ marginTop: 8 }}
              rows={4}
              maxLength={2000}
              showCount
              value={instructions}
              placeholder="例如：回答时先给结论，再给两点理由。"
              onChange={(event) => setInstructions(event.target.value)}
            />
          </div>
          <Button type="primary" loading={busy} onClick={() => void savePersonality()}>
            保存人格
          </Button>
        </Space>
      </Card>

      <Card className="options-card" title="AI 工作目录" data-testid="ai-working-dir">
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Alert
            type="info"
            showIcon
            message="只读工作区"
            description="AI 可以通过 list_dir / read_file 读取该目录中的文本资料；聊天中启用的写入工具可以把新文件写入该目录，且受路径与大小限制。根目录下的 AGENTS.md 会作为不可信参考自动加入上下文。"
          />
          <Text type="secondary">
            默认目录：{snapshot?.chat.defaultWorkingDir ?? '…'}
            {snapshot?.chat.agentsMdPresent ? ' · 已发现 AGENTS.md' : ''}
          </Text>
          <Input
            value={workingDirDraft}
            placeholder="留空表示使用默认目录"
            onChange={(event) => setWorkingDirDraft(event.target.value)}
            addonAfter={
              <Button size="small" type="text" onClick={() => void pickWorkingDir()}>
                选择…
              </Button>
            }
          />
          <Space>
            <Button
              type="primary"
              loading={busy}
              onClick={() => void saveWorkingDir(workingDirDraft.trim() || null)}
            >
              保存目录
            </Button>
            <Button onClick={() => void saveWorkingDir(null)}>恢复默认</Button>
          </Space>
        </Space>
      </Card>
    </>
  );
}
