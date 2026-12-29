import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { installVerifiedNativeFiles, resolveJavaExecutable } from './native-file-installer.js';

const sha1 = value => createHash('sha1').update(value).digest('hex');
const responseFor = (url, data) => new Response(data, { status: 200, headers: { 'content-length': String(data.length) } });

test('installs only HTTPS files after exact size and SHA-1 verification', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'vyre-native-'));
  const data = Buffer.from('verified-java-runtime');
  try {
    const result = await installVerifiedNativeFiles({
      rootDirectory: root,
      files: [{ type: 'file', path: 'bin/java', url: 'https://example.test/java', size: data.length, sha1: sha1(data), executable: true }],
      fetchImpl: async url => responseFor(url, data)
    });
    assert.equal(result.installed, 1);
    assert.deepEqual(await readFile(path.join(root, 'bin/java')), data);
    if (process.platform !== 'win32') assert.ok((await stat(path.join(root, 'bin/java'))).mode & 0o100);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('rejects hash mismatch and does not leave a partial destination', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'vyre-native-'));
  const data = Buffer.from('tampered');
  try {
    await assert.rejects(() => installVerifiedNativeFiles({
      rootDirectory: root,
      files: [{ type: 'file', path: 'bin/java', url: 'https://example.test/java', size: data.length, sha1: '0'.repeat(40) }],
      fetchImpl: async url => responseFor(url, data)
    }), /SHA-1 mismatch/);
    await assert.rejects(readFile(path.join(root, 'bin/java')));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('rejects traversal paths, duplicate entries and non-HTTPS downloads', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'vyre-native-'));
  try {
    await assert.rejects(() => installVerifiedNativeFiles({ rootDirectory: root, files: [{ type: 'file', path: '../escape', url: 'https://x.test/a', size: 0, sha1: '0'.repeat(40) }] }), /Unsafe/);
    await assert.rejects(() => installVerifiedNativeFiles({ rootDirectory: root, files: [
      { type: 'directory', path: 'bin' }, { type: 'directory', path: 'bin' }
    ] }), /Duplicate/);
    await assert.rejects(() => installVerifiedNativeFiles({ rootDirectory: root, files: [{ type: 'file', path: 'bin/java', url: 'http://x.test/a', size: 0, sha1: '0'.repeat(40) }] }), /Invalid verified/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('rejects symlink entries that escape the runtime directory', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'vyre-native-'));
  try {
    await assert.rejects(() => installVerifiedNativeFiles({ rootDirectory: root, files: [{ type: 'link', path: 'bin/java', target: '../../outside' }] }), /Unsafe|escapes/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('resolves platform Java executable paths', () => {
  assert.equal(resolveJavaExecutable('/opt/vyre/runtime', 'linux'), '/opt/vyre/runtime/bin/java');
  assert.equal(resolveJavaExecutable(String.raw`C:\VYRE\runtime`, 'win32'), String.raw`C:\VYRE\runtime\bin\java.exe`);
});
