import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, lstat, rm, writeFile, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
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


test('EXTRACT_FILES extracts only requested entries to paired managed destinations', async () => {
  await withInstance(async root => {
    const archive = path.join(root, 'files.zip');
    await writeFile(archive, makeStoredZip([
      ['bin/tool.jar', 'tool-data'],
      ['config/settings.json', '{"ok":true}'],
      ['unrelated.txt', 'do-not-extract']
    ]));
    const result = await runForgeBuiltinProcessorTask({
      toolCoordinate: 'net.neoforged:installertools:2.0.0',
      args: [
        '--task', 'EXTRACT_FILES', '--archive', '{ROOT}/files.zip',
        '--from', 'bin/tool.jar', '--to', '{ROOT}/libraries/tool.jar',
        '--from', 'config/settings.json', '--to', '{ROOT}/config/settings.json',
        '--execs', '{ROOT}/libraries/tool.jar'
      ],
      instanceDirectory: root
    });
    assert.equal(result.extracted, 2);
    assert.equal(await readFile(path.join(root, 'libraries/tool.jar'), 'utf8'), 'tool-data');
    assert.equal(await readFile(path.join(root, 'config/settings.json'), 'utf8'), '{"ok":true}');
    await assert.rejects(lstat(path.join(root, 'unrelated.txt')), { code: 'ENOENT' });
    if (process.platform !== 'win32') {
      const info = await lstat(path.join(root, 'libraries/tool.jar'));
      assert.notEqual(info.mode & 0o111, 0);
    }
  });
});

test('EXTRACT_FILES optional outputs preserve existing files and missing entries fail closed', async () => {
  await withInstance(async root => {
    const archive = path.join(root, 'files.zip');
    await writeFile(archive, makeStoredZip([['config/defaults.json', 'archive-value']]));
    const existing = path.join(root, 'config/defaults.json');
    await mkdir(path.dirname(existing));
    await writeFile(existing, 'user-value');
    const result = await runForgeBuiltinProcessorTask({
      toolCoordinate: 'net.minecraftforge:installertools:1.4.0',
      args: ['--task', 'EXTRACT_FILES', '--archive', '{ROOT}/files.zip',
        '--from', 'config/defaults.json', '--to', '{ROOT}/config/defaults.json',
        '--optional', '{ROOT}/config/defaults.json'],
      instanceDirectory: root
    });
    assert.equal(result.extracted, 0);
    assert.deepEqual(result.skipped, ['{ROOT}/config/defaults.json']);
    assert.equal(await readFile(existing, 'utf8'), 'user-value');
    await assert.rejects(runForgeBuiltinProcessorTask({
      toolCoordinate: 'net.minecraftforge:installertools:1.4.0',
      args: ['--task', 'EXTRACT_FILES', '--archive', '{ROOT}/files.zip',
        '--from', 'missing.txt', '--to', '{ROOT}/missing.txt'],
      instanceDirectory: root
    }), /missing required entry/);
    await assert.rejects(lstat(path.join(root, 'missing.txt')), { code: 'ENOENT' });
  });
});

test('EXTRACT_FILES rejects mismatched pairs, traversal and symlinked output parents', async () => {
  await withInstance(async root => {
    const archive = path.join(root, 'files.zip');
    await writeFile(archive, makeStoredZip([['safe.txt', 'safe']]));
    const base = { toolCoordinate: 'net.minecraftforge:installertools:1.4.0', instanceDirectory: root };
    await assert.rejects(runForgeBuiltinProcessorTask({ ...base, args: [
      '--task', 'EXTRACT_FILES', '--archive', '{ROOT}/files.zip',
      '--from', 'safe.txt', '--to', '{ROOT}/one', '--from', 'safe.txt'
    ] }), /matching/);
    await assert.rejects(runForgeBuiltinProcessorTask({ ...base, args: [
      '--task', 'EXTRACT_FILES', '--archive', '{ROOT}/files.zip',
      '--from', '../safe.txt', '--to', '{ROOT}/one'
    ] }), /Unsafe/);
    const outside = await mkdtemp(path.join(os.tmpdir(), 'vyre-forge-extract-outside-'));
    try {
      const { symlink } = await import('node:fs/promises');
      await symlink(outside, path.join(root, 'linked'), 'dir');
      await assert.rejects(runForgeBuiltinProcessorTask({ ...base, args: [
        '--task', 'EXTRACT_FILES', '--archive', '{ROOT}/files.zip',
        '--from', 'safe.txt', '--to', '{ROOT}/linked/escape.txt'
      ] }), /unsafe/);
    } finally { await rm(outside, { recursive: true, force: true }); }
  });
});



