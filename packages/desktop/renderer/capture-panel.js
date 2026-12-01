const api = window.desktop;

const captureStart = document.getElementById('capture-start');
const captureStop = document.getElementById('capture-stop');
const videoMode = document.getElementById('video-mode');
const gapFill = document.getElementById('gap-fill');
const captureStatus = document.getElementById('capture-status');
const captureCounters = document.getElementById('capture-counters');
const scanButton = document.getElementById('scan');
const saveSelected = document.getElementById('save-selected');
const candidatesEl = document.getElementById('candidates');
const captureLog = document.getElementById('capture-log');

let candidates = [];
let activeTabIsApp = false;
let lastCaptureState = null;

function formatEvent(event) {
  const details = { ...event };
  delete details.at;
  delete details.kind;
  const text = JSON.stringify(details);
  return text && text !== '{}' ? text.slice(0, 220) : '';
}

function appendLocal(kind, detail) {
  const row = document.createElement('div');
  row.className = 'event';
  const label = document.createElement('span');
  label.className = 'event-kind';
  label.textContent = kind;
  row.appendChild(label);
  row.appendChild(document.createTextNode(' ' + String(detail ?? '')));
  captureLog.prepend(row);
}

function renderCapture(state) {
  lastCaptureState = state;
  if (activeTabIsApp) {
    captureStart.disabled = true;
    captureStop.disabled = true;
    scanButton.disabled = true;
    saveSelected.disabled = true;
    captureStatus.textContent = '当前标签不是网页';
    captureCounters.textContent = '';
    captureLog.textContent = '';
    return;
  }
  scanButton.disabled = false;
  if (!state) {
    captureStart.disabled = false;
    captureStop.disabled = true;
    captureStatus.textContent = '未开始';
    captureCounters.textContent = '';
    captureLog.textContent = '';
    return;
  }

  const active = state.status === 'active';
  captureStart.disabled = active;
  captureStop.disabled = !active;

  if (document.activeElement !== videoMode) {
    videoMode.value = state.videoMode || 'off';
  }
  gapFill.checked = Boolean(state.gapFill);

  captureStatus.textContent = active
    ? `捕获中 · ${state.pageUrl || ''}`
    : state.status === 'stopped'
      ? '已停止'
      : '未开始';

  captureCounters.textContent = '';
  const counters = state.counters || {};
  const entries = [
    ['保存', counters.saved || 0],
    ['重复', counters.duplicate || 0],
    ['跳过', counters.skipped || 0],
    ['失败', counters.failed || 0],
    ['图片', counters.imagesSaved || 0],
    ['视频', counters.videosSaved || 0],
    ['合并', counters.videosMuxed || 0],
  ];
  for (const [label, value] of entries) {
    const chip = document.createElement('span');
    chip.className = 'counter';
    chip.textContent = `${label} ${value}`;
    captureCounters.appendChild(chip);
  }

  captureLog.textContent = '';
  const events = Array.isArray(state.events) ? state.events.slice(0, 60) : [];
  for (const event of events) {
    const row = document.createElement('div');
    row.className = 'event';
    const kind = document.createElement('span');
    kind.className = 'event-kind';
    kind.textContent = String(event.kind || 'event');
    row.appendChild(kind);
    const details = formatEvent(event);
    if (details) row.appendChild(document.createTextNode(' ' + details));
    captureLog.appendChild(row);
  }
}

function renderCandidates() {
  candidatesEl.textContent = '';
  saveSelected.disabled = true;

  if (candidates.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'muted';
    empty.textContent = '未扫描';
    candidatesEl.appendChild(empty);
    return;
  }

  candidates.forEach((candidate, index) => {
    const label = document.createElement('label');
    label.className = 'candidate';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.dataset.index = String(index);
    checkbox.addEventListener('change', () => {
      saveSelected.disabled = !candidatesEl.querySelector('input:checked');
    });
    label.appendChild(checkbox);

    const text = document.createElement('span');
    const size =
      candidate.width && candidate.height ? `${candidate.width}×${candidate.height} ` : '';
    text.textContent = `${candidate.kind || 'media'} ${size}${candidate.url}`.slice(0, 240);
    label.appendChild(text);

    candidatesEl.appendChild(label);
  });
}

async function scanPage() {
  const result = await api.captureScan();
  if (!result || result.ok === false) {
    appendLocal('ui-error', result?.error || '扫描失败');
    return;
  }
  candidates = result.result?.candidates || [];
  renderCandidates();
  appendLocal('scan', `${candidates.length}/${result.result?.totalFound ?? 0} candidates`);
}

async function saveSelectedCandidates() {
  const selected = [];
  for (const input of candidatesEl.querySelectorAll('input[data-index]:checked')) {
    const index = Number(input.dataset.index);
    if (Number.isInteger(index) && candidates[index]) selected.push(candidates[index]);
  }
  if (selected.length === 0) return;

  saveSelected.disabled = true;
  const result = await api.captureSaveCandidates(selected);
  if (!result || result.ok === false) {
    appendLocal('ui-error', result?.error || '保存失败');
    return;
  }

  appendLocal('one-shot', JSON.stringify(result.result));
  candidates = [];
  renderCandidates();
}

function renderTabs(state) {
  if (!state || !Array.isArray(state.tabs)) return;
  activeTabIsApp = state.tabs.find((tab) => tab.active)?.kind === 'app';
  renderCapture(lastCaptureState);
}

if (api.onCaptureState) api.onCaptureState(renderCapture);
if (api.captureGetState) {
  api
    .captureGetState()
    .then(renderCapture)
    .catch(() => undefined);
}
if (api.onTabs) api.onTabs(renderTabs);
if (api.tabsGetState) {
  api
    .tabsGetState()
    .then(renderTabs)
    .catch(() => undefined);
}
renderCandidates();

captureStart.addEventListener('click', async () => {
  const result = await api.captureStart();
  if (result && result.ok === false) appendLocal('ui-error', result.error);
});
captureStop.addEventListener('click', async () => {
  const result = await api.captureStop();
  if (result && result.ok === false) appendLocal('ui-error', result.error);
});
videoMode.addEventListener('change', () => api.captureSetVideoMode(videoMode.value));
gapFill.addEventListener('change', () => api.captureSetGapFill(gapFill.checked));
scanButton.addEventListener('click', () => {
  void scanPage();
});
saveSelected.addEventListener('click', () => {
  void saveSelectedCandidates();
});
