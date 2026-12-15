const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('retrotube', {
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximizeToggle: () => ipcRenderer.invoke('window:maximize-toggle'),
    hideToTray: () => ipcRenderer.invoke('window:hide-to-tray'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
    onMaximizeChange: (cb) => {
      const listener = (_e, isMax) => cb(isMax);
      ipcRenderer.on('window:maximized-changed', listener);
      return () => ipcRenderer.removeListener('window:maximized-changed', listener);
    }
  },
  engine: {
    getStatus: () => ipcRenderer.invoke('engine:status'),
    update: () => ipcRenderer.invoke('engine:update')
  },
  video: {
    inspect: (url, options) => ipcRenderer.invoke('video:inspect', url, options || {})
  },
  downloads: {
    start: (payload) => ipcRenderer.invoke('downloads:start', payload),
    startBatch: (payload) => ipcRenderer.invoke('downloads:start-batch', payload),
    cancel: (id) => ipcRenderer.invoke('downloads:cancel', id),
    retry: (id) => ipcRenderer.invoke('downloads:retry', id),
    remove: (id) => ipcRenderer.invoke('downloads:remove', id),
    clearCompleted: () => ipcRenderer.invoke('downloads:clear-completed'),
    getQueue: () => ipcRenderer.invoke('downloads:queue'),
    onUpdate: (cb) => {
      const listener = (_e, queue) => cb(queue);
      ipcRenderer.on('downloads:updated', listener);
      return () => ipcRenderer.removeListener('downloads:updated', listener);
    },
    onCompleted: (cb) => {
      const listener = (_e, job) => cb(job);
      ipcRenderer.on('downloads:completed', listener);
      return () => ipcRenderer.removeListener('downloads:completed', listener);
    }
  },
  files: {
    chooseFolder: () => ipcRenderer.invoke('files:choose-folder'),
    openFile: (filePath) => ipcRenderer.invoke('files:open-file', filePath),
    showInFolder: (filePath) => ipcRenderer.invoke('files:show-in-folder', filePath),
    openFolder: (dirPath) => ipcRenderer.invoke('files:open-folder', dirPath)
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (patch) => ipcRenderer.invoke('settings:set', patch),
    onChanged: (cb) => {
      const listener = (_e, next) => cb(next);
      ipcRenderer.on('settings:changed', listener);
      return () => ipcRenderer.removeListener('settings:changed', listener);
    }
  },
  clipboard: {
    readText: () => ipcRenderer.invoke('clipboard:read'),
    writeText: (text) => ipcRenderer.invoke('clipboard:write', text),
    onYoutubeDetected: (cb) => {
      const listener = (_e, url) => cb(url);
      ipcRenderer.on('clipboard:youtube-detected', listener);
      return () => ipcRenderer.removeListener('clipboard:youtube-detected', listener);
    }
  }
});
