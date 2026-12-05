// Spike 1.2: native NSWindow child ordering below + 380ms frame animation.
// Run: ./node_modules/electron/dist/Electron.app/Contents/MacOS/Electron spike/chat-host/order.cjs
const { app, BaseWindow, WebContentsView } = require('electron');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const addon = require('./native/build/Release/window_order_spike.node');
const results = [];

function log(name, detail) {
  results.push({ name, detail });
  console.log(`[spike] ${name}:`, detail);
}

function page(title, color) {
  const html = `<!doctype html><meta charset="utf-8"><body style="margin:0;font:16px -apple-system;background:${color};color:#111;display:flex;align-items:center;justify-content:center;height:100vh"><div id="t">${title}</div></body>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function shot(file, x, y, w, h) {
  try {
    execFileSync('screencapture', ['-x', `-R${x},${y},${w},${h}`, file]);
    log('screenshot', file);
  } catch (error) {
    log('screenshot-error', String(error));
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeWindow(bounds, frame, background) {
  const win = new BaseWindow({ ...bounds, frame, show: false, backgroundColor: background });
  const view = new WebContentsView({ webPreferences: { sandbox: true } });
  win.contentView.addChildView(view);
  view.setBounds({ x: 0, y: 0, width: bounds.width, height: bounds.height });
  return { win, view };
}

async function waitForX(win, target, timeoutMs) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (Math.abs(win.getBounds().x - target) <= 1) return Date.now() - started;
    await wait(8);
  }
  return -1;
}

app.whenReady().then(async () => {
  log('addon-exports', Object.keys(addon).sort());

  const main = makeWindow({ x: 100, y: 120, width: 640, height: 420 }, true, '#e8e8e8');
  const chat = makeWindow({ x: 712, y: 120, width: 400, height: 420 }, false, '#f1ede6');

  await Promise.all([
    main.view.webContents.loadURL(page('main', '#e8e8e8')),
    chat.view.webContents.loadURL(page('chat', '#f1ede6')),
  ]);
  main.win.show();
  chat.win.show();
  await wait(400);

  const mainHandle = main.win.getNativeWindowHandle();
  const chatHandle = chat.win.getNativeWindowHandle();
  const mainNumber = addon._windowNumber(mainHandle);
  const chatNumber = addon._windowNumber(chatHandle);

  // 1) Attach below and assert AppKit's front-to-back order.
  addon.orderBelow(mainHandle, chatHandle);
  await wait(200);
  const order = addon._debugOrder();
  log('z-order-below', {
    order,
    mainNumber,
    chatNumber,
    mainIndex: order.indexOf(mainNumber),
    chatIndex: order.indexOf(chatNumber),
  });
  shot('/tmp/order-below.png', 90, 110, 700, 440);

  // 2) Child window follows the parent on move.
  const before = { main: main.win.getBounds(), chat: chat.win.getBounds() };
  main.win.setPosition(160, 180);
  await wait(250);
  const after = { main: main.win.getBounds(), chat: chat.win.getBounds() };
  log('follow-on-move', {
    mainDelta: { x: after.main.x - before.main.x, y: after.main.y - before.main.y },
    chatDelta: { x: after.chat.x - before.chat.x, y: after.chat.y - before.chat.y },
  });

  // 3) Animate open 712 -> mainRight - 28 = 792 - 28 = 764? Recompute from live main bounds.
  const mb = main.win.getBounds();
  const openX = mb.x + mb.width - 28;
  const closedX = mb.x + mb.width - 400;
  chat.win.setPosition(closedX, mb.y);
  await wait(150);
  const started = Date.now();
  addon.animateFrame(chatHandle, { x: openX, y: mb.y, width: 400, height: mb.height }, 380);
  const elapsed = await waitForX(chat.win, openX, 1500);
  log('animate-open', {
    openX,
    elapsed,
    wallClock: Date.now() - started,
    bounds: chat.win.getBounds(),
  });

  // 4a) A second animateFrame replaces the in-flight animation.
  addon.animateFrame(chatHandle, { x: closedX, y: mb.y, width: 400, height: mb.height }, 380);
  await wait(100);
  addon.animateFrame(chatHandle, { x: openX, y: mb.y, width: 400, height: mb.height }, 380);
  const elapsedReplaced = await waitForX(chat.win, openX, 1500);
  log('animate-replaced', { elapsedReplaced, bounds: chat.win.getBounds() });

  // 4b) setFrame cancels mid-flight and lands immediately.
  addon.animateFrame(chatHandle, { x: closedX, y: mb.y, width: 400, height: mb.height }, 380);
  await wait(120);
  addon.setFrame(chatHandle, { x: openX, y: mb.y, width: 400, height: mb.height });
  await wait(450);
  log('interrupt-then-setFrame', chat.win.getBounds());

  // 5) Focus reaches the child view.
  chat.win.focus();
  chat.view.webContents.focus();
  await wait(200);
  log('focus', await chat.view.webContents.executeJavaScript('document.hasFocus()'));

  // 6) Detach before teardown.
  addon.detach(mainHandle, chatHandle);
  await wait(100);
  log('detached', addon._debugOrder());
  chat.win.destroy();
  main.win.destroy();
  await wait(200);
  console.log('[spike] summary', JSON.stringify(results, null, 2));
  app.quit();
});
