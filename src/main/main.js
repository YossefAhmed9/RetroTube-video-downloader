const fs = require('fs');
const path = require('path');
const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  shell,
  clipboard,
  Tray,
  Menu,
  nativeImage,
  Notification
} = require('electron');
const { RetroEngine } = require('./engine');

let mainWindow = null;
let tray = null;
let engine = null;
let settings = null;
let isQuitting = false;
let clipboardTimer = null;
let lastClipboardText = '';

function getSettingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function getDefaultDownloadDir() {
  return path.join(app.getPath('downloads'), 'RetroTube');
}

function loadSettings() {
  const defaults = {
    outputDir: getDefaultDownloadDir(),
    theme: 'midnight', // 'midnight' | 'cream'
    container: 'mp4', // 'mp4' | 'mkv' | 'webm'
    embedMetadata: true,
    embedThumbnail: false,
    subtitleMode: 'embed', // 'embed' | 'srt'
    sponsorBlock: false,
    cookiesBrowser: 'none', // 'none' | 'chrome' | 'edge' | 'firefox' | 'brave' | 'opera'
    rateLimit: '', // '' | '2M' | '5M' | '10M' | '25M'
    filenameTemplate: 'title_id', // 'title_id' | 'title_only' | 'channel_title' | 'title_res'
    maxConcurrent: 2,
    watchClipboard: false,
    minimizeToTray: false,
    soundEnabled: true
  };

  try {
    const filePath = getSettingsPath();
    if (fs.existsSync(filePath)) {
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      return { ...defaults, ...raw };
    }
  } catch {
    // fallback to defaults
  }
  return defaults;
}

function saveSettings(next) {
  settings = { ...settings, ...next };
  try {
    const filePath = getSettingsPath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(settings, null, 2), 'utf8');
  } catch {
    // non-fatal
  }

  if (engine) {
    engine.applyConfig({
      maxConcurrent: settings.maxConcurrent,
      cookiesBrowser: settings.cookiesBrowser,
      rateLimit: settings.rateLimit,
      filenameTemplate: settings.filenameTemplate
    });
  }

  syncClipboardWatcher();
  rebuildTrayMenu();

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('settings:changed', settings);
  }
  return settings;
}

function isYoutubeClipboardLink(text) {
  const t = String(text || '').trim();
  if (!t || t.length > 350 || /\s/.test(t)) return false;
  return /^(https?:\/\/)?(www\.|m\.|music\.)?(youtube\.com\/(watch\?|shorts\/|playlist\?|@|channel\/)|youtu\.be\/[A-Za-z0-9_-]{6,})/i.test(t);
}

function syncClipboardWatcher() {
  if (clipboardTimer) {
    clearInterval(clipboardTimer);
    clipboardTimer = null;
  }
  if (!settings?.watchClipboard) return;

  try {
    lastClipboardText = clipboard.readText() || '';
  } catch {
    lastClipboardText = '';
  }

  clipboardTimer = setInterval(() => {
    try {
      const current = clipboard.readText() || '';
      if (!current || current === lastClipboardText) return;
      lastClipboardText = current;

      if (isYoutubeClipboardLink(current)) {
        if (mainWindow && !mainWindow.isDestroyed()) {
          if (!mainWindow.isVisible()) mainWindow.show();
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.webContents.send('clipboard:youtube-detected', current.trim());
        }
        if (Notification.isSupported() && (!mainWindow || !mainWindow.isFocused())) {
          new Notification({
            title: 'RetroTube Deck — Link Detected',
            body: 'Loading copied YouTube link into the deck...'
          }).show();
        }
      }
    } catch {
      // ignore transient clipboard lock
    }
  }, 900);
}

