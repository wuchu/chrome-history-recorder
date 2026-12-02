## Context

The desktop trusted chrome is a React application in `packages/ui`. Its shell, tab strip, toolbar, and media controls are hand-written HTML/CSS rather than Ant Design components, and their icons are emoji or Unicode glyphs (`🏠`, `⬇`, `←`, `×`, `⏺`, …). Glyph rendering varies by platform, ignores the surrounding color, and diverges from the extension Options console, which already uses `@ant-design/icons`. The `@ant-design/icons` package is already declared in `packages/ui/package.json` but is not imported anywhere in `packages/ui/src`.

Scope was agreed during exploration:

- Desktop only (no extension changes).
- Replace icons that already exist; do not add icons to text-only buttons.
- Keep tag-related emoji (system tag labels, the `📌` pinned marker, search-suggestion prefixes) and placeholder hints.

## Goals / Non-Goals

**Goals:**

- Replace existing icon glyphs in the navigation rail, tab strip, browser toolbar, media detail toolbar, masonry item overlays, and media search chips with Ant Design icons.
- Keep every button's behavior, hit area, and layout dimensions unchanged.
- Make icons inherit theme colors and align consistently with surrounding text.
- Align the icon vocabulary with the Options console.
- Keep icon-only controls accessible.

**Non-Goals:**

- Converting custom `<button>` elements to Ant Design `Button` or the rail to `Menu`.
- Adding icons to buttons that currently have only text (刷新, 清除已完成, 打开, 发送, …).
- Changing emoji used as content or data (tag labels, pinned marker, search suggestions, placeholders).
- Changing the zoom reset control, which displays a percentage label rather than an icon.
- Any change in `packages/extension`, `packages/desktop` main process, IPC, or runtime behavior.
- Adding or upgrading dependencies.

## Decisions

### 1. Use named imports from the existing `@ant-design/icons` dependency

Import each icon component explicitly (for example `import { HomeOutlined } from '@ant-design/icons'`). Vite tree-shakes named icon imports, so only the used icons are bundled. The dependency is already present, so no package or lockfile change is needed.

**Alternative considered:** custom SVGs or an icon font. Rejected because it duplicates an existing design system and would not align with the Options console.

### 2. Keep the existing custom shell DOM and CSS

The rail, tab strip, and toolbar keep their current elements, classes, event handlers, and keyboard shortcuts. Only the icon children change. This keeps the diff small and avoids re-testing Ant Design Menu/Button behavior in a dark, fixed-layout shell.

**Alternative considered:** replace the rail with `Menu` and toolbar buttons with `Button`. Rejected as a larger behavioral and layout change that the request did not ask for.

### 3. Mapping

| Location | Current | Replacement |
| --- | --- | --- |
| Rail: 首页 | `🏠` | `HomeOutlined` |
| Rail: 媒体库 | `📚` | `PictureOutlined` |
| Rail: 下载 | `⬇` | `DownloadOutlined` |
| Rail: 标签 | `🏷` | `TagsOutlined` |
| Rail: 任务 | `⚡` | `ThunderboltOutlined` |
| Rail: 设置 | `⚙` | `SettingOutlined` |
| Rail collapse/expand | `»` / `«` | `MenuUnfoldOutlined` / `MenuFoldOutlined` |
| Tab: new | `+` | `PlusOutlined` |
| Tab: close | `×` | `CloseOutlined` |
| Tab: agent marker | `◆` prefix | `RobotOutlined` |
| Toolbar: back/forward | `←` / `→` | `ArrowLeftOutlined` / `ArrowRightOutlined` |
| Toolbar: reload/stop | `⟳` / `■` | `ReloadOutlined` / `StopOutlined` |
| Find: previous/next/close | `↑` / `↓` / `×` | `UpOutlined` / `DownOutlined` / `CloseOutlined` |
| Zoom out/in | `−` / `+` | `ZoomOutOutlined` / `ZoomInOutlined` |
| Capture toggle | `⏺` | `VideoCameraOutlined` |
| Chat toggle | `💬` | `MessageOutlined` |
| Media detail: previous/next | `‹` / `›` | `LeftOutlined` / `RightOutlined` |
| Media detail: favorite | `⭐` / `☆` | `StarFilled` / `StarOutlined` |
| Media detail: download | `⬇️` | `DownloadOutlined` |
| Media detail: more | `…` | `MoreOutlined` |
| Media detail: delete/close | `🗑️` / `×` | `DeleteOutlined` / `CloseOutlined` |
| Masonry: video placeholder | `🎬` | `VideoCameraOutlined` |
| Masonry: selected | `✓` | `CheckOutlined` |
| Masonry: starred | `⭐` | `StarFilled` |
| Masonry: delete | `×` | `DeleteOutlined` |
| Search chip: remove | ` ×` | `CloseOutlined` |

