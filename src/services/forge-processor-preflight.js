const OUTPUT_FLAGS = new Set(['--output', '--output-file', '--out']);
const TASK_FLAGS = new Set(['--task', '--operation']);

function safeDisplay(value) {
  return String(value).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 240);
}

/**
 * Produce a read-only review report for untrusted Forge installer processors.
 * This is deliberately not an executor and never marks an operation safe to run.
 */
export function createForgeProcessorPreflight(processorPlan) {
  if (!processorPlan || processorPlan.executable !== false ||
      !Array.isArray(processorPlan.steps) || processorPlan.steps.length > 200) {
    throw new Error('A non-executable Forge processor plan is required');
  }

  const operations = processorPlan.steps.map((step, index) => {
    if (!step || step.executionEnabled !== false ||
        typeof step.jar !== 'string' ||
        !Array.isArray(step.classpath) || !Array.isArray(step.args) ||
        step.args.length > 500 || step.args.some(arg => typeof arg !== 'string' || arg.length > 4096)) {
      throw new Error('Invalid Forge processor step in preflight');
    }

    let task = null;
    const outputs = [];
    for (let i = 0; i < step.args.length; i += 1) {
      const flag = step.args[i];
      const value = step.args[i + 1];
      if (TASK_FLAGS.has(flag) && typeof value === 'string') task = safeDisplay(value);
      if (OUTPUT_FLAGS.has(flag) && typeof value === 'string') outputs.push(safeDisplay(value));
    }

    return {
      index,
      tool: step.jar,
      task,
      outputs,
      argumentCount: step.args.length,
      status: 'blocked',
      reason: 'Installer-provided processor code and arguments are untrusted; no sandboxed executor is enabled.'
    };
  });

  return {
    reviewed: true,
    executable: false,
    operationCount: operations.length,
    blockedCount: operations.length,
    operations,
    summary: operations.length
      ? 'All Forge processor operations remain blocked pending an audited, sandboxed executor.'
      : 'No Forge processor operations were declared.',
  };
}
