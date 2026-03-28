const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  openFileDialog: () => ipcRenderer.invoke('open-file-dialog'),
  readFile: (filePath) => ipcRenderer.invoke('read-file', filePath),
  readDroppedFile: (filePath) => ipcRenderer.invoke('read-dropped-file', filePath),

  onOpenFile: (callback) => ipcRenderer.on('open-file', (_e, data) => callback(data)),
  onCloseTab: (callback) => ipcRenderer.on('close-tab', () => callback()),
  onReloadTab: (callback) => ipcRenderer.on('reload-tab', () => callback()),
  onNextTab: (callback) => ipcRenderer.on('next-tab', () => callback()),
  onPrevTab: (callback) => ipcRenderer.on('prev-tab', () => callback()),
});
