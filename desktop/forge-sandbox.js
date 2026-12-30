import { spawn as nodeSpawn } from 'node:child_process';
import { access, constants } from 'node:fs/promises';
import path from 'node:path';

const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000;
const DEFAULT_MAX_MEMORY_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_TIMEOUT_MS = 10 * 60 * 1000;
const MAX_MEMORY_BYTES = 4 * 1024 * 1024 * 1024;

/**
 * Fail-closed Forge processor isolation capability check.
 *
 * Linux execution is deliberately not enabled by this module yet: bubblewrap
 * availability alone does not prove that the host kernel, mount namespace,
 * runtime mounts, writable output allowlist and resource controller are all
 * configured correctly. Windows requires a native AppContainer/restricted-token
 * helper; Job Objects alone are not a filesystem/network sandbox.
 */
export async function inspectForgeSandboxCapability({
  platform = process.platform,
  executablePath = null,
  accessImpl = access
} = {}) {
  if (platform === 'linux') {
    let bubblewrapAvailable = false;
    try {
      await accessImpl('/usr/bin/bwrap', constants.X_OK);
      bubblewrapAvailable = true;
    } catch {
      try {
        await accessImpl('/bin/bwrap', constants.X_OK);
        bubblewrapAvailable = true;
      } catch { /* fail closed */ }
    }
    return {
      platform,
      available: false,
      backend: bubblewrapAvailable ? 'bubblewrap-detected-not-qualified' : null,
      reason: bubblewrapAvailable
        ? 'bubblewrap exists, but the complete mount, network and resource policy has not been qualified; processor execution remains disabled'
        : 'bubblewrap is not installed; processor execution remains disabled'
    };
  }
  if (platform === 'win32') {
    return {
      platform,
      available: false,
      backend: null,
      reason: 'The VYRE AppContainer/restricted-token native sandbox helper is not installed; Job Objects alone are insufficient'
    };
  }
  return {
    platform,
    available: false,
    backend: null,
    reason: 'No audited Forge processor sandbox backend exists for this platform'
  };
}

/** Validate resource limits for the future audited sandbox runner. */
export function validateForgeSandboxLimits({
  timeoutMs = DEFAULT_TIMEOUT_MS,
  memoryBytes = DEFAULT_MAX_MEMORY_BYTES
} = {}) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > MAX_TIMEOUT_MS) {
    throw new Error('Forge sandbox timeout must be between 1000ms and 10 minutes');
  }
  if (!Number.isSafeInteger(memoryBytes) || memoryBytes < 256 * 1024 * 1024 ||
      memoryBytes > MAX_MEMORY_BYTES) {
    throw new Error('Forge sandbox memory limit must be between 256MiB and 4GiB');
  }
  return { timeoutMs, memoryBytes };
}

/**
 * The only supported policy at this milestone is an explicit refusal to run.
 * Keeping this API fail-closed prevents callers from accidentally falling back
 * to an unsandboxed Java process.
 */
export async function runForgeProcessorInSandbox() {
  const capability = await inspectForgeSandboxCapability();
  throw new Error('Forge processor execution is blocked: ' + capability.reason);
}

export const FORGE_SANDBOX_LIMITS = Object.freeze({
  defaultTimeoutMs: DEFAULT_TIMEOUT_MS,
  maxTimeoutMs: MAX_TIMEOUT_MS,
  defaultMemoryBytes: DEFAULT_MAX_MEMORY_BYTES,
  maxMemoryBytes: MAX_MEMORY_BYTES
});
