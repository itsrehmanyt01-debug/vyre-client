import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveForgeProcessorArtifacts } from './forge-processor-artifacts.js';

const profile = { installProfileValidated: true };
const plan = {
  executable: false,
  requiredCoordinates: [
    'net.minecraftforge:installertools:1.4.0',
    'net.minecraftforge:binarypatcher:1.1.1',
    'net.minecraftforge:installertools:1.4.0'
  ]
};
const artifacts = [
  {
    coordinate: 'net.minecraftforge:installertools:1.4.0',
    path: 'net/minecraftforge/installertools/1.4.0/installertools-1.4.0.jar',
    url: 'https://maven.minecraftforge.net/net/minecraftforge/installertools/1.4.0/installertools-1.4.0.jar',
    sha1: 'a'.repeat(40),
    size: 1024
  },
  {
    coordinate: 'net.minecraftforge:binarypatcher:1.1.1',
    path: 'net/minecraftforge/binarypatcher/1.1.1/binarypatcher-1.1.1.jar',
    url: 'https://maven.minecraftforge.net/net/minecraftforge/binarypatcher/1.1.1/binarypatcher-1.1.1.jar',
    sha1: 'b'.repeat(40),
    size: 2048
  }
];

test('resolves unique processor coordinates to verified download descriptors', () => {
  const result = resolveForgeProcessorArtifacts(profile, plan, { artifacts });
  assert.equal(result.verified, true);
  assert.equal(result.executable, false);
  assert.equal(result.downloads.length, 2);
  assert.equal(result.downloads[0].sha1, 'a'.repeat(40));
  assert.equal(result.downloads[1].purpose, 'forge-processor-dependency');
});

test('reports missing processor dependencies rather than guessing Maven URLs', () => {
  assert.throws(
    () => resolveForgeProcessorArtifacts(profile, plan, { artifacts: [artifacts[0]] }),
    error => error.missingCoordinates?.[0] === 'net.minecraftforge:binarypatcher:1.1.1'
  );
});

test('rejects unsafe paths, URLs, invalid integrity and conflicting duplicates', () => {
  assert.throws(() => resolveForgeProcessorArtifacts(profile, plan, {
    artifacts: [{ ...artifacts[0], path: '../escape.jar' }]
  }), /verified download metadata/);
  assert.throws(() => resolveForgeProcessorArtifacts(profile, plan, {
    artifacts: [{ ...artifacts[0], url: 'http://example.com/tool.jar' }]
  }), /verified download metadata/);
  assert.throws(() => resolveForgeProcessorArtifacts(profile, plan, {
    artifacts: [{ ...artifacts[0], sha1: 'bad' }]
  }), /verified download metadata/);
  assert.throws(() => resolveForgeProcessorArtifacts(profile, plan, {
    artifacts: [artifacts[0], { ...artifacts[0], sha1: 'c'.repeat(40) }]
  }), /Conflicting verified Forge artifacts/);
});

test('rejects an unvalidated profile or executable processor plan', () => {
  assert.throws(() => resolveForgeProcessorArtifacts({}, plan, { artifacts }), /required/);
  assert.throws(() => resolveForgeProcessorArtifacts(profile, { ...plan, executable: true }, { artifacts }), /required/);
});


test('uses validated game and installer processor library catalogues by default', () => {
  const result = resolveForgeProcessorArtifacts({
    installProfileValidated: true,
    libraries: [artifacts[0]],
    processorLibraries: [artifacts[1]]
  }, plan);
  assert.deepEqual(result.downloads.map(item => item.coordinate), [
    'net.minecraftforge:installertools:1.4.0',
    'net.minecraftforge:binarypatcher:1.1.1'
  ]);
});
