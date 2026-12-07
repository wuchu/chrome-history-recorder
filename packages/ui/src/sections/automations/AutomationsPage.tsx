import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Spin,
  Switch,
  Tag,
  Typography,
  message,
} from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { ConsolePage } from '../../console/ConsolePage';
import { useI18n } from '../../i18n';
import type { MessageKey, MessageParams } from 'i18n';
import type { AutomationTaskView, AutomationTrigger, CopilotModelOption } from '../../bridge/types';
import './styles.css';

const api = window.desktop;

type TriggerKind = 'interval' | 'daily' | 'event';

type Translate = (key: MessageKey, params?: MessageParams) => string;

const TRIGGER_OPTIONS: Array<{ value: TriggerKind; labelKey: MessageKey }> = [
  { value: 'interval', labelKey: 'automations.trigger.interval' },
  { value: 'daily', labelKey: 'automations.trigger.daily' },
  { value: 'event', labelKey: 'automations.trigger.event' },
];

const STATUS_KEYS: Record<string, MessageKey> = {
  queued: 'automations.status.queued',
  running: 'automations.status.running',
  paused: 'automations.status.paused',
  waiting_for_user: 'automations.status.waitingForUser',
  completed: 'automations.status.completed',
  failed: 'automations.status.failed',
  stopped: 'automations.status.stopped',
  interrupted: 'automations.status.interrupted',
  answered: 'automations.status.answered',
  skipped: 'automations.status.skipped',
};

const REASON_KEYS: Record<string, MessageKey> = {
  'not-found': 'automations.reason.notFound',
  disabled: 'automations.reason.disabled',
  'already-running': 'automations.reason.alreadyRunning',
  busy: 'automations.reason.busy',
  'provider-unavailable': 'automations.reason.providerUnavailable',
  skipped: 'automations.reason.skipped',
};

interface FormState {
  name: string;
  prompt: string;
  providerId: string;
  modelId: string;
  triggerKind: TriggerKind;
  intervalMinutes: number;
  dailyTime: string;
  enabled: boolean;
}

const EMPTY_FORM: FormState = {
  name: '',
  prompt: '',
  providerId: '',
  modelId: '',
  triggerKind: 'interval',
  intervalMinutes: 60,
  dailyTime: '09:00',
  enabled: true,
};

function triggerSummary(triggers: AutomationTrigger[], t: Translate): string {
  if (triggers.length === 0) return t('automations.triggerNone');
  return triggers
    .map((trigger) => {
      if (trigger.kind === 'interval')
        return t('automations.everyMinutes', { minutes: trigger.minutes });
      if (trigger.kind === 'daily') return t('automations.everyDay', { time: trigger.time });
      return t('automations.onMediaCaptured');
    })
    .join(' · ');
}

