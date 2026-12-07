import { useState } from 'react';
import {
  Button,
  Card,
  Dropdown,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Spin,
  Tag,
  Typography,
  message,
} from 'antd';
import { ConsolePage } from '../../console/ConsolePage';
import { useConsoleData } from '../../console/hooks/useConsoleData';
import type { TagDefinition, VFSTagRecord } from '../../console/types';
import { useI18n } from '../../i18n';
import type { MessageKey } from 'i18n';

const { Text, Paragraph } = Typography;

interface SystemTagDefinition extends Omit<TagDefinition, 'label'> {
  labelKey: MessageKey;
}

const SYSTEM_TAGS: SystemTagDefinition[] = [
  {
    id: 'system:image',
    name: 'image',
    labelKey: 'tags.system.image',
    isSystem: true,
    sortOrder: 1,
  },
  {
    id: 'system:video',
    name: 'video',
    labelKey: 'tags.system.video',
    isSystem: true,
    sortOrder: 2,
  },
  {
    id: 'system:starred',
    name: 'starred',
    labelKey: 'tags.system.starred',
    isSystem: true,
    sortOrder: 100,
  },
  {
    id: 'system:uncategorized',
    name: 'uncategorized',
    labelKey: 'tags.system.uncategorized',
    isSystem: true,
    sortOrder: 999,
  },
];

export function TagsPage() {
  return (
    <ConsolePage titleKey="page.title.tags">
      <TagsSurface />
    </ConsolePage>
  );
}

