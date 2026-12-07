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
import { useI18n } from '../../i18n';
import { PROVIDER_REASON_KEYS, PROVIDER_TEST_KEYS } from '../../i18n/provider-reason';
import type { MessageKey } from 'i18n';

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

const PERSONALITY_OPTIONS: Array<{ value: string; labelKey: MessageKey }> = [
  { value: 'assistant', labelKey: 'settings.ai.personality.assistant' },
  { value: 'concise', labelKey: 'settings.ai.personality.concise' },
  { value: 'analyst', labelKey: 'settings.ai.personality.analyst' },
  { value: 'friendly', labelKey: 'settings.ai.personality.friendly' },
  { value: 'custom', labelKey: 'settings.ai.personality.custom' },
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
  const { t } = useI18n();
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
        messageApi.error(result?.error ?? t('settings.ai.configReadFailed'));
      }
    } catch (error) {
      messageApi.error(String(error));
    }
  }, [applySnapshot, messageApi, t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { messageApi, contextHolder, snapshot, applySnapshot, reload, busy, setBusy };
}

export function AiProviderSettingsCard() {
  const { messageApi, contextHolder, snapshot, applySnapshot, busy, setBusy } = useAgentConfig();
  const { t } = useI18n();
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
      messageApi.warning(t('settings.ai.idRequired'));
      return;
    }
    if (!/^[A-Za-z0-9._-]+$/.test(id)) {
      messageApi.warning(t('settings.ai.idInvalid'));
      return;
    }
    if (!form.baseUrl.trim()) {
      messageApi.warning(t('settings.ai.baseUrlRequired'));
      return;
    }
    if (modelIds.length === 0) {
      messageApi.warning(t('settings.ai.modelsRequired'));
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
        messageApi.error(result?.error ?? t('settings.ai.saveFailed'));
        return;
      }
      if (form.secret) {
        const secretResult = await api.agentProviderSetSecret(id, form.secret);
        if (!secretResult?.ok) {
          messageApi.error(secretResult?.error ?? t('settings.ai.secretSaveFailed'));
          return;
        }
        applySnapshot(secretResult.config);
      } else {
        applySnapshot(result.config);
      }
      setFormOpen(false);
      messageApi.success(t('settings.ai.providerSaved'));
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
        messageApi.error(result?.error ?? t('settings.ai.deleteFailed'));
        return;
      }
      applySnapshot(result.config);
      messageApi.success(t('settings.ai.providerDeleted'));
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
        messageApi.error(result?.error ?? t('settings.ai.setDefaultFailed'));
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
        const count = result.models?.length ?? 0;
        messageApi.success(
          count > 0
            ? t('settings.providerTest.connectedWithModels', { count })
            : t('settings.providerTest.connected')
        );
      } else {
        const key =
          result?.code && result.code !== 'connected' ? PROVIDER_TEST_KEYS[result.code] : undefined;
        messageApi.error(
          key
            ? t(key, { status: result?.status ?? 0 })
            : (result?.error ?? t('settings.providerTest.unreachable'))
        );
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
        title={t('settings.ai.providerTitle')}
        data-testid="ai-provider-list"
        extra={
          <Button type="primary" size="small" onClick={openAdd}>
            {t('settings.ai.addProvider')}
          </Button>
        }
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Paragraph type="secondary" style={{ margin: 0 }}>
            {t('settings.ai.providerIntro')}
          </Paragraph>
          {providers.length === 0 ? (
            <Alert type="info" showIcon message={t('settings.ai.noProvider')} />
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
                    {provider.active && <Tag color="blue">{t('settings.ai.defaultTag')}</Tag>}
                    {provider.local ? (
                      <Tag>{t('settings.ai.localTag')}</Tag>
                    ) : (
                      <Tag color="purple">{t('settings.ai.cloudTag')}</Tag>
                    )}
                    <Badge
                      status={provider.available ? 'success' : 'error'}
                      text={
                        provider.available
                          ? t('settings.provider.available')
                          : provider.reason
                            ? t(PROVIDER_REASON_KEYS[provider.reason])
                            : t('settings.provider.unavailable')
                      }
                    />
                  </Space>
                  <Paragraph type="secondary" style={{ margin: '4px 0 0', fontSize: 12 }}>
                    {provider.baseUrl} · {provider.api} ·{' '}
                    {t('settings.ai.modelCount', { count: provider.models.length })} ·{' '}
                    {provider.hasSecret || provider.local
                      ? t('settings.ai.secretConfigured')
                      : t('settings.ai.secretMissing')}
                  </Paragraph>
                </div>
                <Space size={4} wrap>
                  <Button
                    size="small"
                    loading={busy}
                    onClick={() => void testProvider(provider.id)}
                  >
                    {t('settings.ai.test')}
                  </Button>
                  <Button size="small" onClick={() => openEdit(provider)}>
                    {t('settings.ai.edit')}
                  </Button>
                  {!provider.active && (
                    <Button size="small" onClick={() => void setActive(provider.id)}>
                      {t('settings.ai.setDefault')}
                    </Button>
                  )}
                  <Popconfirm
                    title={t('settings.ai.deleteTitle', { name: provider.name })}
                    description={t('settings.ai.deleteDescription')}
                    okText={t('common.delete')}
                    cancelText={t('common.cancel')}
                    onConfirm={() => void removeProvider(provider.id)}
                  >
                    <Button size="small" danger>
                      {t('common.delete')}
                    </Button>
                  </Popconfirm>
                </Space>
              </div>
            ))
          )}
        </Space>
      </Card>

      <Modal
        title={editingId ? t('settings.ai.editTitle') : t('settings.ai.addTitle')}
        open={formOpen}
        okText={t('common.save')}
        cancelText={t('common.cancel')}
        confirmLoading={busy}
        onOk={() => void saveProvider()}
        onCancel={() => setFormOpen(false)}
        destroyOnClose
      >
        <div data-testid="ai-provider-form">
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <div>
              <Text strong>{t('settings.ai.preset')}</Text>
              <Select
                style={{ width: '100%', marginTop: 8 }}
                value={form.preset}
                options={[
                  ...PRESETS.map((preset) => ({ value: preset.id, label: preset.name })),
                  { value: 'custom', label: t('settings.ai.custom') },
                ]}
                onChange={applyPreset}
              />
            </div>
            <div>
              <Text strong>{t('settings.ai.providerId')}</Text>
              <Input
                style={{ marginTop: 8 }}
                value={form.id}
                disabled={editingId !== null}
                placeholder={t('settings.ai.providerIdPlaceholder')}
                onChange={(event) => setForm((current) => ({ ...current, id: event.target.value }))}
              />
            </div>
            <div>
              <Text strong>{t('settings.ai.displayName')}</Text>
              <Input
                style={{ marginTop: 8 }}
                value={form.name}
                onChange={(event) =>
                  setForm((current) => ({ ...current, name: event.target.value }))
                }
              />
            </div>
            <div>
              <Text strong>{t('settings.ai.apiType')}</Text>
              <Select
                style={{ width: '100%', marginTop: 8 }}
                value={form.api}
                options={API_OPTIONS}
                onChange={(value) => setForm((current) => ({ ...current, api: value }))}
              />
            </div>
            <div>
              <Text strong>{t('settings.ai.baseUrl')}</Text>
              <Input
                style={{ marginTop: 8 }}
                value={form.baseUrl}
                onChange={(event) =>
                  setForm((current) => ({ ...current, baseUrl: event.target.value }))
                }
              />
            </div>
            <div>
              <Text strong>{t('settings.ai.models')}</Text>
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
                  {t('settings.ai.cloudConsent')}
                </Checkbox>
              )}
            </Space>
            <div>
              <Text strong>{t('settings.ai.apiKey')}</Text>
              <Input.Password
                style={{ marginTop: 8 }}
                value={form.secret}
                placeholder={
                  editingId
                    ? t('settings.ai.apiKeyEditPlaceholder')
                    : t('settings.ai.apiKeyPlaceholder')
                }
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
  const { t } = useI18n();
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
        messageApi.error(result?.error ?? t('settings.ai.personalityFailed'));
        return;
      }
      applySnapshot(result.config);
      messageApi.success(t('settings.ai.personalitySaved'));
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
        messageApi.error(result?.error ?? t('settings.ai.workingDirFailed'));
        return;
      }
      applySnapshot(result.config);
      messageApi.success(
        value ? t('settings.ai.workingDirSaved') : t('settings.ai.workingDirRestored')
      );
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
      <Card
        className="options-card"
        title={t('settings.ai.personalityTitle')}
        data-testid="ai-personality"
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <div>
            <Text strong>{t('settings.ai.tone')}</Text>
            <Select
              style={{ width: '100%', marginTop: 8 }}
              value={personality}
              options={PERSONALITY_OPTIONS.map((option) => ({
                value: option.value,
                label: t(option.labelKey),
              }))}
              onChange={setPersonality}
            />
          </div>
          <div>
            <Text strong>{t('settings.ai.customInstructions')}</Text>
            <Input.TextArea
              style={{ marginTop: 8 }}
              rows={4}
              maxLength={2000}
              showCount
              value={instructions}
              placeholder={t('settings.ai.instructionsPlaceholder')}
              onChange={(event) => setInstructions(event.target.value)}
            />
          </div>
          <Button type="primary" loading={busy} onClick={() => void savePersonality()}>
            {t('settings.ai.savePersonality')}
          </Button>
        </Space>
      </Card>

      <Card
        className="options-card"
        title={t('settings.ai.workingDirTitle')}
        data-testid="ai-working-dir"
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Alert
            type="info"
            showIcon
            message={t('settings.ai.workingDirReadonly')}
            description={t('settings.ai.workingDirDescription')}
          />
          <Text type="secondary">
            {t('settings.ai.defaultDir', { path: snapshot?.chat.defaultWorkingDir ?? '…' })}
            {snapshot?.chat.agentsMdPresent ? t('settings.ai.agentsMdFound') : ''}
          </Text>
          <Input
            value={workingDirDraft}
            placeholder={t('settings.ai.workingDirPlaceholder')}
            onChange={(event) => setWorkingDirDraft(event.target.value)}
            addonAfter={
              <Button size="small" type="text" onClick={() => void pickWorkingDir()}>
                {t('settings.ai.choose')}
              </Button>
            }
          />
          <Space>
            <Button
              type="primary"
              loading={busy}
              onClick={() => void saveWorkingDir(workingDirDraft.trim() || null)}
            >
              {t('settings.ai.saveDir')}
            </Button>
            <Button onClick={() => void saveWorkingDir(null)}>
              {t('settings.ai.restoreDefault')}
            </Button>
          </Space>
        </Space>
      </Card>
    </>
  );
}
