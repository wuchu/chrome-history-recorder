const api = window.desktop;
const grid = document.getElementById('grid');
const status = document.getElementById('status');
const errorEl = document.getElementById('error');
const empty = document.getElementById('empty');
const refresh = document.getElementById('refresh');

let info = null;
let reloadTimer = null;
let loading = false;

function formatSize(bytes) {
  if (!Number.isFinite(bytes)) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function render(items) {
  grid.textContent = '';
  empty.hidden = items.length > 0;

  for (const item of items) {
    const card = document.createElement('article');
    card.className = 'card';

    const image = document.createElement('img');
    image.loading = 'lazy';
    image.alt = item.ai_filename || item.hash;
    image.src = `${info.httpBaseUrl}/files/${encodeURIComponent(item.hash)}/thumbnail?size=medium`;

    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = item.ai_filename || String(item.hash).slice(0, 12);

    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = `${item.mime_type || 'media'} · ${formatSize(item.size)}`;

    card.append(image, name, meta);
    grid.appendChild(card);
  }
}

async function load() {
  if (loading) return;
  loading = true;
  errorEl.hidden = true;
  status.textContent = '加载中…';

  try {
    info = await api.backendGetInfo();
    if (!info) {
      status.textContent = '后端不可用';
      return;
    }

    const response = await api.backendRequest('listFiles', {
      limit: 60,
      offset: 0,
      status: 'active',
      orderBy: 'captured_at',
      order: 'desc',
    });

    if (!response || !response.ok || !response.result) {
      throw new Error(response?.error || 'backend-unavailable');
    }
    if (!response.result.success) {
      throw new Error(response.result.error || 'request-failed');
    }

    const data = response.result.data || {};
    const items = Array.isArray(data.items) ? data.items : [];
    status.textContent = `${items.length}/${data.total ?? items.length}`;
    render(items);
  } catch (error) {
    status.textContent = '加载失败';
    errorEl.hidden = false;
    errorEl.textContent = String(error?.message || error);
  } finally {
    loading = false;
  }
}

function scheduleReload() {
  if (reloadTimer) clearTimeout(reloadTimer);
  reloadTimer = setTimeout(() => {
    reloadTimer = null;
    void load();
  }, 500);
}

api.onBackendEvent((event) => {
  if (
    [
      'file:captured',
      'file:restored',
      'file:purged',
      'trash:emptied',
      'trash:restored-all',
    ].includes(event.event)
  ) {
    scheduleReload();
  }
});

api.onBackendState((state) => {
  if (!state) return;
  if (state.status === 'running') scheduleReload();
  else if (state.status === 'unavailable') status.textContent = '后端不可用';
});

refresh.addEventListener('click', () => {
  void load();
});

void load();
