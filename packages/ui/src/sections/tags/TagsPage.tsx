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
import { ConsolePage, ConsoleSectionHeader } from '../../console/ConsolePage';
import { useConsoleData } from '../../console/hooks/useConsoleData';
import type { TagDefinition, VFSTagRecord } from '../../console/types';

const { Text, Paragraph } = Typography;

const SYSTEM_TAGS: TagDefinition[] = [
  { id: 'system:image', name: 'image', label: '📷 图片', isSystem: true, sortOrder: 1 },
  { id: 'system:video', name: 'video', label: '🎬 视频', isSystem: true, sortOrder: 2 },
  { id: 'system:starred', name: 'starred', label: '⭐ 已收藏', isSystem: true, sortOrder: 100 },
  {
    id: 'system:uncategorized',
    name: 'uncategorized',
    label: '未分类',
    isSystem: true,
    sortOrder: 999,
  },
];

export function TagsPage() {
  return (
    <ConsolePage>
      <TagsSurface />
    </ConsolePage>
  );
}

function TagsSurface() {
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
      messageApi.success('标签已重命名');
      setRenamingTag(null);
    } catch (formError) {
      console.error('标签重命名失败:', formError);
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
        messageApi.warning('请选择不同的目标标签');
        return;
      }
      await mergeTags(mergingTag.id, values.targetId);
      messageApi.success('标签已合并');
      setMergingTag(null);
    } catch (formError) {
      console.error('标签合并失败:', formError);
    }
  };

  const handleDeleteTag = async (tag: VFSTagRecord) => {
    try {
      await deleteTag(tag.id);
      messageApi.success('标签已删除');
    } catch (deleteError) {
      const text = deleteError instanceof Error ? deleteError.message : '删除标签失败';
      messageApi.error(text);
    }
  };

  const handleTogglePinned = async (tag: VFSTagRecord, pinned: boolean) => {
    try {
      await setTagPinned(tag.id, pinned);
    } catch (pinError) {
      const text = pinError instanceof Error ? pinError.message : '置顶标签失败';
      messageApi.error(text);
    }
  };

  const confirmDeleteTag = (tag: VFSTagRecord) => {
    modal.confirm({
      title: '删除标签',
      content: '确定要删除这个标签吗？已分类文件上的同名标签会被移除。',
      okText: '删除',
      okType: 'danger',
      cancelText: '取消',
      onOk: () => handleDeleteTag(tag),
    });
  };

  const handleRefreshTags = async () => {
    try {
      await refreshTags();
      messageApi.success('标签词表已刷新');
    } catch (refreshError) {
      const text = refreshError instanceof Error ? refreshError.message : '刷新标签失败';
      messageApi.error(text);
    }
  };

  return (
    <>
      {contextHolder}
      {modalContextHolder}
      <ConsoleSectionHeader
        title="标签"
        description="系统标签只读；AI 标签词表由分类任务自动创建和归并。"
        actions={<Button onClick={() => void handleRefreshTags()}>刷新标签</Button>}
      />
      {error ? <Text type="danger">{error}</Text> : null}
      <Spin spinning={loading} tip="加载标签中...">
        <Space direction="vertical" size="large" className="full-width">
          <Card className="options-card" title="系统标签">
            <Space wrap>
              {SYSTEM_TAGS.map((tag) => (
                <Tag key={tag.id} color="blue">
                  {tag.label}
                </Tag>
              ))}
            </Space>
          </Card>

          <Card className="options-card" title="AI 标签词表">
            <Paragraph type="secondary" style={{ marginBottom: 8 }}>
              标签由 AI 分类时自动创建和归并。点击标签可置顶、重命名或合并；点击 × 删除。
            </Paragraph>
            {tags.length === 0 ? (
              <Text type="secondary">暂无标签。运行 AI 分类后，标签会自动出现在这里。</Text>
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
                            label: tag.is_pinned ? '取消置顶' : '置顶',
                            disabled: saving.tags,
                          },
                          { key: 'rename', label: '重命名', disabled: saving.tags },
                          {
                            key: 'merge',
                            label: '合并到…',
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
                        title={`${tag.name} · 使用 ${tag.usage_count} 次`}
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
        title="重命名标签"
        open={renamingTag !== null}
        onOk={() => void handleRenameTagOk()}
        onCancel={() => setRenamingTag(null)}
        okText="保存"
        cancelText="取消"
        confirmLoading={saving.tags}
      >
        <Form form={tagForm} layout="vertical">
          <Form.Item
            name="name"
            label="标签名"
            rules={[{ required: true, message: '请输入标签名' }]}
            extra="用于 AI 分类匹配与入库，建议使用小写英文或拼音"
          >
            <Input placeholder="例如：cat, game, screenshot" />
          </Form.Item>
          <Form.Item name="label" label="显示名称">
            <Input placeholder="例如：🐱 猫咪, 🎮 游戏" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={mergingTag ? `合并「${mergingTag.label || mergingTag.name}」` : '合并标签'}
        open={mergingTag !== null}
        onOk={() => void handleMergeTagOk()}
        onCancel={() => setMergingTag(null)}
        okText="合并"
        cancelText="取消"
        confirmLoading={saving.tags}
      >
        <Paragraph type="secondary">
          源标签的别名与使用记录会合并到目标标签，源标签随后删除。
        </Paragraph>
        <Form form={mergeForm} layout="vertical">
          <Form.Item
            name="targetId"
            label="合并到"
            rules={[{ required: true, message: '请选择目标标签' }]}
          >
            <Select
              placeholder="选择目标标签"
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
