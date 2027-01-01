import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { registerVyreIpc, VYRE_IPC_CHANNELS } from './register-ipc.js';

function createIpcMock() {
  const handlers = new Map();
  return {
    handlers,
    handle: (channel, callback) => handlers.set(channel, callback),
    removeHandler: channel => handlers.delete(channel)
  };
}

test('registers only explicit process, runtime, game files and capability IPC handlers', async () => {
  const ipcMain = createIpcMock();
  const calls = [];
  const processManager = {
    start: request => { calls.push(['start', request]); return { processId: 'p-1', state: 'running' }; },
    stop: payload => ({ processId: payload, state: 'exited' }),
    status: payload => ({ processId: payload, state: 'running' })
  };
  const dispose = registerVyreIpc({ ipcMain, appUrl: 'file:///app/index.html', processManager, platform: 'linux', userDataPath: '/home/test/.config/vyre',
    installRuntimeFiles: async options => { calls.push(['runtime', options]); return { rootDirectory: options.rootDirectory, installed: options.files.length }; },
    installGameFiles: async options => { calls.push(['game-files', options]); return { rootDirectory: options.rootDirectory, installed: options.files.length }; }
  });
  assert.deepEqual([...ipcMain.handlers.keys()].sort(), Object.values(VYRE_IPC_CHANNELS).sort());
  const event = { senderFrame: { url: 'file:///app/index.html' } };
  const caps = await ipcMain.handlers.get(VYRE_IPC_CHANNELS.capabilities)(event);
  assert.equal(caps.platform, 'linux');
  assert.equal(caps.architecture, process.arch);
  assert.equal(caps.processManagement, true);
  assert.equal(caps.javaRuntime, true);
  assert.equal(caps.gameFiles, true);
  assert.equal(caps.launch, true);
  assert.deepEqual(await ipcMain.handlers.get(VYRE_IPC_CHANNELS.start)(event, { executable: '/home/test/.config/vyre/runtimes/java-runtime-gamma/17/bin/java', cwd: '/home/test/.config/vyre/instances/default', args: ['-version'], shell: false }), { processId: 'p-1', state: 'running' });
  await assert.rejects(ipcMain.handlers.get(VYRE_IPC_CHANNELS.start)(event, { executable: '/tmp/java', cwd: '/tmp', args: ['-version'], shell: false }), /VYRE-managed/);
  const runtimeResult = await ipcMain.handlers.get(VYRE_IPC_CHANNELS.installJavaRuntime)(event, {
    runtimePlan: { component: 'java-runtime-gamma', version: '17.0.8+7', majorVersion: 17 },
    files: [{ type: 'directory', path: 'bin' }]
  });
  assert.equal(runtimeResult.javaExecutable, '/home/test/.config/vyre/runtimes/java-runtime-gamma/17.0.8+7/bin/java');
  assert.equal(calls[0][0], 'start');
  assert.equal(calls[1][0], 'runtime');
  const gameResult = await ipcMain.handlers.get(VYRE_IPC_CHANNELS.installGameFiles)(event, {
    instanceId: 'survival', gameVersion: '1.21.4',
    files: [{ type: 'file', path: 'versions/1.21.4/client.jar' }]
  });
  assert.equal(gameResult.rootDirectory, '/home/test/.config/vyre/instances/survival');
  assert.equal(calls[2][0], 'game-files');
  await assert.rejects(ipcMain.handlers.get(VYRE_IPC_CHANNELS.getLaunchContext)(event, { instanceId: '../bad', versionId: '1.21.4', playerName: 'Player' }), /Invalid Minecraft launch context/);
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

test('rejects runtime path traversal and malformed runtime plans', async () => {
  const ipcMain = createIpcMock();
  registerVyreIpc({ ipcMain, appUrl: 'file:///app/index.html', userDataPath: '/tmp/vyre-test' });
  const handler = ipcMain.handlers.get(VYRE_IPC_CHANNELS.installJavaRuntime);
  const event = { senderFrame: { url: 'file:///app/index.html' } };
  await assert.rejects(handler(event, {
    runtimePlan: { component: 'java-runtime-gamma', version: '..', majorVersion: 17 }, files: [{ type: 'directory', path: 'bin' }]
  }), /Invalid Java runtime installation request/);
  await assert.rejects(handler(event, {
    runtimePlan: { component: 'java-runtime-gamma', version: '17.0.8', majorVersion: 17 }, files: []
  }), /Invalid Java runtime installation request/);
});

test('requires an app URL and IPC handler API', () => {
  assert.throws(() => registerVyreIpc({ ipcMain: {}, appUrl: 'file:///app/index.html' }), /IPC/);
  assert.throws(() => registerVyreIpc({ ipcMain: createIpcMock(), appUrl: '' }), /origin/);
});

test('rejects unsafe Minecraft game files installation requests', async () => {
  const ipcMain = createIpcMock();
  registerVyreIpc({ ipcMain, appUrl: 'file:///app/index.html', userDataPath: '/tmp/vyre-test' });
  const handler = ipcMain.handlers.get(VYRE_IPC_CHANNELS.installGameFiles);
  const event = { senderFrame: { url: 'file:///app/index.html' } };
  await assert.rejects(handler(event, {
    instanceId: '../escape', gameVersion: '1.21.4',
    files: [{ type: 'file', path: 'client.jar' }]
  }), /Invalid Minecraft game files/);
  await assert.rejects(handler(event, {
    instanceId: 'ok', gameVersion: '1.21.4',
    files: [{ type: 'directory', path: 'client.jar' }]
  }), /Invalid Minecraft game files/);
});


test('routes safe native extraction and metadata persistence requests', async () => {
  const ipcMain = createIpcMock();
  const calls = [];
  registerVyreIpc({
    ipcMain, appUrl: 'file:///app/index.html', userDataPath: '/tmp/vyre-test', platform: 'linux',
    extractArchive: async request => { calls.push(['extract', request]); return { extracted: 2 }; },
    saveVersion: async request => { calls.push(['save', request]); return { saved: true, path: 'versions/1.20.4/1.20.4.json' }; }
  });
  const event = { senderFrame: { url: 'file:///app/index.html' } };
  const extract = await ipcMain.handlers.get(VYRE_IPC_CHANNELS.extractNatives)(event, {
    instanceId: 'survival', versionId: '1.20.4',
    archives: [{ path: 'libraries/org/example/native.jar', excludes: ['META-INF'] }]
  });
  assert.equal(extract.extracted, 2);
  assert.equal(calls[0][1].archivePath, '/tmp/vyre-test/instances/survival/libraries/org/example/native.jar');
  assert.equal(calls[0][1].outputDirectory, '/tmp/vyre-test/instances/survival/natives/1.20.4');
  const saved = await ipcMain.handlers.get(VYRE_IPC_CHANNELS.saveVersionMetadata)(event, {
    instanceId: 'survival', versionId: '1.20.4',
    metadata: { id: '1.20.4', mainClass: 'Main' }
  });
  assert.equal(saved.saved, true);
  assert.equal(calls[1][1].metadata.id, '1.20.4');
  await assert.rejects(ipcMain.handlers.get(VYRE_IPC_CHANNELS.extractNatives)(event, {
    instanceId: 'survival', versionId: '1.20.4', archives: [{ path: '../escape.jar' }]
  }), /Invalid Minecraft native extraction/);
});


test('routes bounded performance mod installs only into a managed instance', async () => {
  const ipcMain = createIpcMock();
  const calls = [];
  registerVyreIpc({ ipcMain, appUrl: 'file:///app/index.html', userDataPath: '/tmp/vyre-test', platform: 'linux',
    installMods: async request => { calls.push(request); return { installed: request.files.length }; }
  });
  const handler = ipcMain.handlers.get(VYRE_IPC_CHANNELS.installPerformanceMods);
  const event = { senderFrame: { url: 'file:///app/index.html' } };
  const result = await handler(event, { instanceId: 'default', files: [{ filename: 'sodium.jar', url: 'https://cdn.modrinth.com/sodium.jar', sha512: 'a'.repeat(128), size: 10 }] });
  assert.equal(result.installed, 1);
  assert.equal(calls[0].instanceDirectory, '/tmp/vyre-test/instances/default');
  await assert.rejects(handler(event, { instanceId: '../escape', files: [{ filename: 'x.jar' }] }), /Invalid performance mod/);
  await assert.rejects(handler(event, { instanceId: 'default', files: [] }), /Invalid performance mod/);
});


test('routes managed performance mod removal only to the selected managed instance', async () => {
  const ipcMain = createIpcMock();
  const calls = [];
  registerVyreIpc({
    ipcMain, appUrl: 'file:///app/index.html', userDataPath: '/tmp/vyre-test', platform: 'linux',
    uninstallMods: async request => { calls.push(request); return { removed: 2, skipped: 1 }; }
  });
  const handler = ipcMain.handlers.get(VYRE_IPC_CHANNELS.uninstallPerformanceMods);
  const event = { senderFrame: { url: 'file:///app/index.html' } };
  const result = await handler(event, { instanceId: 'default' });
  assert.deepEqual(result, { removed: 2, skipped: 1 });
  assert.equal(calls[0].instanceDirectory, '/tmp/vyre-test/instances/default');
  await assert.rejects(handler(event, { instanceId: '../escape' }), /Invalid managed performance mod removal/);
});

test("routes Vanilla performance settings only to the selected managed instance", async () => {
  const ipcMain = createIpcMock();
  const calls = [];
  registerVyreIpc({
    ipcMain, appUrl: "file:///app/index.html", userDataPath: "/tmp/vyre-test",
    applyVanillaOptions: async request => { calls.push(request); return { saved: true, updated: Object.keys(request.settings).length }; }
  });
  const event = { senderFrame: { url: "file:///app/index.html" } };
  const result = await ipcMain.handlers.get(VYRE_IPC_CHANNELS.applyVanillaPerformance)(event, {
    instanceId: "default", settings: { renderDistance: "4", renderClouds: "false" }
  });
  assert.deepEqual(result, { saved: true, updated: 2 });
  assert.match(calls[0].instanceDirectory, /instances[\\/]+default$/);
  await assert.rejects(ipcMain.handlers.get(VYRE_IPC_CHANNELS.applyVanillaPerformance)(event, {
    instanceId: "../escape", settings: { renderDistance: "4" }
  }), /Invalid Vanilla performance profile/);
});


test("routes OptiFine options only to the selected managed instance", async () => {
  const ipcMain = createIpcMock();
  const calls = [];
  registerVyreIpc({
    ipcMain, appUrl: "file:///app/index.html", userDataPath: "/tmp/vyre-test",
    applyOptiFineOptions: async request => { calls.push(request); return { saved: true, updated: Object.keys(request.settings).length }; }
  });
  const event = { senderFrame: { url: "file:///app/index.html" } };
  const result = await ipcMain.handlers.get(VYRE_IPC_CHANNELS.applyOptiFinePerformance)(event, {
    instanceId: "default", settings: { ofSmoothFps: "false", ofDynamicLights: "0" }
  });
  assert.deepEqual(result, { saved: true, updated: 2 });
  assert.match(calls[0].instanceDirectory, /instances[\\/]+default$/);
  await assert.rejects(ipcMain.handlers.get(VYRE_IPC_CHANNELS.applyOptiFinePerformance)(event, {
    instanceId: "../escape", settings: { ofSmoothFps: "false" }
  }), /Invalid OptiFine performance profile/);
});


test('routes Forge installer inspection to a deterministic managed archive path', async () => {
  const ipcMain = createIpcMock();
  const calls = [];
  registerVyreIpc({
    ipcMain, appUrl: 'file:///app/index.html', userDataPath: '/tmp/vyre-test',
    inspectForgeArchive: async request => { calls.push(request); return { inspected: true, processorsExecuted: false }; }
  });
  const handler = ipcMain.handlers.get(VYRE_IPC_CHANNELS.inspectForgeInstaller);
  const event = { senderFrame: { url: 'file:///app/index.html' } };
  const result = await handler(event, { instanceId: 'default', gameVersion: '1.20.1', forgeVersion: '47.2.0' });
  assert.deepEqual(result, { inspected: true, processorsExecuted: false });
  assert.equal(calls[0].archivePath, path.join('/tmp/vyre-test', 'instances', 'default', 'forge-installers', 'forge-1.20.1-47.2.0-installer.jar'));
  await assert.rejects(handler(event, { instanceId: '../escape', gameVersion: '1.20.1', forgeVersion: '47.2.0' }), /Invalid Forge installer inspection/);
  await assert.rejects(handler(event, { instanceId: 'default', gameVersion: '../bad', forgeVersion: '47.2.0' }), /Invalid Forge installer inspection/);
  await assert.rejects(handler(event, { instanceId: 'default', gameVersion: '1.20.1', forgeVersion: '../bad' }), /Invalid Forge installer inspection/);
});


test('routes Forge processor output verification only to the selected managed instance', async () => {
  const ipcMain = createIpcMock();
  const calls = [];
  registerVyreIpc({
    ipcMain, appUrl: 'file:///app/index.html', userDataPath: '/tmp/vyre-test',
    verifyForgeOutputs: async request => { calls.push(request); return { verified: true, outputCount: request.outputs.length }; }
  });
  const event = { senderFrame: { url: 'file:///app/index.html' } };
  const handler = ipcMain.handlers.get(VYRE_IPC_CHANNELS.verifyForgeProcessorOutputs);
  const result = await handler(event, { instanceId: 'default', outputs: ['libraries/generated.jar'] });
  assert.deepEqual(result, { verified: true, outputCount: 1 });
  assert.equal(calls[0].instanceDirectory, path.join('/tmp/vyre-test', 'instances', 'default'));
  await assert.rejects(handler(event, { instanceId: '../escape', outputs: [] }), /Invalid Forge processor output verification/);
  await assert.rejects(handler(event, { instanceId: 'default', outputs: Array(201).fill('x.jar') }), /Invalid Forge processor output verification/);
  await assert.rejects(handler(event, { instanceId: 'default', outputs: ['x.jar', 4] }), /Invalid Forge processor output verification/);
});


test('routes Forge processor input verification to the selected managed instance', async () => {
  const ipcMain = createIpcMock();
  const calls = [];
  registerVyreIpc({
    ipcMain, appUrl: 'file:///app/index.html', userDataPath: '/tmp/vyre-test',
    verifyForgeInputs: async request => { calls.push(request); return { verified: true, ready: true, executable: false }; }
  });
  const event = { senderFrame: { url: 'file:///app/index.html' } };
  const manifest = { instanceId: 'default', executable: false, steps: [] };
  const result = await ipcMain.handlers.get(VYRE_IPC_CHANNELS.verifyForgeProcessorInputs)(event, {
    instanceId: 'default', manifest
  });
  assert.deepEqual(result, { verified: true, ready: true, executable: false });
  assert.equal(calls[0].instanceDirectory, path.join('/tmp/vyre-test', 'instances', 'default'));
  await assert.rejects(ipcMain.handlers.get(VYRE_IPC_CHANNELS.verifyForgeProcessorInputs)(event, {
    instanceId: '../escape', manifest
  }), /Invalid Forge processor input verification/);
  await assert.rejects(ipcMain.handlers.get(VYRE_IPC_CHANNELS.verifyForgeProcessorInputs)(event, {
    instanceId: 'default', manifest: { ...manifest, executable: true }
  }), /Invalid Forge processor input verification/);
});


test('routes installed content listing and mod toggles only to a managed instance', async () => {
  const ipcMain = createIpcMock(), calls = [];
  registerVyreIpc({
    ipcMain, appUrl: 'file:///app/index.html', userDataPath: '/tmp/vyre-test',
    listContent: async request => { calls.push(['list', request]); return { files: [] }; },
    toggleMod: async request => { calls.push(['toggle', request]); return { changed: true, filename: request.filename, enabled: request.enabled }; }
  });
  const event = { senderFrame: { url: 'file:///app/index.html' } };
  const listed = await ipcMain.handlers.get(VYRE_IPC_CHANNELS.listInstalledContent)(event, {
    instanceId: 'default', targetDirectory: 'mods'
  });
  assert.deepEqual(listed, { files: [] });
  assert.equal(calls[0][1].instanceDirectory, path.join('/tmp/vyre-test', 'instances', 'default'));
  const toggled = await ipcMain.handlers.get(VYRE_IPC_CHANNELS.setModEnabled)(event, {
    instanceId: 'default', filename: 'sodium.jar', enabled: false
  });
  assert.equal(toggled.enabled, false);
  assert.equal(calls[1][1].filename, 'sodium.jar');
  await assert.rejects(ipcMain.handlers.get(VYRE_IPC_CHANNELS.listInstalledContent)(event, {
    instanceId: '../escape', targetDirectory: 'mods'
  }), /Invalid installed content listing/);
  await assert.rejects(ipcMain.handlers.get(VYRE_IPC_CHANNELS.setModEnabled)(event, {
    instanceId: 'default', filename: '../escape.jar', enabled: false
  }), /Invalid mod toggle/);
});
