import test from 'node:test';
import assert from 'node:assert/strict';
import { createForgeProcessorPlan } from './forge-processors.js';

const profile = {
  installProfileValidated: true,
  data: {
    CLIENT_JAR: { side: 'client', value: '{ROOT}/versions/1.20.1/client.jar' },
    SERVER_JAR: { side: 'server', value: '{ROOT}/server.jar' },
    SIDE_VALUE: { side: 'client', value: 'shared-value' }
  },
  processors: [
    {
      jar: 'net.minecraftforge:installertools:1.4.0',
      sides: ['client'],
      classpath: ['net.minecraftforge:binarypatcher:1.1.1'],
      args: ['--input', '{CLIENT_JAR}', '--side', '{SIDE}', '--shared', '{SIDE_VALUE}'],
      executionEnabled: false
    },
    {
      jar: 'net.minecraftforge:server-tool:1.0',
      sides: ['server'],
      classpath: [],
      args: ['--input', '{SERVER_JAR}'],
      executionEnabled: false
    }
  ]
};

test('builds a client-only descriptive plan and resolves known data placeholders', () => {
  const plan = createForgeProcessorPlan(profile);
  assert.equal(plan.executable, false);
  assert.equal(plan.steps.length, 1);
  assert.deepEqual(plan.steps[0].args, [
    '--input', '{ROOT}/versions/1.20.1/client.jar',
    '--side', 'client',
    '--shared', 'shared-value'
  ]);
  assert.deepEqual(plan.requiredCoordinates, [
    'net.minecraftforge:installertools:1.4.0',
    'net.minecraftforge:binarypatcher:1.1.1'
  ]);
  assert.equal(plan.steps[0].executionEnabled, false);
});

test('selects server processors and never leaks client-only data', () => {
  const plan = createForgeProcessorPlan(profile, { side: 'server' });
  assert.equal(plan.steps.length, 1);
  assert.deepEqual(plan.steps[0].args, ['--input', '{ROOT}/server.jar']);
});

test('rejects unvalidated profiles, unknown variables and malformed coordinates', () => {
  assert.throws(() => createForgeProcessorPlan({ ...profile, installProfileValidated: false }), /validated Forge/);
  assert.throws(() => createForgeProcessorPlan({
    ...profile,
    processors: [{ jar: 'net.minecraftforge:tool:1.0', sides: ['client'], classpath: [], args: ['{UNKNOWN}'] }]
  }), /Unresolved Forge processor variable/);
  assert.throws(() => createForgeProcessorPlan({
    ...profile,
    processors: [{ jar: '../tool', sides: ['client'], classpath: [], args: [] }]
  }), /coordinate/);
  assert.throws(() => createForgeProcessorPlan(profile, { side: 'both' }), /side/);
});
