import test from 'node:test';
import assert from 'node:assert/strict';
import { addOfflineProfile, getActiveProfile, removeOfflineProfile, validateProfileName } from './profiles.js';

test('accepts valid Minecraft profile names', () => {
  assert.equal(validateProfileName('Vyre_Player9'), 'Vyre_Player9');
});

test('rejects invalid Minecraft profile names', () => {
  for (const name of ['ab', 'name with space', 'name-too-long-123', 'player!']) {
    assert.throws(() => validateProfileName(name));
  }
});

test('adds unique offline profiles', () => {
  const first = addOfflineProfile([], 'PlayerOne', 'id-1');
  assert.equal(first.length, 1);
  assert.equal(first[0].type, 'offline');
  assert.throws(() => addOfflineProfile(first, 'playerone', 'id-2'), /already exists/);
});

test('selects a valid active profile and falls back safely', () => {
  const profiles = [{ id: 'a', name: 'Alpha' }, { id: 'b', name: 'Bravo' }];
  assert.equal(getActiveProfile(profiles, 'b').name, 'Bravo');
  assert.equal(getActiveProfile(profiles, 'missing').name, 'Alpha');
  assert.equal(getActiveProfile([], 'missing'), null);
});

test('removes only the selected profile', () => {
  const profiles = [{ id: 'a' }, { id: 'b' }];
  assert.deepEqual(removeOfflineProfile(profiles, 'a'), [{ id: 'b' }]);
});
