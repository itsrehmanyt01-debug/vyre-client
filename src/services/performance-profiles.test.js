import test from 'node:test';
import assert from 'node:assert/strict';
import { getPerformanceProfileSlugs, PERFORMANCE_PROFILE_LABELS } from '../data/performance-profiles.js';
import { getSuggestedMods } from '../data/performance-presets.js';

test('provides distinct curated profiles for supported loaders', () => {
  for (const loader of ['fabric','quilt','forge','neoforge']) {
    assert.ok(getPerformanceProfileSlugs(loader,'balanced').length > 0);
    assert.ok(getPerformanceProfileSlugs(loader,'maxFps').length >= getPerformanceProfileSlugs(loader,'balanced').length);
    assert.ok(getPerformanceProfileSlugs(loader,'lowMemory').length > 0);
  }
});
test('keeps loader-specific renderers separate', () => {
  assert.ok(getPerformanceProfileSlugs('fabric','balanced').includes('sodium'));
  assert.ok(!getPerformanceProfileSlugs('forge','balanced').includes('sodium'));
  assert.ok(getPerformanceProfileSlugs('forge','balanced').includes('embeddium'));
});
test('returns defensive copies and rejects unknown profile/loader', () => {
  const first = getPerformanceProfileSlugs('fabric','balanced');
  first.push('fake-mod');
  assert.ok(!getPerformanceProfileSlugs('fabric','balanced').includes('fake-mod'));
  assert.deepEqual(getPerformanceProfileSlugs('vanilla','balanced'),[]);
  assert.deepEqual(getPerformanceProfileSlugs('fabric','unknown'),[]);
  assert.deepEqual(PERFORMANCE_PROFILE_LABELS.map(x=>x.id),['balanced','maxFps','lowMemory']);
});

test('uses a separate FoamFix-only profile for supported legacy Forge versions', () => {
  for (const gameVersion of ['1.8.9','1.10.2','1.11.2','1.12.2']) {
    assert.deepEqual(getPerformanceProfileSlugs('forge','balanced',gameVersion),['foamfix']);
    assert.deepEqual(getPerformanceProfileSlugs('forge','maxFps',gameVersion),['foamfix']);
    assert.deepEqual(getSuggestedMods({version:gameVersion,loader:'forge'}).map(mod=>mod.slug),['foamfix']);
  }
  assert.ok(!getPerformanceProfileSlugs('forge','balanced','1.20.1').includes('foamfix'));
  assert.ok(getPerformanceProfileSlugs('fabric','balanced','1.8.9').includes('sodium'));
});
