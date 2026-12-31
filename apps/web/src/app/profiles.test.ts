import assert from 'node:assert/strict';
import test from 'node:test';
import { toggleFavorite } from './profiles.ts';

test('Favoriten: Der Stern schaltet um, auch in Profilen aus älteren Versionen', () => {
  const one = toggleFavorite(undefined, 'a'), two = toggleFavorite(one, 'b');
  assert.deepEqual([one, two, toggleFavorite(two, 'a')], [['a'], ['a', 'b'], ['b']]);
});
