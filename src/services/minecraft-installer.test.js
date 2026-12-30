import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { prepareMinecraftInstallPlan, MINECRAFT_VERSION_MANIFEST_URL } from './minecraft-installer.js';
import { validateFabricProfile } from './fabric-loader.js';
import { validateQuiltProfile } from './quilt-loader.js';

const digest = value => createHash('sha1').update(value).digest('hex');

function response(url, body) {
  const bytes = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  return {
    ok: true, status: 200, url,
    json: async () => JSON.parse(bytes.toString()),
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  };
}

test('prepares a complete verified vanilla instance plan from official metadata', async () => {
  const assetText = JSON.stringify({ objects: { 'sound/test.ogg': { hash: 'a'.repeat(40), size: 5 } } });
  const assetBytes = Buffer.from(assetText);
  const assetSha = digest(assetBytes);
  const manifest = { versions: [{ id: '1.21.4', url: 'https://meta.test/1.21.4.json' }] };
  const metadata = {
    id: '1.21.4',
    downloads: { client: { url: 'https://cdn.test/client.jar', sha1: 'b'.repeat(40), size: 10 } },
    assetIndex: { id: '19', url: 'https://meta.test/assets.json', sha1: assetSha, size: assetBytes.length },
    libraries: []
  };
  const calls = [];
  const fetchImpl = async url => {
    calls.push(url);
    if (url === MINECRAFT_VERSION_MANIFEST_URL) return response(url, manifest);
    if (url === 'https://meta.test/1.21.4.json') return response(url, metadata);
    if (url === 'https://meta.test/assets.json') return response(url, assetText);
    throw new Error('Unexpected URL: ' + url);
  };
  const result = await prepareMinecraftInstallPlan({
    version: '1.21.4', instanceId: 'survival', platform: { os: 'linux', arch: 'x64' }, fetchImpl
  });
  assert.equal(result.verified.assetIndex, true);
  assert.equal(result.installPlan.instanceId, 'survival');
  assert.equal(result.installPlan.fileCount, 3);
  assert.equal(result.installPlan.files.some(file => file.path === 'assets/indexes/19.json'), true);
  assert.equal(calls.length, 3);
});

test('rejects an asset index whose downloaded bytes fail SHA-1 verification', async () => {
  const manifest = { versions: [{ id: '1.20.1', url: 'https://meta.test/version.json' }] };
  const metadata = {
    id: '1.20.1',
    downloads: { client: { url: 'https://cdn.test/client.jar', sha1: 'b'.repeat(40), size: 10 } },
    assetIndex: { id: '12', url: 'https://meta.test/assets.json', sha1: 'c'.repeat(40) },
    libraries: []
  };
  const fetchImpl = async url => {
    if (url === MINECRAFT_VERSION_MANIFEST_URL) return response(url, manifest);
    if (url === 'https://meta.test/version.json') return response(url, metadata);
    if (url === 'https://meta.test/assets.json') return response(url, { objects: {} });
    throw new Error('Unexpected URL');
  };
  await assert.rejects(() => prepareMinecraftInstallPlan({
    version: '1.20.1', instanceId: 'default', platform: { os: 'linux', arch: 'x64' }, fetchImpl
  }), /SHA-1 verification failed/);
});

test('rejects missing versions and insecure metadata endpoints', async () => {
  const fetchImpl = async url => response(url, { versions: [] });
  await assert.rejects(() => prepareMinecraftInstallPlan({ version: '9.9', instanceId: 'x', fetchImpl }), /not found/);
  await assert.rejects(() => prepareMinecraftInstallPlan({
    version: '1.0', instanceId: 'x', fetchImpl: async () => response('http://bad.test', { versions: [{ id: '1.0', url: 'http://bad.test/version' }] })
  }), /HTTPS|insecure URL/);
});


