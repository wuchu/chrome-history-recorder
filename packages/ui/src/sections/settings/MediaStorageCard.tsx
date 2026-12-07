import { useEffect, useState } from 'react';
import { Alert, Button, Card, Form, Input, Modal, Space, Typography, message } from 'antd';
import { useI18n } from '../../i18n';
import type { MediaStorageInfo, MediaStorageUpdateResult } from '../../console/types';

const { Paragraph, Text } = Typography;

interface MediaStorageCardProps {
  info: MediaStorageInfo | null;
  saving: boolean;
  onRefresh: () => void;
  onSave: (path: string) => Promise<MediaStorageUpdateResult>;
  onRestart: () => Promise<unknown>;
}

export function MediaStorageCard({
  info,
  saving,
  onRefresh,
  onSave,
  onRestart,
}: MediaStorageCardProps) {
  const { t } = useI18n();
  const [messageApi, contextHolder] = message.useMessage();
  const [draft, setDraft] = useState(info?.custom ? info.path : '');

  useEffect(() => {
    setDraft(info?.custom ? info.path : '');
  }, [info?.custom, info?.path]);

  const handleSave = async () => {
    try {
      const result = await onSave(draft.trim());
      if (!result.success) {
        messageApi.error(result.error ?? t('mediaStorage.saveFailed'));
        return;
      }
      messageApi.success(t('mediaStorage.saved'));
      if (!result.restartRequired) return;
      Modal.confirm({
        title: t('mediaStorage.restartTitle'),
        content: t('mediaStorage.restartContent'),
        okText: t('mediaStorage.restartNow'),
        cancelText: t('mediaStorage.later'),
        onOk: async () => {
          try {
            await onRestart();
            messageApi.success(t('mediaStorage.restarting'));
          } catch (error) {
            messageApi.error(
              error instanceof Error ? error.message : t('mediaStorage.restartFailed')
            );
          }
        },
      });
    } catch (error) {
      messageApi.error(error instanceof Error ? error.message : t('mediaStorage.saveFailed'));
    }
  };

  return (
    <Card
      className="options-card"
      title={t('mediaStorage.title')}
      extra={
        <Button loading={saving} onClick={onRefresh}>
          {t('common.refresh')}
        </Button>
      }
    >
      {contextHolder}
      <Paragraph type="secondary" style={{ marginBottom: 16 }}>
        {t('mediaStorage.description')}
      </Paragraph>

      {!info ? (
        <Alert
          type="info"
          showIcon
          title={t('mediaStorage.notConnected')}
          description={t('mediaStorage.notConnectedDesc')}
        />
      ) : (
        <Form layout="vertical">
          <Form.Item
            label={t('mediaStorage.pathLabel')}
            validateStatus={info.available ? undefined : 'error'}
            help={info.available ? undefined : info.error}
            extra={t('mediaStorage.currentAndDefault', {
              current: info.path,
              default: info.defaultPath,
            })}
          >
            <Input
              aria-label={t('mediaStorage.title')}
              value={draft}
              placeholder={info.defaultPath}
              onChange={(event) => setDraft(event.target.value)}
              onPressEnter={() => void handleSave()}
            />
          </Form.Item>

          {(info.custom || draft.trim().length > 0) && (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 16 }}
              title={t('mediaStorage.existingNotMovedTitle')}
              description={t('mediaStorage.existingNotMovedDesc')}
            />
          )}

          <Space>
            <Button type="primary" loading={saving} onClick={() => void handleSave()}>
              {t('mediaStorage.save')}
            </Button>
            <Text type="secondary" style={{ fontSize: 12 }}>
              {t('mediaStorage.restartHint')}
            </Text>
          </Space>
        </Form>
      )}
    </Card>
  );
}
