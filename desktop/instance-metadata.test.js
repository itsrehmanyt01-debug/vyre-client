import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, mkdir, symlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { saveMinecraftVersionMetadata } from './instance-metadata.js';

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'vyre-metadata-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('saves resolved metadata atomically under the instance version directory', async t => {
  const root = await fixture(t);
  const metadata = { id: '1.20.4', mainClass: 'net.minecraft.client.main.Main', libraries: [] };
  const result = await saveMinecraftVersionMetadata({ instanceDirectory: root, versionId: metadata.id, metadata });
  assert.equal(result.saved, true);
  assert.equal(result.path, 'versions/1.20.4/1.20.4.json');
  assert.deepEqual(JSON.parse(await readFile(path.join(root, result.path), 'utf8')), metadata);
});

test('rejects mismatched identifiers and malformed metadata', async t => {
  const root = await fixture(t);
  await assert.rejects(saveMinecraftVersionMetadata({ instanceDirectory: root, versionId: '../escape', metadata: { id: '../escape', mainClass: 'Main' } }), /Invalid Minecraft/);
  await assert.rejects(saveMinecraftVersionMetadata({ instanceDirectory: root, versionId: '1.20.4', metadata: { id: '1.20.3', mainClass: 'Main' } }), /Invalid Minecraft/);
});

test('rejects a symlinked version directory', async t => {
  const root = await fixture(t);
  await mkdir(path.join(root, 'versions'));
  const outside = await mkdtemp(path.join(os.tmpdir(), 'vyre-outside-'));
  t.after(() => rm(outside, { recursive: true, force: true }));
  await symlink(outside, path.join(root, 'versions', '1.20.4'));
  await assert.rejects(saveMinecraftVersionMetadata({
    instanceDirectory: root,
    versionId: '1.20.4',
    metadata: { id: '1.20.4', mainClass: 'Main' }
  }), /unsafe component/);
});
