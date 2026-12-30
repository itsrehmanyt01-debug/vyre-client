import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getForgeVersions, createForgeInstallerDescriptor, resolveForgeInstallerIntegrity, createForgeInstallerFilePlan
} from './forge-loader.js';

const response = (body, { status = 200, url = '', headers = {} } = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  url,
  headers: { get: name => headers[name.toLowerCase()] ?? null },
  json: async () => body,
  text: async () => body
});

test('lists official recommended Forge build before latest for exact Minecraft version', async () => {
  const fetchImpl = async url => {
    assert.equal(url, 'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json');
    return response({ promos: {
      '1.20.1-latest': '47.3.0',
      '1.20.1-recommended': '47.2.0',
      '1.19.4-recommended': '45.2.0',
      '1.20.1-other': '47.4.0'
    } }, { url });
  };
  assert.deepEqual(await getForgeVersions('1.20.1', { fetchImpl }), [
    { gameVersion: '1.20.1', forgeVersion: '47.2.0', channel: 'recommended' },
    { gameVersion: '1.20.1', forgeVersion: '47.3.0', channel: 'latest' }
  ]);
});

test('rejects invalid game versions and malformed promotion payloads', async () => {
  await assert.rejects(() => getForgeVersions('../1.20.1', { fetchImpl: async () => response({}) }), /Invalid Minecraft/);
  await assert.rejects(() => getForgeVersions('1.20.1', { fetchImpl: async () => response({ promos: [] }) }), /Invalid Forge promotions/);
});

test('constructs official Maven installer URL from validated versions', () => {
  const item = createForgeInstallerDescriptor('1.20.1', '47.2.0');
  assert.equal(item.url, 'https://maven.minecraftforge.net/net/minecraftforge/forge/1.20.1-47.2.0/forge-1.20.1-47.2.0-installer.jar');
  assert.equal(item.sha1Url, item.url + '.sha1');
  assert.throws(() => createForgeInstallerDescriptor('1.20.1', '../evil'), /Invalid Forge build/);
});

test('resolves exact Forge installer size and SHA-1 from Maven', async () => {
  const item = createForgeInstallerDescriptor('1.20.1', '47.2.0');
  const fetchImpl = async (url, options = {}) => {
    if (options.method === 'HEAD') {
      assert.equal(url, item.url);
      return response('', { url, headers: { 'content-length': '123456' } });
    }
    assert.equal(url, item.sha1Url);
    return response('0123456789abcdef0123456789abcdef01234567  installer.jar\n', { url });
  };
  const resolved = await resolveForgeInstallerIntegrity('1.20.1', '47.2.0', { fetchImpl });
  assert.equal(resolved.size, 123456);
  assert.equal(resolved.sha1, '0123456789abcdef0123456789abcdef01234567');
  assert.equal(resolved.verifiedMetadata, true);
});

test('fails closed when Forge checksum, size, or redirect origin is invalid', async () => {
  const item = createForgeInstallerDescriptor('1.20.1', '47.2.0');
  const missingChecksum = async url => url === item.url
    ? response('', { url, headers: { 'content-length': '12' } })
    : response('not-a-hash', { url });
  await assert.rejects(() => resolveForgeInstallerIntegrity('1.20.1', '47.2.0', { fetchImpl: missingChecksum }), /invalid SHA-1/);

  const missingSize = async url => url === item.url
    ? response('', { url })
    : response('0123456789abcdef0123456789abcdef01234567', { url });
  await assert.rejects(() => resolveForgeInstallerIntegrity('1.20.1', '47.2.0', { fetchImpl: missingSize }), /exact positive content length/);

  const redirected = async url => url === item.url
    ? response('', { url: 'https://evil.example/installer.jar', headers: { 'content-length': '12' } })
    : response('0123456789abcdef0123456789abcdef01234567', { url });
  await assert.rejects(() => resolveForgeInstallerIntegrity('1.20.1', '47.2.0', { fetchImpl: redirected }), /unexpected origin/);
});


