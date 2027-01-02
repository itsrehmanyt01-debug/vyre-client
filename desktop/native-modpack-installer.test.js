import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { inspectModrinthModpack, inspectCurseForgeModpack } from './native-modpack-installer.js';

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeZip(entries) {
  const local = [], central = [];
  let offset = 0;
  for (const [name, value] of entries) {
    const filename = Buffer.from(name);
    const data = Buffer.from(value);
    const compressed = deflateRawSync(data);
    const crc = crc32(data);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(8, 8);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(compressed.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(filename.length, 26);
    local.push(header, filename, compressed);
    const record = Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50, 0);
    record.writeUInt16LE(20, 4);
    record.writeUInt16LE(20, 6);
    record.writeUInt16LE(0, 8);
    record.writeUInt16LE(8, 10);
    record.writeUInt32LE(crc, 16);
    record.writeUInt32LE(compressed.length, 20);
    record.writeUInt32LE(data.length, 24);
    record.writeUInt16LE(filename.length, 28);
    record.writeUInt32LE(offset, 42);
    central.push(record, filename);
    offset += header.length + filename.length + compressed.length;
  }
  const centralBuffer = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuffer.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, centralBuffer, end]);
}

async function fixture(t, entries) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'vyre-mrpack-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const instance = path.join(root, 'instance');
  await mkdir(path.join(instance, 'modpacks'), { recursive: true });
  const archive = makeZip(entries);
  await writeFile(path.join(instance, 'modpacks', 'test.mrpack'), archive);
  return { instance, expectedSha512: createHash('sha512').update(archive).digest('hex') };
}

test('inspects a valid Modrinth modpack manifest', async t => {
  const manifest = {
    formatVersion: 1, game: 'minecraft', versionId: 'test-pack', name: 'Test Pack',
    dependencies: { minecraft: '1.20.1', 'fabric-loader': '0.15.0' },
    files: [{ path: 'mods/example.jar', hashes: { sha1: 'a'.repeat(40) }, downloads: ['https://cdn.modrinth.com/data/example.jar'] }],
    overrides: 'overrides'
  };
  const { instance, expectedSha512 } = await fixture(t, [
    ['modrinth.index.json', JSON.stringify(manifest)],
    ['overrides/config/test.txt', 'hello']
  ]);
  const result = await inspectModrinthModpack({ instanceDirectory: instance, archiveFilename: 'test.mrpack', expectedSha512 });
  assert.equal(result.name, 'Test Pack');
  assert.equal(result.gameVersion, '1.20.1');
  assert.equal(result.dependencies['fabric-loader'], '0.15.0');
  assert.equal(result.requiredFiles, 1);
});

test('rejects ZIP path traversal before importing a pack', async t => {
  const manifest = {
    formatVersion: 1, game: 'minecraft', versionId: 'bad', name: 'Bad Pack',
    dependencies: { minecraft: '1.20.1' }, files: [], overrides: 'overrides'
  };
  const { instance, expectedSha512 } = await fixture(t, [
    ['modrinth.index.json', JSON.stringify(manifest)],
    ['overrides/../../outside.txt', 'nope']
  ]);
  await assert.rejects(
    inspectModrinthModpack({ instanceDirectory: instance, archiveFilename: 'test.mrpack', expectedSha512 }),
    /unsafe file path/
  );
});


test('inspects a valid CurseForge modpack manifest and loader metadata', async t => {
  const manifest = {
    manifestType: 'minecraftModpack', manifestVersion: 1,
    name: 'CurseForge Test Pack', version: '1.0.0', author: 'VYRE',
    minecraft: { version: '1.20.1', modLoaders: [{ id: 'fabric-0.15.0', primary: true }] },
    files: [
      { projectID: 100, fileID: 200, required: true },
      { projectID: 101, fileID: 201, required: false }
    ],
    overrides: 'overrides'
  };
  const { instance, expectedSha512 } = await fixture(t, [['manifest.json', JSON.stringify(manifest)]]);
  const archive = await readFile(path.join(instance, 'modpacks', 'test.mrpack'));
  const zip = makeZip([['manifest.json', JSON.stringify(manifest)]]);
  await writeFile(path.join(instance, 'modpacks', 'curseforge-test.zip'), zip);
  const expectedSha1 = createHash('sha1').update(zip).digest('hex');
  const result = await inspectCurseForgeModpack({
    instanceDirectory: instance, archiveFilename: 'curseforge-test.zip', expectedSha1
  });
  assert.equal(result.name, 'CurseForge Test Pack');
  assert.equal(result.gameVersion, '1.20.1');
  assert.equal(result.loader, 'fabric');
  assert.equal(result.requiredFiles, 1);
  assert.equal(result.optionalFiles, 1);
  assert.equal(result.files[0].projectID, 100);
  assert.equal(archive.length > 0, true);
});

test('rejects duplicate CurseForge modpack file references', async t => {
  const manifest = {
    manifestType: 'minecraftModpack', manifestVersion: 1,
    name: 'Duplicate Pack', minecraft: { version: '1.20.1', modLoaders: [] },
    files: [
      { projectID: 100, fileID: 200, required: true },
      { projectID: 100, fileID: 200, required: true }
    ],
    overrides: 'overrides'
  };
  const { instance } = await fixture(t, [['manifest.json', JSON.stringify(manifest)]]);
  const zip = makeZip([['manifest.json', JSON.stringify(manifest)]]);
  await writeFile(path.join(instance, 'modpacks', 'curseforge-test.zip'), zip);
  const expectedSha1 = createHash('sha1').update(zip).digest('hex');
  await assert.rejects(
    inspectCurseForgeModpack({ instanceDirectory: instance, archiveFilename: 'curseforge-test.zip', expectedSha1 }),
    /duplicate file references/
  );
});
