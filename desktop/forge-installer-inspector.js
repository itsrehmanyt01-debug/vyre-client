import path from 'node:path';
import os from 'node:os';
import { mkdtemp, readFile, lstat, rm } from 'node:fs/promises';
import { extractNativeArchive } from './native-archive.js';

const MAX_FORGE_INSTALLER_BYTES = 64 * 1024 * 1024;
const MAX_PROFILE_JSON_BYTES = 4 * 1024 * 1024;

/** Read only the two JSON metadata entries from a Forge installer JAR. */
export async function inspectForgeInstallerArchive({ archivePath, extractArchive = extractNativeArchive } = {}) {
  if (typeof archivePath !== 'string' || !path.isAbsolute(archivePath)) {
    throw new Error('An absolute Forge installer archive path is required');
  }
  const info = await lstat(archivePath);
  if (info.isSymbolicLink() || !info.isFile() || info.size <= 0 || info.size > MAX_FORGE_INSTALLER_BYTES) {
    throw new Error('Forge installer archive is not a regular file or exceeds the size limit');
  }
  const outputDirectory = await mkdtemp(path.join(os.tmpdir(), 'vyre-forge-inspect-'));
  try {
    await extractArchive({
      archivePath,
      outputDirectory,
      includes: ['install_profile.json', 'version.json'],
      maxArchiveBytes: MAX_FORGE_INSTALLER_BYTES
    });
    const readMetadata = async filename => {
      const filePath = path.join(outputDirectory, filename);
      let fileInfo;
      try { fileInfo = await lstat(filePath); }
      catch { throw new Error('Forge installer is missing valid ' + filename); }
      if (fileInfo.isSymbolicLink() || !fileInfo.isFile() || fileInfo.size <= 0 ||
          fileInfo.size > MAX_PROFILE_JSON_BYTES) {
        throw new Error('Forge installer is missing valid ' + filename);
      }
      let parsed;
      try { parsed = JSON.parse(await readFile(filePath, 'utf8')); }
      catch { throw new Error('Forge installer contains invalid ' + filename); }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Forge installer contains invalid ' + filename);
      }
      return parsed;
    };
    const [installProfile, versionMetadata] = await Promise.all([
      readMetadata('install_profile.json'),
      readMetadata('version.json')
    ]);
    return { installProfile, versionMetadata, inspected: true, processorsExecuted: false };
  } finally {
    await rm(outputDirectory, { recursive: true, force: true });
  }
}
