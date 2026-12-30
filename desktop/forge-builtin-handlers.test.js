import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, lstat, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { runForgeBuiltinProcessorTask } from './forge-builtin-handlers.js';

async function withInstance(run) {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'vyre-forge-handler-'));
  const root = path.join(parent, 'instance');
  await mkdir(root);
  try { await run(root); } finally { await rm(parent, { recursive: true, force: true }); }
}

test('CREATE_DIR creates nested directories inside the managed instance', async () => {
  await withInstance(async root => {
    const result = await runForgeBuiltinProcessorTask({
      toolCoordinate: 'net.minecraftforge:installertools:1.4.0',
      args: ['--task', 'CREATE_DIR', '--dir', '{ROOT}/libraries/generated/cache'],
      instanceDirectory: root
    });
    assert.equal(result.task, 'CREATE_DIR');
    assert.equal(result.thirdPartyCodeExecuted, false);
    assert.equal((await lstat(path.join(root, 'libraries/generated/cache'))).isDirectory(), true);
  });
});

test('CREATE_PARENTS creates only the parent directory chain', async () => {
  await withInstance(async root => {
    await runForgeBuiltinProcessorTask({
      toolCoordinate: 'net.minecraftforge:installertools:1.4.0',
      args: ['--task', 'CREATE_PARENTS', '--target', '{ROOT}/libraries/a/output.jar'],
      instanceDirectory: root
    });
    assert.equal((await lstat(path.join(root, 'libraries/a'))).isDirectory(), true);
    await assert.rejects(lstat(path.join(root, 'libraries/a/output.jar')), { code: 'ENOENT' });
  });
});

test('rejects traversal, absolute paths, unknown tasks and unrelated tool artifacts', async () => {
  await withInstance(async root => {
    const base = { toolCoordinate: 'net.minecraftforge:installertools:1.4.0', instanceDirectory: root };
    await assert.rejects(runForgeBuiltinProcessorTask({ ...base, args: ['--task', 'CREATE_DIR', '--dir', '{ROOT}/../escape'] }), /Unsafe/);
    await assert.rejects(runForgeBuiltinProcessorTask({ ...base, args: ['--task', 'CREATE_DIR', '--dir', '/tmp/escape'] }), /rooted/);
    await assert.rejects(runForgeBuiltinProcessorTask({ ...base, args: ['--task', 'MCP_DATA', '--input', 'x'] }), /not implemented/);
    await assert.rejects(runForgeBuiltinProcessorTask({ ...base, toolCoordinate: 'com.example:installertools:1.0', args: ['--task', 'CREATE_DIR', '--dir', '{ROOT}/safe'] }), /official InstallerTools/);
  });
});

test('rejects symlinked path components', async () => {
  await withInstance(async root => {
    const outside = await mkdtemp(path.join(os.tmpdir(), 'vyre-forge-outside-'));
    try {
      const { symlink } = await import('node:fs/promises');
      await symlink(outside, path.join(root, 'linked'), 'dir');
      await assert.rejects(runForgeBuiltinProcessorTask({
        toolCoordinate: 'net.minecraftforge:installertools:1.4.0',
        args: ['--task', 'CREATE_DIR', '--dir', '{ROOT}/linked/escape'],
        instanceDirectory: root
      }), /unsafe/);
    } finally { await rm(outside, { recursive: true, force: true }); }
  });
});
