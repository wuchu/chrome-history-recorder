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
import type { AutomationTaskView, AutomationTrigger, CopilotModelOption } from '../../bridge/types';
import './styles.css';

const api = window.desktop;

type TriggerKind = 'interval' | 'daily' | 'event';

const TRIGGER_OPTIONS: Array<{ value: TriggerKind; label: string }> = [
  { value: 'interval', label: '定时重复' },
  { value: 'daily', label: '每天定时' },
  { value: 'event', label: '抓取入库时' },
];

const STATUS_LABELS: Record<string, string> = {
  queued: '排队中',
  running: '运行中',
  paused: '已暂停',
  waiting_for_user: '等待确认',
  completed: '已完成',
  failed: '失败',
  stopped: '已停止',
  interrupted: '已中断',
  answered: '已回答',
  skipped: '已跳过',
};

const REASON_LABELS: Record<string, string> = {
  'not-found': '任务不存在',
  disabled: '任务已停用',
  'already-running': '任务正在运行',
  busy: 'AI 正忙，请稍后重试',
  'provider-unavailable': 'AI 提供商不可用',
  skipped: '已跳过',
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

function triggerSummary(triggers: AutomationTrigger[]): string {
  if (triggers.length === 0) return '未配置触发';
  return triggers
    .map((trigger) => {
      if (trigger.kind === 'interval') return `每 ${trigger.minutes} 分钟`;
      if (trigger.kind === 'daily') return `每天 ${trigger.time}`;
      return '媒体抓取入库时';
    })
    .join(' · ');
}

function nextRunLabel(task: AutomationTaskView): string {
  if (!task.enabled) return '已停用';
  if (!task.nextRunAt) return '仅手动';
  const date = new Date(task.nextRunAt);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getMonth() + 1}/${date.getDate()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function lastRunLabel(task: AutomationTaskView): string {
  if (!task.lastRun) return '尚未运行';
  const label = STATUS_LABELS[task.lastRun.status] ?? task.lastRun.status;
  if (!task.lastRun.at) return label;
  const date = new Date(task.lastRun.at);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${label} · ${date.getMonth() + 1}/${date.getDate()} ${pad(date.getHours())}:${pad(
    date.getMinutes()
  )}`;
}

export function AutomationsPage() {
  return (
    <ConsolePage className="automations-page">
      <AutomationsSurface />
    </ConsolePage>
  );
}

function AutomationsSurface() {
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
      else messageApi.error(result.error ?? '加载自动任务失败');
    } catch (error) {
      messageApi.error(error instanceof Error ? error.message : '加载自动任务失败');
    } finally {
      setLoading(false);
    }
  }, [messageApi]);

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
      messageApi.error('请填写任务名称和提示词');
      return;
    }
    if (!form.providerId || !form.modelId) {
      messageApi.error('请选择提供商和模型');
      return;
    }
    if (form.triggerKind === 'daily' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(form.dailyTime)) {
      messageApi.error('每天定时需使用 HH:mm 格式');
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
        messageApi.error(result.error ?? '保存任务失败');
        return;
      }
      if (result.tasks) setTasks(result.tasks);
      setModalOpen(false);
      messageApi.success(editing ? '自动任务已更新' : '自动任务已创建');
    } catch (error) {
      messageApi.error(error instanceof Error ? error.message : '保存任务失败');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (task: AutomationTaskView, enabled: boolean) => {
    const result = await api.automationsUpdate(task.id, { enabled });
    if (!result.ok) {
      messageApi.error(result.error ?? '更新任务失败');
      return;
    }
    if (result.tasks) setTasks(result.tasks);
  };

  const handleRun = async (task: AutomationTaskView) => {
    const result = await api.automationsRun(task.id);
    if (result.ok) messageApi.success('已开始运行');
    else messageApi.warning(REASON_LABELS[result.reason ?? ''] ?? result.error ?? '无法运行');
    void refresh();
  };

  const handleOpenConversation = async (task: AutomationTaskView) => {
    const switched = await api.copilotSwitchThread(task.threadId);
    if (!switched.ok) {
      messageApi.error(switched.error ?? '无法打开会话');
      return;
    }
    await api.appSetPanelState('chat', true);
  };

  const handleDelete = async (task: AutomationTaskView) => {
    const result = await api.automationsDelete(task.id);
    if (!result.ok) {
      messageApi.error(
        result.error === 'protected' ? '默认任务不可删除' : (result.error ?? '删除任务失败')
      );
      return;
    }
    if (result.tasks) setTasks(result.tasks);
    messageApi.success('自动任务已删除');
  };

  return (
    <>
      {contextHolder}
      <Card
        className="options-card automations-card"
        title="自动任务"
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            新建任务
          </Button>
        }
      >
        <Spin spinning={loading}>
          <Typography.Paragraph type="secondary" className="automations-hint">
            用自然语言描述任务，按时间或媒体抓取事件自动运行。
          </Typography.Paragraph>
          {tasks.length === 0 && !loading ? (
            <Empty description="还没有自动任务">
              <Button type="primary" onClick={openCreate}>
                创建第一个任务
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
                        {task.seedKey && <Tag color="blue">默认</Tag>}
                        {!task.enabled && <Tag>已停用</Tag>}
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
                        <dt>模型</dt>
                        <dd title={modelLabel}>{modelLabel}</dd>
                      </div>
                      <div>
                        <dt>触发</dt>
                        <dd title={triggerSummary(task.triggers)}>
                          {triggerSummary(task.triggers)}
                        </dd>
                      </div>
                      <div>
                        <dt>下次运行</dt>
                        <dd>{nextRunLabel(task)}</dd>
                      </div>
                      <div>
                        <dt>最近运行</dt>
                        <dd>{lastRunLabel(task)}</dd>
                      </div>
                    </dl>
                    <Space wrap size={8} className="automation-actions">
                      <Button size="small" type="primary" onClick={() => void handleRun(task)}>
                        立即运行
                      </Button>
                      <Button size="small" onClick={() => void handleOpenConversation(task)}>
                        打开会话
                      </Button>
                      <Button size="small" onClick={() => openEdit(task)}>
                        编辑
                      </Button>
                      {!task.seedKey && (
                        <Popconfirm
                          title="删除自动任务？"
                          description="任务定义会被删除，会话历史会保留。"
                          okText="删除"
                          cancelText="取消"
                          onConfirm={() => void handleDelete(task)}
                        >
                          <Button size="small" danger>
                            删除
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
        title={editing ? '编辑自动任务' : '新建自动任务'}
        okText="保存"
        cancelText="取消"
        confirmLoading={saving}
        onOk={() => void handleSave()}
        onCancel={() => setModalOpen(false)}
        width={560}
      >
        <Space direction="vertical" size="middle" className="automation-form">
          <label className="automation-field">
            <span>名称</span>
            <Input
              value={form.name}
              maxLength={80}
              placeholder="例如：每日媒体摘要"
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          </label>
          <label className="automation-field">
            <span>提示词</span>
            <Input.TextArea
              value={form.prompt}
              rows={5}
              maxLength={8000}
              placeholder="用自然语言描述任务目标，可要求使用工作区技能。"
              onChange={(event) => setForm({ ...form, prompt: event.target.value })}
            />
          </label>
          <label className="automation-field">
            <span>模型</span>
            <Select
              value={
                form.providerId && form.modelId
                  ? `${form.providerId}\u0000${form.modelId}`
                  : undefined
              }
              options={modelOptions}
              placeholder="选择提供商与模型"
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
              message="该模型可能不支持图像输入"
              description="自动打标签和重命名会失败，请为任务选择支持视觉的模型。"
            />
          )}
          <label className="automation-field">
            <span>触发方式</span>
            <Select
              value={form.triggerKind}
              options={TRIGGER_OPTIONS}
              onChange={(value: TriggerKind) => setForm({ ...form, triggerKind: value })}
            />
          </label>
          {form.triggerKind === 'interval' && (
            <label className="automation-field">
              <span>重复间隔（分钟）</span>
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
              <span>每天时间（HH:mm）</span>
              <Input
                value={form.dailyTime}
                placeholder="09:00"
                onChange={(event) => setForm({ ...form, dailyTime: event.target.value })}
              />
            </label>
          )}
          <label className="automation-field automation-switch">
            <span>启用任务</span>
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
