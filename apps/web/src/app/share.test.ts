import assert from 'node:assert/strict';
import test from 'node:test';
import { NeedsTap, shareFile } from './share.ts';

const bytes = Uint8Array.from([0, 255, 14, 128]), failing = (name: string) => ({ canShare: () => true, share: async () => { throw Object.assign(new Error('x'), { name }); } });

test('Teilen: Name und Inhalt kommen unverändert an', async () => {
  const got: File[] = [];
  assert.equal(await shareFile({ canShare: () => true, share: async ({ files }) => { got.push(...files); } }, 'Fahrt.fit', bytes), true);
  assert.equal(got[0]!.name, 'Fahrt.fit'); assert.deepEqual(new Uint8Array(await got[0]!.arrayBuffer()), bytes);
});
test('Teilen: Schließen ist kein Fehler, zu spät nach dem Tipp braucht einen zweiten, andere Fehler kommen durch', async () => {
  assert.equal(await shareFile(failing('AbortError'), 'a', bytes), false);
  await assert.rejects(shareFile(failing('NotAllowedError'), 'a', bytes), NeedsTap);
  await assert.rejects(shareFile(failing('DataError'), 'a', bytes), { name: 'DataError' });
});
test('Teilen: Ohne passenden Browser bleibt der Download', async () => {
  assert.equal(await shareFile({}, 'a', bytes), null);
  assert.equal(await shareFile({ ...failing('x'), canShare: () => false }, 'a', bytes), null);
});
