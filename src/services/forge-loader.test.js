import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getForgeVersions, createForgeInstallerDescriptor, resolveForgeInstallerIntegrity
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
