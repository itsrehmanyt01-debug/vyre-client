import { createHash } from 'node:crypto';
import { lstat, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';

function safeRelative(value) {
  if (typeof value !== 'string' || !value || value.includes('\\') || value.startsWith('/') ||
      /^[a-z]:/i.test(value) || value.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new Error('Unsafe Forge processor verification path');
  }
  return value;
}

async function inspectRegularFile(root, relativePath) {
  safeRelative(relativePath);
  const target = path.resolve(root, ...relativePath.split('/'));
  const relation = path.relative(root, target);
  if (!relation || relation.startsWith('..') || path.isAbsolute(relation)) {
    throw new Error('Forge processor path escapes its instance');
  }
  let current = root;
  const parts = relativePath.split('/');
  for (let index = 0; index < parts.length; index += 1) {
    current = path.join(current, parts[index]);
    let info;
    try { info = await lstat(current); }
    catch (error) {
      if (error.code === 'ENOENT') return { path: relativePath, exists: false };
      throw error;
    }
    if (info.isSymbolicLink()) throw new Error('Forge processor path contains a symbolic link');
    if (index < parts.length - 1 && !info.isDirectory()) {
      throw new Error('Forge processor parent path is not a directory');
    }
    if (index === parts.length - 1) {
      if (!info.isFile()) throw new Error('Forge processor input is not a regular file');
      const canonicalRoot = await realpath(root);
      const canonicalTarget = await realpath(target);
      const canonicalRelation = path.relative(canonicalRoot, canonicalTarget);
      if (!canonicalRelation || canonicalRelation.startsWith('..') || path.isAbsolute(canonicalRelation)) {
        throw new Error('Forge processor file resolves outside its instance');
      }
      const bytes = await readFile(target);
      return {
        path: relativePath,
        exists: true,
        size: info.size,
        sha1: createHash('sha1').update(bytes).digest('hex')
      };
    }
  }
  return { path: relativePath, exists: false };
}

async function inspectOutputTarget(root, relativePath) {
  safeRelative(relativePath);
  const target = path.resolve(root, ...relativePath.split('/'));
  const relation = path.relative(root, target);
  if (!relation || relation.startsWith('..') || path.isAbsolute(relation)) {
    throw new Error('Forge processor output escapes its instance');
  }
  let current = root;
  const parts = relativePath.split('/');
  for (let index = 0; index < parts.length - 1; index += 1) {
    current = path.join(current, parts[index]);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink() || !info.isDirectory()) throw new Error('Forge processor output parent is unsafe');
    } catch (error) {
      if (error.code === 'ENOENT') return { path: relativePath, parentExists: false, exists: false };
      throw error;
    }
  }
  try {
    const info = await lstat(target);
    if (info.isSymbolicLink() || !info.isFile()) throw new Error('Forge processor output target is unsafe');
    return { path: relativePath, parentExists: true, exists: true, size: info.size };
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return { path: relativePath, parentExists: true, exists: false };
  }
}

/** Inspect Forge processor inputs and output destinations; never runs installer code. */
export async function verifyForgeProcessorInputs({ instanceDirectory, manifest } = {}) {
  if (typeof instanceDirectory !== 'string' || !path.isAbsolute(instanceDirectory) ||
      !manifest || manifest.executable !== false || !Array.isArray(manifest.steps) ||
      manifest.steps.length > 200) {
    throw new Error('A managed instance directory and non-executable Forge path manifest are required');
  }
  const root = path.resolve(instanceDirectory);
  const rootInfo = await lstat(root);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) {
    throw new Error('Forge processor instance root must be a real directory');
  }

  const steps = [];
  for (const step of manifest.steps) {
    if (!step || step.executionEnabled !== false || !Array.isArray(step.classpath) ||
        !Array.isArray(step.inputs) || !Array.isArray(step.outputs) ||
        typeof step.toolPath !== 'string') {
      throw new Error('Invalid non-executable Forge processor manifest step');
    }
    const requiredPaths = [...new Set([step.toolPath, ...step.classpath, ...step.inputs.map(item => item?.relativePath)])];
    const files = [];
    for (const relativePath of requiredPaths) files.push(await inspectRegularFile(root, relativePath));
    const outputs = [];
    for (const output of step.outputs) outputs.push(await inspectOutputTarget(root, output?.relativePath));
    steps.push({
      toolPath: step.toolPath,
      files,
      outputs,
      ready: files.every(file => file.exists) && outputs.every(output => output.parentExists && !output.exists),
      executionEnabled: false
    });
  }
  const missing = steps.flatMap(step => step.files.filter(file => !file.exists).map(file => file.path));
  const outputIssues = steps.flatMap(step => step.outputs
    .filter(output => !output.parentExists || output.exists)
    .map(output => ({ path: output.path, reason: output.exists ? 'already-exists' : 'parent-missing' })));
  return {
    verified: true,
    executable: false,
    ready: steps.every(step => step.ready),
    steps,
    missing: [...new Set(missing)],
    outputIssues,
    note: 'Existence, regular-file type, size and SHA-1 were inspected locally. No processor was executed; hashes are observations, not trusted expected checksums.'
  };
}