test('validates Forge installer profile and returns processors as non-executable metadata', async () => {
  const metadata = {
    id: '1.20.1-forge-47.2.0',
    inheritsFrom: '1.20.1',
    mainClass: 'cpw.mods.modlauncher.Launcher',
    libraries: [{
      name: 'net.minecraftforge:forge:1.20.1-47.2.0',
      downloads: { artifact: {
        path: 'net/minecraftforge/forge/1.20.1-47.2.0/forge-1.20.1-47.2.0.jar',
        url: 'https://maven.minecraftforge.net/net/minecraftforge/forge/1.20.1-47.2.0/forge-1.20.1-47.2.0.jar',
        sha1: '0123456789abcdef0123456789abcdef01234567',
        size: 1234
      } }
    }]
  };
  const result = (await import('./forge-loader.js')).parseForgeInstallerProfile({
    installProfile: {
      minecraft: '1.20.1',
      version: '1.20.1-47.2.0',
      processors: [{ jar: 'net.minecraftforge:installertools:1.4.0', sides: ['client'], classpath: [], args: ['--task', 'SOMETHING'] }]
    },
    versionMetadata: metadata,
    gameVersion: '1.20.1',
    forgeVersion: '47.2.0'
  });
  assert.equal(result.installProfileValidated, true);
  assert.equal(result.requiresProcessors, true);
  assert.equal(result.processorsExecuted, false);
  assert.equal(result.processors[0].executionEnabled, false);
  assert.equal(result.libraries[0].sha1, '0123456789abcdef0123456789abcdef01234567');
});

test('rejects Forge installer metadata with mismatched version, unsafe library or unsupported main class', async () => {
  const baseMetadata = {
    id: '1.20.1-forge-47.2.0',
    inheritsFrom: '1.20.1',
    mainClass: 'cpw.mods.modlauncher.Launcher',
    libraries: [{
      name: 'net.minecraftforge:forge:1.20.1-47.2.0',
      downloads: { artifact: {
        path: '../escape.jar',
        url: 'https://maven.minecraftforge.net/forge.jar',
        sha1: '0123456789abcdef0123456789abcdef01234567',
        size: 10
      } }
    }]
  };
  const parse = async (profile, metadata = baseMetadata) => (await import('./forge-loader.js')).parseForgeInstallerProfile({
    installProfile: profile, versionMetadata: metadata, gameVersion: '1.20.1', forgeVersion: '47.2.0'
  });
  await assert.rejects(() => parse({ minecraft: '1.19.4', version: '1.20.1-47.2.0' }), /different Minecraft/);
  await assert.rejects(() => parse({ minecraft: '1.20.1', version: '47.1.0' }), /does not match the selected Forge build/);
  await assert.rejects(() => parse({ minecraft: '1.20.1', version: '1.20.1-47.2.0' }), /integrity metadata is invalid/);
  await assert.rejects(() => parse(
    { minecraft: '1.20.1', version: '1.20.1-47.2.0' },
    { ...baseMetadata, mainClass: 'evil.Main' }
  ), /unsupported client main class/);
});

test('rejects malformed Forge processor coordinates and argument structures', async () => {
  const metadata = { id: '1.20.1-forge-47.2.0', inheritsFrom: '1.20.1', mainClass: 'cpw.mods.modlauncher.Launcher', libraries: [] };
  const parse = async processors => (await import('./forge-loader.js')).parseForgeInstallerProfile({
    installProfile: { minecraft: '1.20.1', version: '1.20.1-47.2.0', processors },
    versionMetadata: metadata, gameVersion: '1.20.1', forgeVersion: '47.2.0'
  });
  await assert.rejects(() => parse([{ jar: '../bad', classpath: [], args: [] }]), /processor coordinate/);
  await assert.rejects(() => parse([{ jar: 'net.minecraftforge:tools:1.0', classpath: [], args: [42] }]), /arguments or classpath are invalid/);
});

test('normalizes client/server Forge processor data and rejects malformed values', async () => {
  const { parseForgeInstallerProfile } = await import('./forge-loader.js');
  const metadata = {
    id: '1.20.1-forge-47.2.0',
    inheritsFrom: '1.20.1',
    mainClass: 'cpw.mods.modlauncher.Launcher',
    libraries: []
  };
  const result = parseForgeInstallerProfile({
    installProfile: {
      minecraft: '1.20.1',
      version: '1.20.1-47.2.0',
      data: { CLIENT_JAR: ['client', '{ROOT}/client.jar'], SHARED: 'value' }
    },
    versionMetadata: metadata,
    gameVersion: '1.20.1',
    forgeVersion: '47.2.0'
  });
  assert.deepEqual(result.data, {
    CLIENT_JAR: { side: 'client', value: '{ROOT}/client.jar' },
    SHARED: { side: 'client', value: 'value' }
  });
  assert.throws(() => parseForgeInstallerProfile({
    installProfile: {
      minecraft: '1.20.1',
      version: '1.20.1-47.2.0',
      data: { BAD: ['both', 'value'] }
    },
    versionMetadata: metadata,
    gameVersion: '1.20.1',
    forgeVersion: '47.2.0'
  }), /Invalid Forge processor data entry/);
});


