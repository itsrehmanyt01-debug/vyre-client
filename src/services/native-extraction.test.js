import test from 'node:test';
import assert from 'node:assert/strict';
import { createNativeExtractionPlan } from './native-extraction.js';

const metadata = {
  id: '1.20.4',
  libraries: [{
    name: 'org.example:native:1.0',
    natives: { linux: 'natives-linux-${arch}' },
    downloads: { classifiers: { 'natives-linux-64': { path: 'org/example/native/1.0/native-1.0-natives-linux.jar' } } },
    extract: { exclude: ['META-INF/'] }
  }]
};

test('selects native classifier and exclusions for the requested platform', () => {
  const plan = createNativeExtractionPlan(metadata, { os: 'linux', arch: 'x64' });
  assert.equal(plan.versionId, '1.20.4');
  assert.deepEqual(plan.archives, [{
    path: 'libraries/org/example/native/1.0/native-1.0-natives-linux.jar',
    excludes: ['META-INF/']
  }]);
});

test('maps x86 classifier and skips platforms without native libraries', () => {
  const x86 = createNativeExtractionPlan({
    ...metadata,
    libraries: [{ ...metadata.libraries[0], downloads: { classifiers: { 'natives-linux-32': { path: 'native32.jar' } } } }]
  }, { os: 'linux', arch: 'x86' });
  assert.equal(x86.archives[0].path, 'libraries/native32.jar');
  assert.deepEqual(createNativeExtractionPlan(metadata, { os: 'windows', arch: 'x64' }).archives, []);
});

test('rejects unsafe classifier and exclusion paths', () => {
  const badPath = { ...metadata, libraries: [{ ...metadata.libraries[0], downloads: { classifiers: { 'natives-linux-64': { path: '../evil.jar' } } } }] };
  assert.throws(() => createNativeExtractionPlan(badPath, { os: 'linux' }), /Unsafe native classifier/);
  const badExclude = { ...metadata, libraries: [{ ...metadata.libraries[0], extract: { exclude: ['../../outside'] } }] };
  assert.throws(() => createNativeExtractionPlan(badExclude, { os: 'linux' }), /Unsafe native archive exclusion/);
});
