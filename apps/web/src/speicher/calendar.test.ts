import assert from 'node:assert/strict';
import test from 'node:test';
import { upcoming } from './calendar.ts';

const PLAN = '[COURSE HEADER]\nDESCRIPTION = egal\nMINUTES PERCENT\n[END COURSE HEADER]\n[COURSE DATA]\n0 50\n5 50\n5 95\n10 95\n[END COURSE DATA]\n';

test('Kalender: Ab heute, zwei Wochen, Unlesbares ohne Training', () => {
  const e = (id: string, date: string, text: string | null = PLAN) => ({ id, date, name: `T${id}`, text }), now = new Date(2027, 0, 15, 23, 30);
  const plan = upcoming([e('1', '2027-01-14'), e('2', '2027-01-15'), e('3', '2027-01-16', null), e('4', '2027-01-17', 'kaputt'), e('5', '2027-01-29'), e('6', '2027-01-30'), e('7', 'unsinn')], now);
  assert.deepEqual(plan.map((p) => [p.id, p.today, p.workout?.steps.length ?? null]), [['2', true, 2], ['3', false, null], ['4', false, null], ['5', false, 2]]);
  assert.equal(plan[0]!.workout!.name, 'T2'); assert.equal(plan[0]!.workout!.id, 'intervals-2');
});
