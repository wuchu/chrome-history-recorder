import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, Empty, Space, Spin, Switch, Tag, Typography, message } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import type {
  ToolCatalogEntry,
  ToolCatalogSnapshot,
  ToolCategoryId,
  ToolsEventPayload,
} from '../../bridge/types';
import { useI18n } from '../../i18n';
import type { MessageKey } from 'i18n';
import './tools-settings.css';

const api = window.desktop;

const CATEGORY_ORDER: ToolCategoryId[] = [
  'browser',
  'media-library',
  'workspace',
  'capture',
  'runtime',
];

const CATEGORY_KEYS: Record<ToolCategoryId, { label: MessageKey; hint: MessageKey }> = {
  browser: { label: 'tools.category.browser.label', hint: 'tools.category.browser.description' },
  'media-library': {
    label: 'tools.category.media.label',
    hint: 'tools.category.media.description',
  },
  workspace: {
    label: 'tools.category.workspace.label',
    hint: 'tools.category.workspace.description',
  },
  capture: { label: 'tools.category.capture.label', hint: 'tools.category.capture.description' },
  runtime: { label: 'tools.category.runtime.label', hint: 'tools.category.runtime.description' },
};

function applyDisabled(
  tools: ToolCatalogEntry[],
  disabledTools: readonly string[]
): ToolCatalogEntry[] {
  const disabled = new Set(disabledTools);
  return tools.map((tool) => ({ ...tool, enabled: !disabled.has(tool.name) }));
}

export function ToolsSettingsCard() {
  const { t } = useI18n();
  const [catalog, setCatalog] = useState<ToolCatalogSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [restoring, setRestoring] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await api.toolsList();
    if (result.ok && result.catalog) {
      setCatalog(result.catalog);
      setError(null);
    } else {
      setError(result.error ?? t('settings.tools.loadFailed'));
    }
    setLoading(false);
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    return api.onTools((payload: ToolsEventPayload) => {
      setCatalog((current) =>
        current
          ? {
              tools: applyDisabled(current.tools, payload.disabledTools),
              disabledTools: payload.disabledTools,
            }
          : current
      );
    });
  }, []);

  const disabledSet = useMemo(
    () => new Set(catalog?.disabledTools ?? []),
    [catalog?.disabledTools]
  );

  const saveDisabled = useCallback(
    async (nextDisabled: string[], toolName?: string) => {
      if (toolName) setPending((current) => new Set(current).add(toolName));
      const result = await api.toolsUpdate(nextDisabled);
      if (result.ok && result.catalog) {
        setCatalog(result.catalog);
      } else {
        message.error(result.error ?? t('settings.tools.saveFailed'));
        await load();
      }
      if (toolName) {
        setPending((current) => {
          const next = new Set(current);
          next.delete(toolName);
          return next;
        });
      }
    },
    [load, t]
  );

  const toggleTool = useCallback(
    (tool: ToolCatalogEntry, enabled: boolean) => {
      const next = new Set(disabledSet);
      if (enabled) next.delete(tool.name);
      else next.add(tool.name);
      setCatalog((current) =>
        current
          ? {
              tools: applyDisabled(current.tools, [...next]),
              disabledTools: [...next],
            }
          : current
      );
      void saveDisabled([...next], tool.name);
    },
    [disabledSet, saveDisabled]
  );

  const restoreAll = useCallback(async () => {
    setRestoring(true);
    await saveDisabled([]);
    setRestoring(false);
  }, [saveDisabled]);

  const tools = catalog?.tools ?? [];
  const enabledCount = tools.filter((tool) => tool.enabled).length;

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Card
        className="options-card tools-card tools-summary"
        title={t('settings.tools.title')}
        extra={
          <Button
            icon={<ReloadOutlined />}
            loading={restoring}
            disabled={!catalog || disabledSet.size === 0}
            onClick={() => void restoreAll()}
          >
            {t('settings.tools.enableAll')}
          </Button>
        }
      >
        <Spin spinning={loading}>
          <Typography.Paragraph type="secondary" className="tools-hint">
            {t('settings.tools.hint', { enabled: enabledCount, total: tools.length })}
          </Typography.Paragraph>
          {error ? <Typography.Text type="danger">{error}</Typography.Text> : null}
        </Spin>
      </Card>

      {!loading && tools.length === 0 ? (
        <Card className="options-card tools-card">
          <Empty description={t('settings.tools.empty')} />
        </Card>
      ) : null}

      {CATEGORY_ORDER.map((category) => {
        const groupTools = tools.filter((tool) => tool.category === category);
        if (groupTools.length === 0) return null;
        return (
          <Card
            key={category}
            className="options-card tools-card"
            title={t(CATEGORY_KEYS[category].label)}
          >
            <Typography.Paragraph type="secondary" className="tools-hint">
              {t(CATEGORY_KEYS[category].hint)}
            </Typography.Paragraph>
            <div className="tool-list">
              {groupTools.map((tool) => {
                const saving = pending.has(tool.name);
                return (
                  <div
                    key={tool.name}
                    className={tool.enabled ? 'tool-row' : 'tool-row is-disabled'}
                  >
                    <div className="tool-main">
                      <div className="tool-titleRow">
                        <code className="tool-name">{tool.name}</code>
                        <span className="tool-label">{tool.label}</span>
                        <Tag color={tool.access === 'write' ? 'orange' : 'default'}>
                          {tool.access === 'write'
                            ? t('settings.tools.write')
                            : t('settings.tools.readOnly')}
                        </Tag>
                      </div>
                      <Typography.Paragraph
                        type="secondary"
                        ellipsis={{ rows: 2 }}
                        className="tool-description"
                      >
                        {tool.description}
                      </Typography.Paragraph>
                    </div>
                    <Switch
                      checked={tool.enabled}
                      loading={saving}
                      disabled={saving}
                      onChange={(checked) => toggleTool(tool, checked)}
                      aria-label={`${
                        tool.enabled ? t('common.disable') : t('common.enable')
                      } ${tool.name}`}
                    />
                  </div>
                );
              })}
            </div>
          </Card>
        );
      })}
    </Space>
  );
}
