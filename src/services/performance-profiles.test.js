import test from 'node:test';
import assert from 'node:assert/strict';
import { getPerformanceProfileSlugs, PERFORMANCE_PROFILE_LABELS } from '../data/performance-profiles.js';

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
