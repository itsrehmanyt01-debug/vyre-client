import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { installPerformanceMods, uninstallManagedPerformanceMods } from './native-mod-installer.js';

const bytes = Buffer.from('verified mod bytes');
const sha512 = createHash('sha512').update(bytes).digest('hex');
function response(body = bytes) {
  return new Response(body, { status: 200, headers: { 'content-length': String(body.length) } });
}

test('installs a SHA-512 verified mod into instance mods directory', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'vyre-mod-test-'));
  try {
    const result = await installPerformanceMods({
      instanceDirectory: root,
      files: [{ filename: 'sodium.jar', url: 'https://cdn.modrinth.com/sodium.jar', sha512, size: bytes.length }],
      fetchImpl: async () => response()
    });
    assert.equal(result.installed, 1);
    assert.deepEqual(await readFile(path.join(root, 'mods', 'sodium.jar')), bytes);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('rejects bad hashes and leaves no installed file', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'vyre-mod-test-'));
  try {
    await assert.rejects(() => installPerformanceMods({
      instanceDirectory: root,
      files: [{ filename: 'bad.jar', url: 'https://cdn.modrinth.com/bad.jar', sha512: '0'.repeat(128), size: bytes.length }],
      fetchImpl: async () => response()
    }), /SHA-512/);
    await assert.rejects(() => readFile(path.join(root, 'mods', 'bad.jar')), { code: 'ENOENT' });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('rejects path traversal and refuses to overwrite existing mods', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'vyre-mod-test-'));
  try {
    await mkdir(path.join(root, 'mods'));
    await writeFile(path.join(root, 'mods', 'existing.jar'), 'keep');
    await assert.rejects(() => installPerformanceMods({
      instanceDirectory: root,
      files: [{ filename: '../evil.jar', url: 'https://cdn.modrinth.com/a', sha512, size: bytes.length }]
    }), /Invalid/);
    await assert.rejects(() => installPerformanceMods({
      instanceDirectory: root,
      files: [{ filename: 'existing.jar', url: 'https://cdn.modrinth.com/a', sha512, size: bytes.length }],
      fetchImpl: async () => response()
    }), /already exists/);
    assert.equal(await readFile(path.join(root, 'mods', 'existing.jar'), 'utf8'), 'keep');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});


test('uninstalls only unchanged VYRE-managed mods and preserves user files', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'vyre-mod-test-'));
  try {
    await mkdir(path.join(root, 'mods'));
    await writeFile(path.join(root, 'mods', 'user-mod.jar'), 'user owned');
    await installPerformanceMods({
      instanceDirectory: root,
      files: [{ filename: 'sodium.jar', url: 'https://cdn.modrinth.com/sodium.jar', sha512, size: bytes.length }],
      fetchImpl: async () => response()
    });
    const result = await uninstallManagedPerformanceMods({ instanceDirectory: root });
    assert.equal(result.removed, 1);
    assert.equal(result.skipped, 0);
    await assert.rejects(() => readFile(path.join(root, 'mods', 'sodium.jar')), { code: 'ENOENT' });
    assert.equal(await readFile(path.join(root, 'mods', 'user-mod.jar'), 'utf8'), 'user owned');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('does not delete a managed mod if its contents were changed after install', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'vyre-mod-test-'));
  try {
    await installPerformanceMods({
      instanceDirectory: root,
      files: [{ filename: 'sodium.jar', url: 'https://cdn.modrinth.com/sodium.jar', sha512, size: bytes.length }],
      fetchImpl: async () => response()
    });
    await writeFile(path.join(root, 'mods', 'sodium.jar'), 'user changed this file');
    const result = await uninstallManagedPerformanceMods({ instanceDirectory: root });
    assert.equal(result.removed, 0);
    assert.equal(result.skipped, 1);
    assert.equal(await readFile(path.join(root, 'mods', 'sodium.jar'), 'utf8'), 'user changed this file');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
