const COORDINATE = /^[A-Za-z0-9_.+-]+:[A-Za-z0-9_.+-]+:[A-Za-z0-9_.+-]+(?::[A-Za-z0-9_.+-]+)?$/;

function validateCoordinate(value, label) {
  if (typeof value !== 'string' || !COORDINATE.test(value)) {
    throw new Error('Invalid Forge processor ' + label + ' coordinate');
  }
  return value;
}

/**
 * Build a descriptive client/server processor plan. This deliberately does not
 * spawn Java or execute installer-provided commands.
 */
export function createForgeProcessorPlan(profile, { side = 'client' } = {}) {
  if (!profile || profile.installProfileValidated !== true ||
      !Array.isArray(profile.processors) || !profile.data ||
      typeof profile.data !== 'object' || Array.isArray(profile.data)) {
    throw new Error('A validated Forge installer profile is required');
  }
  if (!['client', 'server'].includes(side)) throw new Error('Invalid Forge processor side');

  const values = {};
  for (const [key, entry] of Object.entries(profile.data)) {
    if (!/^[A-Z][A-Z0-9_]{0,63}$/.test(key) || !entry ||
        !['client', 'server'].includes(entry.side) || typeof entry.value !== 'string') {
      throw new Error('Invalid Forge processor data entry: ' + key);
    }
    if (entry.side === side) values[key] = entry.value;
  }
  values.SIDE = side;
  const deferredVariables = new Set(['ROOT', 'LIBRARY_DIR', 'MINECRAFT_JAR', 'INSTALLER']);

  const requiredCoordinates = new Set();
  const steps = [];
  for (const processor of profile.processors) {
    if (!processor.sides.includes(side)) continue;
    const jar = validateCoordinate(processor.jar, 'tool');
    const classpath = processor.classpath.map(value => validateCoordinate(value, 'classpath'));
    requiredCoordinates.add(jar);
    for (const coordinate of classpath) requiredCoordinates.add(coordinate);
    const args = processor.args.map(argument => {
      if (typeof argument !== 'string' || argument.length > 4096) {
        throw new Error('Invalid Forge processor argument');
      }
      const expanded = argument.replace(/\\{([A-Z][A-Z0-9_]{0,63})\\}/g, (token, key) => {
        if (deferredVariables.has(key)) return token;
        if (!Object.hasOwn(values, key)) throw new Error('Unresolved Forge processor variable: ' + key);
        return values[key];
      });
      for (const match of expanded.matchAll(/\\{([A-Z][A-Z0-9_]{0,63})\\}/g)) {
        if (!deferredVariables.has(match[1])) throw new Error('Unresolved Forge processor variable: ' + match[1]);
      }
      return expanded;
    });
    steps.push({ jar, classpath, args, executionEnabled: false });
  }
  return {
    side,
    steps,
    requiredCoordinates: [...requiredCoordinates],
    executable: false,
    note: 'Plan only. Forge processor commands are not executed.'
  };
}