### 4. Accessibility: hide decorative icons, name icon-only buttons

Ant Design icons render a `<span role="img" aria-label="…">`. Inside a button that already has a label, that default name pollutes the accessible name. Decorative icons therefore receive `aria-hidden="true"` (or are placed inside the rail's existing `aria-hidden` wrapper). Icon-only buttons keep their `title` tooltips and gain an `aria-label` when they do not already have one:

- new tab, back, forward, reload/stop, find previous/next, zoom out/in.

Buttons that already have `aria-label` or visible text (capture, chat, close tab, more, delete, favorite, chips) only need the icon hidden.

### 5. Agent tab marker becomes JSX

The current agent marker is a string prefix (`◆ ${title}`). It becomes an icon rendered before the title inside `.tab-title`, using the already-defined `.tab-agent` color class plus a small inline-end margin. The title keeps its single-line ellipsis behavior.

**Alternative considered:** keep `◆`. Rejected because it is one of the icons being replaced.

### 6. CSS sizing adjustments are limited to optical corrections

Icon glyphs and SVG icons do not share optical metrics, so a few font sizes and alignment rules change:

- `.nav-icon`, `#nav-toggle`, `#tab-new`: center the icon with `inline-flex` while keeping existing widths/heights.
- `.tab-agent`: add a small inline-end margin for the marker.
- `MediaDetail.module.css` `.closeButton`: reduce font size (22px → about 18px) so `CloseOutlined` matches the previous `×` weight.
- `MasonryItem.module.css` `.deleteButton`: reduce font size (20px → about 16px) so `DeleteOutlined` fits the 28px hit area.
- Toolbar/find/zoom icon buttons may need a slightly larger icon font size (about 14–15px) to match the old glyph weight; hit areas stay unchanged.

All existing widths, heights, paddings, and layout rules stay as they are.

### 7. Preserve non-icon emoji

`TagsPage.tsx`, `tag-utils.ts`, the `suggestionLabel()` prefixes in `MediaLibrary.tsx`, the search hint text, and placeholder strings are untouched. The only `MediaLibrary.tsx` change is the chip's remove glyph.

## Risks / Trade-offs

- **Optical size mismatch** → verify each surface at normal and narrow widths; tune only icon font sizes, never hit areas.
- **Accessible-name noise from Ant Design defaults** → always hide decorative icons; verify icon-only buttons have a name.
- **Agent tab title overflow** → keep the marker inline with the title and re-check ellipsis with a long agent tab title.
- **Icons look small inside 13px inherited button text** → bump icon font size on toolbar buttons while leaving the text/height rules intact.
- **Bundle growth** → named imports are tree-shaken; the dependency already exists, so no new package is added.
- **Tag emoji remain visually different from the new icon set** → accepted explicitly in scope; can be revisited as a follow-up change.

## Migration Plan

Single implementation change; no data or storage migration. Rollback is a revert of the commit. Verification: `pnpm --filter ui build`, `pnpm lint`, and a manual `pnpm dev:desktop:ui` pass over the collapsed/expanded rail, active/hover states, Home toolbar states, find bar, media detail, masonry overlays, search chips, and a long agent tab title.

## Open Questions

None blocking. The `📌` pinned marker stays as emoji per the agreed scope; converting tag emoji is a possible follow-up.
