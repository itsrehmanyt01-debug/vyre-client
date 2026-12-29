import { mkdir, lstat, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/;
const MAX_METADATA_BYTES = 10 * 1024 * 1024;

async function ensureDirectory(root, target) {
  const relative = path.relative(root, target);
  let current = root;
  for (const part of relative.split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink() || !info.isDirectory()) throw new Error('Version metadata path contains an unsafe component');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      await mkdir(current);
    }
  }
}

/** Persist the exact resolved Mojang metadata used to build an instance install plan. */
export async function saveMinecraftVersionMetadata({ instanceDirectory, versionId, metadata } = {}) {
  if (typeof instanceDirectory !== 'string' || !path.isAbsolute(instanceDirectory) ||
      typeof versionId !== 'string' || !SAFE_ID.test(versionId) || versionId === '.' || versionId === '..' ||
      !metadata || metadata.id !== versionId || typeof metadata.mainClass !== 'string') {
    throw new Error('Invalid Minecraft version metadata save request');
  }
  const root = path.resolve(instanceDirectory);
  await mkdir(root, { recursive: true });
  const rootInfo = await lstat(root);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) throw new Error('Minecraft instance root must be a real directory');
  const versionDirectory = path.join(root, 'versions', versionId);
  await ensureDirectory(root, versionDirectory);
  const destination = path.join(versionDirectory, `${versionId}.json`);
  const serialized = JSON.stringify(metadata);
  const bytes = Buffer.byteLength(serialized, 'utf8');
  if (bytes > MAX_METADATA_BYTES) throw new Error('Minecraft version metadata exceeds the size limit');
  const temporary = `${destination}.vyre-${process.pid}.part`;
  await rm(temporary, { force: true });
  try {
    await writeFile(temporary, serialized, { encoding: 'utf8', flag: 'wx' });
    await rename(temporary, destination);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
  return { versionId, path: path.relative(root, destination).split(path.sep).join('/'), size: bytes, saved: true };
}
