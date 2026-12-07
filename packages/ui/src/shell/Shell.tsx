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
  HomeOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  MessageOutlined,
  MoreOutlined,
  PictureOutlined,
  PlusOutlined,
  ReloadOutlined,
  RobotOutlined,
  ScheduleOutlined,
  SearchOutlined,
  SettingOutlined,
  StopOutlined,
  TagsOutlined,
  UpOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
} from '@ant-design/icons';
import { Dropdown } from 'antd';
import type {
  BrowserTabState,
  ConfirmRequestState,
  GlassState,
  LibraryToolbarState,
  NavigationState,
  OmniboxRect,
  OmniboxSuggestion,
  PanelState,
  PermissionRequestState,
  SectionState,
  TabsState,
  ZoomState,
  WindowChromeState,
} from '../bridge/types';
import { useDesktopEvent } from '../bridge/hooks';
import { useI18n } from '../i18n';
import { shouldApplyInlineCompletion, shouldKeepAddressDraft } from './omnibox-state';
import { elideUrl } from './url-display';
import type { MessageKey } from 'i18n';

const api = window.desktop;

const SECTION_TITLES: Record<string, MessageKey> = {
  home: 'nav.home',
  library: 'nav.library',
  tags: 'nav.tags',
  automations: 'nav.automations',
  settings: 'nav.settings',
};

const NAV_ITEMS: Array<{ id: string; icon: ReactNode; labelKey: MessageKey }> = [
  { id: 'home', icon: <HomeOutlined aria-hidden="true" />, labelKey: 'nav.home' },
  { id: 'library', icon: <PictureOutlined aria-hidden="true" />, labelKey: 'nav.library' },
  { id: 'tags', icon: <TagsOutlined aria-hidden="true" />, labelKey: 'nav.tags' },
  {
    id: 'automations',
    icon: <ScheduleOutlined aria-hidden="true" />,
    labelKey: 'nav.automations',
  },
  { id: 'settings', icon: <SettingOutlined aria-hidden="true" />, labelKey: 'nav.settings' },
];

