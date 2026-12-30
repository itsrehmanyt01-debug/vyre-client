import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { inspectForgeInstallerArchive } from './forge-installer-inspector.js';

async function fixture(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'vyre-forge-inspect-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const archivePath = path.join(directory, 'forge-installer.jar');
  await writeFile(archivePath, 'test-archive-placeholder');
  return { directory, archivePath };
}

test('reads only Forge install profile and version metadata without executing processors', async t => {
  const { archivePath } = await fixture(t);
  let extractionOptions;
  const result = await inspectForgeInstallerArchive({
    archivePath,
    extractArchive: async options => {
      extractionOptions = options;
      await mkdir(options.outputDirectory, { recursive: true });
      await writeFile(path.join(options.outputDirectory, 'install_profile.json'), JSON.stringify({ minecraft: '1.20.1', processors: [{ jar: 'tool' }] }));
      await writeFile(path.join(options.outputDirectory, 'version.json'), JSON.stringify({ id: '1.20.1-forge', mainClass: 'cpw.mods.modlauncher.Launcher' }));
      return { extracted: 2 };
    }
  });
  assert.deepEqual(extractionOptions.includes, ['install_profile.json', 'version.json']);
  assert.equal(result.installProfile.minecraft, '1.20.1');
  assert.equal(result.versionMetadata.id, '1.20.1-forge');
  assert.equal(result.inspected, true);
  assert.equal(result.processorsExecuted, false);
  await assert.rejects(readFile(path.join(extractionOptions.outputDirectory, 'install_profile.json')));
});

test('rejects malformed or missing installer metadata', async t => {
  const { archivePath } = await fixture(t);
  await assert.rejects(() => inspectForgeInstallerArchive({
    archivePath,
    extractArchive: async options => {
      await mkdir(options.outputDirectory, { recursive: true });
      await writeFile(path.join(options.outputDirectory, 'install_profile.json'), '{bad json');
      await writeFile(path.join(options.outputDirectory, 'version.json'), '{}');
    }
  }), /invalid install_profile.json/);
  await assert.rejects(() => inspectForgeInstallerArchive({
    archivePath,
    extractArchive: async options => {
      await mkdir(options.outputDirectory, { recursive: true });
      await writeFile(path.join(options.outputDirectory, 'version.json'), '{}');
    }
  }), /missing valid install_profile.json/);
});

test('rejects symlinked and oversized installer archives before extraction', async t => {
  const { directory, archivePath } = await fixture(t);
  let calls = 0;
  await assert.rejects(() => inspectForgeInstallerArchive({
    archivePath,
    extractArchive: async () => { calls += 1; }
  }), /regular file or exceeds/);
  const oversized = path.join(directory, 'oversized.jar');
  await writeFile(oversized, Buffer.alloc(64 * 1024 * 1024 + 1));
  await assert.rejects(() => inspectForgeInstallerArchive({
    archivePath: oversized,
    extractArchive: async () => { calls += 1; }
  }), /regular file or exceeds/);
  assert.equal(calls, 0);
});
