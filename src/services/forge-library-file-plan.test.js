import test from 'node:test';
import assert from 'node:assert/strict';
import { createForgeLibraryFilePlan } from './forge-library-file-plan.js';

const artifact = (overrides = {}) => ({
  coordinate: 'net.minecraftforge:forge:1.20.1-47.2.0',
  path: 'net/minecraftforge/forge/1.20.1-47.2.0/forge.jar',
  url: 'https://maven.minecraftforge.net/net/minecraftforge/forge/forge.jar',
  sha1: 'a'.repeat(40),
  size: 1024,
  ...overrides
});

test('creates a verified instance-scoped Forge game library plan', () => {
  const plan = createForgeLibraryFilePlan({ installProfileValidated: true, libraries: [artifact()] }, { instanceId: 'default' });
  assert.equal(plan.root, 'instances/default');
  assert.equal(plan.fileCount, 1);
  assert.equal(plan.totalBytes, 1024);
  assert.equal(plan.files[0].path, 'libraries/' + artifact().path);
  assert.equal(plan.files[0].kind, 'forge-game-library');
  assert.equal(plan.executable, false);
});

test('deduplicates identical destinations and rejects conflicting or unsafe artifacts', () => {
  const item = artifact();
  assert.equal(createForgeLibraryFilePlan({ installProfileValidated: true, libraries: [item, item] }, { instanceId: 'default' }).fileCount, 1);
  assert.throws(() => createForgeLibraryFilePlan({ installProfileValidated: true, libraries: [item, artifact({ sha1: 'b'.repeat(40) })] }, { instanceId: 'default' }), /Conflicting Forge/);
  assert.throws(() => createForgeLibraryFilePlan({ installProfileValidated: true, libraries: [artifact({ path: '../escape.jar' })] }, { instanceId: 'default' }), /verified artifact metadata/);
  assert.throws(() => createForgeLibraryFilePlan({ installProfileValidated: true, libraries: [artifact({ url: 'http://maven.minecraftforge.net/a.jar' })] }, { instanceId: 'default' }), /verified artifact metadata/);
  assert.throws(() => createForgeLibraryFilePlan({ installProfileValidated: true, libraries: [item] }, { instanceId: '../escape' }), /validated Forge profile/);
});
