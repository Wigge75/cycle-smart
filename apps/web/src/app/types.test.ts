import assert from 'node:assert/strict';
import test from 'node:test';
import { sortTags, typeOptions } from './types.ts';

test('Typ aus Kürzel, Ordner oder Schlagwort, englisch und deutsch zusammen', () => {
  assert.deepEqual(sortTags('Schwelle', 'Schwelle_6x4_SP60.mrc', []), { types: ['Schwelle'], collections: [] });
  assert.deepEqual(sortTags('Eigene', 'THR_3x10_SP60.mrc', ['Threshold']), { types: ['Schwelle'], collections: [] });
  assert.deepEqual(sortTags('Eigene', 'TMP_Berg_SP60.mrc', ['Climbing']), { types: ['Tempo'], collections: ['Climbing'] });
  assert.deepEqual(sortTags('Eigene', 'Fahrt.mrc', ['vo2 max', 'Lieblinge']), { types: ['VO2max'], collections: ['Lieblinge'] });
  assert.deepEqual(sortTags('Eigene', 'THR_a.mrc', ['Tempo']).types, ['Schwelle', 'Tempo']);
  assert.deepEqual(sortTags('Eigene', 'Thron.mrc', []), { types: [], collections: [] });
});

test('Das Menü enthält nur Einträge mit Trainings', () => {
  const all = [sortTags('Eigene', 'ANA_a.mrc', ['Anaerobic', 'Climbing']), sortTags('Eigene', 'REC_a.mrc', []), sortTags('Eigene', 'ANA_b.mrc', ['Berge'])];
  assert.deepEqual(typeOptions(all), { types: [['Erholung', 1], ['Anaerob', 2]], collections: [['Berge', 1], ['Climbing', 1]] });
  assert.deepEqual(typeOptions([]), { types: [], collections: [] });
});
