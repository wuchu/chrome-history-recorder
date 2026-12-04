## Context

桌面窗口由一个铺满窗口的受信任 chrome view（title band、导航 rail、Chat 列）叠加各分区 `WebContentsView` 组成。非 Home 分区的内容视图从 `TITLEBAR_HEIGHT`（44px）开始，title band 已经显示当前分区标题（`SECTION_TITLE`）。

但分区页面内部仍然各有一套头部：

- 标签 / 任务 / 设置：`ConsoleSectionHeader`（h1 + 描述），其中标签页还带「刷新标签」按钮。
- 下载：独立的 `<header><h1>下载</h1>` + 数量 + 「清除已完成」。
- 媒体库：`MediaLibrary` 里的 `<Title>` + `<Text>` 副标题 + 右侧控件（媒体库/回收站 Segmented、总数、VFS 状态、回收站批量操作）。

页面内边距也分三套：`.console-page` 为 `24px 32px 48px`，`.console-pageBleed` 为 `0`，下载页 `main` 为 `16px 20px`。

首页 title band 里，`.tab-list { flex: 1 }` 把标签列表撑满，「+」按钮（`#tab-new`）被推到 Chat 开关左侧；同时它继承了全局 `button` 的 1px 描边和深色背景。

约束：

- 分区页面是独立 renderer，无法直接读取 title band 的状态；本变更不引入跨 renderer 的标题同步。
- `.tab-strip` 是窗口拖动区，新增/移动的控件必须 `-webkit-app-region: no-drag`。
- 媒体库的 `console-pageBleed` 目前依赖 `overflow: hidden` 防止页面双滚动条，`VirtualMasonryGrid` 自带滚动容器。
- 下载页没有 `ConsolePage` 包裹，只加载 `styles/pages.css`。

## Goals / Non-Goals

**Goals:**

- 分区标题只在 title band 出现一次；页面不再渲染 title/subtitle。
- 页面 header 里的功能性控件全部保留，并放到合理的新位置。
- 「+」按钮紧贴最后一个标签，无描边、Chrome 风格圆形 hover 区。
- 五个分区页面统一 6px 内边距，内容控件内部 padding 不变。
- 下载列表在删除 header 后仍能正确占满并独立滚动。

**Non-Goals:**

- 不改标签模型、分区路由、IPC、持久化、主题、Chat / 捕获面板。
- 不改变 title band 的高度、交通灯预留区、拖动/双击行为。
- 不重新设计媒体库的搜索、筛选、批量操作功能，只调整标题区和外边距。
- 不为分区页面新增独立的“页面标题”替代品（如面包屑、图标标题栏）。

## Decisions

### D1. 各页面 header 的处置

| 页面 | 原 header 内容 | 新位置 |
| --- | --- | --- |
| 标签 | 标题/副标题 + 刷新标签 | 删除标题；刷新按钮移到「AI 标签词表」`Card` 的 `extra` |
| 任务 | 标题/副标题 | 直接删除，`Spin` 内容顶到 6px 内边距处 |
| 设置 | 标题/副标题 | 直接删除 |
| 下载 | 标题 + 数量 + 清除已完成 | 新的一行 `.downloads-toolbar`：数量在左、按钮在右 |
| 媒体库 | 标题/副标题 + 右侧控件 | 去掉标题块；`header` 改为无标题工具条，保留 Segmented / 计数 / VFS 状态 / 回收站操作 |

备选与取舍：

- 标签页保留一条只有「刷新标签」的工具条：与 6px 密度目标相悖，且该按钮不是高频操作；放进卡片 `extra` 更贴近它作用的内容。
- 媒体库把 Segmented 并进搜索行：会让搜索行挤入 4 个以上控件，并把“视图切换”和“查询”两个概念混在一起；保留独立工具条更清晰。
- 下载页把按钮放进列表首项：列表为空时控件会消失，不可取。

媒体库工具条沿用原 `Space wrap`，只移除标题块；行内控件按右对齐（`justify-content: flex-end`），保持原 header 右侧操作区的肌肉记忆。窄窗口下继续换行。

### D2. 删除 `ConsoleSectionHeader`

`ConsoleSectionHeader` 只有标签、任务、设置三处引用，删除组件与 `console.css` 中的 `.console-section-header` / `h1` / `p` 规则。`ConsolePage` 继续保留，负责主题与页面背景。

不做“保留组件但不再使用”：会留下死代码和误导性的样式钩子。