function getIconPath() {
  const candidates = [
    path.join(app.getAppPath(), 'assets', 'icon.png'),
    path.join(process.resourcesPath || '', 'assets', 'icon.png')
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function showMainWindow() {
  if (!mainWindow) {
    createWindow();
    return;
  }
  if (!mainWindow.isVisible()) mainWindow.show();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
}

function rebuildTrayMenu() {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    {
      label: 'Open RetroTube Deck',
      click: () => showMainWindow()
    },
    { type: 'separator' },
    {
      label: 'Watch Clipboard for YouTube Links',
      type: 'checkbox',
      checked: Boolean(settings?.watchClipboard),
      click: (item) => {
        saveSettings({ watchClipboard: item.checked });
      }
    },
    {
      label: 'Open Downloads Folder',
      click: () => {
        const target = settings?.outputDir || getDefaultDownloadDir();
        fs.mkdirSync(target, { recursive: true });
        shell.openPath(target);
      }
    },
    { type: 'separator' },
    {
      label: 'Quit RetroTube Deck',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);
  tray.setContextMenu(menu);
}

function createTray() {
  if (tray) return;
  const iconPath = getIconPath();
  if (!iconPath) return;
  try {
    const img = nativeImage.createFromPath(iconPath).resize({ width: 20, height: 20 });
    tray = new Tray(img);
    tray.setToolTip('RetroTube Deck — RT-8000 PRO');
    tray.on('click', () => {
      if (mainWindow && mainWindow.isVisible() && !mainWindow.isMinimized()) {
        mainWindow.hide();
      } else {
        showMainWindow();
      }
    });
    rebuildTrayMenu();
  } catch {
    tray = null;
  }
}

function createWindow() {
  const iconPath = getIconPath();
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 1060,
    minHeight: 700,
    frame: false,
    backgroundColor: settings.theme === 'cream' ? '#DFD6C3' : '#11100F',
    icon: iconPath,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximized-changed', true);
  });
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximized-changed', false);
  });

  mainWindow.on('close', (e) => {
    if (!isQuitting && settings?.minimizeToTray && tray) {
      e.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpc() {
  ipcMain.handle('window:minimize', () => {
    mainWindow?.minimize();
  });

  ipcMain.handle('window:maximize-toggle', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });

  ipcMain.handle('window:hide-to-tray', () => {
    if (tray && mainWindow) {
      mainWindow.hide();
      return true;
    }
    mainWindow?.minimize();
    return false;
  });

  ipcMain.handle('window:close', () => {
    if (settings?.minimizeToTray && tray) {
      mainWindow?.hide();
    } else {
      isQuitting = true;
      mainWindow?.close();
    }
  });

  ipcMain.handle('window:is-maximized', () => {
    return Boolean(mainWindow?.isMaximized());
  });

  ipcMain.handle('engine:status', async () => {
    return engine.getEngineStatus();
  });

  ipcMain.handle('engine:update', async () => {
    return engine.updateEngine();
  });

  ipcMain.handle('video:inspect', async (_event, url, options) => {
    return engine.inspectUrl(url, options || {});
  });

  ipcMain.handle('downloads:start', async (_event, payload) => {
    const outDir = payload.outputDir || settings.outputDir || getDefaultDownloadDir();
    return engine.enqueueDownload({
      ...payload,
      outputDir: outDir,
      filenameTemplate: payload.filenameTemplate || settings.filenameTemplate,
      rateLimit: typeof payload.rateLimit === 'string' ? payload.rateLimit : settings.rateLimit,
      cookiesBrowser: typeof payload.cookiesBrowser === 'string' ? payload.cookiesBrowser : settings.cookiesBrowser
    });
  });

  ipcMain.handle('downloads:start-batch', async (_event, payload) => {
    const outDir = payload.outputDir || settings.outputDir || getDefaultDownloadDir();
    return engine.enqueueBatch({
      ...payload,
      outputDir: outDir,
      sharedOptions: {
        ...(payload.sharedOptions || {}),
        filenameTemplate: settings.filenameTemplate,
        rateLimit: settings.rateLimit,
        cookiesBrowser: settings.cookiesBrowser
      }
    });
  });

  ipcMain.handle('downloads:cancel', async (_event, id) => {
    return engine.cancelDownload(id);
  });

  ipcMain.handle('downloads:retry', async (_event, id) => {
    return engine.retryDownload(id);
  });

  ipcMain.handle('downloads:remove', async (_event, id) => {
    return engine.removeDownload(id);
  });

  ipcMain.handle('downloads:clear-completed', async () => {
    return engine.clearCompleted();
  });

  ipcMain.handle('downloads:queue', async () => {
    return engine.getQueue();
  });

  ipcMain.handle('files:choose-folder', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose Download Folder',
      defaultPath: settings.outputDir,
      properties: ['openDirectory', 'createDirectory']
    });
    if (result.canceled || !result.filePaths.length) return null;
    const chosen = result.filePaths[0];
    saveSettings({ outputDir: chosen });
    return chosen;
  });

  ipcMain.handle('files:open-file', async (_event, filePath) => {
    if (!filePath || !fs.existsSync(filePath)) {
      return { ok: false, error: 'File no longer exists on disk.' };
    }
    const err = await shell.openPath(filePath);
    return err ? { ok: false, error: err } : { ok: true };
  });

  ipcMain.handle('files:show-in-folder', async (_event, filePath) => {
    if (!filePath || !fs.existsSync(filePath)) {
      return { ok: false, error: 'File not found on disk.' };
    }
    shell.showItemInFolder(filePath);
    return { ok: true };
  });

  ipcMain.handle('files:open-folder', async (_event, dirPath) => {
    const target = dirPath || settings.outputDir;
    fs.mkdirSync(target, { recursive: true });
    const err = await shell.openPath(target);
    return err ? { ok: false, error: err } : { ok: true };
  });

  ipcMain.handle('settings:get', async () => {
    return settings;
  });

  ipcMain.handle('settings:set', async (_event, patch) => {
    return saveSettings(patch || {});
  });

  ipcMain.handle('clipboard:read', async () => {
    return clipboard.readText() || '';
  });

  ipcMain.handle('clipboard:write', async (_event, text) => {
    clipboard.writeText(String(text || ''));
    return true;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });

  app.whenReady().then(() => {
    settings = loadSettings();
    engine = new RetroEngine({
      isPackaged: app.isPackaged,
      appPath: app.getAppPath(),
      userDataPath: app.getPath('userData'),
      historyPath: path.join(app.getPath('userData'), 'history.json')
    });
    engine.applyConfig({
      maxConcurrent: settings.maxConcurrent,
      cookiesBrowser: settings.cookiesBrowser,
      rateLimit: settings.rateLimit,
      filenameTemplate: settings.filenameTemplate
    });

    engine.on('queue-update', (queue) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('downloads:updated', queue);
      }
    });

    engine.on('job-completed', (job) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('downloads:completed', job);
      }
      if (Notification.isSupported() && (!mainWindow || !mainWindow.isFocused() || !mainWindow.isVisible())) {
        new Notification({
          title: 'RetroTube Deck — Saved',
          body: `${job.title} (${job.qualityLabel})`
        }).show();
      }
    });

    registerIpc();
    createTray();
    createWindow();
    syncClipboardWatcher();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (clipboardTimer) clearInterval(clipboardTimer);
    engine?.shutdown();
    tray?.destroy();
  });

  app.on('window-all-closed', () => {
    if (isQuitting || !tray) {
      app.quit();
    }
  });
}
