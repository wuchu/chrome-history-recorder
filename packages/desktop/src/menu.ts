import { Menu } from 'electron';
import type { MenuItemConstructorOptions } from 'electron';
import type { MessageKey } from 'i18n';

interface MenuActions {
  focusAddressBar: () => void;
  back: () => void;
  forward: () => void;
  reload: () => void;
  stop: () => void;
  toggleDevTools: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  zoomReset: () => void;
}

export function installApplicationMenu(actions: MenuActions, t: (key: MessageKey) => string): void {
  const isMac = process.platform === 'darwin';
  const template: MenuItemConstructorOptions[] = [];

  if (isMac) {
    template.push({ role: 'appMenu' });
  }

  template.push(
    {
      label: t('native.menu.file'),
      submenu: [
        {
          label: t('native.menu.focusAddressBar'),
          accelerator: 'CmdOrCtrl+L',
          click: actions.focusAddressBar,
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: t('native.menu.edit'),
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: t('native.menu.view'),
      submenu: [
        { label: t('native.menu.back'), accelerator: 'CmdOrCtrl+[', click: actions.back },
        {
          label: t('native.menu.forward'),
          accelerator: 'CmdOrCtrl+]',
          click: actions.forward,
        },
        { label: t('native.menu.reload'), accelerator: 'CmdOrCtrl+R', click: actions.reload },
        { label: t('native.menu.stop'), accelerator: 'CmdOrCtrl+.', click: actions.stop },
        { type: 'separator' },
        {
          label: t('native.menu.toggleDevTools'),
          accelerator: 'CmdOrCtrl+Shift+I',
          click: actions.toggleDevTools,
        },
        { type: 'separator' },
        { label: t('native.menu.zoomIn'), accelerator: 'CmdOrCtrl+Plus', click: actions.zoomIn },
        { label: t('native.menu.zoomOut'), accelerator: 'CmdOrCtrl+-', click: actions.zoomOut },
        {
          label: t('native.menu.actualSize'),
          accelerator: 'CmdOrCtrl+0',
          click: actions.zoomReset,
        },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu', label: t('native.menu.window') }
  );

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