### D3. 「+」按钮与标签条布局

CSS 调整（`shell.css`）：

```css
.tab-list {
  flex: 0 1 auto;   /* 原 flex: 1 */
  min-width: 0;     /* 保证溢出时能收缩 */
}

.tab {
  flex: 0 1 auto;   /* 原 flex: 0 1 210px */
  width: 210px;     /* flex-basis 在收缩容器里不参与内容宽度，改用 width */
}

#tab-new {
  flex: none;
  width: 28px;
  min-width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--muted);
}

#tab-new:hover:not(:disabled) {
  border-color: transparent;   /* 覆盖全局 hover 的 accent 边框色 */
  background: #303030;
  color: var(--fg);
}
```

行为：

- 标签较少时，`.tab-list` 按标签声明的 210px 宽度布局（`width: 210px` + 可收缩），「+」紧跟其后，间隔 4px；剩余宽度由 `.tab-strip` / `#titleband` 作为拖动区。
- 实现时发现：只把 `.tab-list` 改成 `flex: 0 1 auto` 会让标签按内容宽度（约 110px）渲染，因为 shrink-to-fit 容器按内容而非 flex-basis 计算宽度；因此把标签的首选宽度从 `flex-basis` 改为显式 `width: 210px`，保留原视觉宽度，同时仍允许在空间不足时收缩。
- 标签多到超出时，`.tab-list` 收缩到可用宽度后横向滚动；「+」在滚动容器之外，保持在标签条尾部可见。
- 不使用绝对定位，也不把「+」塞进 `.tab-list`：前者在溢出/换行时不可靠，后者会随标签一起滚走。
- 保留 `-webkit-app-region: no-drag`。

### D4. 统一 6px 内边距

```css
/* console.css */
.console-page {
  padding: 6px;
}

.console-pageBleed {
  padding: 6px;
  overflow: hidden;   /* 保留，避免页面双滚动条 */
}
```

- 媒体库的 `console-pageBleed` 从 0 改为 6px；`VirtualMasonryGrid` 的滚动行为不变。
- 标签/任务/设置的 Ant Design `Space` 与卡片间距保持原样，只是外边距收紧。
- 卡片、搜索行、工具条等控件自身的 padding（例如 `.searchRow` 的 `10px 12px 6px`）不改——它们属于控件内部布局，不是页面内边距。

### D5. 下载页改为 flex 布局

删除 header 后不再有固定的 140px 头部高度，`max-height: calc(100vh - 140px)` 失去意义。改为：

```css
/* pages.css */
#root {
  display: flex;
  flex-direction: column;
  height: 100vh;
}

main {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 6px;
}

.list {
  flex: 1;
  min-height: 0;
  max-height: none;
  overflow: auto;
}
```

组件返回 `<div className="downloads-toolbar">` + `<main>`；工具条放在 `main` 之外（`#root` 的直接子元素），获得 6px 外边距的对齐。工具条样式沿用 `.row` 的间距语义，新增 `.downloads-toolbar { display:flex; justify-content:space-between; align-items:center; padding: 6px 6px 0; }`。

备选：继续用 `calc(100vh - Npx)`。被否：头部高度、padding、字体缩放都会让魔法数再次漂移。

### D6. 媒体库 header → 工具条

`MediaLibrary.tsx` 删除 `<Title>` / `<Text>` 块，`header` 内的 `<Space wrap>` 保留。`MediaLibrary.module.css`：

```css
.header {
  justify-content: flex-end;  /* 原 space-between */
  align-items: center;        /* 原 flex-start */
}
```

`.mediaSurface` 的边框、圆角与内部搜索行不变。这样 6px 页面内边距 + 卡片自身 padding 形成两级层次。

### D7. 媒体库状态控件放进 title band（跨 renderer）

媒体库页面在独立的 section `WebContentsView` 中渲染，而 title band 属于 chrome view，两者不能共享 React 树或直接访问 DOM。因此通过主进程中继：

```text
媒体库 renderer ──publish(state)──▶ main（校验 sender、缓存、广播）──▶ chrome view
chrome view ──command(set-view)────▶ main（校验 sender）──▶ 媒体库 renderer
```