test('includes verified Fabric libraries and Fabric main class in the instance install plan', async () => {
  const assetText = JSON.stringify({ objects: {} });
  const assetBytes = Buffer.from(assetText);
  const metadata = {
    id: '1.20.1',
    mainClass: 'net.minecraft.client.main.Main',
    downloads: { client: { url: 'https://cdn.test/client.jar', sha1: 'b'.repeat(40), size: 10 } },
    assetIndex: { id: '12', url: 'https://meta.test/assets.json', sha1: digest(assetBytes), size: assetBytes.length },
    libraries: [],
    arguments: { game: ['--vanilla'], jvm: [] }
  };
  const fabricProfile = validateFabricProfile({
    id: 'fabric-loader-0.16.10-1.20.1',
    inheritsFrom: '1.20.1',
    mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient',
    libraries: [{
      name: 'net.fabricmc:fabric-loader:0.16.10',
      url: 'https://maven.fabricmc.net/',
      sha1: 'a'.repeat(40), size: 123
    }],
    arguments: { game: ['--fabric'], jvm: ['-Dfabric=true'] }
  }, '1.20.1', '0.16.10');
  const fetchImpl = async url => {
    if (url === MINECRAFT_VERSION_MANIFEST_URL) return response(url, {
      versions: [{ id: '1.20.1', url: 'https://meta.test/1.20.1.json' }]
    });
    if (url === 'https://meta.test/1.20.1.json') return response(url, metadata);
    if (url === 'https://meta.test/assets.json') return response(url, assetText);
    throw new Error('Unexpected URL: ' + url);
  };
  const result = await prepareMinecraftInstallPlan({
    version: '1.20.1', instanceId: 'fabric-world', platform: { os: 'linux', arch: 'x64' },
    fabricProfile, fetchImpl
  });
  assert.equal(result.metadata.mainClass, fabricProfile.mainClass);
  assert.equal(result.metadata.libraries.length, 1);
  assert.equal(result.installPlan.files.some(file =>
    file.path === 'libraries/net/fabricmc/fabric-loader/0.16.10/fabric-loader-0.16.10.jar' &&
    file.sha1 === 'a'.repeat(40) && file.size === 123
  ), true);
  assert.deepEqual(result.metadata.arguments.game, ['--vanilla', '--fabric']);
  assert.deepEqual(result.metadata.arguments.jvm, ['-Dfabric=true']);
  assert.equal(result.verified.fabricLibraries, true);
});


test('merges a validated Forge version profile and libraries into the normal verified install plan', async () => {
  const assetText = JSON.stringify({ objects: {} });
  const assetBytes = Buffer.from(assetText);
  const baseMetadata = {
    id: '1.20.1',
    mainClass: 'net.minecraft.client.main.Main',
    downloads: { client: { url: 'https://cdn.test/client.jar', sha1: 'b'.repeat(40), size: 10 } },
    assetIndex: { id: '12', url: 'https://meta.test/assets.json', sha1: digest(assetBytes), size: assetBytes.length },
    libraries: [],
    arguments: { game: ['--vanilla'], jvm: [] }
  };
  const forgeLibrary = {
    name: 'net.minecraftforge:forge:1.20.1-47.2.0',
    downloads: { artifact: {
      path: 'net/minecraftforge/forge/1.20.1-47.2.0/forge-1.20.1-47.2.0.jar',
      url: 'https://maven.test/net/minecraftforge/forge/1.20.1-47.2.0/forge-1.20.1-47.2.0.jar',
      sha1: 'c'.repeat(40), size: 456
    } }
  };
  const forgeProfile = {
    installProfileValidated: true,
    gameVersion: '1.20.1',
    forgeVersion: '47.2.0',
    versionId: '1.20.1-forge-47.2.0',
    libraries: [{ coordinate: forgeLibrary.name, path: forgeLibrary.downloads.artifact.path,
      url: forgeLibrary.downloads.artifact.url, sha1: 'c'.repeat(40), size: 456 }],
    metadata: {
      id: '1.20.1-forge-47.2.0',
      inheritsFrom: '1.20.1',
      mainClass: 'cpw.mods.modlauncher.Launcher',
      libraries: [forgeLibrary],
      arguments: { game: ['--fml.forgeVersion', '47.2.0'], jvm: ['-Dforge.enabled=true'] }
    }
  };
  const fetchImpl = async url => {
    if (url === MINECRAFT_VERSION_MANIFEST_URL) return response(url, {
      versions: [{ id: '1.20.1', url: 'https://meta.test/1.20.1.json' }]
    });
    if (url === 'https://meta.test/1.20.1.json') return response(url, baseMetadata);
    if (url === 'https://meta.test/assets.json') return response(url, assetText);
    throw new Error('Unexpected URL: ' + url);
  };
  const result = await prepareMinecraftInstallPlan({
    version: '1.20.1', instanceId: 'forge-world', platform: { os: 'linux', arch: 'x64' },
    forgeProfile, fetchImpl
  });
  assert.equal(result.metadata.id, '1.20.1');
  assert.equal(result.metadata.mainClass, 'cpw.mods.modlauncher.Launcher');
  assert.equal(result.metadata.downloads.client.url, baseMetadata.downloads.client.url);
  assert.equal(result.installPlan.files.some(file =>
    file.path === 'libraries/' + forgeLibrary.downloads.artifact.path && file.sha1 === 'c'.repeat(40) && file.size === 456
  ), true);
  assert.deepEqual(result.metadata.arguments.game, ['--vanilla', '--fml.forgeVersion', '47.2.0']);
  assert.equal(result.verified.forgeLibraries, true);
});

