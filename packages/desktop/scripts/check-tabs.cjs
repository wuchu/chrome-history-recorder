const path = require('node:path');
const { app, BaseWindow, WebContentsView } = require('electron');

const { BrowserTabModel } = require(path.join(__dirname, '..', 'dist', 'browser', 'tab-model.js'));

app.whenReady().then(async () => {
  const result = { ok: false, steps: [] };
  let win;
  try {
    win = new BaseWindow({ width: 900, height: 700, title: 'Tab check' });
    const model = new BrowserTabModel();
    const tabs = new Map();

    function create(id, kind) {
      const view = new WebContentsView();
      view.setBounds({ x: 0, y: 0, width: 900, height: 700 });
      model.add({ id, kind, closable: kind === 'page' });
      tabs.set(id, { id, kind, view });
      return view;
    }

    async function load(id, title) {
      await tabs
        .get(id)
        .view.webContents.loadURL(
          `data:text/html,<title>${title}</title><body style="background:%23111">${title}</body>`
        );
    }

    function attach(id) {
      for (const tab of tabs.values()) {
        try {
          win.contentView.removeChildView(tab.view);
        } catch {
          // Not attached.
        }
      }
      const tab = tabs.get(id);
      win.contentView.addChildView(tab.view);
      model.activate(id);
      return win.contentView.children.includes(tab.view);
    }

    async function close(id) {
      const tab = tabs.get(id);
      if (!model.canClose(id)) return { closed: false, reason: 'pinned' };
      try {
        win.contentView.removeChildView(tab.view);
      } catch {
        // Not attached.
      }
      const destroyed = new Promise((resolve) => {
        const timer = setTimeout(() => resolve(tab.view.webContents.isDestroyed()), 1000);
        tab.view.webContents.once('destroyed', () => {
          clearTimeout(timer);
          resolve(true);
        });
      });
      tab.view.webContents.close();
      tabs.delete(id);
      const removal = model.remove(id);
      return { closed: true, destroyed: await destroyed, removal };
    }

    create('page-1', 'page');
    create('agent', 'agent');
    create('page-2', 'page');
    await Promise.all([load('page-1', 'Page 1'), load('agent', 'Agent'), load('page-2', 'Page 2')]);

    result.steps.push({ attachedPage1: attach('page-1'), active: model.activeId });
    result.steps.push({ attachedPage2: attach('page-2'), active: model.activeId });

    const closedPage2 = await close('page-2');
    result.steps.push({
      closedPage2: closedPage2.closed,
      destroyedPage2: closedPage2.destroyed,
      nextActive: closedPage2.removal?.activeId ?? null,
    });
    result.attachedAfterClose = attach(model.activeId);

    result.steps.push({
      agentCloseRejected: model.canClose('agent') === false,
      lastPageCloseRejected: model.canClose('page-1') === false,
    });

    create('page-3', 'page');
    await load('page-3', 'Page 3');
    attach('page-1');
    const closedPage1 = await close('page-1');
    result.steps.push({
      closedPage1: closedPage1.closed,
      destroyedPage1: closedPage1.destroyed,
      nextActive: closedPage1.removal?.activeId ?? null,
      page3Remains: tabs.has('page-3'),
      order: model.list().map((tab) => tab.id),
    });

    result.title = await tabs.get('page-3').view.webContents.getTitle();

    const chromeProbe = new WebContentsView();
    const contentProbe = new WebContentsView();
    const overlayProbe = new WebContentsView();
    win.contentView.addChildView(chromeProbe);
    win.contentView.addChildView(contentProbe);
    win.contentView.addChildView(overlayProbe);

    win.contentView.removeChildView(contentProbe);
    win.contentView.addChildView(contentProbe);
    win.contentView.removeChildView(overlayProbe);
    win.contentView.addChildView(overlayProbe);
    const normalOrder = win.contentView.children;
    result.overlayAboveContentAfterTabSwitch =
      normalOrder.indexOf(overlayProbe) > normalOrder.indexOf(contentProbe);

    win.contentView.removeChildView(chromeProbe);
    win.contentView.addChildView(chromeProbe);
    const modalOrder = win.contentView.children;
    result.chromeAboveOverlayDuringModal =
      modalOrder.indexOf(chromeProbe) > modalOrder.indexOf(overlayProbe);

    win.contentView.removeChildView(contentProbe);
    win.contentView.addChildView(contentProbe);
    win.contentView.removeChildView(overlayProbe);
    win.contentView.addChildView(overlayProbe);
    const restoredOrder = win.contentView.children;
    result.overlayAboveContentAfterModal =
      restoredOrder.indexOf(overlayProbe) > restoredOrder.indexOf(contentProbe);

    result.ok =
      result.steps[0].attachedPage1 === true &&
      result.steps[0].active === 'page-1' &&
      result.steps[1].attachedPage2 === true &&
      result.steps[1].active === 'page-2' &&
      result.steps[2].closedPage2 === true &&
      result.steps[2].destroyedPage2 === true &&
      result.steps[2].nextActive === 'agent' &&
      result.attachedAfterClose === true &&
      result.steps[3].agentCloseRejected === true &&
      result.steps[3].lastPageCloseRejected === true &&
      result.steps[4].closedPage1 === true &&
      result.steps[4].destroyedPage1 === true &&
      result.steps[4].page3Remains === true &&
      result.title === 'Page 3' &&
      result.overlayAboveContentAfterTabSwitch === true &&
      result.chromeAboveOverlayDuringModal === true &&
      result.overlayAboveContentAfterModal === true;
  } catch (error) {
    result.error = String(error);
    result.stack = error instanceof Error ? error.stack : undefined;
  }

  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
  win?.destroy();
  app.quit();
});