test('parses Forge installer tool libraries separately from game libraries', async () => {
  const { parseForgeInstallerProfile } = await import('./forge-loader.js');
  const metadata = {
    id: '1.20.1-forge-47.2.0',
    inheritsFrom: '1.20.1',
    mainClass: 'cpw.mods.modlauncher.Launcher',
    libraries: []
  };
  const result = parseForgeInstallerProfile({
    installProfile: {
      minecraft: '1.20.1',
      version: '1.20.1-47.2.0',
      libraries: [
        {
          name: 'net.minecraftforge:installertools:1.4.0',
          downloads: { artifact: {
            path: 'net/minecraftforge/installertools/1.4.0/installertools-1.4.0.jar',
            url: 'https://maven.minecraftforge.net/net/minecraftforge/installertools/1.4.0/installertools-1.4.0.jar',
            sha1: 'a'.repeat(40),
            size: 1024
          } }
        },
        { name: 'net.minecraftforge:unresolved-tool:1.0' }
      ]
    },
    versionMetadata: metadata,
    gameVersion: '1.20.1',
    forgeVersion: '47.2.0'
  });
  assert.deepEqual(result.processorLibraries, [{
    coordinate: 'net.minecraftforge:installertools:1.4.0',
    path: 'net/minecraftforge/installertools/1.4.0/installertools-1.4.0.jar',
    url: 'https://maven.minecraftforge.net/net/minecraftforge/installertools/1.4.0/installertools-1.4.0.jar',
    sha1: 'a'.repeat(40),
    size: 1024
  }]);
  assert.deepEqual(result.unresolvedProcessorLibraries, ['net.minecraftforge:unresolved-tool:1.0']);
});


test('rejects a single backslash in Forge processor artifact paths', async () => {
  const { parseForgeInstallerProfile } = await import('./forge-loader.js');
  const metadata = { id: '1.20.1-forge-47.2.0', inheritsFrom: '1.20.1', mainClass: 'cpw.mods.modlauncher.Launcher', libraries: [] };
  assert.throws(() => parseForgeInstallerProfile({
    installProfile: {
      minecraft: '1.20.1',
      version: '1.20.1-47.2.0',
      libraries: [{
        name: 'net.minecraftforge:tool:1.0',
        downloads: { artifact: {
          path: 'net\\forge\\tool.jar',
          url: 'https://maven.minecraftforge.net/tool.jar',
          sha1: 'a'.repeat(40),
          size: 10
        } }
      }]
    },
    versionMetadata: metadata,
    gameVersion: '1.20.1',
    forgeVersion: '47.2.0'
  }), /integrity metadata is invalid/);
});


test('builds an instance-scoped verified Forge installer file plan', () => {
  const descriptor = createForgeInstallerDescriptor('1.20.1', '47.2.0');
  const plan = createForgeInstallerFilePlan({
    ...descriptor, size: 4096, sha1: 'a'.repeat(40), verifiedMetadata: true
  }, { instanceId: 'default' });
  assert.equal(plan.gameVersion, '1.20.1');
  assert.deepEqual(plan.files[0], {
    type: 'file',
    path: 'forge-installers/forge-1.20.1-47.2.0-installer.jar',
    url: descriptor.url,
    sha1: 'a'.repeat(40),
    size: 4096
  });
  assert.throws(() => createForgeInstallerFilePlan({
    ...descriptor, size: 4096, sha1: 'a'.repeat(40), verifiedMetadata: true, url: 'https://evil.example/forge.jar'
  }, { instanceId: 'default' }), /official Maven origin/);
  assert.throws(() => createForgeInstallerFilePlan({
    ...descriptor, size: 4096, sha1: 'a'.repeat(40), verifiedMetadata: true
  }, { instanceId: '../escape' }), /verified Forge installer descriptor/);
});
