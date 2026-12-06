## Context

`packages/ui/src/sections/settings/SettingsPage.tsx` currently renders one `Space` containing:

1. 桌面 controls (`DesktopSettingsCard`)
2. 数据与 Profile
3. 视频捕获 (basic)
4. Ollama 设置
5. AI 提供商 / 聊天人格 / AI 工作目录 (`AiChatSettingsCard`, three sibling cards)
6. 外观
7. 工作区
8. A `Collapse` labeled 高级与诊断 containing 服务状态, 媒体索引维护, 存储与工作空间, and 视频捕获（高级）

The page is owned by `packages/ui`, consumes only `window.desktop` data already loaded by `useConsoleData`, and follows the console visual system (`options-card`, `console-page`, shared tokens). The global rail is the only section-level navigation; no in-console navigation exists today.

The recent AI configuration work added three more cards, making the stack long enough that users must scroll past unrelated sections to reach AI or storage settings.

## Goals / Non-Goals

**Goals:**

- Make every configuration area reachable in one click from a stable, named tab.
- Keep all existing forms, handlers, and persistence calls unchanged.
- Preserve unsaved drafts while the user moves between tabs.
- Keep the tab bar visually consistent with the console card surface.

**Non-Goals:**

- No changes to backend RPCs, `useConsoleData`, provider config, or IPC.
- No new settings or new validation rules.
- No reordering of fields inside existing cards.
- No cross-section navigation changes or new rail destinations.
- No persistence of the last selected tab across app restarts (default is always 通用).

## Decisions

### 1. Five tabs, grouped by user intent

```
设置
├── 通用          桌面 · 外观
├── AI            AI 提供商 / 聊天人格 / AI 工作目录 · Ollama 设置
├── 捕获          视频捕获 · 视频捕获（高级）
├── 存储与数据    数据与 Profile · 工作区 · 存储与工作空间 · 媒体索引维护
└── 诊断          服务状态
```

Mapping rationale:

- 桌面 and 外观 are personal app preferences; 通用 is the default tab.
- Both AI surfaces live together: chat providers/personality/workspace and Ollama (media classification, vision model, chat concurrency, language).
- Video capture settings and their advanced options share one tab; the advanced card no longer hides inside a collapse.
- Profile, workspace, storage path, and media index all mutate or describe persistent data.
- Service status is operational/diagnostic and stands alone.

The outer 高级与诊断 `Collapse` is removed; its children are redistributed. This is the main structural removal.

### 2. Top-positioned Ant Design `Tabs`

Use `Tabs` with default top position and `items`:

- Top tabs keep the full content width for wide forms (provider modal trigger, tables, path inputs) and avoid the fixed left gutter of `tabPosition="left"` in a section that may run on narrower windows.
- Ant Design already owns focus/keyboard behavior (`tablist`/`tab` roles, arrow keys), so no custom tab semantics are needed.
- Alternatives considered:
  - **Left/side tabs (macOS settings style):** better scanability but consumes ~160px permanently and crowds the provider list at narrow widths.
  - **Segmented control:** visually compact but semantically wrong for five panes with long content and no built-in pane roles.
  - **Vertical anchor list inside one scroll:** does not solve the "too much scrolling" complaint.

### 3. Lazy initial render, keep visited panes mounted

Ant Design tabs render the active pane first and keep a pane mounted after its first visit by default. We rely on that instead of destroying inactive panes:

- Drafts (provider form, workspace path, host override textarea, video size) survive switching tabs.
- Hidden tabs do not fetch on first settings load; `AiChatSettingsCard` and the workspace card only load when their tab is first opened.
- Clicking a tab does not remount forms or reset scroll unexpectedly.

`destroyOnHidden` stays off. The page-level `useConsoleData` hooks remain mounted at the surface level, so shared status (Ollama health, workspace info, VFS connection) is available to every tab without re-fetching per pane.

### 4. A single pane wrapper for spacing

Each pane renders `Space direction="vertical" size="large" className="full-width"` around its cards, matching the current page rhythm. `AiChatSettingsCard` returns a fragment of three cards, so the AI pane wrapper supplies the same inter-card spacing it gets today from the page-level `Space`. No changes to `AiChatSettingsCard` internals are planned.

### 5. Visual treatment with console tokens

Add an `options-tabs` class (plus a tab-bar class if needed) in `console.css`:

- Remove the default heavy Ant Design ink bar in favor of a subtle accent consistent with `--primary`.
- Align the tab bar horizontally with card padding and give it a compact, card-adjacent background.
- Keep the content area free of an extra wrapper card so existing `options-card` shadows remain the visual unit.

### 6. Stable test hooks

- `data-testid="settings-tabs"` on the `Tabs` root.
- `data-testid="settings-tab-<key>"` on each tab label (`general`, `ai`, `capture`, `storage`, `diagnostics`).
- `data-testid="settings-pane-<key>"` on each pane wrapper.
- Existing ids (`ai-provider-list`, `ai-personality`, `ai-working-dir`, `ai-provider-form`) remain unchanged.

## Risks / Trade-offs

- **Discoverability moves down one level** → Tab labels use familiar domain words (AI, 捕获, 存储与数据, 诊断), and 通用 remains the default so no setting disappears behind an unknown label. The AI tab label is explicit rather than icon-only.
- **Draft loss if panes were destroyed** → Keep mounted panes (default Ant Design behavior); verified by a UI test that switches tabs and checks draft persistence.
- **Wide tab labels on narrow windows** → Tabs wrap/scroll using Ant Design's built-in overflow behavior; labels stay short (2–4 characters).
- **Spec overlap with "no duplicate console navigation"** → These are in-settings tabs, not section navigation; the design explicitly keeps the global rail as the only section-level navigation.
- **Test churn from moved cards** → Existing card-level test ids and handlers are untouched; only their mount location changes.

## Migration Plan

Pure UI refactor shipped with the app. No data or config migration. Rollback is reverting `SettingsPage.tsx` and the `console.css` tab styles; no persisted state depends on the tab layout.

## Open Questions

- Whether to persist the last selected tab per user. Deferred: defaulting to 通用 matches the current page entry behavior and avoids a new storage key.
