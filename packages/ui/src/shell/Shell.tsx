import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  CloseOutlined,
  DownOutlined,
  DownloadOutlined,
  HomeOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  MessageOutlined,
  PictureOutlined,
  PlusOutlined,
  ReloadOutlined,
  RobotOutlined,
  SettingOutlined,
  StopOutlined,
  TagsOutlined,
  ThunderboltOutlined,
  UpOutlined,
  VideoCameraOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
} from '@ant-design/icons';
import type {
  BrowserTabState,
  ConfirmRequestState,
  NavigationState,
  PanelState,
  PermissionRequestState,
  SectionState,
  TabsState,
  ZoomState,
  WindowChromeState,
} from '../bridge/types';
import { useDesktopEvent } from '../bridge/hooks';
import { ChatPanel } from '../chat/ChatPanel';

const api = window.desktop;

const SECTION_TITLES: Record<string, string> = {
  home: '首页',
  library: '媒体库',
  downloads: '下载',
  tags: '标签',
  tasks: '任务',
  settings: '设置',
};

const NAV_ITEMS: Array<{ id: string; icon: ReactNode; label: string }> = [
  { id: 'home', icon: <HomeOutlined aria-hidden="true" />, label: '首页' },
  { id: 'library', icon: <PictureOutlined aria-hidden="true" />, label: '媒体库' },
  { id: 'downloads', icon: <DownloadOutlined aria-hidden="true" />, label: '下载' },
  { id: 'tags', icon: <TagsOutlined aria-hidden="true" />, label: '标签' },
  { id: 'tasks', icon: <ThunderboltOutlined aria-hidden="true" />, label: '任务' },
  { id: 'settings', icon: <SettingOutlined aria-hidden="true" />, label: '设置' },
];

const PERMISSION_LABELS: Record<string, string> = {
  media: '使用摄像头/麦克风',
  geolocation: '获取位置',
  notifications: '发送通知',
  'clipboard-read': '读取剪贴板',
  'clipboard-sanitized-write': '写入剪贴板',
  fullscreen: '进入全屏',
  'display-capture': '录制屏幕',
  'media-key-system': '使用媒体按键',
  pointerLock: '锁定鼠标指针',
  midi: '访问 MIDI 设备',
  openExternal: '打开外部应用',
};

