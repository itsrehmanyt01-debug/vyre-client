const INSTALLER_TOOLS_ARTIFACTS = new Set([
  'net.minecraftforge:installertools',
  'net.neoforged:installertools'
]);

// Task names documented by the InstallerTools project. Recognition is not
// authorization: every task still requires an audited implementation and OS sandbox.
const KNOWN_INSTALLER_TASKS = new Set([
  'MCP_DATA',
  'CREATE_DIR',
  'CREATE_PARENTS',
  'SRG_TO_MCP',
  'EXTRACT_INHERITANCE',
  'CHAIN_MAPPING',
  'MERGE_MAPPING',
  'DOWNLOAD_MOJMAPS',
  'EXTRACT_FILES',
  'BUNDLER_EXTRACT',
  'PROCESS_MINECRAFT_JAR'
]);

const TASK_FLAGS = new Set(['--task', '--operation']);

export function readForgeProcessorTask(args) {
  if (!Array.isArray(args) || args.length > 500 ||
      args.some(value => typeof value !== 'string' || value.length > 4096)) {
    throw new Error('Invalid Forge processor argument list');
  }
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    const equals = argument.indexOf('=');
    const flag = equals > 0 ? argument.slice(0, equals) : argument;
    if (!TASK_FLAGS.has(flag)) continue;
    const task = equals > 0 ? argument.slice(equals + 1) : args[index + 1];
    return typeof task === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(task) ? task : null;
  }
  return null;
}

/**
 * Identifies known installer task vocabulary for diagnostics only.
 * It deliberately never marks a task executable or safe to run.
 */
export function classifyForgeProcessorTask(toolCoordinate, args) {
  if (typeof toolCoordinate !== 'string' || toolCoordinate.length > 300) {
    throw new Error('Invalid Forge processor tool coordinate');
  }
  const task = readForgeProcessorTask(args);
  const parts = toolCoordinate.split(':');
  const artifactKey = parts.length >= 2 ? parts.slice(0, 2).join(':') : '';
  const knownTool = INSTALLER_TOOLS_ARTIFACTS.has(artifactKey);
  const knownTask = task !== null && KNOWN_INSTALLER_TASKS.has(task);
  return {
    task,
    knownTool,
    knownTask,
    classification: knownTool && knownTask ? 'recognized-installer-task'
      : task ? 'unknown-or-untrusted-task' : 'no-explicit-task',
    executionEnabled: false
  };
}

export const FORGE_INSTALLER_TASK_CATALOG = Object.freeze([...KNOWN_INSTALLER_TASKS]);
