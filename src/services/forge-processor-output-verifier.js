import path from 'node:path';
import { lstat } from 'node:fs/promises';

function validateRelativePath(value) {
  if (typeof value !== 'string' || !value || value.length > 1024 ||
      value.startsWith('/') || value.includes('\\') || /^[a-z]:/i.test(value) ||
      value.split('/').some(part => !part || part === '.' || part === '..' || /[\u0000-\u001f]/.test(part))) {
    throw new Error('Unsafe Forge processor output path');
  }
  return value;
}

async function assertRealDirectory(directory) {
  const info = await lstat(directory);
  if (info.isSymbolicLink() || !info.isDirectory()) {
    throw new Error('Forge output path contains a symlink or non-directory component');
  }
}

/** Read-only verification of expected outputs; never creates or executes files. */
export async function verifyForgeProcessorOutputs({
  instanceDirectory,
  outputs,
  maxFiles = 200,
  maxFileBytes = 512 * 1024 * 1024
} = {}) {
  if (typeof instanceDirectory !== 'string' || !path.isAbsolute(instanceDirectory) ||
      !Array.isArray(outputs) || outputs.length === 0 || outputs.length > maxFiles ||
      !Number.isSafeInteger(maxFileBytes) || maxFileBytes < 1) {
    throw new Error('A managed instance directory and bounded Forge output list are required');
  }

  const root = path.resolve(instanceDirectory);
  await assertRealDirectory(root);
  const verified = [];
  const seen = new Set();

  for (const output of outputs) {
    const relativePath = validateRelativePath(output?.relativePath);
    if (seen.has(relativePath)) throw new Error('Duplicate Forge processor output path');
    seen.add(relativePath);
    const destination = path.resolve(root, ...relativePath.split('/'));
    const relative = path.relative(root, destination);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new Error('Forge processor output escapes the managed instance');
    }

    let current = root;
    const parts = relativePath.split('/');
    for (const part of parts.slice(0, -1)) {
      current = path.join(current, part);
      await assertRealDirectory(current);
    }

    const info = await lstat(destination);
    if (info.isSymbolicLink() || !info.isFile() || info.size < 1 || info.size > maxFileBytes) {
      throw new Error('Forge processor output is missing, not a regular file, or outside size limits: ' + relativePath);
    }
    if (output.minimumSize !== undefined &&
        (!Number.isSafeInteger(output.minimumSize) || output.minimumSize < 1 || info.size < output.minimumSize)) {
      throw new Error('Forge processor output is smaller than its required minimum: ' + relativePath);
    }
    if (output.maximumSize !== undefined &&
        (!Number.isSafeInteger(output.maximumSize) || output.maximumSize < 1 || info.size > output.maximumSize)) {
      throw new Error('Forge processor output exceeds its required maximum: ' + relativePath);
    }
    verified.push({ relativePath, size: info.size });
  }

  return { verified: true, count: verified.length, files: verified };
}
