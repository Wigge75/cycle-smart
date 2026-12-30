import assert from 'node:assert/strict';
import test from 'node:test';
import { assignKey, DEFAULT_KEYS, directionOf } from './remoteKeys.ts';

test('Klicker: A hoch, Z runter, andere Tasten tun nichts', () => assert.deepEqual(['A', 'Z', 'B'].map((k) => directionOf(DEFAULT_KEYS, k)), [1, -1, null]));
test('Klicker: Belegen ersetzt, eine schon vergebene Taste tauscht', () => {
  assert.deepEqual(assignKey(DEFAULT_KEYS, 'up', 'Plus'), { up: 'Plus', down: 'Z', awake: false });
  assert.deepEqual(assignKey(DEFAULT_KEYS, 'up', 'Z'), { up: 'Z', down: 'A', awake: false }); assert.deepEqual(assignKey(DEFAULT_KEYS, 'down', 'Z'), DEFAULT_KEYS);
});
