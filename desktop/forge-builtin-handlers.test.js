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

test('MCP_DATA rejects missing keys', async () => {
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


function zipCrc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeStoredZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const [name, value] of entries) {
    const nameBytes = Buffer.from(name);
    const data = Buffer.from(value);
    const crc = zipCrc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    localParts.push(local, nameBytes, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBytes);
    offset += local.length + nameBytes.length + data.length;
  }
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, ...centralParts, end]);
}

test('MCP_DATA extracts directory-valued config keys while stripping the source prefix', async () => {
  await withInstance(async root => {
    const archive = path.join(root, 'mcp-directory.zip');
    await writeFile(archive, makeStoredZip([
      ['config.json', JSON.stringify({ data: { mappings: 'config/mappings/' } })],
      ['config/mappings/client.tsrg', 'client mapping'],
      ['config/mappings/server.tsrg', 'server mapping'],
      ['config/unrelated.txt', 'must not copy'],
      ['other/mappings/ignored.tsrg', 'must not copy']
    ]));
    const result = await runForgeBuiltinProcessorTask({
      toolCoordinate: 'net.minecraftforge:installertools:1.4.0',
      args: ['--task', 'MCP_DATA', '--input', '{ROOT}/mcp-directory.zip', '--output', '{ROOT}/mapped', '--key', 'mappings'],
      instanceDirectory: root
    });
    assert.equal(result.extractedFiles, 2);
    assert.equal(await readFile(path.join(root, 'mapped/client.tsrg'), 'utf8'), 'client mapping');
    assert.equal(await readFile(path.join(root, 'mapped/server.tsrg'), 'utf8'), 'server mapping');
    await assert.rejects(lstat(path.join(root, 'mapped/unrelated.txt')), { code: 'ENOENT' });
  });
});
