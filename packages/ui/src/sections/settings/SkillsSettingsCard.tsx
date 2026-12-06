import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Dropdown,
  Empty,
  Popconfirm,
  Space,
  Spin,
  Switch,
  Tag,
  Typography,
  message,
} from 'antd';
import { DeleteOutlined, ImportOutlined } from '@ant-design/icons';
import type {
  SkillCatalog,
  SkillCatalogEntry,
  SkillImportKind,
  SkillImportResult,
  SkillImportSkip,
  SkillsEventPayload,
} from '../../bridge/types';
import './skills-settings.css';

const api = window.desktop;

const SKIP_REASON_LABELS: Record<SkillImportSkip['reason'], string> = {
  conflict: '同名技能已存在',
  invalid: '校验未通过',
  'too-large': '超过大小限制',
  'non-text': '非文本内容',
  unreadable: '无法读取',
  limit: '超出批量上限',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
}

function updateEnabled(skills: SkillCatalogEntry[], name: string, enabled: boolean) {
  return skills.map((skill) => (skill.name === name ? { ...skill, enabled } : skill));
}

export function SkillsSettingsCard() {
  const [catalog, setCatalog] = useState<SkillCatalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [removing, setRemoving] = useState<ReadonlySet<string>>(new Set());
  const [importing, setImporting] = useState(false);
  const [overwrite, setOverwrite] = useState(false);
  const [importResult, setImportResult] = useState<SkillImportResult | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await api.skillsList();
    if (result.ok && result.catalog) {
      setCatalog(result.catalog);
      setError(null);
    } else {
      setError(result.error ?? '无法加载技能列表');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    return api.onSkills((payload: SkillsEventPayload) => {
      setCatalog(payload.catalog);
    });
  }, []);

  const setPendingFor = (name: string, active: boolean) => {
    setPending((current) => {
      const next = new Set(current);
      if (active) next.add(name);
      else next.delete(name);
      return next;
    });
  };

  const setRemovingFor = (name: string, active: boolean) => {
    setRemoving((current) => {
      const next = new Set(current);
      if (active) next.add(name);
      else next.delete(name);
      return next;
    });
  };

  const toggleSkill = useCallback(
    async (skill: SkillCatalogEntry, enabled: boolean) => {
      if (!catalog) return;
      const previous = catalog.skills;
      const nextSkills = updateEnabled(previous, skill.name, enabled);
      setCatalog({
        ...catalog,
        skills: nextSkills,
        diagnostics: catalog.diagnostics,
      });
      setPendingFor(skill.name, true);
      const disabled = nextSkills.filter((entry) => !entry.enabled).map((entry) => entry.name);
      const result = await api.skillsUpdate(disabled);
      if (result.ok && result.catalog) {
        setCatalog(result.catalog);
      } else {
        message.error(result.error ?? '保存技能设置失败');
        await load();
      }
      setPendingFor(skill.name, false);
    },
    [catalog, load]
  );

  const runImport = useCallback(
    async (kind: SkillImportKind) => {
      setImporting(true);
      setImportResult(null);
      try {
        const result = await api.skillsImport(kind, overwrite);
        if (!result.ok) {
          message.error(result.error ?? '导入失败');
          return;
        }
        if (result.catalog) setCatalog(result.catalog);
        if (result.result) {
          setImportResult(result.result);
          if (result.result.imported.length > 0) {
            message.success(`已导入 ${result.result.imported.length} 个技能`);
          } else if (result.result.skipped.length > 0) {
            message.warning('没有技能被导入，请查看跳过原因');
          }
        }
      } catch (importError) {
        message.error(importError instanceof Error ? importError.message : '导入失败');
      } finally {
        setImporting(false);
      }
    },
    [overwrite]
  );

  const removeSkill = useCallback(async (skill: SkillCatalogEntry) => {
    setRemovingFor(skill.name, true);
    try {
      const result = await api.skillsRemove(skill.path);
      if (result.ok && result.catalog) {
        setCatalog(result.catalog);
        message.success(`已删除 ${skill.name}`);
      } else {
        message.error(result.error ?? '删除失败');
      }
    } catch (removeError) {
      message.error(removeError instanceof Error ? removeError.message : '删除失败');
    } finally {
      setRemovingFor(skill.name, false);
    }
  }, []);

  const skills = catalog?.skills ?? [];
  const diagnostics = catalog?.diagnostics ?? [];
  const unavailable = catalog?.root === null;
  const enabledCount = skills.filter((skill) => skill.enabled).length;

  const importMenu = {
    items: [
      { key: 'files', label: '选择 Markdown 文件' },
      { key: 'folder', label: '选择文件夹' },
    ],
    onClick: ({ key }: { key: string }) => void runImport(key === 'folder' ? 'folder' : 'files'),
  };

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Card
        className="options-card skills-card"
        title="技能库"
        data-testid="skills-summary"
        extra={
          <Space>
            <Checkbox
              checked={overwrite}
              disabled={unavailable || importing}
              onChange={(event) => setOverwrite(event.target.checked)}
              data-testid="skills-import-overwrite"
            >
              覆盖同名技能
            </Checkbox>
            <Dropdown menu={importMenu} trigger={['click']} disabled={unavailable || importing}>
              <Button
                icon={<ImportOutlined />}
                loading={importing}
                disabled={unavailable}
                data-testid="skills-import"
              >
                导入技能
              </Button>
            </Dropdown>
          </Space>
        }
      >
        <Spin spinning={loading}>
          <Typography.Paragraph type="secondary" className="skills-hint">
            技能是工作区 <code>skills/</code> 目录下的 Markdown 文件或{' '}
            <code>skills/&lt;name&gt;/SKILL.md</code> 目录，会在对话开始时按需索引。已启用{' '}
            {enabledCount}/{skills.length}。
          </Typography.Paragraph>
          {unavailable ? (
            <Alert
              type="warning"
              showIcon
              message="AI 工作区不可用"
              description="无法解析工作区路径，技能的查看、导入和删除暂不可用。"
            />
          ) : (
            <Typography.Text type="secondary" className="skills-root">
              技能目录：{catalog?.root ?? '…'}
            </Typography.Text>
          )}
          {error ? (
            <Typography.Paragraph type="danger" style={{ marginTop: 8, marginBottom: 0 }}>
              {error}
            </Typography.Paragraph>
          ) : null}
        </Spin>
      </Card>

      {importResult && (importResult.imported.length > 0 || importResult.skipped.length > 0) ? (
        <Alert
          type={importResult.skipped.length > 0 ? 'warning' : 'success'}
          showIcon
          closable
          data-testid="skills-import-result"
          onClose={() => setImportResult(null)}
          message={`导入结果：成功 ${importResult.imported.length} 个，跳过 ${importResult.skipped.length} 个`}
          description={
            importResult.skipped.length > 0 ? (
              <ul className="skills-skip-list">
                {importResult.skipped.map((skip) => (
                  <li key={`${skip.path}-${skip.reason}`}>
                    <code>{skip.path}</code> — {SKIP_REASON_LABELS[skip.reason] ?? skip.reason}
                    {skip.message ? `（${skip.message}）` : ''}
                  </li>
                ))}
              </ul>
            ) : undefined
          }
        />
      ) : null}

      {diagnostics.length > 0 ? (
        <Card
          className="options-card skills-card"
          title="未加载的技能"
          data-testid="skills-diagnostics"
        >
          <ul className="skills-diagnostic-list">
            {diagnostics.map((diagnostic) => (
              <li key={`${diagnostic.path}-${diagnostic.code}`}>
                <code>{diagnostic.path}</code> — {diagnostic.message}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {!loading && skills.length === 0 ? (
        <Card className="options-card skills-card">
          <Empty
            description={
              <Space direction="vertical" size={2}>
                <span>还没有可用的技能</span>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  导入 .md 文件，或创建 skills/&lt;name&gt;/SKILL.md 目录。
                </Typography.Text>
              </Space>
            }
          />
        </Card>
      ) : null}

      {skills.length > 0 ? (
        <Card className="options-card skills-card" title="已发现的技能">
          <div className="skill-list">
            {skills.map((skill) => {
              const saving = pending.has(skill.name);
              const deleting = removing.has(skill.name);
              return (
                <div
                  key={skill.path}
                  className={skill.enabled ? 'skill-row' : 'skill-row is-disabled'}
                  data-testid={`skill-row-${skill.name}`}
                >
                  <div className="skill-main">
                    <div className="skill-titleRow">
                      <code className="skill-name">{skill.name}</code>
                      <Tag color={skill.source === 'directory' ? 'blue' : 'default'}>
                        {skill.source === 'directory' ? '文件夹' : '单文件'}
                      </Tag>
                      <span className="skill-size">{formatBytes(skill.bodyBytes)}</span>
                    </div>
                    <Typography.Paragraph
                      type="secondary"
                      ellipsis={{ rows: 2 }}
                      className="skill-description"
                    >
                      {skill.description}
                    </Typography.Paragraph>
                  </div>
                  <Space>
                    <Popconfirm
                      title="删除技能"
                      description={`确定删除 ${skill.name} 吗？该操作会移除工作区中的技能文件。`}
                      okText="删除"
                      cancelText="取消"
                      okButtonProps={{ danger: true }}
                      onConfirm={() => void removeSkill(skill)}
                    >
                      <Button
                        danger
                        type="text"
                        icon={<DeleteOutlined />}
                        loading={deleting}
                        disabled={unavailable || deleting}
                        aria-label={`删除 ${skill.name}`}
                        data-testid={`skill-delete-${skill.name}`}
                      />
                    </Popconfirm>
                    <Switch
                      checked={skill.enabled}
                      loading={saving}
                      disabled={saving || unavailable}
                      onChange={(checked) => void toggleSkill(skill, checked)}
                      aria-label={`${skill.enabled ? '停用' : '启用'} ${skill.name}`}
                      data-testid={`skill-toggle-${skill.name}`}
                    />
                  </Space>
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}
    </Space>
  );
}
