import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { EN, EN_MESSAGES } from './en.ts';
import { label, languageFor, tr } from './i18n.ts';

const top = join(import.meta.dirname, '../../../..');
const read = (pattern: string) => globSync(pattern, { cwd: top }).filter((f) => !/\.test\.|node_modules|en\.ts$|fitreader/.test(f)).map((f) => readFileSync(join(top, f), 'utf8')).join('\n');
const code = read('apps/web/src/**/*.{ts,tsx}') + read('packages/*/src/**/*.ts');

test('Sprache: Deutsch auf deutschen Geräten, sonst Englisch, die eigene Wahl geht vor', () => {
  assert.deepEqual([languageFor('auto', 'de-AT'), languageFor('auto', 'fr-FR'), languageFor('auto', 'den'), languageFor('de', 'en-US'), languageFor('en', 'de-DE')], ['de', 'en', 'en', 'de', 'en']);
});
test('Sprache: Jede Fassung hat dieselben Werte, keine ist überflüssig', () => {
  const names = (s: string) => [...s.matchAll(/\{\w+\}/g)].map(String).sort();
  for (const [de, en] of Object.entries({ ...EN, ...EN_MESSAGES })) { assert.deepEqual(names(en), names(de), de); assert.doesNotMatch(en, /[äöüß„]/, de); }
  for (const de of Object.keys(EN)) assert.ok(code.includes(`'${de.replaceAll('\n', '\\n')}'`), `Text kommt nicht mehr vor: ${de}`);
});
/** Texte in Anführungszeichen ab einer Stelle. Eingesetzte Werte werden zu „7“. */
function literal(source: string, at: number) {
  const quote = source[at]!;
  let out = '';
  for (let i = at + 1; source[i] !== quote; i++) {
    if (quote === '`' && source.startsWith('${', i)) { let open = 1; for (i += 2; open; i++) { if (source[i] === '{') open++; if (source[i] === '}') open--; } i--; out += '7'; } else out += source[i];
  }
  return out;
}
test('Sprache: Jede Meldung aus Paketen, Speicher und Swift-Teil gibt es auf Englisch', () => {
  const swift = read('apps/mac/Sources/{Bluetooth,Files,Intervals,Speech,main}.swift'), found = new Set<string>();
  for (const m of code.matchAll(/(?:\b(?:[A-Z]\w*)?Error|\blog|\bdrop|\blost)\((?:'(?:key|offline)', )?(?=['`])/g)) found.add(literal(code, m.index + m[0].length));
  for (const m of swift.matchAll(/(?:reply\(nil,|done\(nil,|done\(characteristics|problem\(|answer\(|failAll\(|errorDescription:|case \.\w+:|default:)[^"\n]*?(?:"\w*" *\?\? *)?"([^"\n]*[a-zäöü]{3}[^"\n]*)"/g)) found.add(m[1]!.replace(/\\\([^)]*\)/g, '7'));
  assert.ok(found.size > 60, `nur ${found.size} Meldungen gefunden`);
  // Reine Durchreichen wie „${name}: ${grund}“ enthalten selbst keinen Text
  const missing = [...found].filter((s) => /[a-zäöü]{3}/i.test(s.replace(/Smart-Trainer|MISSING/g, '')) && tr(s, 'en') === s);
  assert.deepEqual(missing, []);
  for (const name of readFileSync(join(top, 'packages/core/src/metrics.ts'), 'utf8').match(/ZONE_NAMES = \[(.*?)\]/)![1]!.match(/[A-ZÄÖÜ]\w+/g)!) assert.ok(name in EN, name);
  for (const [, name] of read('apps/web/src/beispiele/**/*.mrc').matchAll(/^DESCRIPTION = (.*)$/gm)) assert.ok(name!.trim() in EN_MESSAGES, name);
});
test('Sprache: Meldungen mit Werten, auch ineinander. Eigene Namen bleiben', () => {
  assert.equal(tr('Brustgurt: Versuch 3, nicht erreichbar (Dienst fehlt)', 'en'), 'Chest strap: attempt 3, not reachable (service missing)');
  assert.equal(tr('Smart-Trainer: nach 2,4 s wieder verbunden', 'en'), 'Smart trainer: connected again after 2,4 s'); assert.equal(tr('Zeile 9 ist nicht lesbar: „a b“', 'en'), 'Line 9 cannot be read: “a b”');
  assert.equal(tr('Smart-Trainer, Ziel 200 W: fehlgeschlagen', 'en'), 'Smart trainer, target 200 W: failed'); assert.equal(tr('Zeile 9 ist nicht lesbar: „a“'), 'Zeile 9 ist nicht lesbar: „a“');
  assert.deepEqual([label('Schwelle', 'en'), label('KICKR CORE 1A2B', 'en')], ['Threshold', 'KICKR CORE 1A2B']);
});
