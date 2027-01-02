import { createHash } from 'node:crypto';
import { lstat, mkdir, open, readFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';

const MAX_ARCHIVE_BYTES = 512 * 1024 * 1024;
const MAX_ENTRIES = 10000;
const MAX_ENTRY_BYTES = 256 * 1024 * 1024;
const MAX_TOTAL_BYTES = 1024 * 1024 * 1024;
const ALLOWED_DOWNLOAD_HOSTS = new Set([
  'cdn.modrinth.com', 'modrinth.com', 'github.com', 'objects.githubusercontent.com',
  'raw.githubusercontent.com', 'release-assets.githubusercontent.com', 'edge.forgecdn.net', 'mediafilez.forgecdn.net', 'media.forgecdn.net'
]);

function safeRelative(value) {
  if (typeof value !== 'string' || !value || value.includes('\\') || value.startsWith('/') ||
      value.split('/').some(part => !part || part === '.' || part === '..' ||
        /[<>:"|?*\x00-\x1f]/.test(part) || /[. ]$/.test(part) ||
        /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i.test(part)) || /^[a-z]:/i.test(value)) {
    throw new Error('Modpack contains an unsafe file path');
  }
  return value;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function parseZip(buffer) {
  const min = Math.max(0, buffer.length - 65557);
  let eocd = -1;
  for (let i = buffer.length - 22; i >= min; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Modpack is not a valid ZIP archive');
  const disk = buffer.readUInt16LE(eocd + 4);
  const centralDisk = buffer.readUInt16LE(eocd + 6);
  const diskEntries = buffer.readUInt16LE(eocd + 8);
  const totalEntries = buffer.readUInt16LE(eocd + 10);
  const centralSize = buffer.readUInt32LE(eocd + 12);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  if (disk || centralDisk || diskEntries !== totalEntries || totalEntries > MAX_ENTRIES ||
      totalEntries === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff ||
      centralOffset + centralSize > eocd) throw new Error('Multi-disk, ZIP64 or oversized modpacks are not supported');
  const entries = new Map(), lowerEntries = new Map();
  let cursor = centralOffset, totalUncompressed = 0;
  for (let index = 0; index < totalEntries; index++) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error('Modpack ZIP directory is corrupt');
    }
    const madeBy = buffer.readUInt16LE(cursor + 4);
    const flags = buffer.readUInt16LE(cursor + 8);
    const method = buffer.readUInt16LE(cursor + 10);
    const crc = buffer.readUInt32LE(cursor + 16);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const startDisk = buffer.readUInt16LE(cursor + 34);
    const externalAttrs = buffer.readUInt32LE(cursor + 38);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const end = cursor + 46 + nameLength + extraLength + commentLength;
    if (end > buffer.length || startDisk !== 0 || (flags & 1) || ![0, 8].includes(method) ||
        compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff ||
        uncompressedSize > MAX_ENTRY_BYTES) throw new Error('Modpack contains an unsupported or oversized ZIP entry');
    const nameBytes = buffer.subarray(cursor + 46, cursor + 46 + nameLength);
    const rawName = nameBytes.toString('utf8');
    const directory = rawName.endsWith('/');
    const name = directory ? rawName.slice(0, -1) : rawName;
    if (!name) { cursor = end; continue; }
    safeRelative(name);
    const unixMode = madeBy >> 8 === 3 ? (externalAttrs >>> 16) & 0xffff : 0;
    if ((unixMode & 0xf000) === 0xa000) throw new Error('Modpack ZIP symbolic links are not allowed');
    const collisionKey = name.toLowerCase();
    if (lowerEntries.has(collisionKey)) throw new Error('Modpack contains duplicate ZIP paths');
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_TOTAL_BYTES) throw new Error('Modpack expands beyond the allowed size limit');
    const entry = { name, flags, method, crc, compressedSize, uncompressedSize, localOffset, directory };
    entries.set(name, entry);
    lowerEntries.set(collisionKey, entry);
    cursor = end;
  }
  for (const [name, entry] of entries) {
    const parentParts = name.split('/');
    parentParts.pop();
    let parent = '';
    for (const part of parentParts) {
      parent = parent ? parent + '/' + part : part;
      const parentEntry = lowerEntries.get(parent.toLowerCase());
      if (parentEntry && !parentEntry.directory) throw new Error('Modpack ZIP path has a file/directory collision');
    }
    if (!entry.directory && [...lowerEntries.keys()].some(other => other.startsWith((name + '/').toLowerCase()))) {
      throw new Error('Modpack ZIP path has a file/directory collision');
    }
  }
  return entries;
}

function readZipEntry(buffer, entry) {
  const offset = entry.localOffset;
  if (offset + 30 > buffer.length || buffer.readUInt32LE(offset) !== 0x04034b50) {
    throw new Error('Modpack ZIP entry header is corrupt');
  }
  const localFlags = buffer.readUInt16LE(offset + 6);
  const localMethod = buffer.readUInt16LE(offset + 8);
  const nameLength = buffer.readUInt16LE(offset + 26);
  const extraLength = buffer.readUInt16LE(offset + 28);
  const localName = buffer.subarray(offset + 30, offset + 30 + nameLength).toString('utf8');
  if (localName !== entry.name || localMethod !== entry.method || (localFlags & 1)) throw new Error('Modpack ZIP local and central headers do not match');
  const start = offset + 30 + nameLength + extraLength;
  const end = start + entry.compressedSize;
  if (end > buffer.length) throw new Error('Modpack ZIP entry data is truncated');
  const compressed = buffer.subarray(start, end);
  const output = entry.method === 0 ? Buffer.from(compressed) : inflateRawSync(compressed, { maxOutputLength: MAX_ENTRY_BYTES });
  if (output.length !== entry.uncompressedSize || crc32(output) !== entry.crc) {
    throw new Error('Modpack ZIP entry integrity check failed: ' + entry.name);
  }
  return output;
}

async function loadArchive(instanceDirectory, archiveFilename, expectedSha512) {
  if (typeof instanceDirectory !== 'string' || !path.isAbsolute(instanceDirectory) ||
      typeof archiveFilename !== 'string' || path.basename(archiveFilename) !== archiveFilename ||
      !archiveFilename.toLowerCase().endsWith('.mrpack')) throw new Error('Invalid modpack archive request');
  const root = path.resolve(instanceDirectory);
  const directory = path.join(root, 'modpacks');
  const directoryInfo = await lstat(directory);
  if (directoryInfo.isSymbolicLink() || !directoryInfo.isDirectory()) throw new Error('Modpack directory is unsafe');
  const archivePath = path.join(directory, archiveFilename);
  const info = await lstat(archivePath);
  if (info.isSymbolicLink() || !info.isFile() || info.size <= 0 || info.size > MAX_ARCHIVE_BYTES) {
    throw new Error('Modpack archive is missing or exceeds the supported size limit');
  }
  if (typeof expectedSha512 !== 'string' || !/^[a-f0-9]{128}$/i.test(expectedSha512)) throw new Error('A verified modpack archive SHA-512 is required');
  const buffer = await readFile(archivePath);
  if (createHash('sha512').update(buffer).digest('hex') !== expectedSha512.toLowerCase()) throw new Error('Modpack archive SHA-512 verification failed');
  const entries = parseZip(buffer);
  const manifestEntry = entries.get('modrinth.index.json');
  if (!manifestEntry || manifestEntry.directory || manifestEntry.uncompressedSize > 2 * 1024 * 1024) {
    throw new Error('This archive does not contain a valid Modrinth modpack manifest');
  }
  let manifest;
  try { manifest = JSON.parse(readZipEntry(buffer, manifestEntry).toString('utf8')); }
  catch (error) { throw new Error('Modrinth modpack manifest is invalid: ' + error.message); }
  validateManifest(manifest);
  return { root, archivePath, buffer, entries, manifest };
}

function validateManifest(manifest) {
  if (!manifest || manifest.formatVersion !== 1 || manifest.game !== 'minecraft' ||
      !manifest.dependencies || typeof manifest.dependencies !== 'object' ||
      typeof manifest.dependencies.minecraft !== 'string' ||
      !Array.isArray(manifest.files) || manifest.files.length > 2000 ||
      typeof manifest.overrides !== 'string') {
    throw new Error('Unsupported or invalid Modrinth modpack manifest');
  }
  const seen = new Set();
  for (const file of manifest.files) {
    safeRelative(file?.path);
    if (seen.has(file.path) || !file?.hashes || !/^[a-f0-9]{40}$/i.test(file.hashes.sha1 || '') ||
        !Array.isArray(file.downloads) || !file.downloads.length ||
        !['required', 'optional', 'unsupported'].includes(file.env?.client || 'required')) {
      throw new Error('Modrinth modpack has an invalid or duplicate file entry');
    }
    seen.add(file.path);
    const trustedSources = file.downloads.filter(source => {
      try { const url = new URL(source); return url.protocol === 'https:' && !url.username && !url.password && ALLOWED_DOWNLOAD_HOSTS.has(url.hostname); }
      catch { return false; }
    });
    if (!trustedSources.length) throw new Error('Modpack file has no trusted HTTPS download source');
  }
  safeRelative(manifest.overrides);
}

async function ensureSafeDirectory(root, directory) {
  const relative = path.relative(root, directory);
  let current = root;
  for (const part of relative.split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink() || !info.isDirectory()) throw new Error('Modpack destination contains an unsafe path');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      await mkdir(current);
    }
  }
}

