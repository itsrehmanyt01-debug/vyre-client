import { classifyForgeProcessorTask } from './forge-processor-task-catalog.js';

const OUTPUT_FLAGS = new Set(['--output', '--output-file', '--out']);
const INPUT_FLAGS = new Set(['--input', '--input-file', '--in']);
const TASK_FLAGS = new Set(['--task', '--operation']);

function safeDisplay(value) {
  return String(value).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 240);
}

function inspectOutputTarget(raw) {
  const value = safeDisplay(raw);
  if (!value.startsWith('{ROOT}/')) {
    return { value, scope: 'unresolved', relativePath: null };
  }
  const relativePath = value.slice('{ROOT}/'.length);
  const parts = relativePath.split('/');
  const safe = relativePath.length > 0 && !relativePath.startsWith('/') &&
    !relativePath.includes('\\') && !relativePath.includes('\0') &&
    parts.every(part => part && part !== '.' && part !== '..') &&
    !/[{}]/.test(relativePath);
  return {
    value,
    scope: safe ? 'managed-instance' : 'unsafe',
    relativePath: safe ? relativePath : null
  };
}

/**
 * Produce a read-only review report for untrusted Forge installer processors.
 * Output path inspection is advisory only; no operation is authorized to run.
 */
export function createForgeProcessorPreflight(processorPlan) {
  if (!processorPlan || processorPlan.executable !== false ||
      !Array.isArray(processorPlan.steps) || processorPlan.steps.length > 200) {
    throw new Error('A non-executable Forge processor plan is required');
  }

  const operations = processorPlan.steps.map((step, index) => {
    if (!step || step.executionEnabled !== false ||
        typeof step.jar !== 'string' || step.jar.length > 300 ||
        !Array.isArray(step.classpath) || step.classpath.length > 200 ||
        step.classpath.some(item => typeof item !== 'string' || item.length > 300) ||
        !Array.isArray(step.args) || step.args.length > 500 ||
        step.args.some(arg => typeof arg !== 'string' || arg.length > 4096)) {
      throw new Error('Invalid Forge processor step in preflight');
    }

    const taskClassification = classifyForgeProcessorTask(step.jar, step.args);
    let task = taskClassification.task;
    const inputs = [];
    const outputs = [];
    const outputTargets = [];
    for (let i = 0; i < step.args.length; i += 1) {
      const argument = step.args[i];
      const equalsIndex = argument.indexOf('=');
      const flag = equalsIndex > 0 ? argument.slice(0, equalsIndex) : argument;
      const inlineValue = equalsIndex > 0 ? argument.slice(equalsIndex + 1) : null;
      const value = inlineValue ?? step.args[i + 1];
      if (TASK_FLAGS.has(flag) && typeof value === 'string') task = safeDisplay(value);
      if (INPUT_FLAGS.has(flag) && typeof value === 'string') inputs.push(safeDisplay(value));
      if (OUTPUT_FLAGS.has(flag) && typeof value === 'string') {
        outputs.push(safeDisplay(value));
        outputTargets.push(inspectOutputTarget(value));
      }
    }

    const unsafeOutputCount = outputTargets.filter(target => target.scope === 'unsafe').length;
    const unresolvedOutputCount = outputTargets.filter(target => target.scope === 'unresolved').length;
    return {
      index,
      tool: step.jar,
      classpath: [...step.classpath],
      task,
      taskClassification,
      inputs,
      outputs,
      outputTargets,
      unsafeOutputCount,
      unresolvedOutputCount,
      argumentCount: step.args.length,
      status: 'blocked',
      reason: taskClassification.classification === 'recognized-installer-task'
        ? 'Task name is recognized, but installer-provided JAR execution is still blocked until an audited handler and OS sandbox are available.'
        : 'Processor task is unknown or not explicitly declared; installer-provided code and arguments remain blocked.'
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


/** Format actionable, read-only Forge preflight failures for the installer UI. */
export function describeForgeProcessorVerificationIssues(result) {
  if (!result || result.ready === true) return '';
  const describe = value => String(value).replace(/[\\u0000-\\u001f\\u007f]/g, '').slice(0, 240);
  const details = [];
  const missing = Array.isArray(result.missing) ? result.missing.filter(value => typeof value === 'string') : [];
  if (missing.length) details.push('missing files: ' + missing.map(describe).join(', '));
  const outputIssues = Array.isArray(result.outputIssues) ? result.outputIssues : [];
  for (const issue of outputIssues) {
    if (!issue || typeof issue.path !== 'string') continue;
    const reason = issue.reason === 'parent-missing' ? 'output directory missing'
      : issue.reason === 'already-exists' ? 'output already exists' : 'unsafe output destination';
    details.push(reason + ': ' + describe(issue.path));
  }
  if (!details.length) details.push('preflight did not confirm all processor inputs and output destinations');
  return 'Forge processor preflight is blocked (' + details.join('; ') + '). Processor execution remains disabled.';
}
