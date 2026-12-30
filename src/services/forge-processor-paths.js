const COORDINATE = /^[A-Za-z0-9_.+-]+:[A-Za-z0-9_.+-]+:[A-Za-z0-9_.+-]+(?::[A-Za-z0-9_.+-]+)?$/;

function coordinatePath(coordinate) {
  if (typeof coordinate !== 'string' || !COORDINATE.test(coordinate)) {
    throw new Error('Invalid Forge processor dependency coordinate');
  }
  const [group, artifact, version, classifier] = coordinate.split(':');
  const filename = artifact + '-' + version + (classifier ? '-' + classifier : '') + '.jar';
  return 'libraries/' + group.split('.').join('/') + '/' + artifact + '/' + version + '/' + filename;
}

function safeRelativePath(value, label) {
  if (typeof value !== 'string' || !value || value.includes('\\') ||
      value.startsWith('/') || /^[a-z]:/i.test(value) ||
      value.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new Error('Unsafe Forge processor ' + label + ' path');
  }
  return value;
}

function resolveRootPath(value, label) {
  if (!value.startsWith('{ROOT}/')) return null;
  return safeRelativePath(value.slice('{ROOT}/'.length), label);
}

/**
 * Resolve the filesystem inputs for a Forge processor plan without executing it.
 * Coordinates become managed libraries paths; ROOT paths are constrained to the
 * instance root. Raw arguments are preserved for later audited task handlers.
 */
export function createForgeProcessorPathManifest(processorPlan, { instanceId, gameVersion } = {}) {
  if (!processorPlan || processorPlan.executable !== false ||
      !Array.isArray(processorPlan.steps) || processorPlan.steps.length > 200 ||
      typeof instanceId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(instanceId) ||
      instanceId === '.' || instanceId === '..' ||
      typeof gameVersion !== 'string' || !/^1\.\d+(?:\.\d+)?$/.test(gameVersion)) {
    throw new Error('A non-executable Forge processor plan and managed instance are required');
  }

  const steps = processorPlan.steps.map((step, index) => {
    if (!step || step.executionEnabled !== false || typeof step.jar !== 'string' ||
        !Array.isArray(step.classpath) || !Array.isArray(step.args) ||
        step.args.some(arg => typeof arg !== 'string' || arg.length > 4096)) {
      throw new Error('Invalid Forge processor step');
    }
    const jarPath = coordinatePath(step.jar);
    const classpath = [...new Set([step.jar, ...step.classpath])].map(coordinatePath);
    const inputs = [];
    const outputs = [];
    for (let i = 0; i < step.args.length; i += 1) {
      const arg = step.args[i];
      const equals = arg.indexOf('=');
      const flag = equals > 0 ? arg.slice(0, equals) : arg;
      const value = equals > 0 ? arg.slice(equals + 1) : step.args[i + 1];
      if (typeof value !== 'string') continue;
      if (['--input', '--input-file', '--in'].includes(flag)) {
        const relativePath = resolveRootPath(value, 'input');
        if (relativePath) inputs.push({ argument: value, relativePath });
      }
      if (['--output', '--output-file', '--out'].includes(flag)) {
        const relativePath = resolveRootPath(value, 'output');
        if (relativePath) outputs.push({ argument: value, relativePath });
      }
    }
    return {
      index,
      toolCoordinate: step.jar,
      toolPath: jarPath,
      classpath,
      inputs,
      outputs,
      arguments: [...step.args],
      executionEnabled: false
    };
  });

  return {
    instanceId,
    gameVersion,
    instanceRoot: 'instances/' + instanceId,
    steps,
    executable: false,
    note: 'Path manifest only. No processor command is executed.'
  };
}
