import test from 'node:test';
import assert from 'node:assert/strict';
import { compareVersions, checkForUpdate } from './updater.js';

test('compares semantic version numbers numerically', () => {
  assert.equal(compareVersions('1.10.0', '1.9.9'), 1);
  assert.equal(compareVersions('0.1.0', '0.1.0'), 0);
  assert.equal(compareVersions('0.0.9', '0.1.0'), -1);
});

test('detects a newer stable release', async () => {
  const result = await checkForUpdate({
    currentVersion: '0.1.0',
    fetchImpl: async () => ({ ok: true, json: async () => ({ channel: 'stable', version: '0.2.0', platforms: {} }) })
  });
  assert.equal(result.available, true);
  assert.equal(result.manifest.version, '0.2.0');
});

test('rejects malformed update manifests', async () => {
  await assert.rejects(() => checkForUpdate({
    fetchImpl: async () => ({ ok: true, json: async () => ({ channel: 'beta', version: 'latest' }) })
  }), /manifest is invalid/);
});
