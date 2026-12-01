const path = require('node:path');
const { app } = require('electron');

const { AgentDockIndicator } = require(
  path.join(__dirname, '..', 'dist', 'agent', 'dock-indicator.js')
);

function run(status, savedCount = 0) {
  return { id: 'run-dock', status, savedCount };
}

app.whenReady().then(async () => {
  const result = { ok: false, badges: [], bounces: 0, cancels: 0 };
  try {
    if (!app.dock) throw new Error('app.dock is unavailable');

    const dock = app.dock;
    const adapter = {
      setBadge: (text) => dock.setBadge(text),
      bounce: (type) => {
        result.bounces += 1;
        return dock.bounce(type);
      },
      cancelBounce: (id) => {
        result.cancels += 1;
        dock.cancelBounce(id);
      },
    };
    const indicator = new AgentDockIndicator(adapter);

    indicator.update(run('running', 0));
    result.badges.push(dock.getBadge());

    indicator.update(run('running', 3));
    result.badges.push(dock.getBadge());

    indicator.update(run('paused'));
    result.badges.push(dock.getBadge());

    indicator.update(run('waiting_for_user'));
    result.badges.push(dock.getBadge());

    indicator.update(run('running', 3));
    result.badges.push(dock.getBadge());

    indicator.update(null);
    result.badges.push(dock.getBadge());

    indicator.dispose();
    result.disposedBadge = dock.getBadge();

    result.ok =
      result.badges[0] === '●' &&
      result.badges[1] === '3' &&
      result.badges[2] === 'Ⅱ' &&
      result.badges[3] === '!' &&
      result.badges[4] === '3' &&
      result.badges[5] === '' &&
      result.disposedBadge === '' &&
      result.bounces === 1 &&
      result.cancels === 1;
  } catch (error) {
    result.error = String(error);
    result.stack = error instanceof Error ? error.stack : undefined;
  }

  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
  app.quit();
});
