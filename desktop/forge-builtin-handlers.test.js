import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, lstat, rm, writeFile, readFile } from 'node:fs/promises';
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
      args: ['--task', 'CREATE_DIR', '--target', '{ROOT}/libraries/generated/cache'],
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
    await assert.rejects(runForgeBuiltinProcessorTask({ ...base, args: ['--task', 'CREATE_DIR', '--target', '{ROOT}/../escape'] }), /Unsafe/);
    await assert.rejects(runForgeBuiltinProcessorTask({ ...base, args: ['--task', 'CREATE_DIR', '--target', '/tmp/escape'] }), /rooted/);
    await assert.rejects(runForgeBuiltinProcessorTask({ ...base, args: ['--task', 'UNRECOGNIZED_TASK'] }), /not implemented/);
    await assert.rejects(runForgeBuiltinProcessorTask({ ...base, toolCoordinate: 'com.example:installertools:1.0', args: ['--task', 'CREATE_DIR', '--target', '{ROOT}/safe'] }), /official InstallerTools/);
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
        args: ['--task', 'CREATE_DIR', '--target', '{ROOT}/linked/escape'],
        instanceDirectory: root
      }), /unsafe/);
    } finally { await rm(outside, { recursive: true, force: true }); }
  });
});
test('MCP_DATA extracts only the config-selected ZIP entry into a managed output', async () => {
  await withInstance(async root => {
    const archive = path.join(root, 'mcp.zip');
    const bytes = Buffer.from('UEsDBBQAAAAIAPA1nl2Bcn9xNQAAADMAAAALAAAAY29uZmlnLmpzb26rViouSE1WsjLUUUpJLElUsqpWyk0sKMjMSy9WslJKzs9Ly0zXz8rPzEtN0SspLkpXqq0FAFBLAwQUAAAACADwNZ5d+n/ZthQAAAASAAAAEgAAAGNvbmZpZy9qb2luZWQudHNyZyvJzKvUzU0sKMjMS9dNSSxJ5AIAUEsDBBQAAAAIAPA1nl38VRo/EQAAAA8AAAAJAAAAb3RoZXIudHh0S8lXyMsvUUitKClKTC7hAgBQSwECFAMUAAAACADwNZ5dgXJ/cTUAAAAzAAAACwAAAAAAAAAAAAAAgAEAAAAAY29uZmlnLmpzb25QSwECFAMUAAAACADwNZ5d+n/ZthQAAAASAAAAEgAAAAAAAAAAAAAAgAFeAAAAY29uZmlnL2pvaW5lZC50c3JnUEsBAhQDFAAAAAgA8DWeXfxVGj8RAAAADwAAAAkAAAAAAAAAAAAAAIABogAAAG90aGVyLnR4dFBLBQYAAAAAAwADALAAAADaAAAAAAA=', 'base64');
    await writeFile(archive, bytes);
    const result = await runForgeBuiltinProcessorTask({
      toolCoordinate: 'net.minecraftforge:installertools:1.4.0',
      args: ['--task', 'MCP_DATA', '--input', '{ROOT}/mcp.zip', '--output', '{ROOT}/generated/mappings.tsrg', '--key', 'mappings'],
      instanceDirectory: root
    });
    assert.equal(result.extractedEntry, 'config/joined.tsrg');
    assert.equal(await readFile(path.join(root, 'generated/mappings.tsrg'), 'utf8'), 'tiny-mapping-data\n');
    await assert.rejects(lstat(path.join(root, 'generated/other.txt')), { code: 'ENOENT' });
  });
});

test('MCP_DATA rejects unsafe archive paths and directory-valued keys', async () => {
  await withInstance(async root => {
    const archive = path.join(root, 'mcp.zip');
    await writeFile(archive, Buffer.from('UEsDBBQAAAAIAPA1nl2Bcn9xNQAAADMAAAALAAAAY29uZmlnLmpzb26rViouSE1WsjLUUUpJLElUsqpWyk0sKMjMSy9WslJKzs9Ly0zXz8rPzEtN0SspLkpXqq0FAFBLAwQUAAAACADwNZ5d+n/ZthQAAAASAAAAEgAAAGNvbmZpZy9qb2luZWQudHNyZyvJzKvUzU0sKMjMS9dNSSxJ5AIAUEsDBBQAAAAIAPA1nl38VRo/EQAAAA8AAAAJAAAAb3RoZXIudHh0S8lXyMsvUUitKClKTC7hAgBQSwECFAMUAAAACADwNZ5dgXJ/cTUAAAAzAAAACwAAAAAAAAAAAAAAgAEAAAAAY29uZmlnLmpzb25QSwECFAMUAAAACADwNZ5d+n/ZthQAAAASAAAAEgAAAAAAAAAAAAAAgAFeAAAAY29uZmlnL2pvaW5lZC50c3JnUEsBAhQDFAAAAAgA8DWeXfxVGj8RAAAADwAAAAkAAAAAAAAAAAAAAIABogAAAG90aGVyLnR4dFBLBQYAAAAAAwADALAAAADaAAAAAAA=', 'base64'));
    await assert.rejects(runForgeBuiltinProcessorTask({
      toolCoordinate: 'net.minecraftforge:installertools:1.4.0',
      args: ['--task', 'MCP_DATA', '--input', '{ROOT}/mcp.zip', '--output', '{ROOT}/out', '--key', 'missing'],
      instanceDirectory: root
    }), /key must resolve/);
  });
});


test('MCP_DATA refuses to overwrite an existing output and preserves its contents', async () => {
  await withInstance(async root => {
    const archive = path.join(root, 'mcp.zip');
    await writeFile(archive, Buffer.from('UEsDBBQAAAAIAPA1nl2Bcn9xNQAAADMAAAALAAAAY29uZmlnLmpzb26rViouSE1WsjLUUUpJLElUsqpWyk0sKMjMSy9WslJKzs9Ly0zXz8rPzEtN0SspLkpXqq0FAFBLAwQUAAAACADwNZ5d+n/ZthQAAAASAAAAEgAAAGNvbmZpZy9qb2luZWQudHNyZyvJzKvUzU0sKMjMS9dNSSxJ5AIAUEsDBBQAAAAIAPA1nl38VRo/EQAAAA8AAAAJAAAAb3RoZXIudHh0S8lXyMsvUUitKClKTC7hAgBQSwECFAMUAAAACADwNZ5dgXJ/cTUAAAAzAAAACwAAAAAAAAAAAAAAgAEAAAAAY29uZmlnLmpzb25QSwECFAMUAAAACADwNZ5d+n/ZthQAAAASAAAAEgAAAAAAAAAAAAAAgAFeAAAAY29uZmlnL2pvaW5lZC50c3JnUEsBAhQDFAAAAAgA8DWeXfxVGj8RAAAADwAAAAkAAAAAAAAAAAAAAIABogAAAG90aGVyLnR4dFBLBQYAAAAAAwADALAAAADaAAAAAAA=', 'base64'));
    const output = path.join(root, 'generated/mappings.tsrg');
    await mkdir(path.dirname(output));
    await writeFile(output, 'user data');
    await assert.rejects(runForgeBuiltinProcessorTask({
      toolCoordinate: 'net.minecraftforge:installertools:1.4.0',
      args: ['--task', 'MCP_DATA', '--input', '{ROOT}/mcp.zip', '--output', '{ROOT}/generated/mappings.tsrg', '--key', 'mappings'],
      instanceDirectory: root
    }), /refuses to overwrite/);
    assert.equal(await readFile(output, 'utf8'), 'user data');
  });
});
