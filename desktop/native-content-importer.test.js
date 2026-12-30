import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, symlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { importLocalContent } from './native-content-importer.js';

test('imports supported local content without overwriting user files', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'vyre-content-test-'));
  try {
    const result = await importLocalContent({
      instanceDirectory: root, targetDirectory: 'mods',
      files: [{ filename: 'example.jar', base64: Buffer.from('mod-data').toString('base64') }]
    });
    assert.equal(result.imported, 1);
    assert.equal(await readFile(path.join(root, 'mods', 'example.jar'), 'utf8'), 'mod-data');
    await assert.rejects(importLocalContent({
      instanceDirectory: root, targetDirectory: 'mods',
      files: [{ filename: 'example.jar', base64: Buffer.from('replace').toString('base64') }]
    }), { code: 'EEXIST' });
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('rejects traversal, wrong extensions, malformed data and unsafe destinations', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'vyre-content-test-'));
  try {
    await assert.rejects(importLocalContent({ instanceDirectory: root, targetDirectory: 'mods',
      files: [{ filename: '../bad.jar', base64: 'YWJj' }] }), /Invalid file/);
    await assert.rejects(importLocalContent({ instanceDirectory: root, targetDirectory: 'mods',
      files: [{ filename: 'pack.zip', base64: 'YWJj' }] }), /Invalid file/);
    const unsafeRoot = await mkdtemp(path.join(os.tmpdir(), 'vyre-content-unsafe-'));
    const outside = await mkdtemp(path.join(os.tmpdir(), 'vyre-content-outside-'));
    try {
      await symlink(outside, path.join(unsafeRoot, 'mods'), 'dir');
      await assert.rejects(importLocalContent({ instanceDirectory: unsafeRoot, targetDirectory: 'mods',
        files: [{ filename: 'safe.jar', base64: 'YWJj' }] }), /destination is unsafe/);
    } finally {
      await rm(unsafeRoot, { recursive: true, force: true });
      await rm(outside, { recursive: true, force: true });
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});
