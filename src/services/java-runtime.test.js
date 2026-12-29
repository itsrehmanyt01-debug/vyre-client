import test from 'node:test';
import assert from 'node:assert/strict';
import { createJavaRuntimeInstallPlan } from './java-runtime.js';

const hash = 'a'.repeat(40);

test('resolves the Mojang Java runtime component for Windows x64', () => {
  const plan = createJavaRuntimeInstallPlan({
    'java-runtime-gamma': [{
      version: { name: '21.0.3' },
      manifest: { url: 'https://example.test/runtime.json', sha1: hash }
    }]
  }, { component: 'java-runtime-gamma', majorVersion: 21 }, { os: 'windows', arch: 'x64' });
  assert.equal(plan.component, 'java-runtime-gamma');
  assert.equal(plan.majorVersion, 21);
  assert.deepEqual(plan.platform, { os: 'windows', arch: 'x64' });
  assert.equal(plan.manifest.sha1, hash);
});

test('supports macOS ARM64 runtime target mapping', () => {
  const plan = createJavaRuntimeInstallPlan({
    'java-runtime-alpha': [{
      version: { name: '17.0.8' },
      manifest: { url: 'https://example.test/runtime.json', sha1: hash }
    }]
  }, { component: 'java-runtime-alpha', majorVersion: 17 }, { os: 'darwin', arch: 'arm64' });
  assert.deepEqual(plan.platform, { os: 'mac-os', arch: 'arm64' });
});

test('rejects invalid Java requirements and unsafe runtime metadata', () => {
  assert.throws(() => createJavaRuntimeInstallPlan({}, { component: 'bad', majorVersion: 17 }, { os: 'linux', arch: 'x64' }), /valid Java runtime requirement/);
  assert.throws(() => createJavaRuntimeInstallPlan({
    'java-runtime-gamma': [{ version: { name: '21' }, manifest: { url: 'http://bad.test/runtime.json', sha1: hash } }]
  }, { component: 'java-runtime-gamma', majorVersion: 21 }, { os: 'linux', arch: 'x64' }), /no valid release/);
  assert.throws(() => createJavaRuntimeInstallPlan({}, { component: 'java-runtime-gamma', majorVersion: 21 }, { os: 'linux', arch: 'x64' }), /unavailable/);
});
