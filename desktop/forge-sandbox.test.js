import test from 'node:test';
import assert from 'node:assert/strict';
import {
  inspectForgeSandboxCapability,
  validateForgeSandboxLimits,
  runForgeProcessorInSandbox
} from './forge-sandbox.js';

test('Linux sandbox remains disabled even when bubblewrap is detected', async () => {
  const result = await inspectForgeSandboxCapability({
    platform: 'linux',
    accessImpl: async () => {}
  });
  assert.equal(result.available, false);
  assert.equal(result.backend, 'bubblewrap-detected-not-qualified');
  assert.match(result.reason, /not been qualified/);
});

test('Linux sandbox fails closed when bubblewrap is missing', async () => {
  const result = await inspectForgeSandboxCapability({
    platform: 'linux',
    accessImpl: async () => { throw new Error('missing'); }
  });
  assert.equal(result.available, false);
  assert.equal(result.backend, null);
  assert.match(result.reason, /not installed/);
});

test('Windows requires the native AppContainer helper', async () => {
  const result = await inspectForgeSandboxCapability({ platform: 'win32' });
  assert.equal(result.available, false);
  assert.match(result.reason, /AppContainer/);
});

test('unsupported platforms fail closed', async () => {
  const result = await inspectForgeSandboxCapability({ platform: 'darwin' });
  assert.equal(result.available, false);
});

test('sandbox resource limits are bounded', () => {
  assert.deepEqual(validateForgeSandboxLimits({ timeoutMs: 30000, memoryBytes: 1024 ** 3 }), {
    timeoutMs: 30000,
    memoryBytes: 1024 ** 3
  });
  assert.throws(() => validateForgeSandboxLimits({ timeoutMs: 999 }), /timeout/);
  assert.throws(() => validateForgeSandboxLimits({ memoryBytes: 128 * 1024 * 1024 }), /memory/);
});

test('processor execution never falls back to an unsandboxed process', async () => {
  await assert.rejects(runForgeProcessorInSandbox(), /execution is blocked/);
});
