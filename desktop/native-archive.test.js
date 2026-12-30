import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { extractNativeArchive } from './native-archive.js';

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zipEntry(name, content, method = 8, external = 0x81a40000) {
  const filename = Buffer.from(name);
  const data = Buffer.from(content);
  const compressed = method === 8 ? deflateRawSync(data) : data;
  const crc = crc32(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0, 6);
  local.writeUInt16LE(method, 8);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(filename.length, 26);
  const localRecord = Buffer.concat([local, filename, compressed]);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(0x0314, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0, 8);
  central.writeUInt16LE(method, 10);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(filename.length, 28);
  central.writeUInt32LE(external, 38);
  return { localRecord, centralRecord: Buffer.concat([central, filename]) };
}

function makeZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content, method, external] of entries) {
    const item = zipEntry(name, content, method, external);
    item.centralRecord.writeUInt32LE(offset, 42);
    locals.push(item.localRecord);
    centrals.push(item.centralRecord);
    offset += item.localRecord.length;
  }
  const central = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, central, end]);
}

async function fixture(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'vyre-native-zip-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const archivePath = path.join(directory, 'natives.jar');
  const outputDirectory = path.join(directory, 'natives');
  return { directory, archivePath, outputDirectory };
}

test('extracts stored and deflated native files and applies exclusions', async t => {
  const paths = await fixture(t);
  await writeFile(paths.archivePath, makeZip([
    ['org/example/native.so', 'native-binary', 8],
    ['META-INF/signature.SF', 'signature', 0]
  ]));
  const result = await extractNativeArchive({ ...paths, excludes: ['META-INF'] });
  assert.equal(result.extracted, 1);
  assert.equal(await readFile(path.join(paths.outputDirectory, 'org/example/native.so'), 'utf8'), 'native-binary');
  await assert.rejects(readFile(path.join(paths.outputDirectory, 'META-INF/signature.SF')));
});

test('rejects traversal paths and symlink entries', async t => {
  const paths = await fixture(t);
  await writeFile(paths.archivePath, makeZip([['../outside.txt', 'bad', 0]]));
  await assert.rejects(extractNativeArchive(paths), /Unsafe path/);
  await writeFile(paths.archivePath, makeZip([['link', 'target', 0, 0xa1ff0000]]));
  await assert.rejects(extractNativeArchive(paths), /link or special file/);
});

test('rejects corrupt payloads and oversized archives', async t => {
  const paths = await fixture(t);
  const zip = makeZip([['native.bin', 'payload', 0]]);
  zip[30 + Buffer.byteLength('native.bin')] ^= 0xff;
  await writeFile(paths.archivePath, zip);
  await assert.rejects(extractNativeArchive(paths), /checksum or size mismatch/);
  await assert.rejects(extractNativeArchive({ ...paths, maxArchiveBytes: 1 }), /exceeds the size limit/);
});

test('rejects non-absolute paths and unsupported archive files', async t => {
  await assert.rejects(extractNativeArchive({ archivePath: 'relative.zip', outputDirectory: '/tmp/out' }), /Absolute archive/);
});


test('extracts only explicitly allowlisted archive entries', async t => {
  const paths = await fixture(t);
  await writeFile(paths.archivePath, makeZip([
    ['install_profile.json', '{"minecraft":"1.20.1"}', 8],
    ['version.json', '{"id":"1.20.1-forge"}', 8],
    ['unexpected.bin', 'must-not-extract', 0]
  ]));
  const result = await extractNativeArchive({ ...paths, includes: ['install_profile.json', 'version.json'] });
  assert.equal(result.extracted, 2);
  assert.equal(await readFile(path.join(paths.outputDirectory, 'install_profile.json'), 'utf8'), '{"minecraft":"1.20.1"}');
  await assert.rejects(readFile(path.join(paths.outputDirectory, 'unexpected.bin')));
});


test('extracts only files beneath explicitly allowlisted archive prefixes', async t => {
  const paths = await fixture(t);
  await writeFile(paths.archivePath, makeZip([
    ['config/joined.tsrg', 'mapping', 8],
    ['config/nested/extra.tsrg', 'extra', 8],
    ['config-other/ignored.txt', 'ignored', 8],
    ['unrelated.txt', 'ignored', 0]
  ]));
  const result = await extractNativeArchive({ ...paths, includePrefixes: ['config'] });
  assert.equal(result.extracted, 2);
  assert.equal(await readFile(path.join(paths.outputDirectory, 'config/joined.tsrg'), 'utf8'), 'mapping');
  assert.equal(await readFile(path.join(paths.outputDirectory, 'config/nested/extra.tsrg'), 'utf8'), 'extra');
  await assert.rejects(readFile(path.join(paths.outputDirectory, 'config-other/ignored.txt')));
  await assert.rejects(readFile(path.join(paths.outputDirectory, 'unrelated.txt')));
});
