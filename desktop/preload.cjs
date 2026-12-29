const { contextBridge, ipcRenderer } = require('electron');

const bridge = Object.freeze({
  getCapabilities: () => ipcRenderer.invoke('vyre:capabilities'),
  startMinecraftProcess: request => ipcRenderer.invoke('vyre:process:start', request),
  stopMinecraftProcess: payload => ipcRenderer.invoke('vyre:process:stop', payload),
  getMinecraftProcessStatus: payload => ipcRenderer.invoke('vyre:process:status', payload),
  getMinecraftLaunchContext: payload => ipcRenderer.invoke('vyre:launch:context', payload),
  installJavaRuntime: payload => ipcRenderer.invoke('vyre:runtime:install', payload),
  installGameFiles: payload => ipcRenderer.invoke('vyre:game-files:install', payload),
  extractNativeLibraries: payload => ipcRenderer.invoke('vyre:natives:extract', payload),
  saveMinecraftVersionMetadata: payload => ipcRenderer.invoke('vyre:version:save', payload)
});

// Expose only explicit VYRE operations; never expose ipcRenderer or Node globals.
contextBridge.exposeInMainWorld('vyreNative', bridge);