function makeBundlerEntries({ payload = 'nested server jar', listedHash, listedPath = '1.20.1/server-1.20.1.jar', format = '1.0', includePayload = true } = {}) {
  const bytes = Buffer.from(payload);
  const hash = listedHash ?? createHash('sha256').update(bytes).digest('hex');
  const entries = [
    ['META-INF/MANIFEST.MF', 'Manifest-Version: 1.0\r\nBundler-Format: ' + format + '\r\n\r\n'],
    ['META-INF/versions.list', hash + '\t1.20.1\t' + listedPath + '\n'],
    ['META-INF/unrelated.txt', 'must not extract']
  ];
  if (includePayload) entries.push(['META-INF/versions/' + listedPath, bytes]);
  return entries;
}

test('BUNDLER_EXTRACT verifies and extracts only the declared main version JAR', async () => {
  await withInstance(async root => {
    const archive = path.join(root, 'server-bundle.jar');
    const payload = 'verified nested server jar';
    await writeFile(archive, makeStoredZip(makeBundlerEntries({ payload })));
    const result = await runForgeBuiltinProcessorTask({
      toolCoordinate: 'net.neoforged:installertools:2.0.0',
      args: ['--task', 'BUNDLER_EXTRACT', '--input', '{ROOT}/server-bundle.jar',
        '--output', '{ROOT}/versions/server.jar', '--jar-only'],
      instanceDirectory: root
    });
    assert.equal(result.task, 'BUNDLER_EXTRACT');
    assert.equal(result.bundledVersion, '1.20.1');
    assert.equal(result.thirdPartyCodeExecuted, false);
    assert.equal(await readFile(path.join(root, 'versions/server.jar'), 'utf8'), payload);
    await assert.rejects(lstat(path.join(root, 'META-INF/unrelated.txt')), { code: 'ENOENT' });
    const again = await runForgeBuiltinProcessorTask({
      toolCoordinate: 'net.neoforged:installertools:2.0.0',
      args: ['--task', 'BUNDLER_EXTRACT', '--input', '{ROOT}/server-bundle.jar',
        '--output', '{ROOT}/versions/server.jar', '--jar-only'],
      instanceDirectory: root
    });
    assert.equal(again.alreadyPresent, true);
  });
});

test('BUNDLER_EXTRACT rejects bad format, hashes, unsafe paths, missing payload and overwrites', async () => {
  await withInstance(async root => {
    const base = { toolCoordinate: 'net.neoforged:installertools:2.0.0', instanceDirectory: root };
    const args = ['--task', 'BUNDLER_EXTRACT', '--input', '{ROOT}/bundle.jar', '--output', '{ROOT}/out/server.jar', '--jar-only'];
    await writeFile(path.join(root, 'bundle.jar'), makeStoredZip(makeBundlerEntries({ listedHash: '0'.repeat(64) })));
    await assert.rejects(runForgeBuiltinProcessorTask({ ...base, args }), /SHA-256 verification failed/);
    await writeFile(path.join(root, 'bundle.jar'), makeStoredZip(makeBundlerEntries({ format: '2.0' })));
    await assert.rejects(runForgeBuiltinProcessorTask({ ...base, args }), /Bundler-Format 1.0/);
    await writeFile(path.join(root, 'bundle.jar'), makeStoredZip(makeBundlerEntries({ listedPath: '../escape.jar' })));
    await assert.rejects(runForgeBuiltinProcessorTask({ ...base, args }), /unsafe bundled JAR path|Unsafe path in native archive/);
    await writeFile(path.join(root, 'bundle.jar'), makeStoredZip(makeBundlerEntries({ listedPath: '1.20.1/missing.jar', includePayload: false })));
    await assert.rejects(runForgeBuiltinProcessorTask({ ...base, args }), /selected version JAR is missing/);
    await writeFile(path.join(root, 'bundle.jar'), makeStoredZip(makeBundlerEntries()));
    await mkdir(path.join(root, 'out'), { recursive: true });
    await writeFile(path.join(root, 'out/server.jar'), 'user data');
    await assert.rejects(runForgeBuiltinProcessorTask({ ...base, args }), /refuses to overwrite/);
    assert.equal(await readFile(path.join(root, 'out/server.jar'), 'utf8'), 'user data');
  });
});

