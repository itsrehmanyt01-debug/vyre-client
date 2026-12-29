import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameFilesInstallPlan } from './game-files.js';

const sha = 'a'.repeat(40);
const download = (path, kind = 'client') => ({
  path, url: 'https://resources.example.test/file', sha1: sha, size: 12, kind
});

test('combines client, libraries and asset objects into native install entries', () => {
  const metadata = { id: '1.21.4' };
  const plan = createGameFilesInstallPlan({
    instanceId: 'survival-1',
    metadata,
    installPlan: {
      gameVersion: '1.21.4', assetIndex: '19',
      downloads: [download('versions/1.21.4/1.21.4.jar'), download('libraries/org/example/a.jar', 'library')]
    },
    assetIndex: { objects: { 'sounds/test.ogg': { hash: sha, size: 25 } } }
  });
  assert.equal(plan.root, 'instances/survival-1');
  assert.equal(plan.fileCount, 3);
  assert.equal(plan.totalBytes, 49);
  assert.equal(plan.files[2].path, `assets/objects/aa/${sha}`);
  assert.equal(plan.files.every(file => file.type === 'file'), true);
});

test('rejects missing sizes, insecure URLs and malformed hashes', () => {
  const base = {
    instanceId: 'default', metadata: { id: '1.20.1' },
    installPlan: { gameVersion: '1.20.1', downloads: [] },
    assetIndex: { objects: {} }
  };
  assert.throws(() => createGameFilesInstallPlan({
    ...base, installPlan: { gameVersion: '1.20.1', downloads: [{ ...download('client.jar'), size: null }] }
  }), /HTTPS, SHA-1 or size/);
  assert.throws(() => createGameFilesInstallPlan({
    ...base, installPlan: { gameVersion: '1.20.1', downloads: [{ ...download('client.jar'), url: 'http://bad.test/x' }] }
  }), /HTTPS, SHA-1 or size/);
});

test('rejects unsafe instance identifiers, paths and duplicate destinations', () => {
  const base = {
    metadata: { id: '1.20.1' },
    installPlan: { gameVersion: '1.20.1', downloads: [download('client.jar'), download('client.jar')] },
    assetIndex: { objects: {} }
  };
  assert.throws(() => createGameFilesInstallPlan({ ...base, instanceId: '../escape' }), /instance identifier/);
  assert.throws(() => createGameFilesInstallPlan({ ...base, instanceId: 'ok' }), /Duplicate/);
  assert.throws(() => createGameFilesInstallPlan({
    instanceId: 'ok', metadata: base.metadata,
    installPlan: { gameVersion: '1.20.1', downloads: [download('../escape')] },
    assetIndex: { objects: {} }
  }), /Unsafe/);
  assert.throws(() => createGameFilesInstallPlan({
    instanceId: 'ok', metadata: base.metadata,
    installPlan: { gameVersion: '1.20.1', downloads: [download(String.raw`folder\\escape`)] },
    assetIndex: { objects: {} }
  }), /Unsafe/);
});
