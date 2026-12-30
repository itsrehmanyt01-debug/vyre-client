import test from 'node:test';
import assert from 'node:assert/strict';
import { createForgeProcessorPreflight, describeForgeProcessorVerificationIssues } from './forge-processor-preflight.js';

test('reviews Forge tasks, inputs and managed output targets without enabling execution', () => {
  const report = createForgeProcessorPreflight({
    executable: false,
    steps: [{
      jar: 'net.minecraftforge:installertools:1.4.0',
      classpath: ['net.minecraftforge:binarypatcher:1.1.1'],
      args: ['--task', 'MERGE', '--input', '{ROOT}/a.jar', '--output', '{ROOT}/merged.jar'],
      executionEnabled: false
    }]
  });
  const operation = report.operations[0];
  assert.equal(report.reviewed, true);
  assert.equal(report.executable, false);
  assert.equal(report.operationCount, 1);
  assert.equal(report.blockedCount, 1);
  assert.equal(operation.task, 'MERGE');
  assert.deepEqual(operation.inputs, ['{ROOT}/a.jar']);
  assert.deepEqual(operation.outputs, ['{ROOT}/merged.jar']);
  assert.deepEqual(operation.outputTargets, [{
    value: '{ROOT}/merged.jar', scope: 'managed-instance', relativePath: 'merged.jar'
  }]);
  assert.deepEqual(operation.classpath, ['net.minecraftforge:binarypatcher:1.1.1']);
  assert.equal(operation.status, 'blocked');
});

test('supports inline flags and marks unresolved or unsafe output paths', () => {
  const report = createForgeProcessorPreflight({
    executable: false,
    steps: [{
      jar: 'net.minecraftforge:tool:1.0',
      classpath: [],
      args: ['--task=MERGE', '--out={ROOT}/safe/out.jar', '--output', '{ROOT}/../escape.jar', '--output', '/tmp/out.jar'],
      executionEnabled: false
    }]
  });
  const operation = report.operations[0];
  assert.equal(operation.task, 'MERGE');
  assert.deepEqual(operation.outputTargets.map(target => target.scope),
    ['managed-instance', 'unsafe', 'unresolved']);
  assert.equal(operation.unsafeOutputCount, 1);
  assert.equal(operation.unresolvedOutputCount, 1);
  assert.equal(operation.status, 'blocked');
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


test('formats actionable Forge input and output preflight failures', () => {
  const message = describeForgeProcessorVerificationIssues({
    ready: false,
    missing: ['libraries/tool.jar'],
    outputIssues: [
      { path: 'libraries/generated/a.jar', reason: 'parent-missing' },
      { path: 'libraries/generated/b.jar', reason: 'already-exists' }
    ]
  });
  assert.ok(message.includes('missing files: libraries/tool.jar'));
  assert.ok(message.includes('output directory missing: libraries/generated/a.jar'));
  assert.ok(message.includes('output already exists: libraries/generated/b.jar'));
  assert.match(message, /execution remains disabled/);
});

test('provides a safe fallback when preflight returns no issue details', () => {
  assert.match(describeForgeProcessorVerificationIssues({ ready: false }), /did not confirm/);
  assert.equal(describeForgeProcessorVerificationIssues({ ready: true }), '');
});