- 新增 `LibraryToolbarState`：`{ ready, view, total, trashCount, trashSize, vfsConnected }`。
- 新增 `LibraryToolbarCommand`：`{ type: 'set-view', view: 'active' | 'trash' }`。
- IPC：`libraryToolbarGet` / `libraryToolbarPublish` / `libraryToolbarCommand`；事件：`libraryToolbar` / `libraryToolbarCommand`。
- 安全：`publish` 只接受媒体库 section view 的 sender；`command` 只接受 chrome view 的 sender；状态和命令都经过 `sanitizeLibraryToolbarState` / `sanitizeLibraryToolbarCommand` 校验与数值归一化。
- 媒体库在 `view`、`total`、`trashCount`、`trashSize`、`vfsConnected` 变化时发布状态；重建媒体库 view 时主进程把 `ready` 置回 false，避免显示过期数据。
- Shell 在 `section.activeSection === 'library' && state.ready` 时渲染控件；点击切换时先乐观更新本地 view，再发送命令。媒体库收到命令后调用 `onViewChange`（LibraryPage 负责持久化）。
- title band 永远保持深色，因此控件使用 shell.css 的原生按钮/圆点样式，不引入 Ant Design 主题；这也符合现有“Home shell remains dark”的约定。
- 回收站的「恢复全部 / 清空回收站」保留在页面内（仅在回收站视图显示），避免把破坏性操作放进窗口 chrome。

被否掉的备选：

- 把媒体库 view 的 bounds 上移到 title band 内自己画工具栏：会覆盖 chrome view、丢失分区标题和 Chat 开关，破坏现有窗口组成。
- 在 chrome view 里引入 Ant Design `Segmented`/`Tag`：需要额外的 `ConfigProvider` 和主题同步，且 title band 与 console 主题本就独立，收益低。

## Risks / Trade-offs

- **6px 显得过紧 / 露出 body 背景** → 页面背景仍是 `--options-bg` / 渐变；实现后在明暗主题下各目检一次，必要时只调 `.console-page` 而保留媒体库 6px 的约定。- **媒体库搜索建议被 6px 边缘裁切** → `.console-pageBleed` 仍是 `overflow: hidden`；建议面板在视口内弹出，实测上下边界，若被裁切则只对页面容器放宽 overflow，不改变 grid 滚动。
- **「+」按钮的全局按钮样式回渗** → 全局 `button:hover` 设置 `border-color`；`#tab-new` 使用 `border: 0` 且 hover 明确覆盖，确保任何状态都无描边。
- **标签溢出时「+」位置** → 依赖 `flex: 0 1 auto` + 列表自身 `overflow-x: auto`；手动用 1 / 3 / 15 个标签验证「+」始终可见。
- **下载页 flex 高度链断裂** → `#root` 固定 `100vh`，`main` / `.list` 逐级 `min-height: 0`；验证空列表、长列表、窗口缩放。
- **控件发现性下降** → 标签刷新移到卡片 `extra`、下载清除移到顶部行，都属于“作用于当前卡片/列表”的操作，位置更贴近上下文；截图确认。
- **回收站模式失去页面级标题** → 只有 Segmented 表达当前视图；title band 仍显示「媒体库」。本变更接受这一点，未引入跨 renderer 标题同步。
- **title band 控件短暂显示旧状态** → Shell 在切换时乐观更新 view；主进程在媒体库 view 重建时把 `ready` 置回 false；首次加载以 `libraryToolbarGet` 拉取缓存。
- **跨 renderer 消息被伪造** → 主进程按 sender 精确校验：状态只接受媒体库 section view，命令只接受 chrome view，且都经过字段校验。
- **文档/截图** → UI 变更需要在 PR 中附首页标签条与五个分区的截图。

## Migration Plan

- 无数据、协议或持久化迁移；纯 JSX/CSS 调整。
- 实现顺序：删除 console header 与页面标题 → 补齐控件新位置 → 统一下载页 flex 布局 → 6px 内边距 → 标签条与「+」按钮 → 目检与构建/测试。
- 回滚：还原相关 JSX 与三个样式文件即可，不涉及存储。
- 手动验证：五个分区的标题/控件、明暗主题、媒体库搜索建议与回收站、下载列表空/长状态、1/3/15 个标签下的「+」位置、窗口拖动与双击缩放。

## Open Questions

- 「+」按钮用 28px 还是与标签同高的 29px？先按 28px（Chrome 量级）实现，目检后再定。
- 媒体库工具条右对齐；如果去掉标题后左侧显得空，可改为左对齐 Segmented + 右侧计数/操作的两组布局。
- 下载工具条与列表之间的垂直间距 6px 是否足够？以截图为准。
