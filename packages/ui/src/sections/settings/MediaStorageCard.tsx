import { useEffect, useState } from 'react';
import { Alert, Button, Card, Form, Input, Modal, Space, Typography, message } from 'antd';
import type { MediaStorageInfo, MediaStorageUpdateResult } from '../../console/types';

const { Paragraph, Text } = Typography;

export interface MediaStorageCardProps {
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
  const [messageApi, contextHolder] = message.useMessage();
  const [draft, setDraft] = useState(info?.custom ? info.path : '');

  useEffect(() => {
    setDraft(info?.custom ? info.path : '');
  }, [info?.custom, info?.path]);

  const handleSave = async () => {
    try {
      const result = await onSave(draft.trim());
      if (!result.success) {
        messageApi.error(result.error ?? '保存媒体存储目录失败');
        return;
      }
      messageApi.success('媒体存储目录已保存');
      if (!result.restartRequired) return;
      Modal.confirm({
        title: '需要重启后端',
        content:
          '媒体存储目录已保存。重启后端后新目录才会生效；重启前仍使用原目录。若已有媒体在原目录，请先手动把 blobs 文件复制到新目录。',
        okText: '立即重启',
        cancelText: '稍后',
        onOk: async () => {
          try {
            await onRestart();
            messageApi.success('后端正在重启');
          } catch (error) {
            messageApi.error(error instanceof Error ? error.message : '重启后端失败');
          }
        },
      });
    } catch (error) {
      messageApi.error(error instanceof Error ? error.message : '保存媒体存储目录失败');
    }
  };

  return (
    <Card
      className="options-card"
      title="媒体存储目录"
      extra={
        <Button loading={saving} onClick={onRefresh}>
          刷新
        </Button>
      }
    >
      {contextHolder}
      <Paragraph type="secondary" style={{ marginBottom: 16 }}>
        媒体文件直接存放在该目录（例如 NAS
        挂载点）；数据库、配置和缩略图仍保留在本地工作区。留空使用默认目录。
      </Paragraph>

      {!info ? (
        <Alert
          type="info"
          showIcon
          title="未连接后端"
          description="连接后端后可以配置媒体存储目录。"
        />
      ) : (
        <Form layout="vertical">
          <Form.Item
            label="目录路径"
            validateStatus={info.available ? undefined : 'error'}
            help={info.available ? undefined : info.error}
            extra={`当前生效：${info.path}；默认：${info.defaultPath}`}
          >
            <Input
              aria-label="媒体存储目录"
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
              title="已有媒体不会自动搬迁"
              description="切换目录只会影响之后的读写。请手动把原 blobs 目录中的文件复制到新目录，否则旧媒体会显示为文件缺失。"
            />
          )}

          <Space>
            <Button type="primary" loading={saving} onClick={() => void handleSave()}>
              保存目录
            </Button>
            <Text type="secondary" style={{ fontSize: 12 }}>
              保存不同路径后需要重启后端才能生效
            </Text>
          </Space>
        </Form>
      )}
    </Card>
  );
}
