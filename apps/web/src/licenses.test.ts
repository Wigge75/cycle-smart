import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../../../', import.meta.url), read = (path: string) => readFileSync(new URL(path, root), 'utf8');

test('Die Lizenzen aller mitgelieferten Pakete liegen der App bei', () => {
  const notices = read('apps/web/public/THIRD-PARTY-LICENSES.txt'), all = new Set<string>();
  const add = (name: string, folder: string) => {
    for (const d of Object.keys((JSON.parse(read(`${folder}/package.json`)) as { dependencies?: Record<string, string> }).dependencies ?? [])) {
      if (d.startsWith('@cycling/') || all.has(d)) continue;
      all.add(d); add(d, `node_modules/${d}`);
      assert.ok(notices.includes(read(`node_modules/${d}/LICENSE`).trim()), `${d} (über ${name}) fehlt in THIRD-PARTY-LICENSES.txt`);
    }
  };
  for (const folder of ['apps/web', 'packages/core', 'packages/bluetooth']) add(folder, folder);
  assert.ok(all.has('react') && all.has('scheduler'));
});