async function downloadMetadata(file, fetchImpl) {
  const source = file.downloads.find(value => { try { return ALLOWED_DOWNLOAD_HOSTS.has(new URL(value).hostname); } catch { return false; } });
  if (!source) throw new Error('Modpack file has no trusted download source');
  const response = await fetchImpl(source, { method: 'HEAD', redirect: 'follow' });
  const finalUrl = new URL(response.url || source);
  if (!response.ok || finalUrl.protocol !== 'https:' || finalUrl.username || finalUrl.password || !ALLOWED_DOWNLOAD_HOSTS.has(finalUrl.hostname)) {
    throw new Error('Modpack dependency metadata request failed');
  }
  const size = Number(response.headers?.get?.('content-length'));
  if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_ENTRY_BYTES) {
    throw new Error('Modpack dependency has no safe, exact content length: ' + file.path);
  }
  return { type: 'file', path: file.path, url: finalUrl.href, sha1: file.hashes.sha1.toLowerCase(), size };
}

export async function inspectModrinthModpack({ instanceDirectory, archiveFilename, expectedSha512 } = {}) {
  const { manifest } = await loadArchive(instanceDirectory, archiveFilename, expectedSha512);
  return {
    name: String(manifest.name || archiveFilename).slice(0, 160),
    versionId: String(manifest.versionId || '').slice(0, 128),
    gameVersion: manifest.dependencies.minecraft,
    dependencies: manifest.dependencies,
    files: manifest.files.map(file => ({ path: file.path, env: file.env || { client: 'required' } })),
    requiredFiles: manifest.files.filter(file => (file.env?.client || 'required') === 'required').length,
    optionalFiles: manifest.files.filter(file => file.env?.client === 'optional').length,
    overrides: manifest.overrides
  };
}

