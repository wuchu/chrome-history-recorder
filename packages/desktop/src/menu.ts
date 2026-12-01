import { Menu } from 'electron';
import type { MenuItemConstructorOptions } from 'electron';

export interface MenuActions {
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

export function installApplicationMenu(actions: MenuActions): void {
  const isMac = process.platform === 'darwin';
  const template: MenuItemConstructorOptions[] = [];

  if (isMac) {
    template.push({ role: 'appMenu' });
  }

  template.push(
    {
      label: 'File',
      submenu: [
        {
          label: 'Focus Address Bar',
          accelerator: 'CmdOrCtrl+L',
          click: actions.focusAddressBar,
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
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
      label: 'View',
      submenu: [
        { label: 'Back', accelerator: 'CmdOrCtrl+[', click: actions.back },
        { label: 'Forward', accelerator: 'CmdOrCtrl+]', click: actions.forward },
        { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: actions.reload },
        { label: 'Stop', accelerator: 'CmdOrCtrl+.', click: actions.stop },
        { type: 'separator' },
        {
          label: 'Toggle Developer Tools',
          accelerator: 'CmdOrCtrl+Shift+I',
          click: actions.toggleDevTools,
        },
        { type: 'separator' },
        { label: 'Zoom In', accelerator: 'CmdOrCtrl+Plus', click: actions.zoomIn },
        { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', click: actions.zoomOut },
        { label: 'Actual Size', accelerator: 'CmdOrCtrl+0', click: actions.zoomReset },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' }
  );

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
