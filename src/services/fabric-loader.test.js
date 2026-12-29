import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getFabricLoaderVersions, getFabricInstallMetadata,
  validateFabricProfile, createFabricLibraryDownloadPlan, resolveFabricLibraryIntegrity,
  applyFabricProfileToMinecraftMetadata
} from './fabric-loader.js';

const profile = (overrides = {}) => ({
  id: 'fabric-loader-0.16.10-1.20.1',
  inheritsFrom: '1.20.1',
  mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient',
  libraries: [{
    name: 'net.fabricmc:fabric-loader:0.16.10',
    url: 'https://maven.fabricmc.net/',
    sha1: 'a'.repeat(40),
    size: 12345
  }],
  ...overrides
});

test('loads and filters official Fabric loader versions for the selected game', async () => {
  let requested;
  const versions = await getFabricLoaderVersions('1.20.1', {
    fetchImpl: async url => {
      requested = url;
      return { ok: true, url, json: async () => [
        { loader: { version: '0.16.10' }, intermediary: { version: '1.20.1' } },
        { loader: { version: '0.16.9' }, intermediary: { version: '1.19.4' } },
        { loader: {}, intermediary: { version: '1.20.1' } }
      ] };
    }
  });
  assert.match(requested, /meta\.fabricmc\.net\/v2\/versions\/loader\/1\.20\.1$/);
  assert.equal(versions.length, 1);
  assert.equal(versions[0].loader.version, '0.16.10');
});

test('rejects insecure metadata redirects and malformed version lists', async () => {
  await assert.rejects(() => getFabricLoaderVersions('1.20.1', {
    fetchImpl: async () => ({ ok: true, url: 'http://evil.test/', json: async () => [] })
  }), /HTTPS/);
  await assert.rejects(() => getFabricLoaderVersions('1.20.1', {
    fetchImpl: async url => ({ ok: true, url, json: async () => ({}) })
  }), /version list/);
  await assert.rejects(() => getFabricLoaderVersions('../bad'), /Invalid Minecraft version/);
});

test('validates Fabric profile identity, main class and Maven coordinates', () => {
  const result = validateFabricProfile(profile(), '1.20.1', '0.16.10');
  assert.equal(result.mainClass, profile().mainClass);
  assert.equal(result.libraries[0].path, 'libraries/net/fabricmc/fabric-loader/0.16.10/fabric-loader-0.16.10.jar');
  assert.equal(result.hasCompleteIntegrityMetadata, true);
  assert.throws(() => validateFabricProfile(profile({ inheritsFrom: '1.19.4' }), '1.20.1', '0.16.10'), /does not inherit/);
  assert.throws(() => validateFabricProfile(profile({ mainClass: 'evil.Main' }), '1.20.1', '0.16.10'), /unsupported client main class/);
  assert.throws(() => validateFabricProfile(profile({ libraries: [{ name: '../escape' }] }), '1.20.1', '0.16.10'), /coordinate/);
});

test('fetches a Fabric profile from the official HTTPS endpoint', async () => {
  let requested;
  const result = await getFabricInstallMetadata('1.20.1', '0.16.10', {
    fetchImpl: async url => {
      requested = url;
      return { ok: true, url, json: async () => profile() };
    }
  });
  assert.match(requested, /1\.20\.1\/0\.16\.10\/profile\/json$/);
  assert.equal(result.loaderVersion, '0.16.10');
});

test('blocks library installation when integrity metadata is incomplete', () => {
  const incomplete = validateFabricProfile(profile({ libraries: [{
    name: 'net.fabricmc:fabric-loader:0.16.10',
    url: 'https://maven.fabricmc.net/'
  }] }), '1.20.1', '0.16.10');
  assert.equal(incomplete.hasCompleteIntegrityMetadata, false);
  assert.throws(() => createFabricLibraryDownloadPlan(incomplete), /integrity metadata is incomplete/);
});

test('creates download plan only from exact SHA-1 and size metadata', () => {
  const valid = validateFabricProfile(profile(), '1.20.1', '0.16.10');
  const plan = createFabricLibraryDownloadPlan(valid);
  assert.equal(plan[0].sha1, 'a'.repeat(40));
  assert.equal(plan[0].size, 12345);
  assert.equal(plan[0].kind, 'fabric-library');
});


