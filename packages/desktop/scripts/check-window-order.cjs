// Manual check for the window-order addon: prints observed z-order and timing.
// Run after `pnpm build:native`: pnpm --filter desktop check:window-order
const { app, BaseWindow, WebContentsView } = require('electron');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const addonPath = path.join(
  __dirname,
  '..',
  'native',
  'window-order',
  'build',
  'Release',
  'window_order.node'
);

if (!fs.existsSync(addonPath)) {
  console.error(`window_order.node missing at ${addonPath}; run pnpm build:native`);
  process.exit(1);
}

const addon = require(addonPath);
const sharp = require('sharp');

const MAIN_COLOR = '#e8e8e8';
const CHAT_COLOR = '#f1ede6';
const MAIN_RGB = [232, 232, 232];
const CHAT_RGB = [241, 237, 230];

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function page(title, color) {
  const html = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:${color};height:100vh"></body>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function makeWindow(bounds, framing, color) {
  const win = new BaseWindow({ ...bounds, ...framing, show: false, backgroundColor: color });
  const view = new WebContentsView({ webPreferences: { sandbox: true } });
  win.contentView.addChildView(view);
  view.setBounds({ x: 0, y: 0, width: bounds.width, height: bounds.height });
  return { win, view };
}

async function samplePixel(file, x, y) {
  const png = `/tmp/${file}.png`;
  execFileSync('screencapture', ['-x', `-R${x},${y},4,4`, png]);
  const { data } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return [data[0], data[1], data[2]];
}

function classify(rgb) {
  const distance = (target) =>
    Math.abs(rgb[0] - target[0]) + Math.abs(rgb[1] - target[1]) + Math.abs(rgb[2] - target[2]);
  return distance(MAIN_RGB) < distance(CHAT_RGB) ? 'main-above' : 'chat-above';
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
  try {
    await run();
  } catch (error) {
    console.error('[check-window-order] failed:', error && error.stack ? error.stack : error);
    app.exit(1);
  }
});

async function run() {
  const result = { addon: addonPath, supported: addon.isSupported() };

  const main = makeWindow({ x: 120, y: 140, width: 640, height: 420 }, { frame: true }, MAIN_COLOR);
  const chat = makeWindow(
    { x: 732, y: 140, width: 400, height: 420 },
    { frame: false },
    CHAT_COLOR
  );

  await Promise.all([
    main.view.webContents.loadURL(page('main', MAIN_COLOR)),
    chat.view.webContents.loadURL(page('chat', CHAT_COLOR)),
  ]);
  main.win.show();
  chat.win.show();
  await wait(500);

  const mainHandle = main.win.getNativeWindowHandle();
  const chatHandle = chat.win.getNativeWindowHandle();
  const overlapX = 732 + 14;
  const overlapY = 140 + 210;

  addon.orderBelow(mainHandle, chatHandle);
  await wait(250);
  result.below = { rgb: await samplePixel('wo-below', overlapX, overlapY) };
  result.below.classification = classify(result.below.rgb);

  addon.detach(mainHandle, chatHandle);
  chat.win.moveTop();
  await wait(300);
  result.toggled = { rgb: await samplePixel('wo-toggled', overlapX, overlapY) };
  result.toggled.classification = classify(result.toggled.rgb);

  addon.orderBelow(mainHandle, chatHandle);
  await wait(250);
  result.reattached = { rgb: await samplePixel('wo-reattached', overlapX, overlapY) };
  result.reattached.classification = classify(result.reattached.rgb);

  const bounds = main.win.getBounds();
  const openX = bounds.x + bounds.width - 28;
  const closedX = bounds.x + bounds.width - 400;
  chat.win.setPosition(closedX, bounds.y);
  await wait(200);
  addon.animateFrame(chatHandle, { x: openX, y: bounds.y, width: 400, height: bounds.height }, 380);
  result.animateOpen = {
    elapsedMs: await waitForX(chat.win, openX, 1500),
    finalX: chat.win.getBounds().x,
    targetX: openX,
  };

  addon.animateFrame(
    chatHandle,
    { x: closedX, y: bounds.y, width: 400, height: bounds.height },
    380
  );
  await wait(120);
  addon.setFrame(chatHandle, { x: openX, y: bounds.y, width: 400, height: bounds.height });
  await wait(450);
  result.interrupted = { finalX: chat.win.getBounds().x, targetX: openX };

  console.log(JSON.stringify(result, null, 2));

  addon.detach(mainHandle, chatHandle);
  chat.win.destroy();
  main.win.destroy();
  await wait(150);
  app.quit();
}