test('rejects unvalidated Forge profiles and simultaneous Fabric plus Forge profiles', async () => {
  const assetText = JSON.stringify({ objects: {} });
  const assetBytes = Buffer.from(assetText);
  const metadata = {
    id: '1.20.1',
    downloads: { client: { url: 'https://cdn.test/client.jar', sha1: 'b'.repeat(40), size: 10 } },
    assetIndex: { id: '12', url: 'https://meta.test/assets.json', sha1: digest(assetBytes), size: assetBytes.length },
    libraries: []
  };
  const fetchImpl = async url => {
    if (url === MINECRAFT_VERSION_MANIFEST_URL) return response(url, {
      versions: [{ id: '1.20.1', url: 'https://meta.test/1.20.1.json' }]
    });
    if (url === 'https://meta.test/1.20.1.json') return response(url, metadata);
    if (url === 'https://meta.test/assets.json') return response(url, assetText);
    throw new Error('Unexpected URL: ' + url);
  };
  await assert.rejects(() => prepareMinecraftInstallPlan({
    version: '1.20.1', instanceId: 'default', platform: { os: 'linux', arch: 'x64' },
    forgeProfile: { gameVersion: '1.20.1', metadata: { inheritsFrom: '1.20.1' }, libraries: [] }, fetchImpl
  }), /not been validated/);
  await assert.rejects(() => prepareMinecraftInstallPlan({
    version: '1.20.1', instanceId: 'default', platform: { os: 'linux', arch: 'x64' },
    fabricProfile: {}, forgeProfile: {}, fetchImpl
  }), /Only one mod loader/);
});


test('includes verified Quilt libraries and launch metadata in the instance install plan', async () => {
  const assetText = JSON.stringify({ objects: {} });
  const assetBytes = Buffer.from(assetText);
  const metadata = {
    id: '1.20.1', mainClass: 'net.minecraft.client.main.Main',
    downloads: { client: { url: 'https://cdn.test/client.jar', sha1: 'b'.repeat(40), size: 10 } },
    assetIndex: { id: '12', url: 'https://meta.test/assets.json', sha1: digest(assetBytes), size: assetBytes.length },
    libraries: [], arguments: { game: ['--vanilla'], jvm: [] }
  };
  const quiltProfile = validateQuiltProfile({
    id: 'quilt-loader-0.27.1-1.20.1', inheritsFrom: '1.20.1',
    mainClass: 'org.quiltmc.loader.impl.launch.knot.KnotClient',
    libraries: [{ name: 'org.quiltmc:quilt-loader:0.27.1',
      url: 'https://maven.quiltmc.org/repository/release/', sha1: 'd'.repeat(40), size: 321 }],
    arguments: { game: ['--quilt'], jvm: ['-Dquilt=true'] }
  }, '1.20.1', '0.27.1');
  const fetchImpl = async url => {
    if (url === MINECRAFT_VERSION_MANIFEST_URL) return response(url, {
      versions: [{ id: '1.20.1', url: 'https://meta.test/1.20.1.json' }]
    });
    if (url === 'https://meta.test/1.20.1.json') return response(url, metadata);
    if (url === 'https://meta.test/assets.json') return response(url, assetText);
    throw new Error('Unexpected URL: ' + url);
  };
  const result = await prepareMinecraftInstallPlan({
    version: '1.20.1', instanceId: 'quilt-world', platform: { os: 'linux', arch: 'x64' },
    quiltProfile, fetchImpl
  });
  assert.equal(result.metadata.mainClass, quiltProfile.mainClass);
  assert.deepEqual(result.metadata.arguments.game, ['--vanilla', '--quilt']);
  assert.equal(result.installPlan.files.some(file =>
    file.path === 'libraries/org/quiltmc/quilt-loader/0.27.1/quilt-loader-0.27.1.jar' &&
    file.sha1 === 'd'.repeat(40) && file.size === 321
  ), true);
  assert.equal(result.verified.quiltLibraries, true);
});

