const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { collectAllData } = require('./modules/data-collector');
const { computeVerdict } = require('./modules/scorer');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 980,
    minHeight: 640,
    backgroundColor: '#0f1416',
    title: 'Device Health Check',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// The renderer asks for a fresh scan; we gather everything here in the
// main process (it has full Node access) and ship one combined object back.
ipcMain.handle('run-full-scan', async () => {
  const raw = await collectAllData();
  const verdict = computeVerdict(raw);
  return { raw, verdict, scannedAt: new Date().toISOString() };
});
