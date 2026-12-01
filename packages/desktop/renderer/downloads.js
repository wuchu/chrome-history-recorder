const api = window.desktop;
const list = document.getElementById('list');
const status = document.getElementById('status');
const error = document.getElementById('error');
const clear = document.getElementById('clear');

const STATUS = {
  progressing: '下载中',
  completed: '已完成',
  cancelled: '已取消',
  interrupted: '已中断',
};

function bytes(value) {
  if (!Number.isFinite(value) || value <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let amount = value;
  let index = 0;
  while (amount >= 1024 && index < units.length - 1) {
    amount /= 1024;
    index += 1;
  }
  return `${amount >= 10 || index === 0 ? Math.round(amount) : amount.toFixed(1)} ${units[index]}`;
}

function showError(message) {
  error.hidden = !message;
  error.textContent = message || '';
}

function render(state) {
  const items = state?.items ?? [];
  status.textContent = items.length ? `${items.length} 个下载` : '暂无下载';
  list.textContent = '';
  for (const item of items) {
    const card = document.createElement('div');
    card.className = 'card';
    const name = document.createElement('div');
    name.className = 'download-name';
    name.textContent = item.filename;
    name.title = item.url;
    const meta = document.createElement('div');
    meta.className = 'download-meta';
    const size = item.totalBytes
      ? `${bytes(item.receivedBytes)} / ${bytes(item.totalBytes)}`
      : bytes(item.receivedBytes);
    meta.textContent = `${STATUS[item.status] || item.status} · ${size}${item.savePath ? ` · ${item.savePath}` : ''}`;
    card.append(name, meta);
    if (item.status === 'progressing' && item.totalBytes > 0) {
      const progress = document.createElement('progress');
      progress.max = item.totalBytes;
      progress.value = item.receivedBytes;
      card.appendChild(progress);
    }
    const actions = document.createElement('div');
    actions.className = 'row';
    if (item.status === 'progressing') {
      const cancel = document.createElement('button');
      cancel.textContent = '取消';
      cancel.onclick = () => void api.downloadCancel(item.id).then(refresh);
      actions.appendChild(cancel);
    } else {
      const open = document.createElement('button');
      open.textContent = '打开';
      open.onclick = () => void api.downloadOpen(item.id);
      const show = document.createElement('button');
      show.textContent = '显示';
      show.onclick = () => void api.downloadShow(item.id);
      actions.append(open, show);
    }
    card.appendChild(actions);
    list.appendChild(card);
  }
}

async function refresh() {
  try {
    render(await api.downloadsGetState());
  } catch (err) {
    showError(String(err));
  }
}

clear.addEventListener('click', () => {
  api
    .downloadClear()
    .then(render)
    .catch((err) => showError(String(err)));
});
api.onDownloads(render);
void refresh();
