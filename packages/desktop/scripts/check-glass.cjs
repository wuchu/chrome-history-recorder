// Manual check for native glass regions: support, add/update/remove.
// Run after `pnpm build:native`: pnpm --filter desktop check:glass
const { app, BaseWindow } = require('electron');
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

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

app.whenReady().then(async () => {
  try {
    await run();
  } catch (error) {
    console.error('[check-glass] failed:', error && error.stack ? error.stack : error);
    app.exit(1);
  }
});

async function run() {
  const result = {
    addon: addonPath,
    glass: addon.isGlassSupported(),
    reduceTransparency: addon.isReduceTransparencyEnabled(),
  };
  if (typeof addon.addRegion !== 'function') {
    console.error('[check-glass] addon lacks region functions');
    app.exit(1);
    return;
  }

  const win = new BaseWindow({
    x: 120,
    y: 140,
    width: 640,
    height: 420,
    frame: false,
    show: true,
    transparent: true,
    backgroundColor: '#00000000',
  });
  await wait(300);
  const handle = win.getNativeWindowHandle();

  const titlebar = addon.addRegion(
    handle,
    { x: 0, y: 0, width: 640, height: 44, cornerRadius: 0 },
    { cornerRadius: 0, tint: '#EFEFEE', tintAlpha: 0.22 }
  );
  const chat = addon.addRegion(
    handle,
    { x: 240, y: 44, width: 400, height: 376, cornerRadius: 16 },
    { cornerRadius: 16, tint: '#EFEFEE', tintAlpha: 0.22 }
  );
  result.added = [titlebar, chat];
  await wait(200);

  result.frameUpdated = addon.setRegionFrame(titlebar, {
    x: 0,
    y: 0,
    width: 640,
    height: 52,
    cornerRadius: 0,
  });
  result.optionsUpdated = addon.setRegionOptions(chat, {
    cornerRadius: 20,
    tint: '#1F1F1F',
    tintAlpha: 0.3,
  });
  await wait(200);

  result.removed = addon.removeRegion(chat);
  await wait(100);
  result.removedAll = addon.removeAllRegions(handle);
  await wait(100);

  console.log(JSON.stringify(result, null, 2));
  win.destroy();
  app.exit(0);
}
