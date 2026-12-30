import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { verifyForgeProcessorOutputs } from './forge-output-verifier.js';

async function withInstance(run) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'vyre-forge-output-'));
  try { await run(root); } finally { await rm(root, { recursive: true, force: true }); }
}

test('verifies existing regular Forge outputs and reports missing outputs', async () => {
  await withInstance(async root => {
    await mkdir(path.join(root, 'versions', 'forge'), { recursive: true });
    await writeFile(path.join(root, 'versions', 'forge', 'merged.jar'), Buffer.from([1, 2, 3]));
    const result = await verifyForgeProcessorOutputs({
      instanceDirectory: root,
      outputs: ['versions/forge/merged.jar', 'libraries/generated.jar']
    });
    assert.equal(result.verified, false);
    assert.equal(result.verifiedCount, 1);
    assert.deepEqual(result.missing, ['libraries/generated.jar']);
    assert.equal(result.files[0].size, 3);
  });
});

test('rejects traversal, absolute, duplicate, oversized and non-file outputs', async () => {
  await withInstance(async root => {
    await assert.rejects(verifyForgeProcessorOutputs({ instanceDirectory: root, outputs: ['../outside.jar'] }), /unsafe/);
    await assert.rejects(verifyForgeProcessorOutputs({ instanceDirectory: root, outputs: ['/tmp/out.jar'] }), /safe relative/);
    await assert.rejects(verifyForgeProcessorOutputs({ instanceDirectory: root, outputs: ['a.jar', 'a.jar'] }), /Duplicate/);
    await writeFile(path.join(root, 'large.jar'), Buffer.alloc(8));
    await assert.rejects(verifyForgeProcessorOutputs({
      instanceDirectory: root, outputs: ['large.jar'], maxOutputBytes: 4
    }), /invalid size/);
    await mkdir(path.join(root, 'directory'));
    await assert.rejects(verifyForgeProcessorOutputs({ instanceDirectory: root, outputs: ['directory'] }), /regular file/);
  });
});

test('rejects symlinked output paths and symlinked roots', async () => {
  await withInstance(async root => {
    const outside = path.join(root, '..', 'outside-forge.jar');
    await writeFile(outside, Buffer.from([1]));
    await symlink(outside, path.join(root, 'linked.jar'));
    await assert.rejects(verifyForgeProcessorOutputs({ instanceDirectory: root, outputs: ['linked.jar'] }), /symbolic link/);
    const linkRoot = path.join(root, 'root-link');
    await symlink(root, linkRoot);
    await assert.rejects(verifyForgeProcessorOutputs({ instanceDirectory: linkRoot, outputs: [] }), /real directory/);
    await rm(outside, { force: true });
  });
});

test('validates bounded input and accepts an empty output set', async () => {
  await withInstance(async root => {
    const result = await verifyForgeProcessorOutputs({ instanceDirectory: root, outputs: [] });
    assert.equal(result.verified, true);
    assert.equal(result.outputCount, 0);
    await assert.rejects(verifyForgeProcessorOutputs({
      instanceDirectory: root, outputs: [], maxOutputBytes: 1024 * 1024 * 1024
    }), /bounded/);
  });
});
