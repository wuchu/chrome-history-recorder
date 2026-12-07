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
import { useI18n } from '../../i18n';
import { formatBinaryBytes, type MessageKey } from 'i18n';
import './skills-settings.css';

const api = window.desktop;

const SKIP_REASON_KEYS: Record<SkillImportSkip['reason'], MessageKey> = {
  conflict: 'settings.skills.skip.conflict',
  invalid: 'settings.skills.skip.invalid',
  'too-large': 'settings.skills.skip.tooLarge',
  'non-text': 'settings.skills.skip.nonText',
  unreadable: 'settings.skills.skip.unreadable',
  limit: 'settings.skills.skip.limit',
};

function updateEnabled(skills: SkillCatalogEntry[], name: string, enabled: boolean) {
  return skills.map((skill) => (skill.name === name ? { ...skill, enabled } : skill));
}

export function SkillsSettingsCard() {
  const { t, locale } = useI18n();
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
      setError(result.error ?? t('settings.skills.loadFailed'));
    }
    setLoading(false);
  }, [t]);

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
        message.error(result.error ?? t('settings.skills.saveFailed'));
        await load();
      }
      setPendingFor(skill.name, false);
    },
    [catalog, load, t]
  );

  const runImport = useCallback(
    async (kind: SkillImportKind) => {
      setImporting(true);
      setImportResult(null);
      try {
        const result = await api.skillsImport(kind, overwrite);
        if (!result.ok) {
          message.error(result.error ?? t('settings.skills.importFailed'));
          return;
        }
        if (result.catalog) setCatalog(result.catalog);
        if (result.result) {
          setImportResult(result.result);
          if (result.result.imported.length > 0) {
            message.success(
              t('settings.skills.importedCount', { count: result.result.imported.length })
            );
          } else if (result.result.skipped.length > 0) {
            message.warning(t('settings.skills.importedNone'));
          }
        }
      } catch (importError) {
        message.error(
          importError instanceof Error ? importError.message : t('settings.skills.importFailed')
        );
      } finally {
        setImporting(false);
      }
    },
    [overwrite, t]
  );

  const removeSkill = useCallback(
    async (skill: SkillCatalogEntry) => {
      setRemovingFor(skill.name, true);
      try {
        const result = await api.skillsRemove(skill.path);
        if (result.ok && result.catalog) {
          setCatalog(result.catalog);
          message.success(t('settings.skills.deleted', { name: skill.name }));
        } else {
          message.error(result.error ?? t('settings.skills.deleteFailed'));
        }
      } catch (removeError) {
        message.error(
          removeError instanceof Error ? removeError.message : t('settings.skills.deleteFailed')
        );
      } finally {
        setRemovingFor(skill.name, false);
      }
    },
    [t]
  );

  const skills = catalog?.skills ?? [];
  const diagnostics = catalog?.diagnostics ?? [];
  const unavailable = catalog?.root === null;
  const enabledCount = skills.filter((skill) => skill.enabled).length;

  const importMenu = {
    items: [
      { key: 'files', label: t('settings.skills.importFiles') },
      { key: 'folder', label: t('settings.skills.importFolder') },
    ],
    onClick: ({ key }: { key: string }) => void runImport(key === 'folder' ? 'folder' : 'files'),
  };

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Card
        className="options-card skills-card"
        title={t('settings.skills.title')}
        data-testid="skills-summary"
        extra={
          <Space>
            <Checkbox
              checked={overwrite}
              disabled={unavailable || importing}
              onChange={(event) => setOverwrite(event.target.checked)}
              data-testid="skills-import-overwrite"
            >
              {t('settings.skills.overwrite')}
            </Checkbox>
            <Dropdown menu={importMenu} trigger={['click']} disabled={unavailable || importing}>
              <Button
                icon={<ImportOutlined />}
                loading={importing}
                disabled={unavailable}
                data-testid="skills-import"
              >
                {t('settings.skills.import')}
              </Button>
            </Dropdown>
          </Space>
        }
      >
        <Spin spinning={loading}>
          <Typography.Paragraph type="secondary" className="skills-hint">
            {t('settings.skills.hintPrefix')}
            <code>skills/</code>
            {t('settings.skills.hintMiddle')}
            <code>skills/&lt;name&gt;/SKILL.md</code>
            {t('settings.skills.hintSuffix', { enabled: enabledCount, total: skills.length })}
          </Typography.Paragraph>
          {unavailable ? (
            <Alert
              type="warning"
              showIcon
              message={t('settings.skills.unavailableTitle')}
              description={t('settings.skills.unavailableDescription')}
            />
          ) : (
            <Typography.Text type="secondary" className="skills-root">
              {t('settings.skills.root', { path: catalog?.root ?? '…' })}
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
          message={t('settings.skills.importResult', {
            imported: importResult.imported.length,
            skipped: importResult.skipped.length,
          })}
          description={
            importResult.skipped.length > 0 ? (
              <ul className="skills-skip-list">
                {importResult.skipped.map((skip) => (
                  <li key={`${skip.path}-${skip.reason}`}>
                    <code>{skip.path}</code> — {t(SKIP_REASON_KEYS[skip.reason])}
                    {skip.message ? t('settings.skills.skipDetail', { message: skip.message }) : ''}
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
          title={t('settings.skills.diagnosticsTitle')}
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
                <span>{t('settings.skills.empty')}</span>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {t('settings.skills.emptyHint')}
                </Typography.Text>
              </Space>
            }
          />
        </Card>
      ) : null}

      {skills.length > 0 ? (
        <Card className="options-card skills-card" title={t('settings.skills.discoveredTitle')}>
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
                        {skill.source === 'directory'
                          ? t('settings.skills.source.directory')
                          : t('settings.skills.source.file')}
                      </Tag>
                      <span className="skill-size">
                        {formatBinaryBytes(skill.bodyBytes, locale)}
                      </span>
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
                      title={t('settings.skills.deleteTitle')}
                      description={t('settings.skills.deleteDescription', { name: skill.name })}
                      okText={t('common.delete')}
                      cancelText={t('common.cancel')}
                      okButtonProps={{ danger: true }}
                      onConfirm={() => void removeSkill(skill)}
                    >
                      <Button
                        danger
                        type="text"
                        icon={<DeleteOutlined />}
                        loading={deleting}
                        disabled={unavailable || deleting}
                        aria-label={t('settings.skills.deleteAria', { name: skill.name })}
                        data-testid={`skill-delete-${skill.name}`}
                      />
                    </Popconfirm>
                    <Switch
                      checked={skill.enabled}
                      loading={saving}
                      disabled={saving || unavailable}
                      onChange={(checked) => void toggleSkill(skill, checked)}
                      aria-label={`${
                        skill.enabled
                          ? t('settings.skills.toggleDisable')
                          : t('settings.skills.toggleEnable')
                      } ${skill.name}`}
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
