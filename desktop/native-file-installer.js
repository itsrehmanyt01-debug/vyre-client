import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { chmod, lstat, mkdir, rename, rm, symlink } from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const SHA1 = /^[a-f0-9]{40}$/i;

function safeRelativePath(value) {
  if (typeof value !== 'string' || !value || value.includes('\\') || value.startsWith('/') ||
      value.split('/').some(part => !part || part === '.' || part === '..') ||
      /^[a-z]:/i.test(value)) {
    throw new Error('Unsafe native install path');
  }
  return value;
}

function withinRoot(root, relative) {
  const target = path.resolve(root, ...safeRelativePath(relative).split('/'));
  const relation = path.relative(root, target);
  if (!relation || relation.startsWith('..') || path.isAbsolute(relation)) {
    throw new Error('Native install path escapes its destination');
  }
  return target;
}

async function ensureSafeDirectory(root, directory) {
  const relative = path.relative(root, directory);
  let current = root;
  for (const part of relative.split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink() || !info.isDirectory()) throw new Error('Install destination contains an unsafe path component');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      await mkdir(current);
    }
  }
}

function validateFile(file) {
  if (!file || file.type !== 'file' || typeof file.url !== 'string' ||
      !/^https:\/\//i.test(file.url) || !SHA1.test(file.sha1 || '') ||
      !Number.isSafeInteger(file.size) || file.size < 0) {
    throw new Error('Invalid verified native download entry');
  }
  safeRelativePath(file.path);
}

async function installOne(root, file, { fetchImpl, signal, onProgress }) {
  validateFile(file);
  const destination = withinRoot(root, file.path);
  await ensureSafeDirectory(root, path.dirname(destination));
  try {
    const info = await lstat(destination);
    if (info.isSymbolicLink() || !info.isFile()) throw new Error('Install destination is not a regular file');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const temporary = `${destination}.vyre-${process.pid}.part`;
  await rm(temporary, { force: true });
  const response = await fetchImpl(file.url, { signal, redirect: 'follow' });
  if (!response.ok || !/^https:\/\//i.test(response.url || file.url) || !response.body) {
    throw new Error(`Native download failed for ${file.path} (${response.status})`);
  }
  const declaredLength = Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > 0 && declaredLength !== file.size) {
    throw new Error(`Native download size mismatch for ${file.path}`);
  }

  const hash = createHash('sha1');
  let bytes = 0;
  const meter = new Transform({
    transform(chunk, encoding, callback) {
      bytes += chunk.length;
      if (bytes > file.size) return callback(new Error(`Native download exceeded expected size for ${file.path}`));
      hash.update(chunk);
      onProgress?.({ path: file.path, downloaded: bytes, total: file.size });
      callback(null, chunk);
    }
  });
  try {
    await pipeline(Readable.fromWeb(response.body), meter, createWriteStream(temporary, { flags: 'wx' }), { signal });
    if (bytes !== file.size) throw new Error(`Native download size mismatch for ${file.path}`);
    if (hash.digest('hex') !== file.sha1.toLowerCase()) throw new Error(`Native download SHA-1 mismatch for ${file.path}`);
    await rename(temporary, destination);
    if (file.executable) await chmod(destination, 0o755);
    return { path: file.path, size: bytes, verified: true };
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

/**
 * Download verified Mojang runtime files into an isolated directory.
 * Existing files are replaced atomically only after size and SHA-1 verification.
 */
export async function installVerifiedNativeFiles({ rootDirectory, files, fetchImpl = fetch, signal, onProgress } = {}) {
  if (typeof rootDirectory !== 'string' || !path.isAbsolute(rootDirectory) || !Array.isArray(files)) {
    throw new Error('An absolute native install directory and file list are required');
  }
  const root = path.resolve(rootDirectory);
  await mkdir(root, { recursive: true });
  const rootInfo = await lstat(root);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) throw new Error('Native install root must be a real directory');

  const fileEntries = files.filter(entry => entry?.type === 'file');
  const linkEntries = files.filter(entry => entry?.type === 'link');
  const directoryEntries = files.filter(entry => entry?.type === 'directory');
  const seen = new Set();
  for (const entry of files) {
    safeRelativePath(entry?.path);
    if (seen.has(entry.path)) throw new Error(`Duplicate native install path: ${entry.path}`);
    seen.add(entry.path);
    if (!['file', 'directory', 'link'].includes(entry.type)) throw new Error('Unsupported native install entry type');
    if (entry.type === 'link') {
      safeRelativePath(entry.target);
      const target = path.resolve(root, path.dirname(entry.path), ...entry.target.split('/'));
      const relation = path.relative(root, target);
      if (relation.startsWith('..') || path.isAbsolute(relation)) throw new Error('Native symbolic link escapes its install root');
    }
  }

  const results = [];
  for (const entry of directoryEntries) {
    const destination = withinRoot(root, entry.path);
    await ensureSafeDirectory(root, destination);
  }
  for (const entry of fileEntries) results.push(await installOne(root, entry, { fetchImpl, signal, onProgress }));
  for (const entry of linkEntries) {
    const destination = withinRoot(root, entry.path);
    await ensureSafeDirectory(root, path.dirname(destination));
    const target = path.resolve(path.dirname(destination), ...entry.target.split('/'));
    const relativeTarget = path.relative(path.dirname(destination), target);
    await rm(destination, { force: true });
    await symlink(relativeTarget, destination);
    results.push({ path: entry.path, type: 'link', installed: true });
  }
  return { rootDirectory: root, installed: results.length, files: results };
}

export function resolveJavaExecutable(runtimeDirectory, platform = process.platform) {
  const pathApi = platform === 'win32' ? path.win32 : path.posix;
  if (typeof runtimeDirectory !== 'string' || !pathApi.isAbsolute(runtimeDirectory)) {
    throw new Error('An absolute Java runtime directory is required');
  }
  return pathApi.join(runtimeDirectory, 'bin', platform === 'win32' ? 'java.exe' : 'java');
}
