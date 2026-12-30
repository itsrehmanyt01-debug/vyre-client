import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { verifyForgeProcessorInputs } from './forge-processor-input-verifier.js';

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'vyre-forge-inputs-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'libraries/tool/1.0'), { recursive: true });
  await mkdir(path.join(root, 'versions/1.20.1'), { recursive: true });
  await writeFile(path.join(root, 'libraries/tool/1.0/tool-1.0.jar'), 'tool bytes');
  await writeFile(path.join(root, 'versions/1.20.1/client.jar'), 'client bytes');
  return root;
}

function manifest() {
  return {
    executable: false,
    steps: [{
      toolPath: 'libraries/tool/1.0/tool-1.0.jar',
      classpath: ['libraries/tool/1.0/tool-1.0.jar'],
      inputs: [{ relativePath: 'versions/1.20.1/client.jar' }],
      outputs: [{ relativePath: 'libraries/generated/output.jar' }],
      executionEnabled: false
    }]
  };
}

test('verifies processor tools and inputs and reports output destination without executing', async t => {
  const root = await fixture(t);
  const result = await verifyForgeProcessorInputs({ instanceDirectory: root, manifest: manifest() });
  assert.equal(result.verified, true);
  assert.equal(result.executable, false);
  assert.equal(result.ready, false);
  assert.deepEqual(result.missing, []);
  assert.deepEqual(result.outputIssues, [{ path: 'libraries/generated/output.jar', reason: 'parent-missing' }]);
  assert.equal(result.steps[0].files.length, 2);
  assert.equal(result.steps[0].files[1].sha1,
    createHash('sha1').update('client bytes').digest('hex'));
  assert.deepEqual(result.steps[0].outputs[0], {
    path: 'libraries/generated/output.jar', parentExists: false, exists: false
  });
});

test('marks processor step ready only when its output parent exists and target is unused', async t => {
  const root = await fixture(t);
  await mkdir(path.join(root, 'libraries/generated'), { recursive: true });
  const result = await verifyForgeProcessorInputs({ instanceDirectory: root, manifest: manifest() });
  assert.equal(result.ready, true);
  assert.equal(result.steps[0].ready, true);
  await writeFile(path.join(root, 'libraries/generated/output.jar'), 'pre-existing');
  result = await verifyForgeProcessorInputs({ instanceDirectory: root, manifest: manifest() });
  assert.equal(result.ready, false);
  assert.deepEqual(result.outputIssues, [{ path: 'libraries/generated/output.jar', reason: 'already-exists' }]);
});

test('reports missing files and rejects symbolic links and traversal', async t => {
  const root = await fixture(t);
  await rm(path.join(root, 'versions/1.20.1/client.jar'));
  let result = await verifyForgeProcessorInputs({ instanceDirectory: root, manifest: manifest() });
  assert.deepEqual(result.missing, ['versions/1.20.1/client.jar']);
  await symlink(path.join(root, 'libraries/tool/1.0/tool-1.0.jar'), path.join(root, 'versions/1.20.1/client.jar'));
  await assert.rejects(() => verifyForgeProcessorInputs({ instanceDirectory: root, manifest: manifest() }), /symbolic link/);
  const unsafe = manifest();
  unsafe.steps[0].inputs[0].relativePath = '../outside';
  await assert.rejects(() => verifyForgeProcessorInputs({ instanceDirectory: root, manifest: unsafe }), /Unsafe Forge processor/);
});

test('rejects Windows-style backslash paths on every platform', async t => {
  const root = await fixture(t);
  const unsafe = manifest();
  unsafe.steps[0].inputs[0].relativePath = 'versions\\\\1.20.1\\\\client.jar';
  await assert.rejects(() => verifyForgeProcessorInputs({ instanceDirectory: root, manifest: unsafe }), /Unsafe Forge processor/);
});

test('rejects executable or malformed manifests', async t => {
  const root = await fixture(t);
  await assert.rejects(() => verifyForgeProcessorInputs({
    instanceDirectory: root, manifest: { executable: true, steps: [] }
  }), /non-executable/);
});
