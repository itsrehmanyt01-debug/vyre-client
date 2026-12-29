import test from 'node:test';
import assert from 'node:assert/strict';
import { createVanillaInstallPlan } from './mojang.js';

const sha = 'a'.repeat(40);
const client = { url: 'https://example.test/client.jar', sha1: sha, size: 123 };

test('creates a verified vanilla client download plan', () => {
  const plan = createVanillaInstallPlan({
    id: '1.20.1',
    mainClass: 'net.minecraft.client.main.Main',
    javaVersion: { majorVersion: 17 },
    downloads: {
      client,
      client_mappings: { url: 'https://example.test/client-mappings.json', sha1: 'b'.repeat(40) }
    },
    assetIndex: { id: '5', url: 'https://example.test/assets.json', sha1: 'c'.repeat(40), size: 12 },
    libraries: [{ downloads: { artifact: { path: 'org/example/lib.jar', url: 'https://example.test/lib.jar', sha1: 'd'.repeat(40) } } }]
  });
  assert.equal(plan.gameVersion, '1.20.1');
  assert.equal(plan.javaVersion, 17);
  assert.equal(plan.downloads.length, 4);
  assert.equal(plan.downloads[0].path, 'versions/1.20.1/1.20.1.jar');
  assert.equal(plan.downloads[1].path, 'versions/1.20.1/1.20.1.json');
});

test('rejects unsafe library paths from metadata', () => {
  assert.throws(() => createVanillaInstallPlan({
    id: '1.20.1',
    downloads: { client },
    libraries: [{ downloads: { artifact: { path: '../escape.jar', url: 'https://example.test/x', sha1: sha } } }]
  }), /Unsafe Minecraft install path/);
});

test('rejects insecure download URLs and malformed hashes', () => {
  assert.throws(() => createVanillaInstallPlan({
    id: '1.20.1',
    downloads: { client: { url: 'http://example.test/client.jar', sha1: sha } }
  }), /HTTPS and a SHA-1 hash/);
  assert.throws(() => createVanillaInstallPlan({
    id: '1.20.1',
    downloads: { client: { url: client.url, sha1: 'abc' } }
  }), /HTTPS and a SHA-1 hash/);
});

test('rejects duplicate output paths', () => {
  assert.throws(() => createVanillaInstallPlan({
    id: '1.20.1',
    downloads: { client },
    libraries: [
      { downloads: { artifact: { path: 'org/example/repeated.jar', url: client.url, sha1: sha } } },
      { downloads: { artifact: { path: 'org/example/repeated.jar', url: client.url, sha1: sha } } }
    ]
  }), /Duplicate Minecraft install path/);
});
