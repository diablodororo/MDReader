const { marked } = require('marked');
const hljs = require('highlight.js');

// ── Marked 設定 ──
marked.setOptions({
  highlight(code, lang) {
    if (lang && hljs.getLanguage(lang)) {
      return hljs.highlight(code, { language: lang }).value;
    }
    return hljs.highlightAuto(code).value;
  },
  gfm: true,
  breaks: false,
});

// ── 暗色模式下切換 highlight.js 主題 ──
function updateHljsTheme() {
  const link = document.getElementById('hljs-theme');
  const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  link.href = dark
    ? 'highlight-styles/github-dark.css'
    : 'highlight-styles/github.css';
}
updateHljsTheme();
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', updateHljsTheme);

// ── 狀態 ──
const tabs = []; // { id, fileName, filePath, content, scrollTop }
let activeTabId = null;
let tabCounter = 0;

const tabsEl = document.getElementById('tabs');
const welcomeEl = document.getElementById('welcome');
const viewEl = document.getElementById('markdown-view');
const versionEl = document.getElementById('app-version');

// ── 分頁管理 ──
function addTab(fileName, filePath, content) {
  // 若已開啟相同檔案，直接切換
  const existing = tabs.find(t => t.filePath && t.filePath === filePath);
  if (existing) {
    existing.content = content;
    switchTab(existing.id);
    renderMarkdown();
    return;
  }

  const id = ++tabCounter;
  tabs.push({ id, fileName, filePath, content, scrollTop: 0 });
  switchTab(id);
  renderTabs();
  renderMarkdown();
}

function removeTab(id) {
  const idx = tabs.findIndex(t => t.id === id);
  if (idx === -1) return;
  tabs.splice(idx, 1);

  if (tabs.length === 0) {
    activeTabId = null;
    viewEl.classList.add('hidden');
    welcomeEl.classList.remove('hidden');
    viewEl.innerHTML = '';
  } else if (activeTabId === id) {
    const newIdx = Math.min(idx, tabs.length - 1);
    switchTab(tabs[newIdx].id);
    renderMarkdown();
  }
  renderTabs();
}

function switchTab(id) {
  // 儲存目前捲動位置
  if (activeTabId !== null) {
    const prev = tabs.find(t => t.id === activeTabId);
    if (prev) prev.scrollTop = viewEl.scrollTop;
  }
  activeTabId = id;
  renderTabs();
  renderMarkdown();
}

function getActiveTab() {
  return tabs.find(t => t.id === activeTabId);
}

// ── 渲染 ──
function renderTabs() {
  tabsEl.innerHTML = '';
  for (const tab of tabs) {
    const el = document.createElement('div');
    el.className = 'tab' + (tab.id === activeTabId ? ' active' : '');
    el.innerHTML = `
      <span class="tab-title">${escapeHtml(tab.fileName)}</span>
      <span class="tab-close" data-id="${tab.id}">✕</span>
    `;
    el.addEventListener('click', (e) => {
      if (e.target.classList.contains('tab-close')) {
        removeTab(Number(e.target.dataset.id));
      } else {
        switchTab(tab.id);
        renderMarkdown();
      }
    });
    tabsEl.appendChild(el);
  }
}

function renderMarkdown() {
  const tab = getActiveTab();
  if (!tab) return;

  welcomeEl.classList.add('hidden');
  viewEl.classList.remove('hidden');
  viewEl.innerHTML = marked.parse(tab.content);
  viewEl.scrollTop = tab.scrollTop || 0;

  // 設定視窗標題
  document.title = `${tab.fileName} - MD Reader`;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ── IPC 與 Tauri 整合 ──
const { open } = require('@tauri-apps/plugin-dialog');
const { listen } = require('@tauri-apps/api/event');
const { invoke } = require('@tauri-apps/api/core');
const { getVersion } = require('@tauri-apps/api/app');
const { getCurrentWebview } = require('@tauri-apps/api/webview');

async function renderAppVersion() {
  try {
    const version = await getVersion();
    if (versionEl) {
      versionEl.textContent = `Version ${version}`;
    }
  } catch (err) {
    console.error('Failed to read app version:', err);
  }
}

function extractFilename(path) {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1];
}

async function loadFile(filePath) {
  try {
    const data = await invoke('read_markdown_file', { path: filePath });
    return {
      filePath: data.file_path || filePath,
      fileName: data.file_name || extractFilename(filePath),
      content: data.content
    };
  } catch (err) {
    console.error('Failed to read file:', err);
    return null;
  }
}

// 監聽來自 Rust 的 CLI 與 Menu 操作
async function openFilePaths(filePaths) {
  for (const filePath of filePaths) {
    const data = await loadFile(filePath);
    if (data) addTab(data.fileName, data.filePath, data.content);
  }
}

async function initializeTauriIntegration() {
  await listen('menu-open', openFiles);
  await listen('close-tab', () => { if (activeTabId !== null) removeTab(activeTabId); });
  await listen('reload-tab', async () => {
    const tab = getActiveTab();
    if (!tab || !tab.filePath) return;
    const data = await loadFile(tab.filePath);
    if (data) { tab.content = data.content; renderMarkdown(); }
  });
  await listen('next-tab', () => {
    if (tabs.length <= 1) return;
    const idx = tabs.findIndex(t => t.id === activeTabId);
    switchTab(tabs[(idx + 1) % tabs.length].id);
    renderMarkdown();
  });
  await listen('prev-tab', () => {
    if (tabs.length <= 1) return;
    const idx = tabs.findIndex(t => t.id === activeTabId);
    switchTab(tabs[(idx - 1 + tabs.length) % tabs.length].id);
    renderMarkdown();
  });
  await listen('cli-open', async (event) => {
    await openFilePaths(event.payload);
  });

  const pendingFiles = await invoke('take_pending_files');
  await openFilePaths(pendingFiles);
}

// ── 按鈕 ──
document.getElementById('btn-open').addEventListener('click', openFiles);
document.getElementById('btn-welcome-open').addEventListener('click', openFiles);

async function openFiles() {
  const selected = await open({
    multiple: true,
    filters: [{ name: 'Markdown', extensions: ['md', 'markdown', 'txt'] }]
  });
  if (!selected) return;
  const filePaths = Array.isArray(selected) ? selected : [selected];
  for (const f of filePaths) {
    const data = await loadFile(f);
    if (data) addTab(data.fileName, data.filePath, data.content);
  }
}

// ── 拖放支援 ──
document.addEventListener('dragenter', (e) => { e.preventDefault(); });
document.addEventListener('dragleave', (e) => { e.preventDefault(); });
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('drag-over'); });

getCurrentWebview().onDragDropEvent(async (event) => {
  if (event.payload.type === 'enter' || event.payload.type === 'over') {
    document.body.classList.add('drag-over');
    return;
  }

  document.body.classList.remove('drag-over');

  if (event.payload.type !== 'drop') {
    return;
  }

  for (const path of event.payload.paths) {
    const data = await loadFile(path);
    if (data) addTab(data.fileName, data.filePath, data.content);
  }
});

initializeTauriIntegration().catch((err) => {
  console.error('Failed to initialize Tauri integration:', err);
});
renderAppVersion();