export async function installModrinthModpack({
  instanceDirectory, archiveFilename, expectedGameVersion, expectedSha512, installFiles, fetchImpl = fetch
} = {}) {
  if (typeof installFiles !== 'function') throw new Error('Verified native file installer is unavailable');
  const { root, buffer, entries, manifest } = await loadArchive(instanceDirectory, archiveFilename, expectedSha512);
  if (manifest.dependencies.minecraft !== expectedGameVersion) {
    throw new Error('Modpack Minecraft version changed after inspection');
  }
  const prefix = manifest.overrides + '/';
  const overrides = [...entries.values()].filter(entry => !entry.directory && entry.name.startsWith(prefix));
  const preparedOverrides = overrides.map(entry => ({ relative: safeRelative(entry.name.slice(prefix.length)), data: readZipEntry(buffer, entry) }));
  const required = manifest.files.filter(file => (file.env?.client || 'required') === 'required');
  const downloads = [];
  for (const file of required) downloads.push(await downloadMetadata(file, fetchImpl));
  if (downloads.length) await installFiles({ rootDirectory: root, files: downloads });

  let installedOverrides = 0, skippedOverrides = 0;
  for (const item of preparedOverrides) {
    const relative = item.relative;
    if (!relative) continue;
    const destination = path.resolve(root, ...relative.split('/'));
    const relation = path.relative(root, destination);
    if (!relation || relation.startsWith('..') || path.isAbsolute(relation)) throw new Error('Modpack override escapes the instance');
    await ensureSafeDirectory(root, path.dirname(destination));
    try {
      const info = await lstat(destination);
      if (info.isSymbolicLink() || !info.isFile()) throw new Error('Modpack override destination is unsafe');
      skippedOverrides++;
      continue;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    const data = item.data;
    const temporary = destination + '.vyre-' + process.pid + '.part';
    const handle = await open(temporary, 'wx', 0o600);
    try { await handle.writeFile(data); await handle.close(); }
    catch (error) { await handle.close().catch(() => {}); throw error; }
    await rename(temporary, destination);
    installedOverrides++;
  }
  return {
    name: manifest.name || archiveFilename,
    gameVersion: manifest.dependencies.minecraft,
    loader: manifest.dependencies['fabric-loader'] ? 'Fabric' :
      manifest.dependencies['quilt-loader'] ? 'Quilt' :
      manifest.dependencies.forge ? 'Forge' :
      manifest.dependencies.neoforge ? 'NeoForge' : 'Vanilla',
    downloaded: downloads.length,
    installedOverrides,
    skippedOverrides,
    optionalSkipped: manifest.files.filter(file => file.env?.client === 'optional').length,
    unsupportedSkipped: manifest.files.filter(file => file.env?.client === 'unsupported').length
  };
}


async function loadCurseForgeArchive(instanceDirectory, archiveFilename, expectedSha1) {
  if (typeof instanceDirectory !== 'string' || !path.isAbsolute(instanceDirectory) ||
      typeof archiveFilename !== 'string' || path.basename(archiveFilename) !== archiveFilename ||
      !archiveFilename.toLowerCase().endsWith('.zip')) {
    throw new Error('Invalid CurseForge modpack archive request');
  }
  const root = path.resolve(instanceDirectory);
  const directory = path.join(root, 'modpacks');
  const directoryInfo = await lstat(directory);
  if (directoryInfo.isSymbolicLink() || !directoryInfo.isDirectory()) throw new Error('Modpack directory is unsafe');
  const archivePath = path.join(directory, archiveFilename);
  const info = await lstat(archivePath);
  if (info.isSymbolicLink() || !info.isFile() || info.size <= 0 || info.size > MAX_ARCHIVE_BYTES) {
    throw new Error('CurseForge modpack archive is missing or exceeds the supported size limit');
  }
  if (typeof expectedSha1 !== 'string' || !/^[a-f0-9]{40}$/i.test(expectedSha1)) {
    throw new Error('A verified CurseForge archive SHA-1 is required');
  }
  const buffer = await readFile(archivePath);
  if (createHash('sha1').update(buffer).digest('hex') !== expectedSha1.toLowerCase()) {
    throw new Error('CurseForge modpack archive SHA-1 verification failed');
  }
  const entries = parseZip(buffer);
  const manifestEntry = entries.get('manifest.json');
  if (!manifestEntry || manifestEntry.directory || manifestEntry.uncompressedSize > 2 * 1024 * 1024) {
    throw new Error('This ZIP does not contain a valid CurseForge manifest.json');
  }
  let manifest;
  try { manifest = JSON.parse(readZipEntry(buffer, manifestEntry).toString('utf8')); }
  catch (error) { throw new Error('CurseForge modpack manifest is invalid: ' + error.message); }
  validateCurseForgeManifest(manifest);
  return { root, archivePath, entries, manifest };
}

function validateCurseForgeManifest(manifest) {
  if (!manifest || manifest.manifestType !== 'minecraftModpack' || manifest.manifestVersion !== 1 ||
      typeof manifest.name !== 'string' || !manifest.name.trim() ||
      !manifest.minecraft || typeof manifest.minecraft.version !== 'string' ||
      !Array.isArray(manifest.files) || manifest.files.length > 2000 ||
      (manifest.overrides !== undefined && typeof manifest.overrides !== 'string')) {
    throw new Error('Unsupported or invalid CurseForge modpack manifest');
  }
  const seen = new Set();
  for (const file of manifest.files) {
    if (!Number.isSafeInteger(file?.projectID) || file.projectID <= 0 ||
        !Number.isSafeInteger(file?.fileID) || file.fileID <= 0 ||
        (file.required !== undefined && typeof file.required !== 'boolean')) {
      throw new Error('CurseForge modpack contains an invalid project/file reference');
    }
    const key = file.projectID + ':' + file.fileID;
    if (seen.has(key)) throw new Error('CurseForge modpack contains duplicate file references');
    seen.add(key);
  }
  const loaders = manifest.minecraft.modLoaders || [];
  if (!Array.isArray(loaders) || loaders.length > 8 ||
      loaders.some(item => typeof item?.id !== 'string' || !/^(forge|fabric|quilt|neoforge)-[0-9A-Za-z.+_-]{1,100}$/i.test(item.id))) {
    throw new Error('CurseForge modpack contains invalid loader metadata');
  }
  if (manifest.overrides) safeRelative(manifest.overrides);
}

export async function inspectCurseForgeModpack({ instanceDirectory, archiveFilename, expectedSha1 } = {}) {
  const { manifest } = await loadCurseForgeArchive(instanceDirectory, archiveFilename, expectedSha1);
  const primary = (manifest.minecraft.modLoaders || []).filter(item => item.primary);
  if (primary.length > 1) throw new Error('CurseForge modpack declares multiple primary loaders');
  const loaderId = primary[0]?.id || (manifest.minecraft.modLoaders || [])[0]?.id || '';
  const loader = loaderId ? loaderId.split('-')[0].toLowerCase() : 'vanilla';
  return {
    name: manifest.name.slice(0, 160),
    version: String(manifest.version || '').slice(0, 128),
    gameVersion: manifest.minecraft.version,
    loader,
    loaderVersion: loaderId ? loaderId.slice(loader.indexOf('-') + 1) : '',
    requiredFiles: manifest.files.filter(file => file.required !== false).length,
    optionalFiles: manifest.files.filter(file => file.required === false).length,
    files: manifest.files.map(file => ({ projectID: file.projectID, fileID: file.fileID, required: file.required !== false })),
    overrides: manifest.overrides || 'overrides'
  };
}
