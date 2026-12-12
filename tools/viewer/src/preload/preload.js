'use strict';
// The only bridge between the page and the main process. Plugins never add
// IPC: they ask for data keys, which the main process serves read-only.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lb', Object.freeze({
  plugins: () => ipcRenderer.invoke('lb:plugins'),
  data: (key) => ipcRenderer.invoke('lb:data', key),
  gitStatus: () => ipcRenderer.invoke('lb:git-status'),
  gitFetch: () => ipcRenderer.invoke('lb:git-fetch'),
  gitPull: () => ipcRenderer.invoke('lb:git-pull'),
  reload: () => ipcRenderer.invoke('lb:reload'),
  openExternal: (url) => ipcRenderer.invoke('lb:open-external', url),
  reveal: (repoPath) => ipcRenderer.invoke('lb:reveal', repoPath),
  info: () => ipcRenderer.invoke('lb:info'),
  setTheme: (mode) => ipcRenderer.invoke('lb:theme', mode),
  onChanged: (cb) => {
    const listener = (_e, payload) => cb(payload);
    ipcRenderer.on('lb:changed', listener);
    return () => ipcRenderer.removeListener('lb:changed', listener);
  },
}));
