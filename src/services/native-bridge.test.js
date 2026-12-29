import test from 'node:test';
import assert from 'node:assert/strict';
import { getNativeCapabilities, installJavaRuntimeWithNativeHost, installWithNativeHost, launchWithNativeHost, provisionJavaRuntime } from './native-bridge.js';

test('reports browser preview capabilities without a native host', async () => {
  assert.deepEqual(await getNativeCapabilities(), {
    available: false, platform: 'browser', install: false, launch: false, update: false, javaRuntime: false, gameFiles: false,
    processManagement: false
  });
});

test('fails safely when native Java installation or game launch is unavailable', async () => {
  await assert.rejects(() => provisionJavaRuntime({ manifest: { url: 'https://example.test/manifest', sha1: '0'.repeat(40) } }), /native VYRE app build/);
  await assert.rejects(() => installJavaRuntimeWithNativeHost({ component: 'java-runtime-gamma' }, [{ path: 'bin/java' }]), /native VYRE app build/);
  await assert.rejects(() => installWithNativeHost({ gameVersion: '1.21' }), /Native installer is not connected/);
  await assert.rejects(() => launchWithNativeHost({ profile: 'test' }), /native VYRE build is required/);
});
