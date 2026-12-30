import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { verifyForgeProcessorOutputs } from './forge-processor-output-verifier.js';

async function withTempDirectory(run) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'vyre-forge-output-'));
  try { await run(root); } finally { await rm(root, { recursive: true, force: true }); }
}

test('verifies regular non-empty generated outputs inside the managed instance', async () => {
  await withTempDirectory(async root => {
    await mkdir(path.join(root, 'versions', 'forge'), { recursive: true });
    await writeFile(path.join(root, 'versions', 'forge', 'merged.jar'), Buffer.from([1, 2, 3]));
    const result = await verifyForgeProcessorOutputs({
      instanceDirectory: root,
      outputs: [{ relativePath: 'versions/forge/merged.jar', minimumSize: 3 }]
    });
    assert.deepEqual(result, {
      verified: true,
      count: 1,
      files: [{ relativePath: 'versions/forge/merged.jar', size: 3 }]
    });
  });
});

test('rejects traversal, absolute, duplicate and empty output plans', async () => {
  await withTempDirectory(async root => {
    await assert.rejects(verifyForgeProcessorOutputs({ instanceDirectory: root, outputs: [{ relativePath: '../escape.jar' }] }), /Unsafe/);
    await assert.rejects(verifyForgeProcessorOutputs({ instanceDirectory: root, outputs: [{ relativePath: '/tmp/escape.jar' }] }), /Unsafe/);
    await assert.rejects(verifyForgeProcessorOutputs({ instanceDirectory: root, outputs: [{ relativePath: 'folder\\\\escape.jar' }] }), /Unsafe/);
    await writeFile(path.join(root, 'a.jar'), Buffer.from([1]));
    await assert.rejects(verifyForgeProcessorOutputs({ instanceDirectory: root, outputs: [
      { relativePath: 'a.jar' }, { relativePath: 'a.jar' }
    ] }), /Duplicate/);
    await assert.rejects(verifyForgeProcessorOutputs({ instanceDirectory: root, outputs: [] }), /bounded/);
  });
});

test('rejects missing, undersized and oversized generated files', async () => {
  await withTempDirectory(async root => {
    await writeFile(path.join(root, 'tiny.jar'), Buffer.from([1, 2]));
    await assert.rejects(verifyForgeProcessorOutputs({ instanceDirectory: root, outputs: [{ relativePath: 'missing.jar' }] }), /ENOENT/);
    await assert.rejects(verifyForgeProcessorOutputs({ instanceDirectory: root, outputs: [{ relativePath: 'tiny.jar', minimumSize: 3 }] }), /minimum/);
    await assert.rejects(verifyForgeProcessorOutputs({ instanceDirectory: root, outputs: [{ relativePath: 'tiny.jar' }], maxFileBytes: 1 }), /size limits/);
  });
});

test('rejects symlinked output files and parent directories', async () => {
  await withTempDirectory(async root => {
    const outside = path.join(root, '..', 'outside-forge.jar');
    await writeFile(outside, Buffer.from([1]));
    await symlink(outside, path.join(root, 'linked.jar'));
    await assert.rejects(verifyForgeProcessorOutputs({ instanceDirectory: root, outputs: [{ relativePath: 'linked.jar' }] }), /symlink|regular file/);
    await mkdir(path.join(root, 'real'));
    await symlink(path.join(root, 'real'), path.join(root, 'linked-dir'));
    await assert.rejects(verifyForgeProcessorOutputs({ instanceDirectory: root, outputs: [{ relativePath: 'linked-dir/file.jar' }] }), /symlink/);
    await rm(outside, { force: true });
  });
});