const INITIAL_SECTION: SectionState = {
  activeSection: 'home',
  navCollapsed: true,
  sections: [],
};

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function Shell() {
  const [nav, setNav] = useState<NavigationState | null>(null);
  const [tabs, setTabs] = useState<TabsState>({ tabs: [], activeTabId: null });
  const [panels, setPanels] = useState<PanelState>({ chatOpen: true, captureOpen: false });
  const [section, setSection] = useState<SectionState>(INITIAL_SECTION);
  const [zoom, setZoom] = useState<ZoomState | null>(null);
  const [chrome, setChrome] = useState<WindowChromeState>({
    fullscreen: false,
    customTitlebar: true,
  });
  const [shellError, setShellError] = useState('');
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findCount, setFindCount] = useState('');
  const [permission, setPermission] = useState<PermissionRequestState | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequestState | null>(null);

  const [address, setAddress] = useState('');
  const addressRef = useRef<HTMLInputElement>(null);
  const findInputRef = useRef<HTMLInputElement>(null);
  const findTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showError = useCallback((message: string) => setShellError(message), []);

  const applySectionState = useCallback((state: SectionState | null) => {
    if (!state) return;
    setSection({
      activeSection: state.activeSection || 'home',
      navCollapsed: state.navCollapsed !== false,
      sections: Array.isArray(state.sections) ? state.sections : [],
    });
  }, []);

  const applyPanelState = useCallback((state: Partial<PanelState> | null) => {
    if (!state) return;
    setPanels((current) => ({
      chatOpen: state.chatOpen !== undefined ? state.chatOpen : current.chatOpen,
      captureOpen: state.captureOpen !== undefined ? state.captureOpen : current.captureOpen,
    }));
  }, []);

  function sectionTitleFor(id: string): string {
    const entry = (section.sections || []).find((item) => item.id === id);
    return entry?.title || SECTION_TITLES[id] || id;
  }

  useEffect(() => {
    document.body.classList.remove(
      'section-home',
      'section-library',
      'section-downloads',
      'section-settings'
    );
    document.body.classList.add(`section-${section.activeSection}`);
    document.body.classList.toggle('nav-collapsed', section.navCollapsed);
    document.body.classList.toggle('nav-expanded', !section.navCollapsed);
    document.title = `Capture Browser · ${sectionTitleFor(section.activeSection)}`;
  }, [section]);

  useEffect(() => {
    document.body.classList.toggle('chat-open', panels.chatOpen);
  }, [panels.chatOpen]);

  useEffect(() => {
    document.body.classList.toggle('window-fullscreen', chrome.fullscreen);
    document.body.classList.toggle('custom-titlebar', chrome.customTitlebar);
  }, [chrome]);

  useDesktopEvent(api.onState, setNav);
  useDesktopEvent(api.onTabs, setTabs);
  useDesktopEvent(api.onPanels, applyPanelState);
  useDesktopEvent(api.onSection, applySectionState);
  useDesktopEvent(api.onPermissionRequest, (request) => {
    if (!request?.id) return;
    setPermission(request);
    setConfirm(null);
  });
  useDesktopEvent(api.onConfirmRequest, (request) => {
    if (!request?.id) return;
    setConfirm(request);
    setPermission(null);
  });
  useDesktopEvent(api.onPermissionResolved, (result) => {
    setPermission((current) => (current?.id === result.id ? null : current));
  });
  useDesktopEvent(api.onConfirmResolved, (result) => {
    setConfirm((current) => (current?.id === result.id ? null : current));
  });
  useDesktopEvent(api.onFindResult, (result) => {
    if (!findOpen) return;
    setFindCount(result.matches ? `${result.activeMatchOrdinal}/${result.matches}` : '0/0');
  });
  useDesktopEvent(api.onZoom, setZoom);
  useDesktopEvent(api.onWindowChrome, (state) => {
    if (state) setChrome(state);
  });

  useEffect(() => {
    let active = true;
    api
      .getWindowChrome()
      .then((state) => {
        if (active && state) setChrome(state);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    api
      .getState()
      .then((state) => {
        if (active) setNav(state);
      })
      .catch(() => undefined);
    api
      .tabsGetState()
      .then((state) => {
        if (active) setTabs(state);
      })
      .catch(() => undefined);
    api
      .sectionGetState()
      .then((state) => {
        if (active) applySectionState(state);
      })
      .catch(() => undefined);
    api
      .appGetPreferences()
      .then((preferences) => {
        if (active) applyPanelState(preferences);
      })
      .catch(() => undefined);
    api
      .zoomGet()
      .then((result) => {
        if (active && result?.zoom) setZoom(result.zoom);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [applyPanelState, applySectionState]);

  useEffect(() => {
    if (document.activeElement !== addressRef.current) setAddress(nav?.url || '');
  }, [nav?.url]);

  const closeFindBar = useCallback(() => {
    if (findTimer.current) clearTimeout(findTimer.current);
    setFindOpen(false);
    setFindQuery('');
    setFindCount('');
    void api.findStop().catch(() => undefined);
  }, []);

  const openFindBar = useCallback(() => {
    setFindOpen(true);
    requestAnimationFrame(() => {
      findInputRef.current?.focus();
      findInputRef.current?.select();
    });
  }, []);

  useEffect(() => api.onFocusFind(openFindBar), [openFindBar]);
  useEffect(
    () =>
      api.onFocusAddressBar(() => {
        addressRef.current?.focus();
        addressRef.current?.select();
      }),
    []
  );

  const runFind = useCallback(
    (start: boolean, query: string) => {
      if (!query) {
        setFindCount('');
        void api.findStop().catch(() => undefined);
        return;
      }
      const action = start ? api.findStart : api.findNext;
      action(query)
        .then((result) => {
          if (!result?.ok) showError(result?.error || '查找失败');
        })
        .catch((err) => showError(errorText(err)));
    },
    [showError]
  );

  const activateSection = useCallback(
    async (target: string) => {
      setShellError('');
      try {
        const result = await api.sectionActivate(target as SectionState['activeSection']);
        if (!result?.ok) setShellError(result?.error || '切换页面失败');
        else applySectionState(result.section ?? null);
      } catch (err) {
        setShellError(errorText(err));
      }
    },
    [applySectionState]
  );

  const createBrowserTab = useCallback(async () => {
    setShellError('');
    try {
      const result = await api.tabCreate();
      if (!result?.ok) {
        setShellError(result?.error || '新建标签页失败');
        return;
      }
      if (result.state) setTabs(result.state);
      const state = await api.getState();
      setNav(state);
    } catch (err) {
      setShellError(errorText(err));
    }
  }, []);

  const activateBrowserTab = useCallback(async (tabId: string) => {
    setShellError('');
    try {
      const result = await api.tabActivate(tabId);
      if (!result?.ok) {
        setShellError(result?.error || '切换标签页失败');
        return;
      }
      if (result.state) setTabs(result.state);
      const state = await api.getState();
      setNav(state);
    } catch (err) {
      setShellError(errorText(err));
    }
  }, []);

  const closeBrowserTab = useCallback(async (tabId: string) => {
    setShellError('');
    try {
      const result = await api.tabClose(tabId);
      if (!result?.ok) {
        setShellError(result?.error || '关闭标签页失败');
        return;
      }
      if (result.state) setTabs(result.state);
      const state = await api.getState();
      setNav(state);
    } catch (err) {
      setShellError(errorText(err));
    }
  }, []);

  const togglePanel = useCallback(
    async (panel: 'chat' | 'capture') => {
      const open = panel === 'chat' ? !panels.chatOpen : !panels.captureOpen;
      try {
        const result = await api.appSetPanelState(panel, open);
        if (!result?.ok) setShellError(result?.error || '切换面板失败');
        else if (result.panels) applyPanelState(result.panels);
      } catch (err) {
        setShellError(errorText(err));
      }
    },
    [applyPanelState, panels.chatOpen, panels.captureOpen]
  );

  const respond = useCallback(
    async (allowed: boolean) => {
      const request = confirm ?? permission;
      if (!request) return;
      setConfirm(null);
      setPermission(null);
      try {
        const result = confirm
          ? await api.confirmRespond(request.id, allowed)
          : await api.permissionRespond(request.id, allowed);
        if (!result?.ok) setShellError(result?.error || '响应失败');
      } catch (err) {
        setShellError(errorText(err));
      }
    },
    [confirm, permission]
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const modifier = event.metaKey || event.ctrlKey;
      if (event.key === 'Escape') {
        if (confirm || permission) {
          event.preventDefault();
          void respond(false);
          return;
        }
        if (findOpen) {
          event.preventDefault();
          closeFindBar();
        }
        return;
      }
      if (!modifier || event.shiftKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === 't') {
        event.preventDefault();
        void createBrowserTab();
      } else if (key === 'w') {
        const active = tabs.tabs.find((tab) => tab.active);
        if (active?.closable) {
          event.preventDefault();
          void closeBrowserTab(active.id);
        }
      } else if (key >= '1' && key <= '6') {
        const target = ['home', 'library', 'downloads', 'tags', 'tasks', 'settings'][
          Number(key) - 1
        ];
        if (target) {
          event.preventDefault();
          void activateSection(target);
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activateSection,
    closeBrowserTab,
    closeFindBar,
    confirm,
    createBrowserTab,
    findOpen,
    permission,
    respond,
    tabs.tabs,
  ]);

  const isHome = section.activeSection === 'home';
  const errorMessage = shellError || nav?.error || '';

  function submitAddress() {
    const value = address.trim();
    if (!value) return;
    void api.navigate(value);
  }

  function onTitleBandDoubleClick(event: ReactMouseEvent<HTMLElement>) {
    if (chrome.fullscreen) return;
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest('button, input, select, textarea, a, .tab, #global-controls')
    ) {
      return;
    }
    void api.toggleWindowZoom().catch(() => undefined);
  }

  function changeFind(value: string) {
    setFindQuery(value);
    if (findTimer.current) clearTimeout(findTimer.current);
    if (!value) {
      setFindCount('');
      void api.findStop().catch(() => undefined);
      return;
    }
    findTimer.current = setTimeout(() => runFind(true, value), 120);
  }

  function onFindKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (findTimer.current) clearTimeout(findTimer.current);
      if (event.shiftKey) {
        if (findQuery) {
          api.findPrevious(findQuery).catch((err) => showError(errorText(err)));
        }
      } else {
        runFind(false, findQuery);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeFindBar();
    }
  }

  function changeZoom(delta: number) {
    api
      .zoomSet(delta)
      .then((result) => {
        if (result?.zoom) setZoom(result.zoom);
      })
      .catch((err) => showError(errorText(err)));
  }

  function resetZoom() {
    api
      .zoomReset()
      .then((result) => {
        if (result?.zoom) setZoom(result.zoom);
      })
      .catch((err) => showError(errorText(err)));
  }

  const modal = confirm
    ? {
        title: confirm.title || '确认',
        body: confirm.message || '',
        allow: confirm.confirmLabel || '允许',
        deny: confirm.denyLabel || '拒绝',
      }
    : permission
      ? {
          title: '权限请求',
          body: [
            `来源：${permission.origin || '未知来源'}`,
            `权限：${PERMISSION_LABELS[permission.permission] || permission.permission}`,
            permission.requestingUrl && permission.requestingUrl !== permission.origin
              ? `页面：${permission.requestingUrl}`
              : '',
          ]
            .filter(Boolean)
            .join('\n'),
          allow: '允许',
          deny: '拒绝',
        }
      : null;

  return (
    <>
      <header id="titleband" aria-label="窗口标题栏" onDoubleClick={onTitleBandDoubleClick}>
        <div id="titleband-reserve" aria-hidden="true" />
        {isHome ? (
          <div id="tab-strip" className="tab-strip">
            <div id="tab-list" className="tab-list" role="tablist">
              {tabs.tabs.map((tab: BrowserTabState) => (
                <div
                  key={tab.id}
                  className={[
                    'tab',
                    tab.active ? 'active' : '',
                    tab.loading ? 'loading' : '',
                    tab.error ? 'error' : '',
                    tab.owner === 'agent' ? 'tab-ai' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  role="tab"
                  aria-selected={tab.active}
                  title={tab.url || tab.title}
                  onClick={() => {
                    if (!tab.active) void activateBrowserTab(tab.id);
                  }}
                  onAuxClick={(event) => {
                    if (event.button === 1 && tab.closable) {
                      event.preventDefault();
                      void closeBrowserTab(tab.id);
                    }
                  }}
                >
                  <span className="tab-title">
                    {tab.owner === 'agent' && (
                      <RobotOutlined className="tab-agent" aria-hidden="true" />
                    )}
                    {tab.title || '新标签页'}
                  </span>
                  {tab.closable && (
                    <button
                      type="button"
                      className="tab-close"
                      title="关闭标签页"
                      aria-label="关闭标签页"
                      onClick={(event) => {
                        event.stopPropagation();
                        void closeBrowserTab(tab.id);
                      }}
                    >
                      <CloseOutlined aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button
              id="tab-new"
              type="button"
              title="新建标签页"
              aria-label="新建标签页"
              onClick={() => void createBrowserTab()}
            >
              <PlusOutlined aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div id="titleband-title">
            <h1 id="section-title">{sectionTitleFor(section.activeSection)}</h1>
          </div>
        )}
        <div id="global-controls">
          <button
            id="toggle-chat"
            type="button"
            title="显示/收起 Chat"
            aria-label="显示或收起 Chat"
            className={panels.chatOpen ? 'active' : undefined}
            onClick={() => void togglePanel('chat')}
          >
            <MessageOutlined aria-hidden="true" />
          </button>
        </div>
      </header>

      <nav id="nav-rail" aria-label="主导航">
        <div id="nav-items" role="tablist" aria-orientation="vertical">
          {NAV_ITEMS.map((item) => {
            const active = section.activeSection === item.id;
            return (
              <button
                key={item.id}
                className={`nav-item${active ? ' active' : ''}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={item.label}
                data-section={item.id}
                onClick={() => void activateSection(item.id)}
              >
                <span className="nav-icon" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="nav-label">{item.label}</span>
              </button>
            );
          })}
        </div>
        <button
          id="nav-toggle"
          type="button"
          title={section.navCollapsed ? '展开导航' : '收起导航'}
          aria-label="收起或展开导航"
          onClick={() => {
            api
              .navSetCollapsed(!section.navCollapsed)
              .then((result) => {
                if (result?.ok) applySectionState(result.section ?? null);
              })
              .catch((err) => showError(errorText(err)));
          }}
        >
          {section.navCollapsed ? (
            <MenuUnfoldOutlined aria-hidden="true" />
          ) : (
            <MenuFoldOutlined aria-hidden="true" />
          )}
        </button>
      </nav>

      <header id="toolbar">
        <div className="toolbar-row">
          <div className="nav">
            <button
              id="back"
              title="后退"
              aria-label="后退"
              disabled={!nav?.canGoBack}
              onClick={() => void api.back()}
            >
              <ArrowLeftOutlined aria-hidden="true" />
            </button>
            <button
              id="forward"
              title="前进"
              aria-label="前进"
              disabled={!nav?.canGoForward}
              onClick={() => void api.forward()}
            >
              <ArrowRightOutlined aria-hidden="true" />
            </button>
            <button
              id="reload"
              title={nav?.loading ? '停止' : '刷新'}
              aria-label={nav?.loading ? '停止' : '刷新'}
              onClick={() => {
                if (nav?.loading) void api.stop();
                else void api.reload();
              }}
            >
              {nav?.loading ? (
                <StopOutlined aria-hidden="true" />
              ) : (
                <ReloadOutlined aria-hidden="true" />
              )}
            </button>
          </div>
          <input
            id="address"
            ref={addressRef}
            spellCheck={false}
            placeholder="输入网址…"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') submitAddress();
            }}
          />
          {findOpen && (
            <div id="find-bar" className="find-bar">
              <input
                id="find-input"
                ref={findInputRef}
                spellCheck={false}
                placeholder="页内查找"
                value={findQuery}
                onChange={(event) => changeFind(event.target.value)}
                onKeyDown={onFindKeyDown}
              />
              <span id="find-count" className="muted">
                {findCount}
              </span>
              <button
                id="find-prev"
                title="上一个"
                aria-label="上一个"
                onClick={() => {
                  if (findQuery) {
                    api.findPrevious(findQuery).catch((err) => showError(errorText(err)));
                  }
                }}
              >
                <UpOutlined aria-hidden="true" />
              </button>
              <button
                id="find-next"
                title="下一个"
                aria-label="下一个"
                onClick={() => runFind(false, findQuery)}
              >
                <DownOutlined aria-hidden="true" />
              </button>
              <button id="find-close" title="关闭" aria-label="关闭查找" onClick={closeFindBar}>
                <CloseOutlined aria-hidden="true" />
              </button>
            </div>
          )}
          <button id="go" onClick={submitAddress}>
            打开
          </button>
          <button id="zoom-out" title="缩小" aria-label="缩小" onClick={() => changeZoom(-0.5)}>
            <ZoomOutOutlined aria-hidden="true" />
          </button>
          <button id="zoom-reset" title="重置缩放" onClick={resetZoom}>
            {zoom ? `${zoom.percent}%` : '100%'}
          </button>
          <button id="zoom-in" title="放大" aria-label="放大" onClick={() => changeZoom(0.5)}>
            <ZoomInOutlined aria-hidden="true" />
          </button>
          <div className="panel-toggles">
            <button
              id="toggle-capture"
              type="button"
              title="显示/收起捕获面板"
              aria-label="显示或收起捕获面板"
              className={panels.captureOpen ? 'active' : undefined}
              onClick={() => void togglePanel('capture')}
            >
              <VideoCameraOutlined aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <aside id="sidebar">
        <section id="copilot">
          <div id="copilot-root" data-testid="copilot-root">
            <ChatPanel />
          </div>
        </section>
      </aside>

      <p id="error" className="error shell-error" hidden={!errorMessage}>
        {errorMessage}
      </p>

      {modal && (
        <div id="modal-layer" className="modal-layer">
          <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <h2 id="modal-title">{modal.title}</h2>
            <p id="modal-body" className="muted">
              {modal.body}
            </p>
            <div className="modal-actions">
              <button id="modal-deny" onClick={() => void respond(false)}>
                {modal.deny}
              </button>
              <button id="modal-allow" onClick={() => void respond(true)}>
                {modal.allow}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
