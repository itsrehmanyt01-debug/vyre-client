import { readFile, mkdir, lstat, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { inflateRaw } from 'node:zlib';
import { promisify } from 'node:util';

const inflate = promisify(inflateRaw);
const MAX_ARCHIVE_BYTES = 256 * 1024 * 1024;
const MAX_ENTRIES = 20000;
const MAX_ENTRY_BYTES = 128 * 1024 * 1024;
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function safeArchivePath(value) {
  if (typeof value !== 'string' || !value || value.includes('\\') || value.startsWith('/') || /^[a-z]:/i.test(value)) {
    throw new Error('Unsafe path in native archive');
  }
  const normalized = value.endsWith('/') ? value.slice(0, -1) : value;
  if (!normalized || normalized.split('/').some(part => !part || part === '..' || part === '.')) {
    throw new Error('Unsafe path in native archive');
  }
  return normalized;
}
function findEndRecord(buffer) {
  const minimum = Math.max(0, buffer.length - 22 - 65535);
  for (let index = buffer.length - 22; index >= minimum; index--) {
    if (buffer.readUInt32LE(index) === 0x06054b50) return index;
  }
  throw new Error('Native archive has no ZIP end record');
}

async function ensureDirectory(root, directory) {
  const relative = path.relative(root, directory);
  let current = root;
  for (const part of relative.split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink() || !info.isDirectory()) throw new Error('Native extraction path contains a non-directory component');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      await mkdir(current);
    }
  }
}

/** Extract only regular stored/deflated ZIP entries after validating the central directory. */
export async function extractNativeArchive({ archivePath, outputDirectory, excludes = [], includes = null, includePrefixes = [], maxArchiveBytes = MAX_ARCHIVE_BYTES } = {}) {
  if (typeof archivePath !== 'string' || !path.isAbsolute(archivePath) ||
      typeof outputDirectory !== 'string' || !path.isAbsolute(outputDirectory) ||
      !Array.isArray(excludes) || excludes.some(item => typeof item !== 'string') ||
      (includes !== null && (!Array.isArray(includes) || includes.some(item => typeof item !== 'string'))) ||
      !Array.isArray(includePrefixes) || includePrefixes.some(item => typeof item !== 'string')) {
    throw new Error('Absolute archive and output paths are required');
  }
  const archiveInfo = await lstat(archivePath);
  if (archiveInfo.isSymbolicLink() || !archiveInfo.isFile() || archiveInfo.size > maxArchiveBytes) {
    throw new Error('Native archive is not a regular file or exceeds the size limit');
  }
  const buffer = await readFile(archivePath);
  const end = findEndRecord(buffer);
  if (end + 22 > buffer.length) throw new Error('Truncated ZIP end record');
  const disk = buffer.readUInt16LE(end + 4);
  const centralDisk = buffer.readUInt16LE(end + 6);
  const diskEntries = buffer.readUInt16LE(end + 8);
  const totalEntries = buffer.readUInt16LE(end + 10);
  const centralSize = buffer.readUInt32LE(end + 12);
  const centralOffset = buffer.readUInt32LE(end + 16);
  const commentLength = buffer.readUInt16LE(end + 20);
  if (disk || centralDisk || diskEntries !== totalEntries || totalEntries > MAX_ENTRIES ||
      end + 22 + commentLength !== buffer.length || centralOffset + centralSize > end ||
      totalEntries === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    throw new Error('Multi-disk, ZIP64 or malformed native archives are not supported');
  }

  const root = path.resolve(outputDirectory);
  await mkdir(root, { recursive: true });
  const rootInfo = await lstat(root);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) throw new Error('Native extraction root must be a real directory');
  const excluded = excludes.map(safeArchivePath);
  const included = includes === null ? null : new Set(includes.map(safeArchivePath));
  const includedPrefixes = includePrefixes.map(safeArchivePath);
  const seen = new Set();
  const entries = [];
  let cursor = centralOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error('Malformed native archive central directory');
    }
    const flags = buffer.readUInt16LE(cursor + 8);
    const method = buffer.readUInt16LE(cursor + 10);
    const crc = buffer.readUInt32LE(cursor + 16);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const comment = buffer.readUInt16LE(cursor + 32);
    const diskStart = buffer.readUInt16LE(cursor + 34);
    const external = buffer.readUInt32LE(cursor + 38);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const endEntry = cursor + 46 + nameLength + extraLength + comment;
    if (endEntry > buffer.length || diskStart !== 0 || (flags & 1) ||
        ![0, 8].includes(method) || compressedSize === 0xffffffff ||
        uncompressedSize === 0xffffffff || uncompressedSize > MAX_ENTRY_BYTES) {
      throw new Error('Unsupported or unsafe native archive entry');
    }
    const rawName = buffer.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8');
    const directory = rawName.endsWith('/');
    const name = safeArchivePath(rawName);
    if (!name) { cursor = endEntry; continue; }
    const unixMode = external >>> 16;
    if (((unixMode & 0xf000) === 0xa000) || ((unixMode & 0xf000) !== 0 && (unixMode & 0xf000) !== 0x8000 && (unixMode & 0xf000) !== 0x4000)) {
      throw new Error('Native archive contains a link or special file');
    }
    if (seen.has(name)) throw new Error('Native archive contains duplicate paths');
    seen.add(name);
    if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error('Native archive local header is invalid');
    }
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buffer.length) throw new Error('Native archive entry data is truncated');
    const localName = buffer.subarray(localOffset + 30, localOffset + 30 + localNameLength).toString('utf8');
    if (localName !== rawName) throw new Error('Native archive entry names do not match');
    entries.push({ name, directory, method, crc, compressedSize, uncompressedSize, dataStart });
    cursor = endEntry;
  }
  if (cursor !== centralOffset + centralSize) throw new Error('Native archive central directory size mismatch');

  const results = [];
  for (const entry of entries) {
    if (excluded.some(prefix => entry.name === prefix || entry.name.startsWith(prefix + '/'))) continue;
    if ((included !== null || includedPrefixes.length > 0) &&
        !(included?.has(entry.name) || includedPrefixes.some(prefix => entry.name.startsWith(prefix + '/')))) continue;
    const destination = path.resolve(root, ...entry.name.split('/'));
    const relative = path.relative(root, destination);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Native extraction path escapes destination');
    if (entry.directory) {
      await ensureDirectory(root, destination);
      continue;
    }
    await ensureDirectory(root, path.dirname(destination));
    const compressed = buffer.subarray(entry.dataStart, entry.dataStart + entry.compressedSize);
    const data = entry.method === 0 ? Buffer.from(compressed) : await inflate(compressed, { maxOutputLength: MAX_ENTRY_BYTES });
    if (data.length !== entry.uncompressedSize || crc32(data) !== entry.crc) {
      throw new Error(`Native archive checksum or size mismatch: ${entry.name}`);
    }
    const temporary = `${destination}.vyre-${process.pid}.part`;
    await rm(temporary, { force: true });
    try {
      await writeFile(temporary, data, { flag: 'wx' });
      await rename(temporary, destination);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
    results.push({ path: entry.name, size: data.length });
  }
  return { outputDirectory: root, extracted: results.length, files: results };
}
