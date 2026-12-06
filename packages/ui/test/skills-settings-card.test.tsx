// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { SkillCatalog } from '../src/bridge/types';

const catalog: SkillCatalog = {
  root: '/tmp/workspace/skills',
  skills: [
    {
      name: 'media-curator',
      description: '整理媒体库标签与命名',
      path: 'skills/media-curator/SKILL.md',
      source: 'directory',
      bodyBytes: 2048,
      enabled: true,
    },
    {
      name: 'weekly-report',
      description: '生成每周媒体报告',
      path: 'skills/weekly-report.md',
      source: 'file',
      bodyBytes: 512,
      enabled: true,
    },
  ],
  diagnostics: [],
};

const skillsList = vi.fn(async () => ({ ok: true, catalog }));
const skillsUpdate = vi.fn(async (disabled: string[]) => ({
  ok: true,
  catalog: {
    ...catalog,
    skills: catalog.skills.map((skill) => ({ ...skill, enabled: !disabled.includes(skill.name) })),
  },
}));
const skillsRemove = vi.fn(async (removed: string) => ({
  ok: true,
  catalog: { ...catalog, skills: catalog.skills.filter((skill) => skill.path !== removed) },
}));
const skillsImport = vi.fn(async () => ({
  ok: true,
  result: {
    imported: ['skills/new-skill.md'],
    skipped: [{ path: '/tmp/conflict.md', reason: 'conflict', message: 'Skill exists' }],
  },
  catalog,
}));
const onSkills = vi.fn(() => () => undefined);

(globalThis as unknown as { window: { desktop: unknown } }).window.desktop = {
  skillsList,
  skillsUpdate,
  skillsRemove,
  skillsImport,
  onSkills,
};

let root: Root | null = null;
let container: HTMLDivElement | null = null;

beforeAll(() => {
  class FakeResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = FakeResizeObserver;
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

async function render() {
  const { SkillsSettingsCard } = await import('../src/sections/settings/SkillsSettingsCard');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(<SkillsSettingsCard />);
  });
  return container;
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  container = null;
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

describe('SkillsSettingsCard', () => {
  it('lists skills with source kind and size', async () => {
    const view = await render();
    expect(view.querySelector('[data-testid="skill-row-media-curator"]')).not.toBeNull();
    expect(view.querySelector('[data-testid="skill-row-weekly-report"]')).not.toBeNull();
    const row = view.querySelector('[data-testid="skill-row-media-curator"]')!;
    expect(row.querySelector('.skill-name')?.textContent).toBe('media-curator');
    expect(row.textContent).toContain('文件夹');
    expect(row.textContent).toContain('2.0 KiB');
    expect(view.textContent).toContain('2.0 KiB');
  });

  it('persists a disabled skill without restarting', async () => {
    const view = await render();
    const toggle = view.querySelector<HTMLButtonElement>(
      '[data-testid="skill-toggle-media-curator"]'
    )!;
    await act(async () => {
      toggle.click();
    });
    expect(skillsUpdate).toHaveBeenCalledWith(['media-curator']);
    expect(view.querySelector('[data-testid="skill-row-media-curator"]')?.className).toContain(
      'is-disabled'
    );
  });

  it('shows diagnostics alongside valid skills', async () => {
    skillsList.mockResolvedValueOnce({
      ok: true,
      catalog: {
        ...catalog,
        diagnostics: [{ path: 'skills/broken.md', code: 'missing-name', message: 'Missing name' }],
      },
    } as never);
    const view = await render();
    const diagnostics = view.querySelector('[data-testid="skills-diagnostics"]');
    expect(diagnostics).not.toBeNull();
    expect(diagnostics?.textContent).toContain('skills/broken.md');
    expect(diagnostics?.textContent).toContain('Missing name');
    expect(view.querySelector('[data-testid="skill-row-media-curator"]')).not.toBeNull();
  });

  it('disables import and delete when the workspace is unavailable', async () => {
    skillsList.mockResolvedValueOnce({
      ok: true,
      catalog: { root: null, skills: [], diagnostics: [] },
    } as never);
    const view = await render();
    expect(view.textContent).toContain('AI 工作区不可用');
    expect(view.querySelector<HTMLButtonElement>('[data-testid="skills-import"]')?.disabled).toBe(
      true
    );
  });

  it('imports via the dropdown and reports skipped sources', async () => {
    const view = await render();
    const trigger = view.querySelector<HTMLButtonElement>('[data-testid="skills-import"]')!;
    await act(async () => {
      trigger.click();
    });
    const menuItem = [...document.querySelectorAll<HTMLElement>('.ant-dropdown-menu-item')].find(
      (node) => node.textContent?.includes('选择 Markdown 文件')
    );
    expect(menuItem).toBeTruthy();
    await act(async () => {
      menuItem!.click();
    });
    expect(skillsImport).toHaveBeenCalledWith('files', false);
    const summary = view.querySelector('[data-testid="skills-import-result"]');
    expect(summary?.textContent).toContain('成功 1 个');
    expect(summary?.textContent).toContain('跳过 1 个');
  });

  it('passes the overwrite flag to import', async () => {
    const view = await render();
    const overwrite = view.querySelector<HTMLElement>('[data-testid="skills-import-overwrite"]')!;
    await act(async () => {
      overwrite.click();
    });
    const trigger = view.querySelector<HTMLButtonElement>('[data-testid="skills-import"]')!;
    await act(async () => {
      trigger.click();
    });
    const menuItem = [...document.querySelectorAll<HTMLElement>('.ant-dropdown-menu-item')].find(
      (node) => node.textContent?.includes('选择文件夹')
    );
    await act(async () => {
      menuItem!.click();
    });
    expect(skillsImport).toHaveBeenCalledWith('folder', true);
  });

  it('deletes a skill after confirmation', async () => {
    const view = await render();
    const remove = view.querySelector<HTMLButtonElement>(
      '[data-testid="skill-delete-weekly-report"]'
    )!;
    await act(async () => {
      remove.click();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    const confirm = document.querySelector<HTMLButtonElement>(
      '.ant-popconfirm-buttons .ant-btn-primary'
    );
    expect(confirm).toBeTruthy();
    await act(async () => {
      confirm!.click();
    });
    expect(skillsRemove).toHaveBeenCalledWith('skills/weekly-report.md');
    expect(view.querySelector('[data-testid="skill-row-weekly-report"]')).toBeNull();
  });
});