test('resolves Fabric library SHA-1 and exact size from Maven metadata', async () => {
  const validated = validateFabricProfile(profile({ libraries: [{
    name: 'net.fabricmc:fabric-loader:0.16.10',
    url: 'https://maven.fabricmc.net/',
  }] }), '1.20.1', '0.16.10');
  const calls = [];
  const hydrated = await resolveFabricLibraryIntegrity(validated, {
    fetchImpl: async (url, options = {}) => {
      calls.push({ url, method: options.method || 'GET' });
      return {
        ok: true, url,
        headers: { get: name => name.toLowerCase() === 'content-length' ? '12345' : null },
        text: async () => 'b'.repeat(40)
      };
    }
  });
  assert.equal(calls.length, 2);
  assert.equal(calls.find(call => call.method === 'HEAD').url, validated.libraries[0].url);
  assert.match(calls.find(call => call.method === 'GET').url, /\.jar\.sha1$/);
  assert.equal(hydrated.libraries[0].sha1, 'b'.repeat(40));
  assert.equal(hydrated.libraries[0].size, 12345);
  assert.equal(createFabricLibraryDownloadPlan(hydrated)[0].size, 12345);
});

test('fails closed for missing size, invalid checksum or cross-origin redirects', async () => {
  const validated = validateFabricProfile(profile({ libraries: [{
    name: 'net.fabricmc:fabric-loader:0.16.10',
    url: 'https://maven.fabricmc.net/'
  }] }), '1.20.1', '0.16.10');
  const missingSize = async url => ({
    ok: true, url, headers: { get: () => null }, text: async () => 'c'.repeat(40)
  });
  await assert.rejects(() => resolveFabricLibraryIntegrity(validated, { fetchImpl: missingSize }), /exact content length/);
  const badChecksum = async url => ({
    ok: true, url, headers: { get: () => '10' }, text: async () => 'not-a-checksum'
  });
  await assert.rejects(() => resolveFabricLibraryIntegrity(validated, { fetchImpl: badChecksum }), /invalid SHA-1/);
  const redirected = async url => ({
    ok: true, url: 'https://evil.example/artifact', headers: { get: () => '10' }, text: async () => 'd'.repeat(40)
  });
  await assert.rejects(() => resolveFabricLibraryIntegrity(validated, { fetchImpl: redirected }), /unexpected origin/);
});


test('merges verified Fabric libraries and launch metadata into Mojang metadata', () => {
  const validated = validateFabricProfile(profile({
    arguments: { game: ['--fabric-test'], jvm: ['-Dfabric.test=true'] }
  }), '1.20.1', '0.16.10');
  const metadata = {
    id: '1.20.1',
    mainClass: 'net.minecraft.client.main.Main',
    libraries: [{ name: 'org.example:base:1.0', downloads: { artifact: {
      path: 'org/example/base/1.0/base-1.0.jar',
      url: 'https://repo.example/base.jar', sha1: 'c'.repeat(40), size: 42
    } } }],
    arguments: { game: ['--vanilla-test'], jvm: ['-Dvanilla.test=true'] }
  };
  const merged = applyFabricProfileToMinecraftMetadata(metadata, validated);
  assert.equal(merged.mainClass, validated.mainClass);
  assert.equal(merged.libraries.length, 2);
  assert.equal(merged.libraries[1].downloads.artifact.path,
    'net/fabricmc/fabric-loader/0.16.10/fabric-loader-0.16.10.jar');
  assert.equal(merged.libraries[1].downloads.artifact.sha1, 'a'.repeat(40));
  assert.deepEqual(merged.arguments.game, ['--vanilla-test', '--fabric-test']);
  assert.deepEqual(merged.arguments.jvm, ['-Dvanilla.test=true', '-Dfabric.test=true']);
  assert.throws(() => applyFabricProfileToMinecraftMetadata(metadata, {
    ...validated, libraries: [{ ...validated.libraries[0], size: null }]
  }), /integrity metadata is incomplete/);
  assert.throws(() => applyFabricProfileToMinecraftMetadata(metadata, {
    ...validated, inheritsFrom: '1.19.4'
  }), /matching resolved Minecraft version/);
});