const PERMISSION_LABELS: Record<string, MessageKey> = {
  media: 'permission.media',
  geolocation: 'permission.geolocation',
  notifications: 'permission.notifications',
  'clipboard-read': 'permission.clipboardRead',
  'clipboard-sanitized-write': 'permission.clipboardWrite',
  fullscreen: 'permission.fullscreen',
  'display-capture': 'permission.displayCapture',
  'media-key-system': 'permission.mediaKeySystem',
  pointerLock: 'permission.pointerLock',
  midi: 'permission.midi',
  openExternal: 'permission.openExternal',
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
  const { t, format } = useI18n();
  const [nav, setNav] = useState<NavigationState | null>(null);
  const [tabs, setTabs] = useState<TabsState>({ tabs: [], activeTabId: null });
  const [panels, setPanels] = useState<PanelState>({
    chatOpen: true,
    captureOpen: false,
    chatDock: 'off',
  });
  const [section, setSection] = useState<SectionState>(INITIAL_SECTION);
  const [libraryToolbar, setLibraryToolbar] = useState<LibraryToolbarState | null>(null);
  const [zoom, setZoom] = useState<ZoomState | null>(null);
  const [chrome, setChrome] = useState<WindowChromeState>({
    fullscreen: false,
    customTitlebar: true,
  });
  const [glass, setGlass] = useState<GlassState>({
    active: false,
    backend: 'opaque',
    reason: '',
    fullscreen: false,
  });
  const [shellError, setShellError] = useState('');
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findCount, setFindCount] = useState('');
  const [permission, setPermission] = useState<PermissionRequestState | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequestState | null>(null);
  const [dataProfile, setDataProfile] = useState<string | null>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsOpenRef = useRef(false);

  const [address, setAddress] = useState('');
  const [addressFocused, setAddressFocused] = useState(false);
  const addressFocusedRef = useRef(false);
  const [suggestions, setSuggestions] = useState<OmniboxSuggestion[]>([]);
  const [selectedSuggestion, setSelectedSuggestion] = useState(-1);
  const addressRef = useRef<HTMLInputElement>(null);
  const typedPrefix = useRef('');
  const inlineValue = useRef<{ base: string; full: string } | null>(null);
  const inlineSuppressed = useRef(false);
  const suggestionMoved = useRef(false);
  const omniboxTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const omniboxBlurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const omniboxRequest = useRef(0);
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
      chatDock: state.chatDock ?? current.chatDock,
    }));
  }, []);

  function sectionTitleFor(id: string): string {
    const entry = (section.sections || []).find((item) => item.id === id);
    const fallbackKey = SECTION_TITLES[id];
    return entry?.title || (fallbackKey ? t(fallbackKey) : id);
  }

  useEffect(() => {
    document.body.classList.remove('section-home', 'section-library', 'section-settings');
    document.body.classList.add(`section-${section.activeSection}`);
    document.body.classList.toggle('nav-collapsed', section.navCollapsed);
    document.body.classList.toggle('nav-expanded', !section.navCollapsed);
    document.title = `Trove · ${sectionTitleFor(section.activeSection)}`;
  }, [section, t]);

  useEffect(() => {
    document.body.classList.toggle('chat-docked', panels.chatDock === 'docked');
  }, [panels.chatDock]);

  useEffect(() => {
    document.body.classList.toggle('window-fullscreen', chrome.fullscreen);
    document.body.classList.toggle('custom-titlebar', chrome.customTitlebar);
  }, [chrome]);

  useEffect(() => {
    document.body.classList.toggle('window-glass', glass.active);
    document.body.classList.toggle('glass-liquid', glass.active && glass.backend === 'liquid');
  }, [glass]);

  useEffect(() => {
    let active = true;
    void api
      .getGlass()
      .then((state) => {
        if (active && state) setGlass(state);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useDesktopEvent(api.onState, setNav);
  useDesktopEvent(api.onTabs, setTabs);
  useDesktopEvent(api.onPanels, applyPanelState);
  useDesktopEvent(api.onSection, applySectionState);
  useDesktopEvent(api.onLibraryToolbar, setLibraryToolbar);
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
  useDesktopEvent(api.onGlass, (state) => {
    if (state) setGlass(state);
  });
  useDesktopEvent(api.onBackendState, (state) => {
    if (state?.profile) setDataProfile(state.profile);
  });

  useEffect(() => {
    let cancelled = false;
    void api
      .backendGetInfo()
      .then((info) => {
        if (!cancelled && info?.profile) setDataProfile(info.profile);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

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
    if (!addressFocused) setAddress(elideUrl(nav?.url || ''));
  }, [nav?.url, addressFocused]);

  useEffect(() => {
    if (section.activeSection === 'home') return;
    addressFocusedRef.current = false;
    setSuggestions([]);
    setSelectedSuggestion(-1);
    inlineValue.current = null;
    inlineSuppressed.current = false;
    suggestionMoved.current = false;
    void api.omniboxClose().catch(() => undefined);
  }, [section.activeSection]);

  useEffect(() => {
    if (!addressFocused) return;
    const element = addressRef.current;
    if (!element) return;
    const report = () => runOmniboxQuery(typedPrefix.current, true);
    const observer = new ResizeObserver(report);
    observer.observe(element);
    window.addEventListener('resize', report);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', report);
    };
  }, [addressFocused]);

  useEffect(() => {
    if (section.activeSection !== 'library') return;
    let active = true;
    api
      .libraryToolbarGet()
      .then((state) => {
        if (active && state) setLibraryToolbar(state);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [section.activeSection]);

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
          if (!result?.ok) showError(result?.error || t('shell.findFailed'));
        })
        .catch((err) => showError(errorText(err)));
    },
    [showError, t]
  );

  const activateSection = useCallback(
    async (target: string) => {
      setShellError('');
      try {
        const result = await api.sectionActivate(target as SectionState['activeSection']);
        if (!result?.ok) setShellError(result?.error || t('shell.sectionSwitchFailed'));
        else applySectionState(result.section ?? null);
      } catch (err) {
        setShellError(errorText(err));
      }
    },
    [applySectionState, t]
  );

  const openCaptureFromBadge = useCallback(async () => {
    await activateSection('home');
    try {
      const result = await api.appSetPanelState('capture', true);
      if (result?.panels) applyPanelState(result.panels);
      else if (!result?.ok) showError(result?.error || t('shell.capturePanelOpenFailed'));
    } catch (err) {
      showError(errorText(err));
    }
  }, [activateSection, applyPanelState, showError, t]);

  const changeLibraryView = useCallback(
    (view: LibraryToolbarState['view']) => {
      setLibraryToolbar((current) => (current ? { ...current, view } : current));
      api
        .libraryToolbarCommand({ type: 'set-view', view })
        .then((result) => {
          if (!result?.ok) showError(result?.error || t('shell.libraryViewSwitchFailed'));
        })
        .catch((err) => showError(errorText(err)));
    },
    [showError, t]
  );

  const createBrowserTab = useCallback(async () => {
    setShellError('');
    try {
      const result = await api.tabCreate();
      if (!result?.ok) {
        setShellError(result?.error || t('shell.tabCreateFailed'));
        return;
      }
      if (result.state) setTabs(result.state);
      const state = await api.getState();
      setNav(state);
    } catch (err) {
      setShellError(errorText(err));
    }
  }, [t]);

  const activateBrowserTab = useCallback(
    async (tabId: string) => {
      setShellError('');
      try {
        const result = await api.tabActivate(tabId);
        if (!result?.ok) {
          setShellError(result?.error || t('shell.tabActivateFailed'));
          return;
        }
        if (result.state) setTabs(result.state);
        const state = await api.getState();
        setNav(state);
      } catch (err) {
        setShellError(errorText(err));
      }
    },
    [t]
  );

  const closeBrowserTab = useCallback(
    async (tabId: string) => {
      setShellError('');
      try {
        const result = await api.tabClose(tabId);
        if (!result?.ok) {
          setShellError(result?.error || t('shell.tabCloseFailed'));
          return;
        }
        if (result.state) setTabs(result.state);
        const state = await api.getState();
        setNav(state);
      } catch (err) {
        setShellError(errorText(err));
      }
    },
    [t]
  );

  const togglePanel = useCallback(
    async (panel: 'chat' | 'capture') => {
      const open = panel === 'chat' ? !panels.chatOpen : !panels.captureOpen;
      try {
        const result = await api.appSetPanelState(panel, open);
        if (!result?.ok) setShellError(result?.error || t('shell.panelToggleFailed'));
        else if (result.panels) applyPanelState(result.panels);
      } catch (err) {
        setShellError(errorText(err));
      }
    },
    [applyPanelState, panels.chatOpen, panels.captureOpen, t]
  );

  const setChromePopover = useCallback(
    async (open: boolean) => {
      toolsOpenRef.current = open;
      setToolsOpen(open);
      try {
        const result = await api.setChromePopover(open);
        if (open && !result?.ok) {
          toolsOpenRef.current = false;
          setToolsOpen(false);
        }
      } catch (err) {
        if (open) {
          toolsOpenRef.current = false;
          setToolsOpen(false);
        }
        showError(errorText(err));
      }
    },
    [showError]
  );

  function onToolsOpenChange(open: boolean): void {
    if (open === toolsOpenRef.current) return;
    void setChromePopover(open);
  }

  const capturingActiveTab = tabs.tabs.some((tab) => tab.active && tab.capturing);
  const capturingCount = tabs.tabs.filter((tab) => tab.capturing).length;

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
        if (!result?.ok) setShellError(result?.error || t('shell.responseFailed'));
      } catch (err) {
        setShellError(errorText(err));
      }
    },
    [confirm, permission, t]
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const modifier = event.metaKey || event.ctrlKey;
      if (event.key === 'Escape') {
        if (document.activeElement === addressRef.current) return;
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
      } else if (key >= '1' && key <= '5') {
        const target = ['home', 'library', 'tags', 'automations', 'settings'][Number(key) - 1];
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

  function currentAddressRect(): OmniboxRect | null {
    const element = addressRef.current;
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  }

  function applyOmniboxResults(
    result: { suggestions?: OmniboxSuggestion[]; inline?: string | null } | null
  ): void {
    const element = addressRef.current;
    if (!element || document.activeElement !== element) return;
    const list = Array.isArray(result?.suggestions) ? result.suggestions : [];
    const inline = result?.inline ?? null;
    const base = typedPrefix.current;

    if (
      shouldApplyInlineCompletion({
        inline,
        value: element.value,
        base,
        selectionStart: element.selectionStart,
        suppressed: inlineSuppressed.current,
      })
    ) {
      const full = base + (inline ?? '');
      setAddress(full);
      inlineValue.current = { base, full };
      requestAnimationFrame(() => {
        const input = addressRef.current;
        if (input && input.value === full) input.setSelectionRange(base.length, full.length);
      });
    } else {
      if (element.value !== base) setAddress(base);
      inlineValue.current = null;
    }

    setSuggestions(list);
    const next = list.length > 0 ? 0 : -1;
    setSelectedSuggestion(next);
    suggestionMoved.current = false;
    if (next >= 0) void api.omniboxHighlight(next).catch(() => undefined);
  }

  function runOmniboxQuery(query: string, immediate = false): void {
    const rect = currentAddressRect();
    if (!rect) return;
    if (omniboxTimer.current) clearTimeout(omniboxTimer.current);
    const execute = () => {
      const request = ++omniboxRequest.current;
      void api
        .omniboxQuery({ query, rect })
        .then((result) => {
          if (request !== omniboxRequest.current || !result?.ok) return;
          applyOmniboxResults(result);
        })
        .catch((error) => showError(errorText(error)));
    };
    if (immediate) execute();
    else omniboxTimer.current = setTimeout(execute, 100);
  }

  function closeOmnibox(): void {
    if (omniboxTimer.current) clearTimeout(omniboxTimer.current);
    if (omniboxBlurTimer.current) clearTimeout(omniboxBlurTimer.current);
    omniboxTimer.current = null;
    omniboxBlurTimer.current = null;
    setSuggestions([]);
    setSelectedSuggestion(-1);
    inlineValue.current = null;
    inlineSuppressed.current = false;
    suggestionMoved.current = false;
    void api.omniboxClose().catch(() => undefined);
  }

  function onAddressFocus(): void {
    if (toolsOpenRef.current) void setChromePopover(false);
    if (omniboxBlurTimer.current) {
      clearTimeout(omniboxBlurTimer.current);
      omniboxBlurTimer.current = null;
    }
    if (addressFocusedRef.current) return;

    const url = nav?.url || '';
    const keepDraft = shouldKeepAddressDraft(typedPrefix.current, url);

    addressFocusedRef.current = true;
    setAddressFocused(true);

    // The omnibox overlay is a separate view and can briefly move focus on
    // macOS. Never overwrite a draft just because focus bounced back.
    if (keepDraft) return;

    inlineSuppressed.current = false;
    suggestionMoved.current = false;
    typedPrefix.current = url;
    inlineValue.current = null;
    setAddress(url);
    requestAnimationFrame(() => {
      const input = addressRef.current;
      if (input && document.activeElement === input) input.select();
    });
    runOmniboxQuery('', true);
  }

  function onAddressBlur(): void {
    addressFocusedRef.current = false;
    setAddressFocused(false);
    setSelectedSuggestion(-1);
    if (omniboxBlurTimer.current) clearTimeout(omniboxBlurTimer.current);
    omniboxBlurTimer.current = setTimeout(() => {
      omniboxBlurTimer.current = null;
      if (!addressFocusedRef.current) {
        setAddress(elideUrl(nav?.url || ''));
        typedPrefix.current = '';
        inlineValue.current = null;
        setSuggestions([]);
      }
      void api.omniboxClose().catch(() => undefined);
    }, 150);
  }

  function changeAddress(value: string, composing = false): void {
    typedPrefix.current = value;
    inlineValue.current = null;
    suggestionMoved.current = false;
    setAddress(value);
    setSelectedSuggestion(-1);
    if (composing) {
      setSuggestions([]);
      return;
    }
    runOmniboxQuery(value);
  }

  function moveSuggestion(delta: number): boolean {
    if (suggestions.length === 0) return false;
    const start = selectedSuggestion >= 0 ? selectedSuggestion : delta > 0 ? -1 : 0;
    const next = (start + delta + suggestions.length) % suggestions.length;
    suggestionMoved.current = true;
    setSelectedSuggestion(next);
    void api.omniboxHighlight(next).catch(() => undefined);
    return true;
  }

  function acceptSuggestion(suggestion: OmniboxSuggestion, newTab = false): void {
    setSuggestions([]);
    setSelectedSuggestion(-1);
    inlineValue.current = null;
    inlineSuppressed.current = false;
    suggestionMoved.current = false;
    void api
      .omniboxAccept({ id: suggestion.id, newTab })
      .then((result) => {
        if (result && !result.ok) showError(result.error || t('shell.openFailed'));
      })
      .catch((error) => showError(errorText(error)));
  }

  async function submitAddress(options: { newTab?: boolean; forceUrl?: boolean } = {}) {
    const value = (addressRef.current?.value ?? address).trim();
    if (!value) return;
    setSuggestions([]);
    setSelectedSuggestion(-1);
    inlineValue.current = null;
    void api.omniboxClose().catch(() => undefined);
    try {
      const result = (await api.navigate(value, options)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (result && result.ok === false) {
        showError(
          result.error === 'blocked-scheme'
            ? t('shell.unsupportedAddress')
            : result.error || t('shell.cannotOpenAddress')
        );
        return;
      }
      addressRef.current?.blur();
    } catch (error) {
      showError(errorText(error));
    }
  }

  function onAddressKeyDown(event: ReactKeyboardEvent<HTMLInputElement>): void {
    if (event.nativeEvent.isComposing) return;

    if (event.key === 'Backspace' || event.key === 'Delete') {
      inlineSuppressed.current = true;
    } else if (event.key.length === 1) {
      inlineSuppressed.current = false;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (moveSuggestion(event.key === 'ArrowDown' ? 1 : -1)) event.preventDefault();
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      const newTab = event.altKey;
      if (suggestionMoved.current && suggestions.length > 0 && selectedSuggestion >= 0) {
        acceptSuggestion(suggestions[selectedSuggestion]!, newTab);
      } else {
        void submitAddress({ newTab, forceUrl: event.metaKey || event.ctrlKey });
      }
      return;
    }

    if (event.key === 'Tab' && !event.shiftKey) {
      if (inlineValue.current) {
        event.preventDefault();
        void submitAddress();
        return;
      }
      if (suggestions.length > 0 && selectedSuggestion >= 0) {
        event.preventDefault();
        acceptSuggestion(suggestions[selectedSuggestion]!, false);
      }
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      const current = nav?.url || '';
      const value = addressRef.current?.value ?? address;
      closeOmnibox();
      if (value && current && value !== current) {
        typedPrefix.current = current;
        setAddress(current);
        requestAnimationFrame(() => addressRef.current?.select());
      } else {
        addressRef.current?.blur();
      }
      return;
    }

    if (event.key === 'Delete' && event.shiftKey) {
      const suggestion = suggestions[selectedSuggestion];
      if (suggestion?.kind === 'history' && suggestion.url) {
        event.preventDefault();
        void api
          .omniboxRemoveHistory(suggestion.url)
          .then((result) => {
            if (result?.ok) applyOmniboxResults(result);
          })
          .catch((error) => showError(errorText(error)));
      }
    }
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
        title: confirm.title || t('shell.confirmTitle'),
        body: confirm.message || '',
        allow: confirm.confirmLabel || t('shell.allow'),
        deny: confirm.denyLabel || t('shell.deny'),
      }
    : permission
      ? {
          title: t('shell.permissionRequest'),
          body: [
            t('shell.permissionOrigin', {
              origin: permission.origin || t('shell.unknownOrigin'),
            }),
            t('shell.permissionName', {
              name: PERMISSION_LABELS[permission.permission]
                ? t(PERMISSION_LABELS[permission.permission]!)
                : permission.permission,
            }),
            permission.requestingUrl && permission.requestingUrl !== permission.origin
              ? t('shell.permissionPage', { url: permission.requestingUrl })
              : '',
          ]
            .filter(Boolean)
            .join('\n'),
          allow: t('shell.allow'),
          deny: t('shell.deny'),
        }
      : null;

  return (
    <>
      <header
        id="titleband"
        aria-label={t('shell.windowTitleBar')}
        onDoubleClick={onTitleBandDoubleClick}
      >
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
                    {tab.title || t('shell.newTab')}
                  </span>
                  {tab.capturing && (
                    <span
                      className="tab-capture-dot"
                      title={t('shell.capturingThisTab')}
                      aria-label={t('shell.capturingThisTab')}
                    />
                  )}
                  {tab.closable && (
                    <button
                      type="button"
                      className="tab-close"
                      title={t('shell.closeTab')}
                      aria-label={t('shell.closeTab')}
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
              title={t('shell.newTab')}
              aria-label={t('shell.newTab')}
              onClick={() => void createBrowserTab()}
            >
              <PlusOutlined aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div id="titleband-title">
            <h1 id="section-title">{sectionTitleFor(section.activeSection)}</h1>
            {dataProfile && dataProfile !== 'production' && (
              <span
                className={`profile-badge profile-${dataProfile}`}
                title={t('shell.currentProfile')}
              >
                {dataProfile.toUpperCase()}
              </span>
            )}
          </div>
        )}
        {section.activeSection === 'library' && libraryToolbar?.ready && (
          <div id="library-toolbar" aria-label={t('shell.libraryStatus')}>
            <div className="library-view-switch" role="tablist" aria-label={t('shell.libraryView')}>
              <button
                type="button"
                role="tab"
                aria-selected={libraryToolbar.view === 'active'}
                className={libraryToolbar.view === 'active' ? 'active' : undefined}
                onClick={() => changeLibraryView('active')}
              >
                {t('nav.library')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={libraryToolbar.view === 'trash'}
                className={libraryToolbar.view === 'trash' ? 'active' : undefined}
                onClick={() => changeLibraryView('trash')}
              >
                {t('shell.trash')}
                {libraryToolbar.trashCount > 0 ? ` (${libraryToolbar.trashCount})` : ''}
              </button>
            </div>
            <span className="library-meta">
              {t('shell.totalCount', { count: libraryToolbar.total })}
            </span>
            {libraryToolbar.view === 'trash' && libraryToolbar.trashSize > 0 && (
              <span className="library-meta">
                {t('shell.trashSize', { size: format.bytes(libraryToolbar.trashSize) })}
              </span>
            )}
            <span
              className={`library-vfs ${libraryToolbar.vfsConnected ? 'ok' : 'off'}`}
              title={
                libraryToolbar.vfsConnected ? t('shell.vfsConnected') : t('shell.vfsDisconnected')
              }
            >
              <span className="library-vfs-dot" aria-hidden="true" />
              VFS {libraryToolbar.vfsConnected ? t('shell.connected') : t('shell.disconnected')}
            </span>
          </div>
        )}
        <div id="global-controls">
          <button
            id="toggle-chat"
            type="button"
            title={t('shell.toggleChat')}
            aria-label={t('shell.toggleChatAria')}
            aria-pressed={panels.chatOpen}
            className={panels.chatOpen ? 'active' : undefined}
            onClick={() => void togglePanel('chat')}
          >
            <MessageOutlined aria-hidden="true" />
          </button>
        </div>
      </header>

      <nav id="nav-rail" aria-label={t('shell.mainNav')}>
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
                aria-label={t(item.labelKey)}
                data-section={item.id}
                onClick={() => void activateSection(item.id)}
              >
                <span className="nav-icon" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="nav-label">{t(item.labelKey)}</span>
                {item.id === 'home' && capturingCount > 0 && section.activeSection !== 'home' && (
                  <span
                    className="nav-capture-badge"
                    title={t('shell.capturingTabs', { count: capturingCount })}
                    aria-label={t('shell.capturingTabs', { count: capturingCount })}
                    onClick={(event) => {
                      event.stopPropagation();
                      void openCaptureFromBadge();
                    }}
                  >
                    {capturingCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <button
          id="nav-toggle"
          type="button"
          title={section.navCollapsed ? t('shell.expandNav') : t('shell.collapseNav')}
          aria-label={t('shell.toggleNavAria')}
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
              title={t('shell.back')}
              aria-label={t('shell.back')}
              disabled={!nav?.canGoBack}
              onClick={() => void api.back()}
            >
              <ArrowLeftOutlined aria-hidden="true" />
            </button>
            <button
              id="forward"
              title={t('shell.forward')}
              aria-label={t('shell.forward')}
              disabled={!nav?.canGoForward}
              onClick={() => void api.forward()}
            >
              <ArrowRightOutlined aria-hidden="true" />
            </button>
            <button
              id="reload"
              title={nav?.loading ? t('shell.stop') : t('shell.reload')}
              aria-label={nav?.loading ? t('shell.stop') : t('shell.reload')}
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
            autoComplete="off"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={suggestions.length > 0}
            aria-controls="omnibox-overlay"
            placeholder={t('shell.addressPlaceholder')}
            value={address}
            onChange={(event) =>
              changeAddress(
                event.target.value,
                (event.nativeEvent as InputEvent).isComposing === true
              )
            }
            onCompositionEnd={(event) => {
              inlineSuppressed.current = false;
              runOmniboxQuery(event.currentTarget.value);
            }}
            onFocus={onAddressFocus}
            onBlur={onAddressBlur}
            onKeyDown={onAddressKeyDown}
          />
          {findOpen && (
            <div id="find-bar" className="find-bar">
              <input
                id="find-input"
                ref={findInputRef}
                spellCheck={false}
                placeholder={t('shell.findPlaceholder')}
                value={findQuery}
                onChange={(event) => changeFind(event.target.value)}
                onKeyDown={onFindKeyDown}
              />
              <span id="find-count" className="muted">
                {findCount}
              </span>
              <button
                id="find-prev"
                title={t('shell.previous')}
                aria-label={t('shell.previous')}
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
                title={t('shell.next')}
                aria-label={t('shell.next')}
                onClick={() => runFind(false, findQuery)}
              >
                <DownOutlined aria-hidden="true" />
              </button>
              <button
                id="find-close"
                title={t('common.close')}
                aria-label={t('shell.findClose')}
                onClick={closeFindBar}
              >
                <CloseOutlined aria-hidden="true" />
              </button>
            </div>
          )}
          <div className="panel-toggles">
            <button
              id="toggle-capture"
              type="button"
              title={
                capturingActiveTab ? t('shell.capturingPanelToggle') : t('shell.toggleCapturePanel')
              }
              aria-label={t('shell.toggleCaptureAria')}
              aria-pressed={panels.captureOpen}
              className={
                [panels.captureOpen ? 'active' : '', capturingActiveTab ? 'capturing' : '']
                  .filter(Boolean)
                  .join(' ') || undefined
              }
              onClick={() => void togglePanel('capture')}
            >
              <span className="capture-dot" aria-hidden="true" />
            </button>
          </div>
          <Dropdown
            trigger={['click']}
            placement="bottomRight"
            open={toolsOpen}
            onOpenChange={onToolsOpenChange}
            menu={{
              items: [
                {
                  key: 'find',
                  icon: <SearchOutlined aria-hidden="true" />,
                  label: (
                    <span className="menu-item-label">
                      {t('shell.findPlaceholder')}
                      <span className="menu-shortcut">⌘F</span>
                    </span>
                  ),
                },
                { type: 'divider' },
                {
                  key: 'zoom-out',
                  icon: <ZoomOutOutlined aria-hidden="true" />,
                  label: (
                    <span className="menu-item-label">
                      {t('shell.menuZoomOut')}
                      <span className="menu-shortcut">⌘−</span>
                    </span>
                  ),
                },
                {
                  key: 'zoom-reset',
                  label: (
                    <span className="menu-item-label">
                      {t('shell.menuZoomReset', { percent: zoom ? zoom.percent : 100 })}
                      <span className="menu-shortcut">⌘0</span>
                    </span>
                  ),
                },
                {
                  key: 'zoom-in',
                  icon: <ZoomInOutlined aria-hidden="true" />,
                  label: (
                    <span className="menu-item-label">
                      {t('shell.menuZoomIn')}
                      <span className="menu-shortcut">⌘+</span>
                    </span>
                  ),
                },
              ],
              onClick: ({ key }) => {
                if (key === 'find') openFindBar();
                else if (key === 'zoom-out') changeZoom(-0.5);
                else if (key === 'zoom-reset') resetZoom();
                else if (key === 'zoom-in') changeZoom(0.5);
              },
            }}
          >
            <button
              id="more"
              type="button"
              title={t('shell.moreTools')}
              aria-label={t('shell.moreTools')}
            >
              <MoreOutlined aria-hidden="true" />
            </button>
          </Dropdown>
        </div>
      </header>

      <p
        id="error"
        className="error shell-error"
        hidden={!errorMessage}
        title={errorMessage || undefined}
      >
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
