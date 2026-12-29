import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { createMinecraftProcessManager, validateNativeHostProcessRequest } from './native-process-manager.js';

function fakeChild() {
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.signals = [];
  child.kill = signal => { child.signals.push(signal); return true; };
  return child;
}

const request = {
  executable: '/opt/vyre/java/bin/java',
  args: ['-Xmx2G', '-cp', '/game/client.jar', 'net.minecraft.client.main.Main'],
  cwd: '/game/instance',
  environment: { LANG: 'C.UTF-8' },
  shell: false
};

test('validates absolute Java executable, cwd and shell-free arguments', () => {
  assert.equal(validateNativeHostProcessRequest(request).executable, request.executable);
  assert.throws(() => validateNativeHostProcessRequest({ ...request, shell: true }), /Shell execution is forbidden/);
  assert.throws(() => validateNativeHostProcessRequest({ ...request, executable: 'java' }), /absolute path/);
  assert.throws(() => validateNativeHostProcessRequest({ ...request, executable: '/tmp/evil' }), /Only a Java/);
  assert.throws(() => validateNativeHostProcessRequest({ ...request, cwd: 'relative' }), /working directory/);
});

test('validates Windows Java executable paths on Windows targets', () => {
  const win = { ...request, executable: 'C:\\VYRE\\runtime\\bin\\javaw.exe', cwd: 'C:\\VYRE\\instances\\one' };
  assert.equal(validateNativeHostProcessRequest(win, 'win32').executable, win.executable);
  assert.throws(() => validateNativeHostProcessRequest({ ...win, executable: 'C:\\VYRE\\bad.exe' }, 'win32'), /Only a Java/);
});

test('starts Java with shell disabled and exposes stdout, stderr and exit status', () => {
  const child = fakeChild();
  let spawnArgs;
  const events = [];
  const manager = createMinecraftProcessManager({
    platform: 'linux',
    spawn: (...args) => { spawnArgs = args; return child; },
    onEvent: event => events.push(event)
  });
  const started = manager.start(request);
  assert.equal(started.state, 'running');
  assert.equal(spawnArgs[0], request.executable);
  assert.deepEqual(spawnArgs[1], request.args);
  assert.equal(spawnArgs[2].shell, false);
  assert.equal(spawnArgs[2].cwd, request.cwd);
  child.stdout.write('Minecraft booting');
  child.stderr.write('test warning');
  child.emit('close', 0, null);
  const result = manager.status(started.processId);
  assert.equal(result.state, 'exited');
  assert.equal(result.exitCode, 0);
  assert.ok(events.some(event => event.type === 'stdout' && event.data.includes('booting')));
  assert.ok(events.some(event => event.type === 'stderr' && event.data.includes('warning')));
  assert.ok(events.some(event => event.type === 'exit' && event.exitCode === 0));
});

test('requests graceful stop and reports eventual process exit', async () => {
  const child = fakeChild();
  const manager = createMinecraftProcessManager({ spawn: () => child, graceMs: 5 });
  const { processId } = manager.start(request);
  const stopping = manager.stop(processId);
  assert.deepEqual(child.signals, ['SIGTERM']);
  child.emit('close', 143, 'SIGTERM');
  const result = await stopping;
  assert.equal(result.state, 'exited');
  assert.equal(result.signal, 'SIGTERM');
});

test('rejects invalid environment and unknown process handles', () => {
  assert.throws(() => validateNativeHostProcessRequest({ ...request, environment: { 'BAD-KEY': 'x' } }), /environment/);
  const manager = createMinecraftProcessManager({ spawn: () => fakeChild() });
  assert.throws(() => manager.status('missing'), /Unknown Minecraft process/);
});
