import test from 'node:test';
import assert from 'node:assert/strict';
import { createVanillaInstallPlan } from './mojang.js';

test('creates a verified vanilla client download plan', () => {
  const plan = createVanillaInstallPlan({
    id: '1.20.1',
    mainClass: 'net.minecraft.client.main.Main',
    javaVersion: { majorVersion: 17 },
    downloads: { client: { url: 'https://example.test/client.jar', sha1: 'abc', size: 123 } },
    assetIndex: { id: '5', url: 'https://example.test/assets.json', sha1: 'def', size: 12 },
    libraries: [{ downloads: { artifact: { path: 'org/example/lib.jar', url: 'https://example.test/lib.jar', sha1: 'ghi' } } }]
  });
  assert.equal(plan.gameVersion, '1.20.1');
  assert.equal(plan.javaVersion, 17);
  assert.equal(plan.downloads.length, 3);
  assert.equal(plan.downloads[0].path, 'versions/1.20.1/1.20.1.jar');
});

test('rejects unsafe library paths from metadata', () => {
  assert.throws(() => createVanillaInstallPlan({
    id: '1.20.1',
    downloads: { client: { url: 'https://example.test/client.jar', sha1: 'abc' } },
    libraries: [{ downloads: { artifact: { path: '../escape.jar', url: 'https://example.test/x', sha1: 'abc' } } }]
  }), /Unsafe Minecraft install path/);
});
