import { spawn as nodeSpawn } from 'node:child_process';
import path from 'node:path';
import { validateNativeProcessId } from '../src/services/native-process.js';

const MAX_RETAINED_PROCESSES = 100;
const STOP_GRACE_MS = 4000;

function isAbsoluteForPlatform(value, platform) {
  return platform === 'win32' ? path.win32.isAbsolute(value) : path.posix.isAbsolute(value);
}

function validateRequest(request, platform = process.platform) {
  if (!request || typeof request !== 'object') throw new Error('Native process request is required');
  if (request.shell !== false) throw new Error('Shell execution is forbidden');
  if (typeof request.executable !== 'string' || !isAbsoluteForPlatform(request.executable, platform)) {
    throw new Error('Java executable must be an absolute path');
  }
  const executableName = (platform === 'win32' ? path.win32.basename(request.executable) : path.posix.basename(request.executable)).toLowerCase();
  if (!['java', 'java.exe', 'javaw.exe'].includes(executableName)) {
    throw new Error('Only a Java runtime executable can be launched by this host');
  }
  if (typeof request.cwd !== 'string' || !isAbsoluteForPlatform(request.cwd, platform)) {
    throw new Error('Minecraft working directory must be an absolute path');
  }
  if (!Array.isArray(request.args) || request.args.length === 0 || request.args.length > 4096 ||
      request.args.some(arg => typeof arg !== 'string' || arg.length > 32768 || arg.includes('\0'))) {
    throw new Error('Invalid Minecraft argument vector');
  }
  const environment = {};
  for (const [key, value] of Object.entries(request.environment || {})) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || typeof value !== 'string' || value.includes('\0')) {
      throw new Error(`Invalid process environment entry: ${key}`);
    }
    environment[key] = value;
  }
  return { executable: request.executable, args: [...request.args], cwd: request.cwd, environment };
}

/**
 * Node-side process manager for the desktop native host.
 * The Electron main process (or another trusted native host) owns this class.
 */
export function createMinecraftProcessManager({ spawn = nodeSpawn, platform = process.platform, graceMs = STOP_GRACE_MS, onEvent = () => {} } = {}) {
  const processes = new Map();
  let nextId = 1;

  function emit(record, event) {
    try { onEvent({ processId: record.processId, ...event }); } catch { /* renderer event handlers must not crash the host */ }
  }

  function prune() {
    const exited = [...processes.values()].filter(item => item.state !== 'running');
    while (exited.length > MAX_RETAINED_PROCESSES) processes.delete(exited.shift().processId);
  }

  function getRecord(processId) {
    const id = validateNativeProcessId(processId);
    const record = processes.get(String(id));
    if (!record) throw new Error('Unknown Minecraft process ID');
    return record;
  }

  function start(request) {
    const safe = validateRequest(request, platform);
    const processId = `vyre-${nextId++}`;
    const child = spawn(safe.executable, safe.args, {
      cwd: safe.cwd,
      env: { ...process.env, ...safe.environment },
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    const record = { processId, child, state: 'running', exitCode: null, signal: null, startedAt: Date.now() };
    processes.set(processId, record);
    child.stdout?.on('data', chunk => emit(record, { type: 'stdout', data: String(chunk) }));
    child.stderr?.on('data', chunk => emit(record, { type: 'stderr', data: String(chunk) }));
    child.on('error', error => {
      record.state = 'failed';
      record.error = error.message;
      emit(record, { type: 'error', message: error.message });
      prune();
    });
    child.on('close', (code, signal) => {
      record.state = 'exited';
      record.exitCode = code;
      record.signal = signal;
      record.exitedAt = Date.now();
      emit(record, { type: 'exit', exitCode: code, signal });
      prune();
    });
    return { processId, state: record.state };
  }

  async function stop(processId) {
    const record = getRecord(processId);
    if (record.state !== 'running') return status(processId);
    record.child.kill('SIGTERM');
    await new Promise(resolve => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      };
      record.child.once('close', finish);
      const timer = setTimeout(() => {
        if (record.state === 'running') record.child.kill('SIGKILL');
        finish();
      }, graceMs);
    });
    return status(processId);
  }

  function status(processId) {
    const record = getRecord(processId);
    return {
      processId: record.processId,
      state: record.state,
      exitCode: record.exitCode,
      signal: record.signal,
      error: record.error || null,
      startedAt: record.startedAt,
      exitedAt: record.exitedAt || null
    };
  }

  return { start, stop, status };
}

export { validateRequest as validateNativeHostProcessRequest };
