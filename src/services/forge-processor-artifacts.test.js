import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveForgeProcessorArtifacts, resolveForgeProcessorArtifactPlan } from './forge-processor-artifacts.js';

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


test('resolves declared missing processor tools and returns a verified plan', async () => {
  const coordinate = 'net.minecraftforge:installertools:1.4.0';
  const url = 'https://maven.minecraftforge.net/net/minecraftforge/installertools/1.4.0/installertools-1.4.0.jar';
  const fetchImpl = async (requestUrl, options = {}) => ({
    ok: true,
    status: 200,
    url: requestUrl,
    headers: { get: name => name.toLowerCase() === 'content-length' && options.method === 'HEAD' ? '4096' : null },
    text: async () => 'a'.repeat(40) + '  installertools-1.4.0.jar'
  });
  const result = await resolveForgeProcessorArtifactPlan({
    installProfileValidated: true,
    libraries: [],
    processorLibraries: [],
    unresolvedProcessorLibraries: [coordinate]
  }, { executable: false, requiredCoordinates: [coordinate] }, { fetchImpl });
  assert.equal(result.verified, true);
  assert.equal(result.downloads.length, 1);
  assert.equal(result.downloads[0].url, url);
  assert.equal(result.downloads[0].sha1, 'a'.repeat(40));
});

test('does not guess undeclared missing processor coordinates', async () => {
  let calls = 0;
  await assert.rejects(() => resolveForgeProcessorArtifactPlan({
    installProfileValidated: true,
    libraries: [],
    processorLibraries: [],
    unresolvedProcessorLibraries: []
  }, { executable: false, requiredCoordinates: ['net.minecraftforge:unknown:1.0'] }, {
    fetchImpl: async () => { calls += 1; throw new Error('network must not run'); }
  }), /Missing verified Forge processor artifacts/);
  assert.equal(calls, 0);
});

import { createForgeProcessorDependencyFilePlan } from './forge-processor-artifacts.js';

test('creates instance-scoped library download plan for verified processor tools', () => {
  const artifactPlan = resolveForgeProcessorArtifacts(profile, plan, { artifacts });
  const filePlan = createForgeProcessorDependencyFilePlan(artifactPlan, { instanceId: 'default', gameVersion: '1.20.1' });
  assert.equal(filePlan.root, 'instances/default');
  assert.equal(filePlan.fileCount, 2);
  assert.equal(filePlan.files[0].path, 'libraries/net/minecraftforge/installertools/1.4.0/installertools-1.4.0.jar');
  assert.equal(filePlan.files[0].kind, 'forge-processor-dependency');
  assert.equal(filePlan.executable, false);
  assert.equal(filePlan.totalBytes, 3072);
});

test('rejects unsafe instance IDs and duplicate processor dependency paths', () => {
  const artifactPlan = resolveForgeProcessorArtifacts(profile, plan, { artifacts });
  assert.throws(() => createForgeProcessorDependencyFilePlan(artifactPlan, { instanceId: '../escape', gameVersion: '1.20.1' }), /safe instance ID/);
  assert.throws(() => createForgeProcessorDependencyFilePlan({
    ...artifactPlan,
    downloads: [artifacts[0], artifacts[0]]
  }, { instanceId: 'default', gameVersion: '1.20.1' }), /Duplicate Forge processor dependency path/);
});