function makeMojangFetch({ mapping = 'official mappings', mappingUrl = 'https://launcher.mojang.com/v1/objects/test/client.txt', sha1, size } = {}) {
  const mappingBytes = Buffer.from(mapping);
  const digest = sha1 ?? createHash('sha1').update(mappingBytes).digest('hex');
  const expectedSize = size ?? mappingBytes.length;
  const versionJson = {
    id: '1.20.1',
    downloads: {
      client_mappings: { url: mappingUrl, sha1: digest, size: expectedSize },
      server_mappings: { url: 'https://launcher.mojang.com/v1/objects/test/server.txt', sha1: digest, size: expectedSize }
    }
  };
  const manifest = {
    versions: [{ id: '1.20.1', url: 'https://launchermeta.mojang.com/v1/packages/test/1.20.1.json' }]
  };
  return async url => {
    const parsed = new URL(url);
    let bytes;
    if (parsed.pathname.endsWith('version_manifest.json')) bytes = Buffer.from(JSON.stringify(manifest));
    else if (parsed.pathname.endsWith('1.20.1.json')) bytes = Buffer.from(JSON.stringify(versionJson));
    else if (parsed.pathname.endsWith('client.txt') || parsed.pathname.endsWith('server.txt')) bytes = mappingBytes;
    else throw new Error('Unexpected test URL ' + url);
    return { ok: true, url, arrayBuffer: async () => bytes };
  };
}

test('DOWNLOAD_MOJMAPS fetches official metadata and verifies mapping SHA-1 and exact size', async () => {
  await withInstance(async root => {
    const result = await runForgeBuiltinProcessorTask({
      toolCoordinate: 'net.neoforged:installertools:2.0.0',
      args: ['--task', 'DOWNLOAD_MOJMAPS', '--version', '1.20.1', '--side', 'client', '--output', '{ROOT}/config/client.txt'],
      instanceDirectory: root,
      fetchImpl: makeMojangFetch()
    });
    assert.equal(result.version, '1.20.1');
    assert.equal(result.side, 'client');
    assert.equal(result.source, 'official-mojang');
    assert.equal(await readFile(path.join(root, 'config/client.txt'), 'utf8'), 'official mappings');
  });
});

test('DOWNLOAD_MOJMAPS rejects invalid hashes, sizes, versions, sides and untrusted origins', async () => {
  await withInstance(async root => {
    const base = {
      toolCoordinate: 'net.minecraftforge:installertools:1.4.0',
      instanceDirectory: root
    };
    const args = ['--task', 'DOWNLOAD_MOJMAPS', '--version', '1.20.1', '--side', 'client', '--output', '{ROOT}/mapping.txt'];
    await assert.rejects(runForgeBuiltinProcessorTask({ ...base, args, fetchImpl: makeMojangFetch({ sha1: '0'.repeat(40) }) }), /SHA-1 verification failed/);
    await assert.rejects(runForgeBuiltinProcessorTask({ ...base, args, fetchImpl: makeMojangFetch({ size: 999 }) }), /size or SHA-1 verification failed/);
    await assert.rejects(runForgeBuiltinProcessorTask({ ...base, args: [...args.slice(0, 3), 'not-a-side', ...args.slice(4)], fetchImpl: makeMojangFetch() }), /valid Minecraft version and client\/server side/);
    await assert.rejects(runForgeBuiltinProcessorTask({ ...base, args, fetchImpl: makeMojangFetch({ mappingUrl: 'https://evil.example/mappings.txt' }) }), /untrusted client mappings URL/);
    await assert.rejects(runForgeBuiltinProcessorTask({ ...base, args: [...args.slice(0, 3), '999.0', ...args.slice(4)], fetchImpl: makeMojangFetch() }), /valid Minecraft version/);
    await assert.rejects(lstat(path.join(root, 'mapping.txt')), { code: 'ENOENT' });
  });
});

test('DOWNLOAD_MOJMAPS preserves existing output files', async () => {
  await withInstance(async root => {
    const output = path.join(root, 'mapping.txt');
    await writeFile(output, 'keep this');
    await assert.rejects(runForgeBuiltinProcessorTask({
      toolCoordinate: 'net.minecraftforge:installertools:1.4.0',
      args: ['--task', 'DOWNLOAD_MOJMAPS', '--version', '1.20.1', '--side', 'server', '--output', '{ROOT}/mapping.txt'],
      instanceDirectory: root,
      fetchImpl: makeMojangFetch()
    }), /refuses to overwrite/);
    assert.equal(await readFile(output, 'utf8'), 'keep this');
  });
});
