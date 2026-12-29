import { app, BrowserWindow, ipcMain, shell } from 'electron';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { registerVyreIpc } from './register-ipc.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const devServerUrl = process.env.VYRE_DEV_SERVER_URL;
const appUrl = devServerUrl || pathToFileURL(path.join(here, '../dist/index.html')).href;
let mainWindow;

function isAllowedNavigation(target) {
  if (appUrl.startsWith('file:')) {
    try { return new URL(target).pathname === new URL(appUrl).pathname; } catch { return false; }
  }
  try { return new URL(target).origin === new URL(appUrl).origin; } catch { return false; }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 360,
    minHeight: 600,
    backgroundColor: '#090b14',
    show: false,
    webPreferences: {
      preload: path.join(here, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true
    }
  });
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigation(url)) event.preventDefault();
  });
  if (devServerUrl) mainWindow.loadURL(devServerUrl);
  else mainWindow.loadFile(path.join(here, '../dist/index.html'));
  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(() => {
  registerVyreIpc({ ipcMain, appUrl, userDataPath: app.getPath('userData') });
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
