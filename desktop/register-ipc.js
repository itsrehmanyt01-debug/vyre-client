import path from 'node:path';
import { createMinecraftProcessManager } from './native-process-manager.js';
import { installVerifiedNativeFiles, resolveJavaExecutable } from './native-file-installer.js';

export const VYRE_IPC_CHANNELS = Object.freeze({
  capabilities: 'vyre:capabilities',
  start: 'vyre:process:start',
  stop: 'vyre:process:stop',
  status: 'vyre:process:status',
  installJavaRuntime: 'vyre:runtime:install',
  installGameFiles: 'vyre:game-files:install'
});

function isTrustedRenderer(event, appUrl) {
  const frameUrl = event?.senderFrame?.url || event?.sender?.getURL?.() || '';
  if (appUrl.startsWith('file:')) {
    try {
      return new URL(frameUrl).pathname === new URL(appUrl).pathname;
    } catch {
      return false;
    }
  }
  try {
    const expected = new URL(appUrl);
    const actual = new URL(frameUrl);
    return actual.origin === expected.origin;
  } catch {
    return false;
  }
}

function validateRuntimeRequest(payload) {
  const plan = payload?.runtimePlan;
  if (!plan || typeof plan.component !== 'string' || !/^java-runtime-[a-z]+$/.test(plan.component) ||
      typeof plan.version !== 'string' || !/^(?!\.{1,2}$)[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(plan.version) ||
      !Number.isInteger(plan.majorVersion) || plan.majorVersion < 8 || plan.majorVersion > 99 ||
      !Array.isArray(payload.files) || payload.files.length === 0 || payload.files.length > 20000) {
    throw new Error('Invalid Java runtime installation request');
  }
  return plan;
}

/** Register the narrow Electron IPC surface. The renderer never receives Node APIs. */
export function registerVyreIpc({
  ipcMain, appUrl, processManager = createMinecraftProcessManager(),
  platform = process.platform, userDataPath, installRuntimeFiles = installVerifiedNativeFiles,
  installGameFiles = installVerifiedNativeFiles
}) {
  if (!ipcMain?.handle || typeof appUrl !== 'string' || !appUrl) {
    throw new Error('Electron IPC, trusted app URL and app origin are required');
  }
  const handlers = new Map();
  const handle = (channel, callback) => {
    const guarded = (event, payload) => {
      if (!isTrustedRenderer(event, appUrl)) throw new Error('Untrusted renderer is not allowed to access the VYRE native bridge');
      return callback(payload);
    };
    ipcMain.handle(channel, guarded);
    handlers.set(channel, guarded);
  };

  handle(VYRE_IPC_CHANNELS.capabilities, () => ({
    available: true, platform, install: false, launch: false, update: false,
    javaRuntime: true, gameFiles: true, processManagement: true
  }));
  handle(VYRE_IPC_CHANNELS.start, request => processManager.start(request));
  handle(VYRE_IPC_CHANNELS.stop, payload => processManager.stop(payload?.processId));
  handle(VYRE_IPC_CHANNELS.status, payload => processManager.status(payload?.processId));
  const pathApi = platform === 'win32' ? path.win32 : path.posix;
  handle(VYRE_IPC_CHANNELS.installJavaRuntime, async payload => {
    if (typeof userDataPath !== 'string' || !pathApi.isAbsolute(userDataPath)) {
      throw new Error('VYRE user data directory is unavailable');
    }
    const plan = validateRuntimeRequest(payload);
    const runtimeDirectory = pathApi.join(userDataPath, 'runtimes', plan.component, plan.version);
    const result = await installRuntimeFiles({ rootDirectory: runtimeDirectory, files: payload.files });
    return {
      ...result,
      component: plan.component,
      majorVersion: plan.majorVersion,
      javaExecutable: resolveJavaExecutable(runtimeDirectory, platform)
    };
  });


  handle(VYRE_IPC_CHANNELS.installGameFiles, async payload => {
    const instanceId = payload?.instanceId;
    const gameVersion = payload?.gameVersion;
    if (typeof userDataPath !== 'string' || !pathApi.isAbsolute(userDataPath) ||
        typeof instanceId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(instanceId) ||
        instanceId === '.' || instanceId === '..' ||
        typeof gameVersion !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(gameVersion) ||
        !Array.isArray(payload.files) || payload.files.length === 0 || payload.files.length > 100000 ||
        payload.files.some(file => file?.type !== 'file')) {
      throw new Error('Invalid Minecraft game files installation request');
    }
    const instanceDirectory = pathApi.join(userDataPath, 'instances', instanceId);
    const result = await installGameFiles({ rootDirectory: instanceDirectory, files: payload.files });
    return { ...result, instanceId, gameVersion, rootDirectory: instanceDirectory };
  });

  return () => {
    for (const channel of handlers.keys()) ipcMain.removeHandler?.(channel);
    handlers.clear();
  };
}
