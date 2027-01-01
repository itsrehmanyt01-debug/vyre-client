const { contextBridge, ipcRenderer } = require('electron');

const bridge = Object.freeze({
  getCapabilities: () => ipcRenderer.invoke('vyre:capabilities'),
  startMinecraftProcess: request => ipcRenderer.invoke('vyre:process:start', request),
  stopMinecraftProcess: payload => ipcRenderer.invoke('vyre:process:stop', payload),
  getMinecraftProcessStatus: payload => ipcRenderer.invoke('vyre:process:status', payload),
  getMinecraftLaunchContext: payload => ipcRenderer.invoke('vyre:launch:context', payload),
  onMinecraftProcessEvent: callback => {
    if (typeof callback !== 'function') throw new TypeError('A process event callback is required');
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('vyre:process:event', listener);
    return () => ipcRenderer.removeListener('vyre:process:event', listener);
  },
  installJavaRuntime: payload => ipcRenderer.invoke('vyre:runtime:install', payload),
  installGameFiles: payload => ipcRenderer.invoke('vyre:game-files:install', payload),
  inspectModrinthModpack: payload => ipcRenderer.invoke('vyre:modpack:inspect', payload),
  installModrinthModpack: payload => ipcRenderer.invoke('vyre:modpack:install', payload),
  installPerformanceMods: payload => ipcRenderer.invoke('vyre:performance:install', payload),
  uninstallPerformanceMods: payload => ipcRenderer.invoke('vyre:performance:uninstall', payload),
  listInstalledContent: payload => ipcRenderer.invoke('vyre:content:list', payload),
  setModEnabled: payload => ipcRenderer.invoke('vyre:content:toggle-mod', payload),
  importLocalContent: payload => ipcRenderer.invoke('vyre:content:import-local', payload),
  applyVanillaPerformance: payload => ipcRenderer.invoke('vyre:performance:vanilla', payload),
  applyOptiFinePerformance: payload => ipcRenderer.invoke('vyre:performance:optifine', payload),
  extractNativeLibraries: payload => ipcRenderer.invoke('vyre:natives:extract', payload),
  inspectForgeInstaller: payload => ipcRenderer.invoke('vyre:forge:inspect-installer', payload),
  inspectNeoForgeInstaller: payload => ipcRenderer.invoke('vyre:neoforge:inspect-installer', payload),
  verifyForgeProcessorInputs: payload => ipcRenderer.invoke('vyre:forge:verify-inputs', payload),
  verifyForgeProcessorOutputs: payload => ipcRenderer.invoke('vyre:forge:verify-outputs', payload),
  saveMinecraftVersionMetadata: payload => ipcRenderer.invoke('vyre:version:save', payload)
});

// Expose only explicit VYRE operations; never expose ipcRenderer or Node globals.
contextBridge.exposeInMainWorld('vyreNative', bridge);
