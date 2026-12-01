const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PRELOAD = path.join(__dirname, 'agent-panel-mock-preload.cjs');
const RENDERER = path.join(__dirname, '..', 'renderer', 'index.html');
const SCREENSHOT = path.join(os.tmpdir(), 'capture-browser-agent-panel.png');
const SCREENSHOT_COPILOT = path.join(os.tmpdir(), 'capture-browser-copilot.png');
const SCREENSHOT_PROVIDER = path.join(os.tmpdir(), 'capture-browser-agent-provider.png');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(win, script, timeoutMs = 6000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await win.webContents.executeJavaScript(`(() => { ${script} })()`);
    if (value) return value;
    await sleep(100);
  }
  throw new Error(`Timed out waiting for: ${script.slice(0, 120)}`);
}

app.whenReady().then(async () => {
  const result = {};
  let win = null;

  try {
    win = new BrowserWindow({
      width: 1280,
      height: 900,
      title: 'P7.1 agent panel check',
      show: true,
      webPreferences: {
        preload: PRELOAD,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
      },
    });
    await win.loadFile(RENDERER);

    result.hasPanel = await win.webContents.executeJavaScript(
      `Boolean(document.getElementById('agent') && document.getElementById('agent-start'))`
    );
    await waitFor(win, `return !document.getElementById('agent-start').disabled;`);
    await waitFor(
      win,
      `return document.getElementById('agent-provider').textContent.includes('Ollama');`
    );
    result.chatLayout = await win.webContents.executeJavaScript(`(() => {
      const sidebar = document.getElementById('sidebar');
      const chat = document.querySelector('.copilot-react');
      const stream = document.querySelector('[data-testid="copilot-messages"]');
      return {
        hasHeading: Boolean(sidebar.querySelector('h1')),
        sidebarHeight: sidebar.clientHeight,
        chatHeight: chat.clientHeight,
        chatOverflow: getComputedStyle(chat).overflowY,
        streamOverflow: getComputedStyle(stream).overflowY
      };
    })()`);
    result.provider = await win.webContents.executeJavaScript(`(() => {
      const banner = document.getElementById('agent-provider');
      return { text: banner.textContent, warning: banner.classList.contains('warning') };
    })()`);

    await win.webContents.executeJavaScript(`(() => {
      document.getElementById('agent-goal').value = 'Save cat videos from this page';
      document.getElementById('agent-target').value = 'https://example.com/cats';
      document.getElementById('agent-start').click();
      return true;
    })()`);
    result.startPending = await win.webContents.executeJavaScript(
      `document.getElementById('agent-start').textContent`
    );

    await waitFor(
      win,
      `return document.getElementById('agent-status').textContent.includes('运行中');`
    );
    result.running = await win.webContents.executeJavaScript(`(() => ({
      status: document.getElementById('agent-status').textContent,
      counters: document.getElementById('agent-counters').textContent,
      goal: document.getElementById('agent-goal-display').textContent,
      hint: document.getElementById('agent-control-hint').textContent,
      startDisabled: document.getElementById('agent-start').disabled,
      pauseDisabled: document.getElementById('agent-pause').disabled
    }))()`);

    await win.webContents.executeJavaScript(`document.getElementById('agent-pause').click(); true`);
    result.pausePending = await win.webContents.executeJavaScript(
      `document.getElementById('agent-pause').textContent`
    );
    await waitFor(
      win,
      `return document.getElementById('agent-status').textContent.includes('已暂停');`
    );
    result.paused = await win.webContents.executeJavaScript(
      `document.getElementById('agent-status').textContent`
    );
    result.pausedHint = await win.webContents.executeJavaScript(
      `document.getElementById('agent-control-hint').textContent`
    );

    await win.webContents.executeJavaScript(
      `document.getElementById('agent-resume').click(); true`
    );
    await waitFor(
      win,
      `return document.getElementById('agent-status').textContent.includes('运行中');`
    );
    result.resumed = await win.webContents.executeJavaScript(
      `document.getElementById('agent-status').textContent`
    );

    await win.webContents.executeJavaScript(
      `document.getElementById('agent-takeover').click(); true`
    );
    await waitFor(
      win,
      `return document.getElementById('agent-status').textContent.includes('等待接管');`
    );
    result.takeover = await win.webContents.executeJavaScript(
      `document.getElementById('agent-status').textContent`
    );
    result.takeoverHint = await win.webContents.executeJavaScript(
      `document.getElementById('agent-control-hint').textContent`
    );

    await win.webContents.executeJavaScript(`document.getElementById('agent-stop').click(); true`);
    await waitFor(
      win,
      `return document.getElementById('agent-status').textContent.includes('已停止');`
    );
    result.stopped = await win.webContents.executeJavaScript(
      `document.getElementById('agent-status').textContent`
    );
    result.stoppedHint = await win.webContents.executeJavaScript(
      `document.getElementById('agent-control-hint').textContent`
    );

    await win.webContents.executeJavaScript(`(() => {
      document.getElementById('agent-start').click();
      return true;
    })()`);
    await waitFor(
      win,
      `return document.getElementById('agent-status').textContent.includes('运行中');`
    );
    await waitFor(
      win,
      `return document.getElementById('agent-status').textContent.includes('已完成');`,
      8000
    );
    result.completed = await win.webContents.executeJavaScript(`(() => ({
      status: document.getElementById('agent-status').textContent,
      counters: document.getElementById('agent-counters').textContent,
      hint: document.getElementById('agent-control-hint').textContent,
      startDisabled: document.getElementById('agent-start').disabled,
      reason: document.getElementById('agent-reason').textContent
    }))()`);

    await waitFor(
      win,
      `return [...document.querySelectorAll('#agent-events details')].some((row) => row.textContent.includes('Saved cat image'));`
    );
    result.agentEvents = await win.webContents.executeJavaScript(`(() => {
      const rows = [...document.querySelectorAll('#agent-events details')];
      const decision = rows.find((row) => row.textContent.includes('Saved cat image'));
      if (decision) {
        decision.open = true;
        decision.scrollIntoView({ block: 'nearest' });
      }
      return {
        count: rows.length,
        summary: decision?.querySelector('summary')?.textContent ?? '',
        details: decision?.querySelector('.agent-event-fields')?.textContent ?? ''
      };
    })()`);

    await win.webContents.executeJavaScript(
      `document.getElementById('agent-history-toggle').click(); true`
    );
    await waitFor(
      win,
      `return document.querySelectorAll('#agent-history-list .agent-history-item').length >= 2;`
    );
    result.history = await win.webContents.executeJavaScript(`(() => ({
      count: document.querySelectorAll('#agent-history-list .agent-history-item').length,
      toggle: document.getElementById('agent-history-toggle').textContent,
      items: [...document.querySelectorAll('#agent-history-list .agent-history-item')]
        .map((item) => item.textContent)
    }))()`);

    await win.webContents.executeJavaScript(`(() => {
      const items = [...document.querySelectorAll('#agent-history-list .agent-history-item')];
      const completed = items.find((item) => item.textContent.includes('已完成')) ?? items[0];
      completed.click();
      return true;
    })()`);
    await waitFor(
      win,
      `return !document.getElementById('agent-history-detail').hidden &&
        document.getElementById('agent-history-detail').textContent.includes('Saved cat image');`
    );
    result.historyDetail = await win.webContents.executeJavaScript(`(() => {
      const detail = document.getElementById('agent-history-detail');
      detail.scrollIntoView({ block: 'start' });
      return {
        visible: !detail.hidden,
        text: detail.textContent.slice(0, 3000),
        stepCount: detail.querySelectorAll('.agent-history-step').length,
        eventCount: detail.querySelectorAll('.agent-events details').length
      };
    })()`);
    await sleep(150);

    const image = await win.webContents.capturePage();
    fs.writeFileSync(SCREENSHOT, image.toPNG());
    result.screenshot = { path: SCREENSHOT, size: image.getSize() };

    await win.webContents.executeJavaScript(
      `document.querySelector('.history-back')?.click(); true`
    );
    await waitFor(
      win,
      `return document.getElementById('agent-history-detail').hidden &&
        !document.getElementById('agent-history-list').hidden;`
    );
    result.historyBack = await win.webContents.executeJavaScript(`(() => ({
      listVisible: !document.getElementById('agent-history-list').hidden,
      detailHidden: document.getElementById('agent-history-detail').hidden
    }))()`);

    await win.webContents.executeJavaScript(`window.desktop.agentTestDegrade().then(() => true)`);
    await waitFor(
      win,
      `return document.getElementById('agent-provider').textContent.includes('AI 降级');`
    );
    result.degradedProvider = await win.webContents.executeJavaScript(`(() => {
      const banner = document.getElementById('agent-provider');
      banner.scrollIntoView({ block: 'start' });
      return {
        text: banner.textContent,
        warning: banner.classList.contains('warning')
      };
    })()`);
    await sleep(150);
    const providerImage = await win.webContents.capturePage();
    fs.writeFileSync(SCREENSHOT_PROVIDER, providerImage.toPNG());
    result.providerScreenshot = {
      path: SCREENSHOT_PROVIDER,
      size: providerImage.getSize(),
    };

    await win.webContents.executeJavaScript(
      `document.getElementById('agent-provider-check').click(); true`
    );
    await waitFor(
      win,
      `return document.getElementById('agent-provider-text').textContent.includes('Ollama ·');`
    );
    result.providerRecheck = await win.webContents.executeJavaScript(`(() => ({
      text: document.getElementById('agent-provider-text').textContent,
      warning: document.getElementById('agent-provider').classList.contains('warning'),
      guideHidden: document.getElementById('agent-provider-guide').hidden
    }))()`);

    await waitFor(
      win,
      `return document.querySelector('[data-testid="copilot-messages"]').textContent.includes('已完成：保存 1');`
    );
    result.copilot = await win.webContents.executeJavaScript(`(() => {
      const messages = document.querySelector('[data-testid="copilot-messages"]');
      return {
        context: document.querySelector('[data-testid="copilot-context"]').textContent,
        messages: document.querySelectorAll('[data-testid="copilot-message"]').length,
        tools: document.querySelectorAll('[data-testid="copilot-tool"]').length,
        messageText: messages.textContent
      };
    })()`);

    await win.webContents.executeJavaScript(`(() => {
      const input = document.querySelector('[data-testid="copilot-sender"] textarea');
      const setter = Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        'value'
      ).set;
      setter.call(input, '再保存 5 张');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await waitFor(win, `return !document.querySelector('[data-testid="copilot-send"]').disabled;`);
    await win.webContents.executeJavaScript(
      `document.querySelector('[data-testid="copilot-send"]').click(); true`
    );
    result.thinking = await win.webContents.executeJavaScript(`(() => {
      const stop = document.querySelector('[data-testid="copilot-stop"]');
      return {
        text: document.querySelector('[data-testid="copilot-thinking"]')?.textContent ?? '',
        button: stop?.textContent ?? '',
        red: Boolean(stop?.classList.contains('ant-btn-dangerous')),
        draft: document.querySelector('[data-testid="copilot-sender"] textarea').value
      };
    })()`);
    result.chatOnly = await win.webContents.executeJavaScript(
      `!document.querySelector('[data-testid="copilot-status"]')`
    );
    await waitFor(
      win,
      `return Boolean(document.querySelector('[data-testid="copilot-thinking-process"]'));`
    );
    result.reasoning = await win.webContents.executeJavaScript(
      `document.querySelector('[data-testid="copilot-thinking-process"]').textContent`
    );
    await waitFor(
      win,
      `return Boolean(document.querySelector('[data-testid="copilot-streaming"]'));`
    );
    result.streaming = await win.webContents.executeJavaScript(
      `document.querySelector('[data-testid="copilot-streaming"]').textContent`
    );
    await waitFor(
      win,
      `return document.querySelector('[data-testid="copilot-messages"]').textContent.includes('已完成：再保存 5 张');`
    );
    await waitFor(win, `return !document.querySelector('[data-testid="copilot-streaming"]');`);
    result.copilotSent = await win.webContents.executeJavaScript(
      `document.querySelector('[data-testid="copilot-messages"]').textContent`
    );
    result.assistantBubbles = await win.webContents.executeJavaScript(
      `document.querySelectorAll('[data-testid="copilot-message"][data-role="assistant"]').length`
    );
    await win.webContents.executeJavaScript(
      `document.getElementById('copilot').scrollIntoView({ block: 'start' }); true`
    );
    await sleep(150);
    const copilotImage = await win.webContents.capturePage();
    fs.writeFileSync(SCREENSHOT_COPILOT, copilotImage.toPNG());
    result.copilotScreenshot = {
      path: SCREENSHOT_COPILOT,
      size: copilotImage.getSize(),
    };

    await win.webContents.executeJavaScript(
      `document.querySelector('[data-testid="copilot-legacy"]').click(); true`
    );
    await waitFor(
      win,
      `return document.querySelectorAll('.copilot-legacy .ant-collapse-item').length >= 1;`
    );
    result.legacy = await win.webContents.executeJavaScript(`(() => ({
      text: document.querySelector('[data-testid="copilot-messages"]').textContent +
        document.querySelector('.copilot-legacy').textContent,
      count: document.querySelectorAll('[data-testid="copilot-tool"]').length
    }))()`);

    await win.webContents.executeJavaScript(`document.getElementById('toggle-chat').click(); true`);
    await waitFor(win, `return !document.body.classList.contains('chat-open');`);
    const chatClosed = await win.webContents.executeJavaScript(
      `!document.body.classList.contains('chat-open')`
    );
    await win.webContents.executeJavaScript(`document.getElementById('toggle-chat').click(); true`);
    await waitFor(win, `return document.body.classList.contains('chat-open');`);
    await win.webContents.executeJavaScript(
      `document.getElementById('toggle-capture').click(); true`
    );
    await waitFor(win, `return document.body.classList.contains('capture-open');`);
    const captureOpened = await win.webContents.executeJavaScript(
      `document.body.classList.contains('capture-open')`
    );
    await win.webContents.executeJavaScript(
      `document.getElementById('toggle-capture').click(); true`
    );
    await waitFor(win, `return !document.body.classList.contains('capture-open');`);
    result.panels = { chatClosed, captureOpened };

    await waitFor(win, `return document.querySelectorAll('#tab-list .tab').length === 1;`);
    result.tabsInitial = await win.webContents.executeJavaScript(`(() => ({
      count: document.querySelectorAll('#tab-list .tab').length,
      titles: [...document.querySelectorAll('#tab-list .tab-title')].map((el) => el.textContent),
      active: document.querySelector('#tab-list .tab.active .tab-title')?.textContent ?? ''
    }))()`);

    await win.webContents.executeJavaScript(`document.getElementById('tab-new').click(); true`);
    await waitFor(win, `return document.querySelectorAll('#tab-list .tab').length === 2;`);
    result.tabCreated = await win.webContents.executeJavaScript(`(() => ({
      count: document.querySelectorAll('#tab-list .tab').length,
      active: document.querySelector('#tab-list .tab.active .tab-title')?.textContent ?? ''
    }))()`);

    await win.webContents.executeJavaScript(`(() => {
      const first = [...document.querySelectorAll('#tab-list .tab')]
        .find((tab) => tab.textContent.includes('Example'));
      first?.click();
      return true;
    })()`);
    await waitFor(
      win,
      `return document.querySelector('#tab-list .tab.active .tab-title')?.textContent.includes('Example');`
    );
    result.tabActivated = await win.webContents.executeJavaScript(
      `document.querySelector('#tab-list .tab.active .tab-title')?.textContent ?? ''`
    );

    await win.webContents.executeJavaScript(`(() => {
      const created = [...document.querySelectorAll('#tab-list .tab')]
        .find((tab) => tab.textContent.includes('新标签页'));
      created?.querySelector('.tab-close')?.click();
      return true;
    })()`);
    await waitFor(win, `return document.querySelectorAll('#tab-list .tab').length === 1;`);
    result.tabClosed = await win.webContents.executeJavaScript(`(() => ({
      count: document.querySelectorAll('#tab-list .tab').length,
      active: document.querySelector('#tab-list .tab.active .tab-title')?.textContent ?? ''
    }))()`);

    await win.webContents.executeJavaScript(
      `window.desktop.appOpenTab('library').then(() => true)`
    );
    await waitFor(
      win,
      `return document.querySelectorAll('#tab-list .tab').length === 2 &&
        document.querySelector('#tab-list .tab.active .tab-title')?.textContent.includes('媒体库');`
    );
    result.appTab = await win.webContents.executeJavaScript(`(() => {
      const address = document.getElementById('address');
      return {
        count: document.querySelectorAll('#tab-list .tab').length,
        active: document.querySelector('#tab-list .tab.active .tab-title')?.textContent ?? '',
        address: address.value,
        readOnly: address.readOnly,
        goDisabled: document.getElementById('go').disabled,
        context: document.querySelector('[data-testid="copilot-context"]').textContent
      };
    })()`);

    await win.webContents.executeJavaScript(`(() => {
      const page = [...document.querySelectorAll('#tab-list .tab')]
        .find((tab) => tab.textContent.includes('Example'));
      page?.click();
      return true;
    })()`);
    await waitFor(
      win,
      `return document.querySelector('#tab-list .tab.active .tab-title')?.textContent.includes('Example');`
    );
    result.pageAfterApp = await win.webContents.executeJavaScript(`(() => ({
      readOnly: document.getElementById('address').readOnly,
      goDisabled: document.getElementById('go').disabled
    }))()`);

    await waitFor(
      win,
      `return document.getElementById('download-list').textContent.includes('sample.mp4');`
    );
    result.download = await win.webContents.executeJavaScript(`(() => ({
      name: document.querySelector('.download-name')?.textContent ?? '',
      meta: document.querySelector('.download-meta')?.textContent ?? ''
    }))()`);
    await win.webContents.executeJavaScript(`(() => {
      const cancel = [...document.querySelectorAll('.download-actions button')]
        .find((button) => button.textContent === '取消');
      cancel?.click();
      return true;
    })()`);
    await waitFor(
      win,
      `return document.querySelector('.download-meta')?.textContent.includes('已取消');`
    );
    result.downloadCancelled = await win.webContents.executeJavaScript(
      `document.querySelector('.download-meta')?.textContent ?? ''`
    );
    await win.webContents.executeJavaScript(
      `document.getElementById('download-clear').click(); true`
    );
    await waitFor(
      win,
      `return document.getElementById('download-list').textContent.includes('暂无下载');`
    );
    result.downloadCleared = await win.webContents.executeJavaScript(
      `document.getElementById('download-list').textContent`
    );

    await win.webContents.executeJavaScript(
      `window.desktop.agentTestPermission().then(() => true)`
    );
    await waitFor(win, `return !document.getElementById('modal-layer').hidden;`);
    result.permission = await win.webContents.executeJavaScript(`(() => ({
      title: document.getElementById('modal-title').textContent,
      body: document.getElementById('modal-body').textContent,
      visible: !document.getElementById('modal-layer').hidden
    }))()`);
    await win.webContents.executeJavaScript(`document.getElementById('modal-allow').click(); true`);
    await waitFor(win, `return document.getElementById('modal-layer').hidden;`);
    result.permissionResolved = await win.webContents.executeJavaScript(
      `document.getElementById('modal-layer').hidden`
    );

    await win.webContents.executeJavaScript(`window.desktop.agentTestConfirm().then(() => true)`);
    await waitFor(win, `return !document.getElementById('modal-layer').hidden;`);
    result.confirm = await win.webContents.executeJavaScript(`(() => ({
      title: document.getElementById('modal-title').textContent,
      body: document.getElementById('modal-body').textContent,
      allowLabel: document.getElementById('modal-allow').textContent,
      denyLabel: document.getElementById('modal-deny').textContent
    }))()`);
    await win.webContents.executeJavaScript(`document.getElementById('modal-deny').click(); true`);
    await waitFor(win, `return document.getElementById('modal-layer').hidden;`);
    result.confirmResolved = await win.webContents.executeJavaScript(
      `document.getElementById('modal-layer').hidden`
    );

    await win.webContents.executeJavaScript(`window.desktop.agentTestFind().then(() => true)`);
    await waitFor(
      win,
      `return !document.getElementById('find-bar').hidden &&
        document.getElementById('find-count').textContent === '1/2';`
    );
    result.find = await win.webContents.executeJavaScript(`(() => ({
      visible: !document.getElementById('find-bar').hidden,
      count: document.getElementById('find-count').textContent
    }))()`);
    await win.webContents.executeJavaScript(`document.getElementById('find-close').click(); true`);
    await waitFor(win, `return document.getElementById('find-bar').hidden;`);
    result.findClosed = await win.webContents.executeJavaScript(
      `document.getElementById('find-bar').hidden`
    );

    await win.webContents.executeJavaScript(`document.getElementById('zoom-in').click(); true`);
    await waitFor(win, `return document.getElementById('zoom-reset').textContent === '110%';`);
    result.zoomIn = await win.webContents.executeJavaScript(
      `document.getElementById('zoom-reset').textContent`
    );
    await win.webContents.executeJavaScript(`document.getElementById('zoom-reset').click(); true`);
    await waitFor(win, `return document.getElementById('zoom-reset').textContent === '100%';`);
    result.zoomReset = await win.webContents.executeJavaScript(
      `document.getElementById('zoom-reset').textContent`
    );

    await win.webContents.executeJavaScript(
      `document.getElementById('launch-at-login').click(); true`
    );
    await waitFor(win, `return document.getElementById('launch-at-login').checked;`);
    result.launchAtLogin = await win.webContents.executeJavaScript(
      `document.getElementById('launch-at-login').checked`
    );
    result.ok =
      result.hasPanel === true &&
      result.chatLayout.hasHeading === false &&
      result.chatLayout.chatHeight >= result.chatLayout.sidebarHeight - 2 &&
      result.chatLayout.chatOverflow === 'auto' &&
      result.chatLayout.streamOverflow === 'visible' &&
      result.startPending.includes('启动中') &&
      result.running.status.includes('运行中') &&
      result.running.counters.includes('步骤 1') &&
      result.running.goal.includes('Save cat videos') &&
      result.running.hint.includes('Agent 正在运行') &&
      result.running.startDisabled === true &&
      result.running.pauseDisabled === false &&
      result.pausePending.includes('暂停中') &&
      result.paused.includes('已暂停') &&
      result.pausedHint.includes('已暂停') &&
      result.resumed.includes('运行中') &&
      result.takeover.includes('等待接管') &&
      result.takeoverHint.includes('完成登录/验证') &&
      result.stopped.includes('已停止') &&
      result.stoppedHint.includes('运行已停止') &&
      result.completed.status.includes('已完成') &&
      result.completed.counters.includes('保存 1') &&
      result.completed.counters.includes('步骤 2') &&
      result.completed.hint.includes('运行已完成') &&
      result.completed.startDisabled === false &&
      result.agentEvents.count >= 2 &&
      result.agentEvents.summary.includes('决策 save') &&
      result.agentEvents.details.includes('理由：matches goal') &&
      result.agentEvents.details.includes('置信度：0.9') &&
      result.history.count >= 2 &&
      result.history.toggle.includes('收起') &&
      result.historyDetail.visible === true &&
      result.historyDetail.stepCount >= 1 &&
      result.historyDetail.eventCount >= 1 &&
      result.historyDetail.text.includes('Saved cat image') &&
      result.historyDetail.text.includes('matches goal') &&
      result.historyDetail.text.includes('已完成') &&
      result.historyBack.listVisible === true &&
      result.historyBack.detailHidden === true &&
      result.provider.text.includes('Ollama') &&
      result.provider.warning === false &&
      result.degradedProvider.text.includes('AI 降级') &&
      result.degradedProvider.text.includes('规则抓取') &&
      result.degradedProvider.warning === true &&
      result.providerRecheck.text.includes('Ollama ·') &&
      result.providerRecheck.warning === false &&
      result.providerRecheck.guideHidden === true &&
      result.tabsInitial.count === 1 &&
      result.tabsInitial.active.includes('Example') &&
      result.tabCreated.count === 2 &&
      result.tabCreated.active.includes('新标签页') &&
      result.tabActivated.includes('Example') &&
      result.tabClosed.count === 1 &&
      result.tabClosed.active.includes('Example') &&
      result.appTab.count === 2 &&
      result.appTab.active.includes('媒体库') &&
      result.appTab.address.includes('媒体库') &&
      result.appTab.readOnly === true &&
      result.appTab.goDisabled === true &&
      result.appTab.context.includes('AI 目标：Example') &&
      result.pageAfterApp.readOnly === false &&
      result.pageAfterApp.goDisabled === false &&
      result.copilot.context.includes('Example') &&
      result.copilot.messages >= 2 &&
      result.copilot.tools >= 1 &&
      result.copilot.messageText.includes('matches goal') &&
      result.copilotSent.includes('已完成：再保存 5 张') &&
      result.chatOnly === true &&
      result.thinking.text.includes('思考中') &&
      result.thinking.button.includes('停止') &&
      result.thinking.red === true &&
      result.thinking.draft === '' &&
      result.reasoning.includes('思考过程') &&
      result.reasoning.includes('正在组织回答') &&
      result.streaming.includes('已完成：再保') &&
      result.assistantBubbles === 2 &&
      result.legacy.text.includes('Save cat videos from this page') &&
      result.legacy.count >= 1 &&
      result.panels.chatClosed === true &&
      result.panels.captureOpened === true &&
      result.download.name === 'sample.mp4' &&
      result.download.meta.includes('下载中') &&
      result.downloadCancelled.includes('已取消') &&
      result.downloadCleared.includes('暂无下载') &&
      result.permission.visible === true &&
      result.permission.title.includes('权限请求') &&
      result.permission.body.includes('摄像头/麦克风') &&
      result.permission.body.includes('example.com') &&
      result.permissionResolved === true &&
      result.confirm.title.includes('关闭用户标签') &&
      result.confirm.allowLabel.includes('关闭标签') &&
      result.confirm.denyLabel.includes('保留标签') &&
      result.confirmResolved === true &&
      result.find.visible === true &&
      result.find.count === '1/2' &&
      result.findClosed === true &&
      result.zoomIn === '110%' &&
      result.zoomReset === '100%' &&
      result.launchAtLogin === true;

    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    result.error = String(error);
    result.stack = error instanceof Error ? error.stack : undefined;
    if (win && !win.isDestroyed()) {
      try {
        const image = await win.webContents.capturePage();
        fs.writeFileSync(SCREENSHOT, image.toPNG());
        result.screenshot = { path: SCREENSHOT, size: image.getSize() };
      } catch {
        // Ignore screenshot failures.
      }
    }
    console.log(JSON.stringify(result, null, 2));
  } finally {
    try {
      win?.destroy();
    } catch {
      // Ignore cleanup failures.
    }
    app.quit();
  }
});