function TagsSurface() {
  const { t } = useI18n();
  const [messageApi, contextHolder] = message.useMessage();
  const [modal, modalContextHolder] = Modal.useModal();
  const {
    tags,
    loading,
    saving,
    error,
    refreshTags,
    renameTag,
    mergeTags,
    deleteTag,
    setTagPinned,
  } = useConsoleData();

  const [renamingTag, setRenamingTag] = useState<VFSTagRecord | null>(null);
  const [mergingTag, setMergingTag] = useState<VFSTagRecord | null>(null);
  const [tagForm] = Form.useForm();
  const [mergeForm] = Form.useForm();

  const openRenameTagModal = (tag: VFSTagRecord) => {
    setRenamingTag(tag);
    tagForm.setFieldsValue({ name: tag.name, label: tag.label ?? '' });
  };

  const handleRenameTagOk = async () => {
    if (!renamingTag) return;
    try {
      const values = await tagForm.validateFields();
      await renameTag(renamingTag.id, values.name.trim(), values.label?.trim() || undefined);
      messageApi.success(t('tags.renamed'));
      setRenamingTag(null);
    } catch (formError) {
      console.error(t('tags.renameFailed'), formError);
    }
  };

  const openMergeTagModal = (tag: VFSTagRecord) => {
    setMergingTag(tag);
    mergeForm.resetFields();
  };

  const handleMergeTagOk = async () => {
    if (!mergingTag) return;
    try {
      const values = await mergeForm.validateFields();
      if (values.targetId === mergingTag.id) {
        messageApi.warning(t('tags.chooseDifferentTarget'));
        return;
      }
      await mergeTags(mergingTag.id, values.targetId);
      messageApi.success(t('tags.merged'));
      setMergingTag(null);
    } catch (formError) {
      console.error(t('tags.mergeFailed'), formError);
    }
  };

  const handleDeleteTag = async (tag: VFSTagRecord) => {
    try {
      await deleteTag(tag.id);
      messageApi.success(t('tags.deleted'));
    } catch (deleteError) {
      const text = deleteError instanceof Error ? deleteError.message : t('tags.deleteFailed');
      messageApi.error(text);
    }
  };

  const handleTogglePinned = async (tag: VFSTagRecord, pinned: boolean) => {
    try {
      await setTagPinned(tag.id, pinned);
    } catch (pinError) {
      const text = pinError instanceof Error ? pinError.message : t('tags.pinFailed');
      messageApi.error(text);
    }
  };

  const confirmDeleteTag = (tag: VFSTagRecord) => {
    modal.confirm({
      title: t('tags.deleteTitle'),
      content: t('tags.deleteDescription'),
      okText: t('common.delete'),
      okType: 'danger',
      cancelText: t('common.cancel'),
      onOk: () => handleDeleteTag(tag),
    });
  };

  const handleRefreshTags = async () => {
    try {
      await refreshTags();
      messageApi.success(t('tags.refreshed'));
    } catch (refreshError) {
      const text = refreshError instanceof Error ? refreshError.message : t('tags.refreshFailed');
      messageApi.error(text);
    }
  };

  return (
    <>
      {contextHolder}
      {modalContextHolder}
      {error ? <Text type="danger">{error}</Text> : null}
      <Spin spinning={loading} tip={t('tags.loading')}>
        <Space direction="vertical" size="large" className="full-width">
          <Card className="options-card" title={t('tags.systemTitle')}>
            <Space wrap>
              {SYSTEM_TAGS.map((tag) => (
                <Tag key={tag.id} color="blue">
                  {t(tag.labelKey)}
                </Tag>
              ))}
            </Space>
          </Card>

          <Card
            className="options-card"
            title={t('tags.vocabularyTitle')}
            extra={<Button onClick={() => void handleRefreshTags()}>{t('tags.refresh')}</Button>}
          >
            <Paragraph type="secondary" style={{ marginBottom: 8 }}>
              {t('tags.hint')}
            </Paragraph>
            {tags.length === 0 ? (
              <Text type="secondary">{t('tags.empty')}</Text>
            ) : (
              <Space wrap size={[8, 8]}>
                {tags.map((tag) => {
                  const label = tag.label || tag.name;
                  return (
                    <Dropdown
                      key={tag.id}
                      trigger={['click']}
                      menu={{
                        items: [
                          {
                            key: 'pin',
                            label: tag.is_pinned ? t('tags.unpin') : t('tags.pin'),
                            disabled: saving.tags,
                          },
                          { key: 'rename', label: t('tags.rename'), disabled: saving.tags },
                          {
                            key: 'merge',
                            label: t('tags.merge'),
                            disabled: saving.tags || tags.length < 2,
                          },
                        ],
                        onClick: ({ key }) => {
                          if (key === 'pin') {
                            void handleTogglePinned(tag, tag.is_pinned !== 1);
                          } else if (key === 'rename') {
                            openRenameTagModal(tag);
                          } else if (key === 'merge') {
                            openMergeTagModal(tag);
                          }
                        },
                      }}
                    >
                      <Tag
                        className="tag-chip"
                        color={tag.is_pinned ? 'gold' : 'cyan'}
                        closable
                        title={t('tags.chipTitle', { name: tag.name, count: tag.usage_count })}
                        onClose={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          confirmDeleteTag(tag);
                        }}
                      >
                        {tag.is_pinned ? `📌 ${label}` : label}
                      </Tag>
                    </Dropdown>
                  );
                })}
              </Space>
            )}
          </Card>
        </Space>
      </Spin>

      <Modal
        title={t('tags.renameTitle')}
        open={renamingTag !== null}
        onOk={() => void handleRenameTagOk()}
        onCancel={() => setRenamingTag(null)}
        okText={t('common.save')}
        cancelText={t('common.cancel')}
        confirmLoading={saving.tags}
      >
        <Form form={tagForm} layout="vertical">
          <Form.Item
            name="name"
            label={t('tags.name')}
            rules={[{ required: true, message: t('tags.nameRequired') }]}
            extra={t('tags.nameHint')}
          >
            <Input placeholder={t('tags.namePlaceholder')} />
          </Form.Item>
          <Form.Item name="label" label={t('tags.label')}>
            <Input placeholder={t('tags.labelPlaceholder')} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={
          mergingTag
            ? t('tags.mergeNamed', { name: mergingTag.label || mergingTag.name })
            : t('tags.mergeTitle')
        }
        open={mergingTag !== null}
        onOk={() => void handleMergeTagOk()}
        onCancel={() => setMergingTag(null)}
        okText={t('tags.mergeAction')}
        cancelText={t('common.cancel')}
        confirmLoading={saving.tags}
      >
        <Paragraph type="secondary">{t('tags.mergeDescription')}</Paragraph>
        <Form form={mergeForm} layout="vertical">
          <Form.Item
            name="targetId"
            label={t('tags.mergeInto')}
            rules={[{ required: true, message: t('tags.mergeTargetRequired') }]}
          >
            <Select
              placeholder={t('tags.mergeTargetPlaceholder')}
              showSearch
              optionFilterProp="label"
              options={tags
                .filter((tag) => tag.id !== mergingTag?.id)
                .map((tag) => ({
                  value: tag.id,
                  label: `${tag.label || tag.name} (${tag.name})`,
                }))}
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
