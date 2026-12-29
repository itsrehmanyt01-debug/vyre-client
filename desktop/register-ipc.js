import { createMinecraftProcessManager } from './native-process-manager.js';

export const VYRE_IPC_CHANNELS = Object.freeze({
  capabilities: 'vyre:capabilities',
  start: 'vyre:process:start',
  stop: 'vyre:process:stop',
  status: 'vyre:process:status'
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

/**
 * Register the narrow Electron IPC surface. Call only from Electron's main process.
 * The renderer never receives Node APIs or a generic IPC primitive.
 */
export function registerVyreIpc({ ipcMain, appUrl, processManager = createMinecraftProcessManager(), platform = process.platform }) {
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
    available: true,
    platform,
    install: false,
    launch: false,
    update: false,
    javaRuntime: false,
    processManagement: true
  }));
  handle(VYRE_IPC_CHANNELS.start, request => processManager.start(request));
  handle(VYRE_IPC_CHANNELS.stop, payload => processManager.stop(payload?.processId));
  handle(VYRE_IPC_CHANNELS.status, payload => processManager.status(payload?.processId));

  return () => {
    for (const channel of handlers.keys()) ipcMain.removeHandler?.(channel);
    handlers.clear();
  };
}
