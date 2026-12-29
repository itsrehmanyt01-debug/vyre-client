import test from 'node:test';
import assert from 'node:assert/strict';
import { registerVyreIpc, VYRE_IPC_CHANNELS } from './register-ipc.js';

function createIpcMock() {
  const handlers = new Map();
  return {
    handlers,
    handle: (channel, callback) => handlers.set(channel, callback),
    removeHandler: channel => handlers.delete(channel)
  };
}

test('registers only explicit process and capability IPC handlers', async () => {
  const ipcMain = createIpcMock();
  const calls = [];
  const processManager = {
    start: request => { calls.push(['start', request]); return { processId: 'p-1', state: 'running' }; },
    stop: payload => ({ processId: payload, state: 'exited' }),
    status: payload => ({ processId: payload, state: 'running' })
  };
  const dispose = registerVyreIpc({ ipcMain, appUrl: 'file:///app/index.html', processManager, platform: 'linux' });
  assert.deepEqual([...ipcMain.handlers.keys()], Object.values(VYRE_IPC_CHANNELS));
  const event = { senderFrame: { url: 'file:///app/index.html' } };
  const caps = await ipcMain.handlers.get(VYRE_IPC_CHANNELS.capabilities)(event);
  assert.equal(caps.platform, 'linux');
  assert.equal(caps.processManagement, true);
  assert.deepEqual(await ipcMain.handlers.get(VYRE_IPC_CHANNELS.start)(event, { args: ['-version'] }), { processId: 'p-1', state: 'running' });
  assert.equal(calls[0][0], 'start');
  dispose();
  assert.equal(ipcMain.handlers.size, 0);
});

test('rejects untrusted renderers and a different file URL', () => {
  const ipcMain = createIpcMock();
  registerVyreIpc({ ipcMain, appUrl: 'file:///app/index.html', processManager: {} });
  const handler = ipcMain.handlers.get(VYRE_IPC_CHANNELS.capabilities);
  assert.throws(() => handler({ senderFrame: { url: 'https://evil.example/' } }), /Untrusted renderer/);
  assert.throws(() => handler({ senderFrame: { url: 'file:///tmp/evil.html' } }), /Untrusted renderer/);
});

test('requires an app URL and IPC handler API', () => {
  assert.throws(() => registerVyreIpc({ ipcMain: {}, appUrl: 'file:///app/index.html' }), /IPC/);
  assert.throws(() => registerVyreIpc({ ipcMain: createIpcMock(), appUrl: '' }), /origin/);
});
