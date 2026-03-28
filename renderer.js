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
    ? 'node_modules/highlight.js/styles/github-dark.css'
    : 'node_modules/highlight.js/styles/github.css';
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

// ── IPC 事件 ──
window.api.onOpenFile((data) => {
  addTab(data.fileName, data.filePath, data.content);
});

window.api.onCloseTab(() => {
  if (activeTabId !== null) removeTab(activeTabId);
});

window.api.onReloadTab(async () => {
  const tab = getActiveTab();
  if (!tab || !tab.filePath) return;
  const content = await window.api.readFile(tab.filePath);
  if (content !== null) {
    tab.content = content;
    renderMarkdown();
  }
});

window.api.onNextTab(() => {
  if (tabs.length <= 1) return;
  const idx = tabs.findIndex(t => t.id === activeTabId);
  const next = (idx + 1) % tabs.length;
  switchTab(tabs[next].id);
  renderMarkdown();
});

window.api.onPrevTab(() => {
  if (tabs.length <= 1) return;
  const idx = tabs.findIndex(t => t.id === activeTabId);
  const prev = (idx - 1 + tabs.length) % tabs.length;
  switchTab(tabs[prev].id);
  renderMarkdown();
});

// ── 按鈕 ──
document.getElementById('btn-open').addEventListener('click', openFiles);
document.getElementById('btn-welcome-open').addEventListener('click', openFiles);

async function openFiles() {
  const files = await window.api.openFileDialog();
  for (const f of files) {
    addTab(f.fileName, f.filePath, f.content);
  }
}

// ── 拖放支援 ──
let dragCounter = 0;

document.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragCounter++;
  document.body.classList.add('drag-over');
});

document.addEventListener('dragleave', (e) => {
  e.preventDefault();
  dragCounter--;
  if (dragCounter <= 0) {
    dragCounter = 0;
    document.body.classList.remove('drag-over');
  }
});

document.addEventListener('dragover', (e) => {
  e.preventDefault();
});

document.addEventListener('drop', async (e) => {
  e.preventDefault();
  dragCounter = 0;
  document.body.classList.remove('drag-over');

  for (const file of e.dataTransfer.files) {
    const data = await window.api.readDroppedFile(file.path);
    if (data) {
      addTab(data.fileName, data.filePath, data.content);
    }
  }
});
