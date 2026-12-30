import test from 'node:test';
import assert from 'node:assert/strict';
import { JAVA_RUNTIME_MAJOR_OPTIONS, resolveMinecraftJavaRequirement } from './java-runtime-compatibility.js';

test('prefers the exact Java major declared by Mojang metadata', () => {
  assert.deepEqual(
    resolveMinecraftJavaRequirement({ id: '26.1', javaVersion: { majorVersion: 25 } }),
    { majorVersion: 25, source: 'mojang-metadata' }
  );
});

test('maps supported legacy Minecraft release ranges', () => {
  const cases = [
    ['1.16.5', 8],
    ['1.17.1', 16],
    ['1.18.2', 17],
    ['1.20.4', 17],
    ['1.20.5', 21],
    ['1.21.11', 21],
    ['26.1', 25],
    ['26.4', 25]
  ];
  for (const [id, majorVersion] of cases) {
    assert.equal(resolveMinecraftJavaRequirement({ id }).majorVersion, majorVersion, id);
  }
});

test('rejects unknown or unsupported metadata instead of guessing a Java runtime', () => {
  assert.throws(() => resolveMinecraftJavaRequirement({ id: 'snapshot-unknown' }), /unknown/);
  assert.throws(() => resolveMinecraftJavaRequirement({ id: '1.11.2' }), /No safe Java compatibility fallback/);
  assert.throws(() => resolveMinecraftJavaRequirement({ id: '1.21.4', javaVersion: { majorVersion: 7 } }), /No safe Java compatibility fallback/);
});

test('lists desktop Java runtime options without claiming each platform has binaries', () => {
  assert.deepEqual(JAVA_RUNTIME_MAJOR_OPTIONS, [8, 16, 17, 21, 25, 26, 27]);
});