test('rejects simultaneous Quilt and other loader profiles', async () => {
  const assetText = JSON.stringify({ objects: {} });
  const assetBytes = Buffer.from(assetText);
  const metadata = {
    id: '1.20.1',
    downloads: { client: { url: 'https://cdn.test/client.jar', sha1: 'b'.repeat(40), size: 10 } },
    assetIndex: { id: '12', url: 'https://meta.test/assets.json', sha1: digest(assetBytes), size: assetBytes.length },
    libraries: []
  };
  const fetchImpl = async url => {
    if (url === MINECRAFT_VERSION_MANIFEST_URL) return response(url, {
      versions: [{ id: '1.20.1', url: 'https://meta.test/1.20.1.json' }]
    });
    if (url === 'https://meta.test/1.20.1.json') return response(url, metadata);
    if (url === 'https://meta.test/assets.json') return response(url, assetText);
    throw new Error('Unexpected URL: ' + url);
  };
  await assert.rejects(() => prepareMinecraftInstallPlan({
    version: '1.20.1', instanceId: 'default', platform: { os: 'linux', arch: 'x64' },
    fabricProfile: {}, quiltProfile: {}, fetchImpl
  }), /Only one mod loader/);
});


test('includes validated NeoForge libraries in the shared install plan and preserves processor gate metadata', async () => {
  const assetText = JSON.stringify({ objects: {} });
  const assetBytes = Buffer.from(assetText);
  const baseMetadata = {
    id: '1.21.1',
    mainClass: 'net.minecraft.client.main.Main',
    downloads: { client: { url: 'https://cdn.test/client.jar', sha1: 'b'.repeat(40), size: 10 } },
    assetIndex: { id: '12', url: 'https://meta.test/assets.json', sha1: digest(assetBytes), size: assetBytes.length },
    libraries: [], arguments: { game: ['--vanilla'], jvm: [] }
  };
  const neoLibrary = {
    name: 'net.neoforged:neoforge:21.1.172',
    downloads: { artifact: {
      path: 'net/neoforged/neoforge/21.1.172/neoforge-21.1.172-universal.jar',
      url: 'https://maven.neoforged.net/releases/net/neoforged/neoforge/21.1.172/neoforge-21.1.172-universal.jar',
      sha1: 'e'.repeat(40), size: 789
    } }
  };
  const neoforgeProfile = {
    installProfileValidated: true, gameVersion: '1.21.1', neoForgeVersion: '21.1.172',
    versionId: '1.21.1-neoforge-21.1.172',
    libraries: [{ coordinate: neoLibrary.name, path: neoLibrary.downloads.artifact.path,
      url: neoLibrary.downloads.artifact.url, sha1: 'e'.repeat(40), size: 789 }],
    metadata: {
      id: '1.21.1-neoforge-21.1.172', inheritsFrom: '1.21.1',
      mainClass: 'cpw.mods.bootstraplauncher.BootstrapLauncher',
      libraries: [neoLibrary], arguments: { game: ['--fml.neoForgeVersion', '21.1.172'], jvm: [] }
    }
  };
  const fetchImpl = async url => {
    if (url === MINECRAFT_VERSION_MANIFEST_URL) return response(url, {
      versions: [{ id: '1.21.1', url: 'https://meta.test/1.21.1.json' }]
    });
    if (url === 'https://meta.test/1.21.1.json') return response(url, baseMetadata);
    if (url === 'https://meta.test/assets.json') return response(url, assetText);
    throw new Error('Unexpected URL: ' + url);
  };
  const result = await prepareMinecraftInstallPlan({
    version: '1.21.1', instanceId: 'neoforge-world', platform: { os: 'linux', arch: 'x64' },
    neoforgeProfile, fetchImpl
  });
  assert.equal(result.metadata.mainClass, 'cpw.mods.bootstraplauncher.BootstrapLauncher');
  assert.equal(result.metadata.id, '1.21.1');
  assert.deepEqual(result.metadata.arguments.game, ['--vanilla', '--fml.neoForgeVersion', '21.1.172']);
  assert.equal(result.installPlan.files.some(file =>
    file.path === 'libraries/' + neoLibrary.downloads.artifact.path && file.sha1 === 'e'.repeat(40) && file.size === 789
  ), true);
  assert.equal(result.verified.neoforgeLibraries, true);
});
