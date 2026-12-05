const { app } = require('electron');

app.whenReady().then(() => {
  const result = {
    electron: process.versions.electron,
    node: process.versions.node,
  };

  try {
    const Database = require('better-sqlite3-electron');
    const database = new Database(':memory:');
    database.exec('create table probe (id integer primary key, value text)');
    database.prepare('insert into probe (value) values (?)').run('ok');
    result.betterSqlite3Electron = database.prepare('select value from probe').get();
    database.close();
  } catch (error) {
    result.betterSqlite3Electron = String(error);
  }

  try {
    const fs = require('node:fs');
    const os = require('node:os');
    const path = require('node:path');
    const Database = require('better-sqlite3-electron');
    const { AgentRunStore } = require('../dist/agent/run-store');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-store-check-'));
    const store = new AgentRunStore({
      databasePath: path.join(dir, 'agent-runs.db'),
      Database,
    });
    const run = store.createRun({ goal: 'native check' });
    store.startRun(run.id);
    store.recordStep({ runId: run.id, kind: 'system', title: 'native check' });
    result.agentRunStore = {
      status: store.getRun(run.id)?.status,
      steps: store.listSteps(run.id).length,
    };
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (error) {
    result.agentRunStore = String(error);
  }

  try {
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
      throw new Error('window_order.node missing; run pnpm build:native');
    }
    const addon = require(addonPath);
    const expected = ['orderBelow', 'detach', 'animateFrame', 'setFrame', 'isSupported'];
    const missing = expected.filter((name) => typeof addon[name] !== 'function');
    if (missing.length > 0) {
      throw new Error(`window_order addon missing exports: ${missing.join(', ')}`);
    }
    result.windowOrder = { path: addonPath, supported: addon.isSupported(), exports: expected };
  } catch (error) {
    result.windowOrder = String(error);
  }

  try {
    const sharp = require('sharp');
    result.sharp = typeof sharp === 'function' ? 'ok' : 'loaded';
  } catch (error) {
    result.sharp = String(error);
  }

  try {
    result.ffmpegStatic = require('ffmpeg-static');
  } catch (error) {
    result.ffmpegStatic = String(error);
  }

  console.log(JSON.stringify(result, null, 2));
  app.quit();
});
