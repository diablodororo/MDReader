const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;
let pendingFiles = []; // 在視窗就緒前收到的檔案

// macOS: Finder 右鍵「打開方式」或拖曳至 Dock 圖示
app.on('open-file', (event, filePath) => {
  event.preventDefault();
  if (mainWindow && mainWindow.webContents && !mainWindow.webContents.isLoading()) {
    openFile(filePath);
  } else {
    pendingFiles.push(filePath);
  }
});

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1000,
    height: 700,
    minWidth: 600,
    minHeight: 400,
    title: 'MD Reader',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadFile('index.html');

  mainWindow.webContents.on('did-finish-load', () => {
    // 開啟 CLI 傳入的檔案
    const filePaths = process.argv.slice(app.isPackaged ? 1 : 2).filter(f => {
      try {
        return fs.statSync(f).isFile();
      } catch {
        // 嘗試解析為絕對路徑
        try {
          const abs = path.resolve(f);
          return fs.statSync(abs).isFile();
        } catch {
          return false;
        }
      }
    }).map(f => path.resolve(f));

    for (const filePath of filePaths) {
      openFile(filePath);
    }

    // 處理在視窗就緒前收到的 open-file 事件
    for (const filePath of pendingFiles) {
      openFile(filePath);
    }
    pendingFiles = [];
  });

  buildMenu();
}

function openFile(filePath) {
  if (!mainWindow) return;
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    mainWindow.webContents.send('open-file', {
      filePath,
      fileName: path.basename(filePath),
      content,
    });
  } catch (err) {
    console.error('Failed to read file:', err);
  }
}

function buildMenu() {
  const template = [
    {
      label: '檔案',
      submenu: [
        {
          label: '開啟檔案...',
          accelerator: 'CmdOrCtrl+O',
          click: async () => {
            const result = await dialog.showOpenDialog(mainWindow, {
              properties: ['openFile', 'multiSelections'],
              filters: [
                { name: 'Markdown', extensions: ['md', 'markdown', 'txt'] },
                { name: '所有檔案', extensions: ['*'] },
              ],
            });
            if (!result.canceled) {
              for (const filePath of result.filePaths) {
                openFile(filePath);
              }
            }
          },
        },
        {
          label: '關閉分頁',
          accelerator: 'CmdOrCtrl+W',
          click: () => {
            mainWindow.webContents.send('close-tab');
          },
        },
        { type: 'separator' },
        {
          label: '重新載入檔案',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            mainWindow.webContents.send('reload-tab');
          },
        },
        { type: 'separator' },
        { role: 'quit', label: '結束' },
      ],
    },
    {
      label: '分頁',
      submenu: [
        {
          label: '下一個分頁',
          accelerator: 'CmdOrCtrl+Tab',
          click: () => mainWindow.webContents.send('next-tab'),
        },
        {
          label: '上一個分頁',
          accelerator: 'CmdOrCtrl+Shift+Tab',
          click: () => mainWindow.webContents.send('prev-tab'),
        },
      ],
    },
    {
      label: '檢視',
      submenu: [
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '縮小' },
        { role: 'resetZoom', label: '重設縮放' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '全螢幕' },
        { type: 'separator' },
        { role: 'toggleDevTools', label: '開發者工具' },
      ],
    },
  ];

  if (process.platform === 'darwin') {
    template.unshift({
      label: app.name,
      submenu: [
        { role: 'about', label: '關於 MD Reader' },
        { type: 'separator' },
        { role: 'hide', label: '隱藏' },
        { role: 'hideOthers', label: '隱藏其他' },
        { role: 'unhide', label: '全部顯示' },
        { type: 'separator' },
        { role: 'quit', label: '結束' },
      ],
    });
  }

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// IPC: 從渲染程序請求開啟檔案
ipcMain.handle('open-file-dialog', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Markdown', extensions: ['md', 'markdown', 'txt'] },
      { name: '所有檔案', extensions: ['*'] },
    ],
  });
  if (result.canceled) return [];
  return result.filePaths.map(filePath => ({
    filePath,
    fileName: path.basename(filePath),
    content: fs.readFileSync(filePath, 'utf-8'),
  }));
});

// IPC: 讀取檔案（用於重新載入）
ipcMain.handle('read-file', async (_event, filePath) => {
  try {
    return fs.readFileSync(filePath, 'utf-8');
  } catch {
    return null;
  }
});

// IPC: 拖放檔案
ipcMain.handle('read-dropped-file', async (_event, filePath) => {
  try {
    return {
      filePath,
      fileName: path.basename(filePath),
      content: fs.readFileSync(filePath, 'utf-8'),
    };
  } catch {
    return null;
  }
});

// 第二個實例傳入檔案時，轉送給已開啟的視窗
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      const files = argv.slice(app.isPackaged ? 1 : 2).filter(f => {
        try { return fs.statSync(path.resolve(f)).isFile(); } catch { return false; }
      }).map(f => path.resolve(f));
      for (const filePath of files) {
        openFile(filePath);
      }
    }
  });

  app.whenReady().then(createWindow);
}

app.on('window-all-closed', () => {
  app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
