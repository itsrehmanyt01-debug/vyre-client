const MAX_ARGUMENTS = 4096;
const MAX_ARGUMENT_LENGTH = 32768;

function requiredString(value, name) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`Invalid native process ${name}`);
  if (value.includes('\0')) throw new Error(`Native process ${name} contains a null byte`);
  return value;
}

/**
 * Prepare a shell-free process request for the platform native host.
 * This module validates the request only; it never executes a process.
 */
export function createNativeProcessRequest(launchConfig, options = {}) {
  if (!launchConfig || typeof launchConfig !== 'object') throw new Error('Minecraft launch configuration is required');
  const executable = requiredString(launchConfig.javaExecutable, 'Java executable');
  if (!Array.isArray(launchConfig.args) || launchConfig.args.length === 0 || launchConfig.args.length > MAX_ARGUMENTS) {
    throw new Error('Minecraft process arguments must be a non-empty bounded array');
  }
  const args = launchConfig.args.map((arg, index) => {
    if (typeof arg !== 'string' || arg.length > MAX_ARGUMENT_LENGTH || arg.includes('\0')) {
      throw new Error(`Invalid Minecraft process argument at index ${index}`);
    }
    return arg;
  });
  const cwd = requiredString(options.cwd || options.gameDirectory, 'working directory');
  const environment = {};
  for (const [key, value] of Object.entries(options.environment || {})) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || typeof value !== 'string' || value.includes('\0')) {
      throw new Error(`Invalid native process environment entry: ${key}`);
    }
    environment[key] = value;
  }
  return {
    executable,
    args,
    cwd,
    environment,
    shell: false,
    captureStdout: options.captureStdout !== false,
    captureStderr: options.captureStderr !== false
  };
}

export function validateNativeProcessId(processId) {
  if ((typeof processId !== 'string' && !Number.isSafeInteger(processId)) ||
      String(processId).trim() === '' || String(processId).length > 256) {
    throw new Error('Invalid native Minecraft process ID');
  }
  return processId;
}