function nextRunLabel(task: AutomationTaskView, t: Translate): string {
  if (!task.enabled) return t('automations.disabled');
  if (!task.nextRunAt) return t('automations.manualOnly');
  const date = new Date(task.nextRunAt);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getMonth() + 1}/${date.getDate()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function lastRunLabel(task: AutomationTaskView, t: Translate): string {
  if (!task.lastRun) return t('automations.notRunYet');
  const statusKey = STATUS_KEYS[task.lastRun.status];
  const label = statusKey ? t(statusKey) : task.lastRun.status;
  if (!task.lastRun.at) return label;
  const date = new Date(task.lastRun.at);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${label} · ${date.getMonth() + 1}/${date.getDate()} ${pad(date.getHours())}:${pad(
    date.getMinutes()
  )}`;
}

export function AutomationsPage() {
  return (
    <ConsolePage className="automations-page" titleKey="page.title.automations">
      <AutomationsSurface />
    </ConsolePage>
  );
}

function AutomationsSurface() {
  const { t } = useI18n();
  const [messageApi, contextHolder] = message.useMessage();
  const [tasks, setTasks] = useState<AutomationTaskView[]>([]);
  const [models, setModels] = useState<CopilotModelOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AutomationTaskView | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);

  const refresh = useCallback(async () => {
    try {
      const result = await api.automationsList();
      if (result.ok) setTasks(result.tasks ?? []);
      else messageApi.error(result.error ?? t('automations.loadFailed'));
    } catch (error) {
      messageApi.error(error instanceof Error ? error.message : t('automations.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [messageApi, t]);

  useEffect(() => {
    void refresh();
    void api
      .copilotListModels()
      .then((result) => setModels(result.models ?? []))
      .catch(() => setModels([]));
  }, [refresh]);

  useEffect(() => api.onAutomations((payload) => setTasks(payload.tasks)), []);

  const modelOptions = useMemo(
    () =>
      models.map((model) => ({
        value: `${model.providerId}\u0000${model.modelId}`,
        label: model.label,
      })),
    [models]
  );

  const selectedModel = useMemo(
    () =>
      models.find(
        (model) => model.providerId === form.providerId && model.modelId === form.modelId
      ) ?? null,
    [form.modelId, form.providerId, models]
  );

  const openCreate = () => {
    const first = models[0];
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      providerId: first?.providerId ?? '',
      modelId: first?.modelId ?? '',
    });
    setModalOpen(true);
  };

  const openEdit = (task: AutomationTaskView) => {
    const schedule =
      task.triggers.find((trigger) => trigger.kind === 'interval') ??
      task.triggers.find((trigger) => trigger.kind === 'daily') ??
      task.triggers.find((trigger) => trigger.kind === 'event');
    setEditing(task);
    setForm({
      name: task.name,
      prompt: task.prompt,
      providerId: task.providerId,
      modelId: task.modelId,
      triggerKind: schedule?.kind ?? 'interval',
      intervalMinutes: schedule?.kind === 'interval' ? schedule.minutes : 60,
      dailyTime: schedule?.kind === 'daily' ? schedule.time : '09:00',
      enabled: task.enabled,
    });
    setModalOpen(true);
  };

  const buildTrigger = (): AutomationTrigger => {
    if (form.triggerKind === 'daily') return { kind: 'daily', time: form.dailyTime };
    if (form.triggerKind === 'event') return { kind: 'event', event: 'file:captured' };
    return { kind: 'interval', minutes: form.intervalMinutes };
  };

  const handleSave = async () => {
    if (!form.name.trim() || !form.prompt.trim()) {
      messageApi.error(t('automations.namePromptRequired'));
      return;
    }
    if (!form.providerId || !form.modelId) {
      messageApi.error(t('automations.providerModelRequired'));
      return;
    }
    if (form.triggerKind === 'daily' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(form.dailyTime)) {
      messageApi.error(t('automations.dailyFormat'));
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        prompt: form.prompt,
        providerId: form.providerId,
        modelId: form.modelId,
        triggers: [buildTrigger()],
        enabled: form.enabled,
      };
      const result = editing
        ? await api.automationsUpdate(editing.id, payload)
        : await api.automationsCreate(payload);
      if (!result.ok) {
        messageApi.error(result.error ?? t('automations.saveFailed'));
        return;
      }
      if (result.tasks) setTasks(result.tasks);
      setModalOpen(false);
      messageApi.success(editing ? t('automations.updated') : t('automations.created'));
    } catch (error) {
      messageApi.error(error instanceof Error ? error.message : t('automations.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (task: AutomationTaskView, enabled: boolean) => {
    const result = await api.automationsUpdate(task.id, { enabled });
    if (!result.ok) {
      messageApi.error(result.error ?? t('automations.updateFailed'));
      return;
    }
    if (result.tasks) setTasks(result.tasks);
  };

  const handleRun = async (task: AutomationTaskView) => {
    const result = await api.automationsRun(task.id);
    if (result.ok) messageApi.success(t('automations.runStarted'));
    else {
      const reasonKey = REASON_KEYS[result.reason ?? ''];
      messageApi.warning(
        reasonKey ? t(reasonKey) : (result.error ?? t('automations.runUnavailable'))
      );
    }
    void refresh();
  };

  const handleOpenConversation = async (task: AutomationTaskView) => {
    const switched = await api.copilotSwitchThread(task.threadId);
    if (!switched.ok) {
      messageApi.error(switched.error ?? t('automations.openConversationFailed'));
      return;
    }
    await api.appSetPanelState('chat', true);
  };

  const handleDelete = async (task: AutomationTaskView) => {
    const result = await api.automationsDelete(task.id);
    if (!result.ok) {
      messageApi.error(
        result.error === 'protected'
          ? t('automations.protectedDelete')
          : (result.error ?? t('automations.deleteFailed'))
      );
      return;
    }
    if (result.tasks) setTasks(result.tasks);
    messageApi.success(t('automations.deleted'));
  };

  return (
    <>
      {contextHolder}
      <Card
        className="options-card automations-card"
        title={t('nav.automations')}
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            {t('automations.newTask')}
          </Button>
        }
      >
        <Spin spinning={loading}>
          <Typography.Paragraph type="secondary" className="automations-hint">
            {t('automations.hint')}
          </Typography.Paragraph>
          {tasks.length === 0 && !loading ? (
            <Empty description={t('automations.empty')}>
              <Button type="primary" onClick={openCreate}>
                {t('automations.createFirst')}
              </Button>
            </Empty>
          ) : (
            <div className="automation-list">
              {tasks.map((task) => {
                const modelLabel = `${task.providerName} · ${task.modelName}`;
                return (
                  <div
                    key={task.id}
                    className={task.enabled ? 'automation-row' : 'automation-row is-disabled'}
                  >
                    <div className="automation-rowHeader">
                      <Space size={6}>
                        <span className="automation-name">{task.name}</span>
                        {task.seedKey && <Tag color="blue">{t('automations.defaultTag')}</Tag>}
                        {!task.enabled && <Tag>{t('automations.disabled')}</Tag>}
                        <Switch
                          size="small"
                          checked={task.enabled}
                          onChange={(checked) => void handleToggle(task, checked)}
                        />
                      </Space>
                    </div>
                    <Typography.Paragraph ellipsis={{ rows: 1 }} className="automation-prompt">
                      {task.prompt}
                    </Typography.Paragraph>
                    <dl className="automation-meta">
                      <div>
                        <dt>{t('automations.model')}</dt>
                        <dd title={modelLabel}>{modelLabel}</dd>
                      </div>
                      <div>
                        <dt>{t('automations.trigger')}</dt>
                        <dd title={triggerSummary(task.triggers, t)}>
                          {triggerSummary(task.triggers, t)}
                        </dd>
                      </div>
                      <div>
                        <dt>{t('automations.nextRun')}</dt>
                        <dd>{nextRunLabel(task, t)}</dd>
                      </div>
                      <div>
                        <dt>{t('automations.lastRun')}</dt>
                        <dd>{lastRunLabel(task, t)}</dd>
                      </div>
                    </dl>
                    <Space wrap size={8} className="automation-actions">
                      <Button size="small" type="primary" onClick={() => void handleRun(task)}>
                        {t('automations.runNow')}
                      </Button>
                      <Button size="small" onClick={() => void handleOpenConversation(task)}>
                        {t('automations.openConversation')}
                      </Button>
                      <Button size="small" onClick={() => openEdit(task)}>
                        {t('automations.edit')}
                      </Button>
                      {!task.seedKey && (
                        <Popconfirm
                          title={t('automations.deleteTitle')}
                          description={t('automations.deleteDescription')}
                          okText={t('common.delete')}
                          cancelText={t('common.cancel')}
                          onConfirm={() => void handleDelete(task)}
                        >
                          <Button size="small" danger>
                            {t('common.delete')}
                          </Button>
                        </Popconfirm>
                      )}
                    </Space>
                  </div>
                );
              })}
            </div>
          )}
        </Spin>
      </Card>

      <Modal
        open={modalOpen}
        title={editing ? t('automations.editTitle') : t('automations.createTitle')}
        okText={t('common.save')}
        cancelText={t('common.cancel')}
        confirmLoading={saving}
        onOk={() => void handleSave()}
        onCancel={() => setModalOpen(false)}
        width={560}
      >
        <Space direction="vertical" size="middle" className="automation-form">
          <label className="automation-field">
            <span>{t('automations.name')}</span>
            <Input
              value={form.name}
              maxLength={80}
              placeholder={t('automations.namePlaceholder')}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          </label>
          <label className="automation-field">
            <span>{t('automations.prompt')}</span>
            <Input.TextArea
              value={form.prompt}
              rows={5}
              maxLength={8000}
              placeholder={t('automations.promptPlaceholder')}
              onChange={(event) => setForm({ ...form, prompt: event.target.value })}
            />
          </label>
          <label className="automation-field">
            <span>{t('automations.model')}</span>
            <Select
              value={
                form.providerId && form.modelId
                  ? `${form.providerId}\u0000${form.modelId}`
                  : undefined
              }
              options={modelOptions}
              placeholder={t('automations.modelPlaceholder')}
              onChange={(value: string) => {
                const [providerId, modelId] = value.split('\u0000');
                setForm({ ...form, providerId, modelId });
              }}
            />
          </label>
          {selectedModel && selectedModel.vision === false && (
            <Alert
              type="warning"
              showIcon
              message={t('automations.visionWarningTitle')}
              description={t('automations.visionWarningDescription')}
            />
          )}
          <label className="automation-field">
            <span>{t('automations.triggerKind')}</span>
            <Select
              value={form.triggerKind}
              options={TRIGGER_OPTIONS.map((option) => ({
                value: option.value,
                label: t(option.labelKey),
              }))}
              onChange={(value: TriggerKind) => setForm({ ...form, triggerKind: value })}
            />
          </label>
          {form.triggerKind === 'interval' && (
            <label className="automation-field">
              <span>{t('automations.intervalMinutes')}</span>
              <InputNumber
                min={1}
                max={1440}
                value={form.intervalMinutes}
                onChange={(value) =>
                  setForm({ ...form, intervalMinutes: value ?? form.intervalMinutes })
                }
              />
            </label>
          )}
          {form.triggerKind === 'daily' && (
            <label className="automation-field">
              <span>{t('automations.dailyTime')}</span>
              <Input
                value={form.dailyTime}
                placeholder="09:00"
                onChange={(event) => setForm({ ...form, dailyTime: event.target.value })}
              />
            </label>
          )}
          <label className="automation-field automation-switch">
            <span>{t('automations.enableTask')}</span>
            <Switch
              checked={form.enabled}
              onChange={(checked) => setForm({ ...form, enabled: checked })}
            />
          </label>
        </Space>
      </Modal>
    </>
  );
}
