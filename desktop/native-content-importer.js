import { lstat, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const TARGETS = Object.freeze({
  mods: new Set(['.jar']),
  resourcepacks: new Set(['.zip']),
  shaderpacks: new Set(['.zip'])
});

export async function importLocalContent({ instanceDirectory, targetDirectory, files } = {}) {
  if (typeof instanceDirectory !== 'string' || !path.isAbsolute(instanceDirectory) ||
      !Object.hasOwn(TARGETS, targetDirectory) || !Array.isArray(files) ||
      files.length < 1 || files.length > 20) {
    throw new Error('Invalid local content import request');
  }
  const root = path.resolve(instanceDirectory);
  const rootInfo = await lstat(root);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) throw new Error('Minecraft instance directory is unsafe');
  const directory = path.join(root, targetDirectory);
  try {
    const info = await lstat(directory);
    if (info.isSymbolicLink() || !info.isDirectory()) throw new Error('Content destination is unsafe');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    await mkdir(directory);
  }
  const names = new Set();
  const prepared = files.map(file => {
    if (!file || typeof file.filename !== 'string' ||
        file.filename !== path.basename(file.filename) || file.filename.startsWith('.') ||
        !/^[A-Za-z0-9][A-Za-z0-9._ ()+-]{0,179}$/.test(file.filename) ||
        !TARGETS[targetDirectory].has(path.extname(file.filename).toLowerCase()) ||
        typeof file.base64 !== 'string' || file.base64.length > 180 * 1024 * 1024 ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(file.base64)) {
      throw new Error('Invalid file name, format or file data');
    }
    if (names.has(file.filename.toLowerCase())) throw new Error('Duplicate imported filename');
    names.add(file.filename.toLowerCase());
    const bytes = Buffer.from(file.base64, 'base64');
    if (!bytes.length || bytes.length > 128 * 1024 * 1024) throw new Error('Each imported file must be under 128 MB');
    return { filename: file.filename, bytes };
  });
  const written = [];
  for (const file of prepared) {
    const destination = path.join(directory, file.filename);
    await writeFile(destination, file.bytes, { flag: 'wx', mode: 0o600 });
    written.push(file.filename);
  }
  return { targetDirectory, imported: written.length, files: written };
}
