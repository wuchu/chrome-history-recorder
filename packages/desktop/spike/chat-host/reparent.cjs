// Spike 1.1: can a WebContentsView be moved between BaseWindows?
// Run: pnpm --filter desktop exec electron spike/chat-host/reparent.cjs
const { app, BaseWindow, WebContentsView } = require('electron');
const { execFileSync } = require('node:child_process');

const results = [];

function log(name, detail) {
  results.push({ name, detail });
  console.log(`[spike] ${name}:`, detail);
}

async function page(title, color) {
  const html = `<!doctype html><meta charset="utf-8"><body style="margin:0;font:16px -apple-system;background:${color};color:#111;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;gap:12px"><div id="t">${title}</div><input id="i" style="width:200px;padding:6px" /></body>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function shot(path, x, y, w, h) {
  try {
    execFileSync('screencapture', ['-x', `-R${x},${y},${w},${h}`, path]);
    log('screenshot', path);
  } catch (error) {
    log('screenshot-error', String(error));
  }
}

app.whenReady().then(async () => {
  const mainWin = new BaseWindow({ x: 100, y: 120, width: 640, height: 420 });
  const mainView = new WebContentsView({ webPreferences: { sandbox: true } });
  mainWin.contentView.addChildView(mainView);
  mainView.setBounds({ x: 0, y: 0, width: 640, height: 420 });

  const chatWin = new BaseWindow({
    x: 760,
    y: 120,
    width: 300,
    height: 420,
    frame: false,
    show: false,
  });
  const chatView = new WebContentsView({ webPreferences: { sandbox: true } });
  chatWin.contentView.addChildView(chatView);
  chatView.setBounds({ x: 0, y: 0, width: 300, height: 420 });

  await Promise.all([
    mainView.webContents.loadURL(await page('main', '#e8e8e8')),
    chatView.webContents.loadURL(await page('chat', '#f1ede6')),
  ]);
  mainWin.show();
  chatWin.show();
  await new Promise((r) => setTimeout(r, 400));

  log('initial', {
    mainUrl: mainView.webContents.getURL(),
    chatUrl: chatView.webContents.getURL(),
    chatChildren: chatWin.contentView.children.length,
  });

  try {
    chatWin.contentView.removeChildView(chatView);
    log('removeChildView', { chatChildren: chatWin.contentView.children.length });

    mainWin.contentView.addChildView(chatView);
    chatView.setBounds({ x: 340, y: 0, width: 300, height: 420 });
    log('addChildView-to-main', {
      mainChildren: mainWin.contentView.children.length,
      destroyed: chatView.webContents.isDestroyed(),
    });

    const text = await chatView.webContents.executeJavaScript(
      'document.getElementById("t").textContent'
    );
    log('executeJavaScript-after-move', text);

    // Focus + keyboard: does the moved view still receive input in its new window?
    mainWin.focus();
    chatView.webContents.focus();
    await chatView.webContents.executeJavaScript('document.getElementById("i").focus()');
    await new Promise((r) => setTimeout(r, 250));
    log('focused-after-move', await chatView.webContents.executeJavaScript('document.hasFocus()'));
    for (const ch of 'abc') {
      chatView.webContents.sendInputEvent({ type: 'keyDown', keyCode: ch });
      chatView.webContents.sendInputEvent({ type: 'char', keyCode: ch });
      chatView.webContents.sendInputEvent({ type: 'keyUp', keyCode: ch });
    }
    await new Promise((r) => setTimeout(r, 250));
    log(
      'typed-after-move',
      await chatView.webContents.executeJavaScript('document.getElementById("i").value')
    );

    // Devtools on a reparented view.
    try {
      chatView.webContents.openDevTools({ mode: 'detach' });
      await new Promise((r) => setTimeout(r, 400));
      log('devtools-after-move', chatView.webContents.isDevToolsOpened());
      chatView.webContents.closeDevTools();
    } catch (error) {
      log('devtools-error', String(error));
    }

    // Visual proof: screenshot the region where main window now should composite the chat view.
    shot('/tmp/reparent-moved.png', 100, 120, 640, 420);

    // Teardown: destroy the original host window while chatView lives in main.
    chatWin.destroy();
    await new Promise((r) => setTimeout(r, 400));
    log('after-host-destroy', {
      destroyed: chatView.webContents.isDestroyed(),
      alive: await chatView.webContents.executeJavaScript(
        'document.getElementById("t").textContent'
      ),
    });
    shot('/tmp/reparent-after-host-destroy.png', 100, 120, 640, 420);
  } catch (error) {
    log('reparent-error', String(error && error.stack ? error.stack : error));
  }

  await new Promise((r) => setTimeout(r, 300));
  console.log('[spike] summary', JSON.stringify(results, null, 2));
  app.quit();
});
