## Why

The desktop 设置 section has grown into a single long stack of ten-plus cards spanning desktop controls, AI providers, video capture, storage, and diagnostics. Users must scroll through unrelated configuration to find a setting, and the 高级与诊断 collapse hides commonly needed storage and index actions. Splitting the surface into explicit tabs makes each configuration area discoverable without changing any underlying behavior.

## What Changes

- Replace the single scrolling card stack in `SettingsPage.tsx` with an Ant Design `Tabs` surface.
- Group existing cards into five tabs:
  - **通用**: 桌面 controls and 外观.
  - **AI**: AI 提供商 / 聊天人格 / AI 工作目录 (existing `AiChatSettingsCard`) and Ollama 设置.
  - **捕获**: 视频捕获 and the advanced video capture card (moved out of the removed 高级与诊断 `Collapse`).
  - **存储与数据**: 数据与 Profile, 工作区, 存储与工作空间, and 媒体索引维护.
  - **诊断**: 服务状态.
- Remove the outer 高级与诊断 `Collapse`; its children move into the 存储与数据 and 诊断 tabs.
- Lazily render inactive tabs and keep visited panes mounted so unsaved drafts (provider form, workspace path, host overrides) survive tab switches.
- Add stable `data-testid` hooks for the tab bar and each pane; keep existing card-level test ids.
- Style the tab bar with existing console tokens so it reads as part of the settings surface rather than default Ant Design chrome.

No IPC, backend, configuration schema, or persistence behavior changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-options-console`: adds a requirement that the 设置 section organizes its configuration surfaces into named tabs, defines the tab-to-surface mapping, default tab, and pane state preservation, while keeping the global rail as the only section-level navigation.

## Impact

- `packages/ui/src/sections/settings/SettingsPage.tsx` — tab shell and card redistribution.
- `packages/ui/src/sections/settings/AiChatSettingsCard.tsx` — only if a shared pane wrapper is needed; its cards and behavior stay unchanged.
- `packages/ui/src/styles/console.css` — tab bar and pane spacing styles.
- `packages/ui` tests — tab structure and default-selection coverage.
- No changes under `packages/desktop`, `packages/app`, `packages/vfs`, or the extension.
