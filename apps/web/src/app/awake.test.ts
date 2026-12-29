import assert from 'node:assert/strict';
import test from 'node:test';
import { ScreenLock, type WakeLockSource } from './awake.ts';

class FakeLock extends EventTarget { released = false; async release() { this.released = true; this.dispatchEvent(new Event('release')); } }
const settle = () => new Promise((r) => setImmediate(r));

test('Bildschirm bleibt an: neu anfordern nach dem Verdecken, freigeben am Ende', async () => {
  const locks: FakeLock[] = []; let visible = true;
  const lock = new ScreenLock({ request: async () => { const l = new FakeLock(); locks.push(l); return l; } }, () => visible, () => {});
  lock.set(true); await settle(); await lock.refresh(); assert.equal(locks.length, 1);
  visible = false; await locks[0]!.release(); await lock.refresh(); assert.equal(locks.length, 1, 'verdeckt fragt niemand');
  visible = true; await lock.refresh(); assert.equal(locks.length, 2);
  lock.set(false); await settle(); assert.ok(locks[1]!.released); await lock.refresh(); assert.equal(locks.length, 2);
});
test('Bildschirm: Ein Nein steht einmal im Protokoll, eine späte Zusage nach dem Ende wird zurückgegeben', async () => {
  const log: string[] = []; let answer: () => Promise<FakeLock> = async () => { throw new Error('Stromsparmodus'); };
  const lock = new ScreenLock({ request: () => answer() } as WakeLockSource, () => true, (t) => log.push(t));
  lock.set(true); await settle(); await lock.refresh(); assert.equal(lock.problem, 'Stromsparmodus'); assert.equal(log.length, 1);
  const late = new FakeLock(); let give!: () => void; answer = () => new Promise((r) => { give = () => r(late); });
  void lock.refresh(); lock.set(false); give(); await settle(); assert.ok(late.released); assert.equal(lock.problem, null);
  const none = new ScreenLock(undefined, () => true, () => {}); none.set(true); await settle(); assert.match(none.problem!, /Browser/); none.set(false);
});
