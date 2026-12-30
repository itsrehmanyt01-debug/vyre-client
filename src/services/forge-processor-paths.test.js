import test from 'node:test';
import assert from 'node:assert/strict';
import { createForgeProcessorPathManifest } from './forge-processor-paths.js';

const plan = {
  executable: false,
  steps: [{
    jar: 'net.minecraftforge:installertools:1.4.0',
    classpath: ['net.minecraftforge:binarypatcher:1.1.1'],
    args: ['--input', '{ROOT}/versions/1.20.1/client.jar', '--output', '{ROOT}/libraries/merged.jar'],
    executionEnabled: false
  }]
};

test('resolves Forge processor tool and classpath to managed Maven paths', () => {
  const manifest = createForgeProcessorPathManifest(plan, { instanceId: 'default', gameVersion: '1.20.1' });
  assert.equal(manifest.executable, false);
  assert.equal(manifest.instanceRoot, 'instances/default');
  assert.equal(manifest.steps[0].toolPath,
    'libraries/net/minecraftforge/installertools/1.4.0/installertools-1.4.0.jar');
  assert.deepEqual(manifest.steps[0].classpath, [
    'libraries/net/minecraftforge/installertools/1.4.0/installertools-1.4.0.jar',
    'libraries/net/minecraftforge/binarypatcher/1.1.1/binarypatcher-1.1.1.jar'
  ]);
  assert.deepEqual(manifest.steps[0].inputs, [{
    argument: '{ROOT}/versions/1.20.1/client.jar',
    relativePath: 'versions/1.20.1/client.jar'
  }]);
  assert.deepEqual(manifest.steps[0].outputs, [{
    argument: '{ROOT}/libraries/merged.jar',
    relativePath: 'libraries/merged.jar'
  }]);
});

test('rejects traversal, absolute and malformed managed paths', () => {
  for (const value of ['{ROOT}/../escape.jar', '{ROOT}//absolute.jar', '{ROOT}/C:/escape.jar', '{ROOT}/a\\b.jar']) {
    const unsafe = structuredClone(plan);
    unsafe.steps[0].args = ['--output', value];
    assert.throws(() => createForgeProcessorPathManifest(unsafe, {
      instanceId: 'default', gameVersion: '1.20.1'
    }), /Unsafe Forge processor output path/);
  }
});

test('rejects invalid instance, version, executable and malformed steps', () => {
  assert.throws(() => createForgeProcessorPathManifest({ ...plan, executable: true }, {
    instanceId: 'default', gameVersion: '1.20.1'
  }), /non-executable/);
  assert.throws(() => createForgeProcessorPathManifest(plan, {
    instanceId: '../bad', gameVersion: '1.20.1'
  }), /managed instance/);
  assert.throws(() => createForgeProcessorPathManifest(plan, {
    instanceId: 'default', gameVersion: 'latest'
  }), /managed instance/);
  assert.throws(() => createForgeProcessorPathManifest({
    executable: false, steps: [{ ...plan.steps[0], executionEnabled: true }]
  }, { instanceId: 'default', gameVersion: '1.20.1' }), /Invalid Forge processor step/);
});
