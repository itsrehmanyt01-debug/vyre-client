import { spawn as nodeSpawn } from 'node:child_process';
import { lstat, readFile, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { extractNativeArchive } from './native-archive.js';

const MAX_STEPS = 200;
const MAX_OUTPUT_BYTES = 512 * 1024 * 1024;
const MAX_LOG_CHARS = 64 * 1024;
const STEP_TIMEOUT_MS = 5 * 60 * 1000;

function safeRelative(value) {
  if (typeof value !== 'string' || !value || value.includes('\\') || value.startsWith('/') ||
      /^[A-Za-z]:/.test(value) || value.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new Error('Unsafe Forge processor path');
  }
  return value;
}

function within(root, target) {
  const relative = path.relative(root, target);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

async function regularFile(root, relative) {
  safeRelative(relative);
  const target = path.resolve(root, ...relative.split('/'));
  if (!within(root, target)) throw new Error('Forge processor path escapes the instance');
  let current = root;
  for (const part of relative.split('/')) {
    current = path.join(current, part);
    const info = await lstat(current);
    if (info.isSymbolicLink()) throw new Error('Forge processor path contains a symbolic link');
    if (current !== target && !info.isDirectory()) throw new Error('Forge processor parent is not a directory');
    if (current === target && !info.isFile()) throw new Error('Forge processor artifact is not a regular file');
  }
  return target;
}

async function readMainClass(jarPath) {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'vyre-forge-manifest-'));
  try {
    await extractNativeArchive({
      archivePath: jarPath,
      outputDirectory: temp,
      includes: ['META-INF/MANIFEST.MF'],
      maxArchiveBytes: 128 * 1024 * 1024
    });
    const manifest = await readFile(path.join(temp, 'META-INF', 'MANIFEST.MF'), 'utf8');
    const unfolded = manifest.replace(/\r?\n[ \t]/g, '');
    const match = unfolded.match(/^Main-Class:\s*([^\r\n]+)\s*$/im);
    if (!match || !/^[A-Za-z_$][A-Za-z0-9_$.]*$/.test(match[1])) {
      throw new Error('Forge processor JAR has no valid Main-Class manifest entry');
    }
    return match[1];
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

function runJava(spawn, executable, args, cwd, timeoutMs, onLog) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd,
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        PATH: process.env.PATH || '',
        HOME: cwd,
        USERPROFILE: cwd,
        TEMP: os.tmpdir(),
        TMP: os.tmpdir()
      }
    });
    let output = '';
    let settled = false;
    const append = (stream, chunk) => {
      const text = String(chunk);
      output = (output + text).slice(-MAX_LOG_CHARS);
      try { onLog({ stream, text: text.slice(0, 8192) }); } catch {}
    };
    child.stdout?.on('data', chunk => append('stdout', chunk));
    child.stderr?.on('data', chunk => append('stderr', chunk));
    const timer = setTimeout(() => {
      if (settled) return;
      child.kill();
      settled = true;
      reject(new Error('Forge processor exceeded its execution time limit. ' + output.slice(-4000)));
    }, timeoutMs);
    child.once('error', error => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    child.once('close', (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code !== 0) reject(new Error('Forge processor failed (exit ' + code + ', signal ' + (signal || 'none') + '). ' + output.slice(-4000)));
      else resolve({ exitCode: code, signal, output });
    });
  });
}

async function verifyOutputs(root, outputs) {
  for (const output of outputs) {
    const target = await regularFile(root, output.path);
    const info = await lstat(target);
    if (info.size > MAX_OUTPUT_BYTES) throw new Error('Forge processor output exceeds the size limit: ' + output.path);
    const digest = createHash('sha1').update(await readFile(target)).digest('hex');
    if (digest !== output.sha1) throw new Error('Forge processor output SHA-1 mismatch: ' + output.path);
  }
}

/**
 * Runs official Forge installer processors sequentially after the user approves installation.
 * This is NOT an OS sandbox: verified third-party Java code runs with the user's account
 * permissions. The UI must disclose this and request explicit approval before calling.
 */
export async function runForgeProcessors({
  javaExecutable, instanceDirectory, manifest, platform = process.platform,
  spawn = nodeSpawn, timeoutMs = STEP_TIMEOUT_MS, onLog = () => {}
} = {}) {
  if (typeof javaExecutable !== 'string' || !path.isAbsolute(javaExecutable) ||
      !['java', 'java.exe'].includes(path.basename(javaExecutable).toLowerCase()) ||
      typeof instanceDirectory !== 'string' || !path.isAbsolute(instanceDirectory) ||
      !manifest || manifest.executable !== false || !Array.isArray(manifest.steps) ||
      manifest.steps.length > MAX_STEPS || !Number.isSafeInteger(timeoutMs) ||
      timeoutMs < 1000 || timeoutMs > STEP_TIMEOUT_MS) {
    throw new Error('Invalid Forge processor execution request');
  }
  const root = path.resolve(instanceDirectory);
  const rootInfo = await lstat(root);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) throw new Error('Forge instance root must be a real directory');
  const runtimeRoot = path.resolve(path.dirname(path.dirname(javaExecutable)));
  if (!within(runtimeRoot, path.resolve(javaExecutable))) throw new Error('Java runtime path is invalid');
  const results = [];
  for (let index = 0; index < manifest.steps.length; index += 1) {
    const step = manifest.steps[index];
    if (!step || step.executionEnabled !== false || typeof step.toolPath !== 'string' ||
        !Array.isArray(step.classpath) || !Array.isArray(step.arguments) ||
        step.arguments.length > 500 || step.arguments.some(arg => typeof arg !== 'string' || arg.length > 8192) ||
        !Array.isArray(step.outputs) || step.outputs.length > 200) {
      throw new Error('Invalid Forge processor execution step');
    }
    const tool = await regularFile(root, step.toolPath);
    const classpath = [tool];
    for (const relative of step.classpath) classpath.push(await regularFile(root, relative));
    const mainClass = await readMainClass(tool);
    const args = [
      '-Djava.io.tmpdir=' + os.tmpdir(),
      '-cp',
      [...new Set(classpath)].join(platform === 'win32' ? ';' : path.delimiter),
      mainClass,
      ...step.arguments
    ];
    try {
      const result = await runJava(spawn, javaExecutable, args, root, timeoutMs, event => onLog({ step: index + 1, total: manifest.steps.length, ...event }));
      await verifyOutputs(root, step.outputs);
      results.push({ index, exitCode: result.exitCode, outputsVerified: step.outputs.length });
    } catch (error) {
      throw new Error('Forge processor ' + (index + 1) + '/' + manifest.steps.length + ' failed: ' + error.message);
    }
  }
  return { completed: results.length, results, processorsExecuted: true };
}
