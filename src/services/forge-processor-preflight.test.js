import test from 'node:test';
import assert from 'node:assert/strict';
import { createForgeProcessorPreflight } from './forge-processor-preflight.js';

test('reviews Forge tasks and output targets without enabling execution', () => {
  const report = createForgeProcessorPreflight({
    executable: false,
    steps: [{
      jar: 'net.minecraftforge:installertools:1.4.0',
      classpath: [],
      args: ['--task', 'MERGE', '--input', '{ROOT}/a.jar', '--output', '{ROOT}/merged.jar'],
      executionEnabled: false
    }]
  });
  assert.equal(report.reviewed, true);
  assert.equal(report.executable, false);
  assert.equal(report.operationCount, 1);
  assert.equal(report.blockedCount, 1);
  assert.equal(report.operations[0].task, 'MERGE');
  assert.deepEqual(report.operations[0].outputs, ['{ROOT}/merged.jar']);
  assert.equal(report.operations[0].status, 'blocked');
});

test('returns an empty report when installer has no processors', () => {
  const report = createForgeProcessorPreflight({ executable: false, steps: [] });
  assert.equal(report.operationCount, 0);
  assert.match(report.summary, /No Forge processor operations/);
});

test('rejects executable or malformed processor plans', () => {
  assert.throws(() => createForgeProcessorPreflight({ executable: true, steps: [] }), /non-executable/);
  assert.throws(() => createForgeProcessorPreflight({
    executable: false,
    steps: [{ jar: 'tool', classpath: [], args: ['x'], executionEnabled: true }]
  }), /Invalid Forge processor step/);
});
