const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('deviceHealth', {
  runFullScan: () => ipcRenderer.invoke('run-full-scan')
});
