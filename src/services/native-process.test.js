import test from 'node:test';
import assert from 'node:assert/strict';
import { createNativeProcessRequest, validateNativeProcessId } from './native-process.js';

const config = {
  javaExecutable: '/opt/vyre/java/bin/java',
  args: ['-Xmx2G', '-cp', '/games/libraries/*:/games/client.jar', 'net.minecraft.client.main.Main', '--username', 'Player']
};

test('creates a shell-free native process request with captured output', () => {
  const request = createNativeProcessRequest(config, { gameDirectory: '/games/instance' });
  assert.equal(request.executable, config.javaExecutable);
  assert.deepEqual(request.args, config.args);
  assert.equal(request.cwd, '/games/instance');
  assert.equal(request.shell, false);
  assert.equal(request.captureStdout, true);
  assert.equal(request.captureStderr, true);
});

test('validates optional environment variables and output capture flags', () => {
  const request = createNativeProcessRequest(config, {
    cwd: '/games/instance', environment: { LANG: 'en_US.UTF-8', JAVA_HOME: '/opt/vyre/java' },
    captureStdout: false
  });
  assert.equal(request.environment.JAVA_HOME, '/opt/vyre/java');
  assert.equal(request.captureStdout, false);
});

test('rejects missing executable, working directory and malformed arguments', () => {
  assert.throws(() => createNativeProcessRequest({ args: ['-version'] }, { cwd: '/tmp' }), /Java executable/);
  assert.throws(() => createNativeProcessRequest({ ...config, args: [] }, { cwd: '/tmp' }), /arguments/);
  assert.throws(() => createNativeProcessRequest(config, {}), /working directory/);
  assert.throws(() => createNativeProcessRequest({ ...config, args: [null] }, { cwd: '/tmp' }), /argument at index/);
});

test('rejects null bytes, oversized argument lists and invalid environment keys', () => {
  assert.throws(() => createNativeProcessRequest({ ...config, args: ['bad\0arg'] }, { cwd: '/tmp' }), /argument at index/);
  assert.throws(() => createNativeProcessRequest(config, { cwd: '/tmp', environment: { 'BAD-KEY': 'x' } }), /environment entry/);
  assert.throws(() => createNativeProcessRequest({ ...config, args: Array(4097).fill('x') }, { cwd: '/tmp' }), /arguments/);
});

test('validates native process handles', () => {
  assert.equal(validateNativeProcessId('process-123'), 'process-123');
  assert.equal(validateNativeProcessId(123), 123);
  assert.throws(() => validateNativeProcessId(''), /process ID/);
  assert.throws(() => validateNativeProcessId({}), /process ID/);
});
