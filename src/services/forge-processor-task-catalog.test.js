import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyForgeProcessorTask,
  readForgeProcessorTask,
  FORGE_INSTALLER_TASK_CATALOG
} from './forge-processor-task-catalog.js';

test('recognizes documented InstallerTools task names without authorizing execution', () => {
  const result = classifyForgeProcessorTask(
    'net.minecraftforge:installertools:1.4.0',
    ['--task', 'MCP_DATA', '--input', '{ROOT}/config.zip']
  );
  assert.equal(result.classification, 'recognized-installer-task');
  assert.equal(result.knownTool, true);
  assert.equal(result.knownTask, true);
  assert.equal(result.executionEnabled, false);
  assert.ok(FORGE_INSTALLER_TASK_CATALOG.includes('MCP_DATA'));
});

test('supports inline task flags and rejects unknown task names', () => {
  assert.equal(readForgeProcessorTask(['--task=MCP_DATA']), 'MCP_DATA');
  const result = classifyForgeProcessorTask(
    'net.minecraftforge:installertools:1.4.0',
    ['--task', 'RUN_ARBITRARY_CODE']
  );
  assert.equal(result.classification, 'unknown-or-untrusted-task');
  assert.equal(result.executionEnabled, false);
});

test('does not trust a known task from an unrelated processor artifact', () => {
  const result = classifyForgeProcessorTask(
    'com.example:installertools:1.0.0',
    ['--task', 'MCP_DATA']
  );
  assert.equal(result.knownTask, true);
  assert.equal(result.knownTool, false);
  assert.equal(result.classification, 'unknown-or-untrusted-task');
});

test('malformed processor arguments are rejected', () => {
  assert.throws(() => readForgeProcessorTask(['--task', 42]), /argument list/);
  assert.equal(readForgeProcessorTask(['--task', '../bad']), null);
});


test('recognizes singular mapping task names used by Forge installers without enabling execution',()=>{
 for(const task of ['CHAIN_MAPPING','MERGE_MAPPING','PROCESS_MINECRAFT_JAR']){
  const result=classifyForgeProcessorTask('net.minecraftforge:installertools:1.4.0',['--task',task]);
  assert.equal(result.knownTask,true,task);
  assert.equal(result.executionEnabled,false,task);
 }
});
