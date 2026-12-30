import { lstat } from 'node:fs/promises';
import path from 'node:path';

const DEFAULT_MAX_OUTPUT_BYTES = 512 * 1024 * 1024;
const MAX_OUTPUTS = 200;

function validateRelativeOutput(value) {
  if (typeof value !== 'string' || !value || value.length > 1024 ||
      value.includes('\\') || value.startsWith('/') || /^[A-Za-z]:/.test(value)) {
    throw new Error('Forge processor output path must be a safe relative path');
  }
  const parts = value.split('/');
  if (parts.some(part => !part || part === '.' || part === '..' || /[\u0000-\u001f\u007f]/.test(part))) {
    throw new Error('Forge processor output path contains an unsafe component');
  }
  return parts;
}

async function inspectNoSymlinkPath(root, relativePath) {
  const parts = validateRelativeOutput(relativePath);
  let current = root;
  for (let index = 0; index < parts.length; index += 1) {
    current = path.join(current, parts[index]);
    let info;
    try {
      info = await lstat(current);
    } catch (error) {
      if (error.code === 'ENOENT') {
        return { exists: false, path: relativePath };
      }
      throw error;
    }
    if (info.isSymbolicLink()) {
      throw new Error('Forge processor output path contains a symbolic link: ' + relativePath);
    }
    if (index < parts.length - 1 && !info.isDirectory()) {
      throw new Error('Forge processor output parent is not a directory: ' + relativePath);
    }
    if (index === parts.length - 1) {
      if (!info.isFile()) throw new Error('Forge processor output is not a regular file: ' + relativePath);
      return { exists: true, path: relativePath, size: info.size };
    }
  }
  return { exists: false, path: relativePath };
}

/**
 * Verify declared Forge processor outputs after a separately audited operation.
 * This function never creates, modifies, or executes files.
 */
export async function verifyForgeProcessorOutputs({
  instanceDirectory, outputs, maxOutputBytes = DEFAULT_MAX_OUTPUT_BYTES
} = {}) {
  if (typeof instanceDirectory !== 'string' || !path.isAbsolute(instanceDirectory) ||
      !Array.isArray(outputs) || outputs.length > MAX_OUTPUTS ||
      !Number.isSafeInteger(maxOutputBytes) || maxOutputBytes <= 0 ||
      maxOutputBytes > DEFAULT_MAX_OUTPUT_BYTES) {
    throw new Error('A managed instance directory and bounded Forge output list are required');
  }

  const root = path.resolve(instanceDirectory);
  const rootInfo = await lstat(root);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) {
    throw new Error('Forge output root must be a real directory');
  }

  const seen = new Set();
  const verified = [];
  const missing = [];
  for (const output of outputs) {
    const parts = validateRelativeOutput(output);
    const normalized = parts.join('/');
    if (seen.has(normalized)) throw new Error('Duplicate Forge processor output path: ' + normalized);
    seen.add(normalized);
    const result = await inspectNoSymlinkPath(root, normalized);
    if (!result.exists) {
      missing.push(normalized);
      continue;
    }
    if (result.size <= 0 || result.size > maxOutputBytes) {
      throw new Error('Forge processor output has an invalid size: ' + normalized);
    }
    verified.push(result);
  }

  return {
    verified: missing.length === 0,
    outputCount: outputs.length,
    verifiedCount: verified.length,
    missing,
    files: verified,
    note: 'Existence, regular-file type and size verified only; content correctness is not established.'
  };
}
