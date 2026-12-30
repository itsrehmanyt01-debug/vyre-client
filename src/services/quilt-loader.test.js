import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getQuiltLoaderVersions, getQuiltInstallMetadata, validateQuiltProfile,
  resolveQuiltLibraryIntegrity, createQuiltLibraryDownloadPlan, applyQuiltProfileToMinecraftMetadata
} from './quilt-loader.js';

const makeProfile = (overrides = {}) => ({
  id: 'quilt-loader-0.27.1-1.20.1',
  inheritsFrom: '1.20.1',
  mainClass: 'org.quiltmc.loader.impl.launch.knot.KnotClient',
  libraries: [{ name: 'org.quiltmc:quilt-loader:0.27.1',
    url: 'https://maven.quiltmc.org/repository/release/', sha1: 'a'.repeat(40), size: 123 }],
  arguments: { game: ['--quilt'], jvm: ['-Dquilt=true'] },
  ...overrides
});

test('filters official Quilt loader versions for the selected game', async () => {
  let requested;
  const result = await getQuiltLoaderVersions('1.20.1', { fetchImpl: async url => {
    requested = url;
    return { ok: true, url, json: async () => [
      { loader: { version: '0.27.1' }, intermediary: { version: '1.20.1' } },
      { loader: { version: '0.26.0' }, intermediary: { version: '1.19.4' } }
    ] };
  }});
  assert.match(requested, /meta\.quiltmc\.org\/v3\/versions\/loader\/1\.20\.1$/);
  assert.equal(result.length, 1);
});

test('validates Quilt profile identity, main class, coordinates and integrity', () => {
  const result = validateQuiltProfile(makeProfile(), '1.20.1', '0.27.1');
  assert.equal(result.libraries[0].path, 'libraries/org/quiltmc/quilt-loader/0.27.1/quilt-loader-0.27.1.jar');
  assert.equal(createQuiltLibraryDownloadPlan(result)[0].kind, 'quilt-library');
  assert.throws(() => validateQuiltProfile(makeProfile({ inheritsFrom: '1.19.4' }), '1.20.1', '0.27.1'), /does not inherit/);
  assert.throws(() => validateQuiltProfile(makeProfile({ mainClass: 'evil.Main' }), '1.20.1', '0.27.1'), /unsupported/);
  assert.throws(() => validateQuiltProfile(makeProfile({ libraries: [{ name: '../escape' }] }), '1.20.1', '0.27.1'), /coordinate/);
});

test('fetches Quilt profile from official metadata and rejects unsafe redirects', async () => {
  const profile = await getQuiltInstallMetadata('1.20.1', '0.27.1', { fetchImpl: async url =>
    ({ ok: true, url, json: async () => makeProfile() }) });
  assert.equal(profile.loaderVersion, '0.27.1');
  await assert.rejects(() => getQuiltLoaderVersions('1.20.1', { fetchImpl: async () =>
    ({ ok: true, url: 'https://evil.example/', json: async () => [] }) }), /unexpected origin/);
});

test('resolves checksum sidecars and exact artifact sizes, failing closed', async () => {
  const profile = validateQuiltProfile(makeProfile({ libraries: [{
    name: 'org.quiltmc:quilt-loader:0.27.1', url: 'https://maven.quiltmc.org/repository/release/'
  }] }), '1.20.1', '0.27.1');
  const hydrated = await resolveQuiltLibraryIntegrity(profile, { fetchImpl: async url => ({
    ok: true, url, headers: { get: () => '123' }, text: async () => 'b'.repeat(40)
  }) });
  assert.equal(hydrated.libraries[0].size, 123);
  assert.equal(hydrated.libraries[0].sha1, 'b'.repeat(40));
  await assert.rejects(() => resolveQuiltLibraryIntegrity(profile, { fetchImpl: async url => ({
    ok: true, url, headers: { get: () => null }, text: async () => 'bad'
  }) }), /exact content length/);
});

test('merges verified Quilt launch metadata and rejects unverified or conflicting libraries', () => {
  const profile = validateQuiltProfile(makeProfile(), '1.20.1', '0.27.1');
  const merged = applyQuiltProfileToMinecraftMetadata({ id: '1.20.1', libraries: [],
    arguments: { game: ['--base'], jvm: [] } }, profile);
  assert.equal(merged.mainClass, profile.mainClass);
  assert.deepEqual(merged.arguments.game, ['--base', '--quilt']);
  assert.equal(merged.libraries.length, 1);
  assert.throws(() => applyQuiltProfileToMinecraftMetadata({ id: '1.20.1', libraries: [{
    downloads: { artifact: { path: 'org/quiltmc/quilt-loader/0.27.1/quilt-loader-0.27.1.jar' } }
  }] }, profile), /conflicts/);
  assert.throws(() => createQuiltLibraryDownloadPlan({ libraries: [{ path: 'x', url: 'https://x', sha1: null, size: null }] }), /integrity metadata/);
});
