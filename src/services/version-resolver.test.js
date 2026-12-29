import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveMinecraftVersion } from './version-resolver.js';

test('resolves parent metadata and merges libraries and launch arguments', async () => {
  const parent = {
    id: '1.20',
    mainClass: 'example.Main',
    javaVersion: { majorVersion: 17 },
    assetIndex: { id: 'parent-assets' },
    downloads: { client: { url: 'https://example.test/parent.jar' } },
    libraries: [{ name: 'base:library:1' }],
    arguments: { game: ['--demo'], jvm: ['-Xmx2G'] }
  };
  const child = {
    id: 'custom-1.20',
    inheritsFrom: '1.20',
    libraries: [{ name: 'base:library:1', downloads: { artifact: { path: 'updated.jar' } } }, { name: 'child:library:1' }],
    arguments: { game: ['--username', 'Player'], jvm: ['-Dcustom=true'] },
    downloads: { client: { url: 'https://example.test/child.jar' } }
  };
  const resolved = await resolveMinecraftVersion(child, async id => {
    assert.equal(id, '1.20');
    return parent;
  });
  assert.equal(resolved.id, 'custom-1.20');
  assert.equal(resolved.mainClass, 'example.Main');
  assert.equal(resolved.javaVersion.majorVersion, 17);
  assert.equal(resolved.assetIndex.id, 'parent-assets');
  assert.equal(resolved.downloads.client.url, 'https://example.test/child.jar');
  assert.equal(resolved.libraries.length, 2);
  assert.equal(resolved.libraries[0].downloads.artifact.path, 'updated.jar');
  assert.deepEqual(resolved.arguments.game, ['--demo', '--username', 'Player']);
  assert.deepEqual(resolved.arguments.jvm, ['-Xmx2G', '-Dcustom=true']);
});

test('resolves multi-level inheritance from oldest parent to child', async () => {
  const versions = {
    '1.18': { id: '1.18', libraries: [{ name: 'base:one' }], arguments: { game: ['base'] } },
    '1.19': { id: '1.19', inheritsFrom: '1.18', libraries: [{ name: 'middle:one' }], arguments: { game: ['middle'] } }
  };
  const resolved = await resolveMinecraftVersion({
    id: '1.20-custom', inheritsFrom: '1.19', libraries: [{ name: 'child:one' }],
    arguments: { game: ['child'] }
  }, async id => versions[id]);
  assert.deepEqual(resolved.libraries.map(item => item.name), ['base:one', 'middle:one', 'child:one']);
  assert.deepEqual(resolved.arguments.game, ['base', 'middle', 'child']);
});

test('rejects circular inheritance', async () => {
  const versions = {
    A: { id: 'A', inheritsFrom: 'B' },
    B: { id: 'B', inheritsFrom: 'A' }
  };
  await assert.rejects(
    resolveMinecraftVersion(versions.A, async id => versions[id]),
    /Circular Minecraft version inheritance/
  );
});

test('rejects missing or mismatched parent metadata', async () => {
  await assert.rejects(
    resolveMinecraftVersion({ id: 'child', inheritsFrom: 'parent' }, async () => null),
    /parent version not found/
  );
  await assert.rejects(
    resolveMinecraftVersion({ id: 'child', inheritsFrom: 'parent' }, async () => ({ id: 'other' })),
    /parent version not found/
  );
});

test('rejects invalid root metadata', async () => {
  await assert.rejects(resolveMinecraftVersion(null), /valid Minecraft version metadata/);
});
