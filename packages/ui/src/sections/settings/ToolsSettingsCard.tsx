import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, Empty, Space, Spin, Switch, Tag, Typography, message } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import type {
  ToolCatalogEntry,
  ToolCatalogSnapshot,
  ToolCategoryId,
  ToolsEventPayload,
} from '../../bridge/types';
import './tools-settings.css';

const api = window.desktop;

const CATEGORY_ORDER: ToolCategoryId[] = [
  'browser',
  'chrome',
  'media-library',
  'workspace',
  'capture',
  'runtime',
];

const CATEGORY_LABELS: Record<ToolCategoryId, string> = {
  browser: '浏览器与 CDP',
  chrome: 'Chrome 桥',
  'media-library': '媒体库',
  workspace: 'AI 工作区',
  capture: '媒体捕获',
  runtime: '运行辅助',
};

const CATEGORY_HINTS: Record<ToolCategoryId, string> = {
  browser: '控制当前网页、执行 CDP 观察与标签页操作。',
  chrome: '通过本机桥接读取 Chrome 标签页并捕获其中的媒体。',
  'media-library': '检索与整理已入库媒体的元数据。',
  workspace: '读取和写入 AI 聊天使用的工作目录。',
  capture: '扫描页面候选并保存媒体文件。',
  runtime: '记录运行进度，供聊天时间线展示。',
};

function applyDisabled(
  tools: ToolCatalogEntry[],
  disabledTools: readonly string[]
): ToolCatalogEntry[] {
  const disabled = new Set(disabledTools);
  return tools.map((tool) => ({ ...tool, enabled: !disabled.has(tool.name) }));
}

export function ToolsSettingsCard() {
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
      setError(result.error ?? '无法加载工具列表');
    }
    setLoading(false);
  }, []);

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
        message.error(result.error ?? '保存工具设置失败');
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
    [load]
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
        title="预置工具"
        extra={
          <Button
            icon={<ReloadOutlined />}
            loading={restoring}
            disabled={!catalog || disabledSet.size === 0}
            onClick={() => void restoreAll()}
          >
            全部启用
          </Button>
        }
      >
        <Spin spinning={loading}>
          <Typography.Paragraph type="secondary" className="tools-hint">
            控制 AI 可以在对话和任务中调用哪些工具。已启用 {enabledCount}/{tools.length}。
          </Typography.Paragraph>
          {error ? <Typography.Text type="danger">{error}</Typography.Text> : null}
        </Spin>
      </Card>

      {!loading && tools.length === 0 ? (
        <Card className="options-card tools-card">
          <Empty description="暂无可用工具" />
        </Card>
      ) : null}

      {CATEGORY_ORDER.map((category) => {
        const groupTools = tools.filter((tool) => tool.category === category);
        if (groupTools.length === 0) return null;
        return (
          <Card
            key={category}
            className="options-card tools-card"
            title={CATEGORY_LABELS[category]}
          >
            <Typography.Paragraph type="secondary" className="tools-hint">
              {CATEGORY_HINTS[category]}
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
                          {tool.access === 'write' ? '写入' : '只读'}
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
                      aria-label={`${tool.enabled ? '停用' : '启用'} ${tool.name}`}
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
