## 1. Tab shell

- [x] 1.1 Define the five settings tab descriptors (`general`, `ai`, `capture`, `storage`, `diagnostics` with Chinese labels) and render an Ant Design `Tabs` with `data-testid="settings-tabs"`, per-tab `settings-tab-<key>`, and per-pane `settings-pane-<key>` hooks.
- [x] 1.2 Keep `SettingsSurface`'s message holders, modal holder, and `useConsoleData` hooks above the tab bar; wrap each pane's cards in `Space direction="vertical" size="large" className="full-width"` and rely on Ant Design's lazy first render plus kept-mounted panes.
- [x] 1.3 Add `options-tabs` styling in `packages/ui/src/styles/console.css` using console tokens (subtle indicator, card-aligned spacing, readable active/inactive labels).

## 2. Redistribute existing cards

- [x] 2.1 Move `DesktopSettingsCard` and the 外观 card into the 通用 tab.
- [x] 2.2 Move `AiChatSettingsCard` and the Ollama 设置 card into the AI tab.
- [x] 2.3 Move the 视频捕获 card and 视频捕获（高级） card into the 捕获 tab, removing the outer 高级与诊断 `Collapse` and its video child.
- [x] 2.4 Move 数据与 Profile, 工作区, 存储与工作空间, and 媒体索引维护 cards into the 存储与数据 tab.
- [x] 2.5 Move the 服务状态 card into the 诊断 tab and remove the now-empty `Collapse`.
- [x] 2.6 Verify no card, handler, or test id was duplicated or dropped during the move.

## 3. Tests and verification

- [x] 3.1 Add a `packages/ui` test that asserts the five tab labels, 通用 as the default tab, each tab's card mapping, and that switching away and back preserves an unsaved draft.
- [x] 3.2 Run UI and desktop type-checks, `pnpm exec vitest run packages/desktop packages/ui`, `pnpm lint`, and `pnpm format:check`; fix regressions.
- [x] 3.3 Manually verify in the running app: each tab renders its cards, lazy loading on first visit, draft persistence across switches, and usable tab overflow at a narrow window width.
