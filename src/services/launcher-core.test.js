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



import { createAssetObjectPlan, isMojangLibraryAllowed } from './mojang.js';

test('selects libraries using Mojang OS allow/disallow rules', () => {
  const platform = { os: 'windows', arch: 'x64' };
  assert.equal(isMojangLibraryAllowed({ rules: [{ action: 'allow' }, { action: 'disallow', os: { name: 'osx' } }] }, platform), true);
  assert.equal(isMojangLibraryAllowed({ rules: [{ action: 'allow', os: { name: 'osx' } }] }, platform), false);
  assert.equal(isMojangLibraryAllowed({ rules: [{ action: 'allow' }, { action: 'disallow', os: { name: 'windows' } }] }, platform), false);
});

test('adds the correct native classifier for the target platform', () => {
  const plan = createVanillaInstallPlan({
    id: '1.20.1', downloads: { client },
    libraries: [{
      name: 'org.example:natives:1', natives: { windows: 'natives-windows-\${arch}' },
      downloads: { classifiers: { 'natives-windows-64': { path: 'org/example/natives-windows.jar', url: 'https://example.test/native.jar', sha1: sha } } }
    }]
  }, { os: 'windows', arch: 'x64' });
  assert.deepEqual(plan.nativeLibraries, ['libraries/org/example/natives-windows.jar']);
  assert.equal(plan.downloads[1].kind, 'native-library');
});

test('builds content-addressed asset download URLs', () => {
  const hash = 'abcdef0123456789abcdef0123456789abcdef01';
  const [asset] = createAssetObjectPlan({ objects: { 'minecraft/sounds/test.ogg': { hash, size: 99 } } });
  assert.equal(asset.path, \`assets/objects/ab/\${hash}\`);
  assert.equal(asset.url, \`https://resources.download.minecraft.net/ab/\${hash}\`);
  assert.equal(asset.size, 99);
});

test('rejects malformed asset hashes', () => {
  assert.throws(() => createAssetObjectPlan({ objects: { bad: { hash: '../escape', size: 1 } } }), /Invalid Minecraft asset metadata/);
});
