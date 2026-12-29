// Selbsttest der Mac-App: echte Oberfläche, echte Swift-Brücke, echte Dateien, simulierter KICKR und Brustgurt.
// Eigener Datenordner, die Fahrten des Nutzers bleiben unberührt. Prüft nicht den Funk. Dauer: rund 2 Minuten.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Decoder, Stream } from '@garmin/fitsdk';
import { fitName, readJournal } from '../../../packages/core/src/index.ts';

const here = dirname(fileURLToPath(import.meta.url)), exe = join(here, '../build/Cycle Smart.app/Contents/MacOS/Cycle Smart');
const work = mkdtempSync(join(tmpdir(), 'cycle-smart-selbsttest-')), data = join(work, 'daten'), pictures = join(work, 'bilder');
mkdirSync(data); mkdirSync(pictures);

/** Startet die App mit einem Teil. `killAt`: hartes Beenden, sobald dieser Text gemeldet wird. */
function run(part, killAt, args = []) {
  const script = join(work, `${part}.js`);
  writeFileSync(script, readFileSync(join(here, 'hilfen.js'), 'utf8') + readFileSync(join(here, `${part}.js`), 'utf8'));
  return new Promise((done, fail) => {
    console.log(`\n${part}`);
    const app = spawn(exe, ['--selbsttest', script, '--daten', data, '--bilder', pictures, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', errors = '';
    let limit; const patience = () => { clearTimeout(limit); limit = setTimeout(() => app.kill('SIGKILL'), 25_000); }; patience(); // so lange ohne Meldung gilt als hängen geblieben
    app.stdout.on('data', (d) => { patience(); out += d; process.stdout.write(d); if (killAt && out.includes(killAt)) app.kill('SIGKILL'); });
    app.stderr.on('data', (d) => { errors += d; });
    app.on('exit', (code, signal) => {
      clearTimeout(limit);
      if (killAt ? signal === 'SIGKILL' && out.includes(killAt) : code === 0 && out.includes('ERGEBNIS')) done(out); else fail(new Error(`${part} fehlgeschlagen (${code ?? signal})\n${errors.slice(-1500)}`));
    });
  });
}
const rides = () => readdirSync(join(data, 'fahrten')).filter((f) => f.endsWith('.jsonl')).sort();
const journal = (f) => readJournal(readFileSync(join(data, 'fahrten', f), 'utf8'));
const commands = () => readFileSync(join(data, 'befehle.txt'), 'utf8').trim().split('\n');
const targets = (list) => list.filter((c) => c.startsWith('05')).map((c) => parseInt(c.slice(3, 5), 16) + 256 * parseInt(c.slice(6, 8), 16));

try {
  const first = await run('teil1', 'BEREIT'), shown = Number(/BEREIT (\d+)/.exec(first)[1]);
  const killed = journal(rides()[0]);
  console.log(`  Auf der Festplatte nach dem harten Beenden: ${killed.points.length} s, angezeigt waren ${shown} s`);
  assert.ok(killed.points.length >= shown - 1, 'höchstens eine Sekunde fehlt'); assert.equal(killed.endedAt, null);
  assert.ok(killed.points.some((p) => p.heartRate > 100) && killed.points.every((p) => p.trainerSpeed > 0 && p.powerSpeed > 0 && p.cadence > 0), 'alle Werte sind aufgezeichnet');
  assert.ok(Math.max(...targets(commands())) === 220, 'die Wattgrenze gilt auch am Gerät');

  console.log('\nApp neu bauen'); execFileSync(join(here, '../bauen.sh'), { stdio: 'pipe' });
  const from = commands().length, resumed = await run('teil2');
  assert.ok(Number(/FORTGESETZT (\d+)/.exec(resumed)[1]) === killed.points.length, 'an derselben Stelle fortgesetzt');
  assert.match(resumed, /Verbindung verloren[\s\S]*wieder verbunden[\s\S]*fortgesetzt/, 'das Protokoll nennt Abbruch und Fortsetzen');
  const done = journal(rides()[0]);
  assert.ok(done.endedAt && done.points.length >= killed.points.length + 5); assert.deepEqual(done.points.slice(0, killed.points.length), killed.points, 'die ersten Sekunden sind unverändert');
  assert.ok(done.points.every((p, i) => p.t === i + 1), 'keine Sekunde fehlt oder ist doppelt');
  const fit = new Decoder(Stream.fromBuffer(readFileSync(join(data, fitName(done))))); assert.ok(fit.checkIntegrity(), 'die FIT-Datei ist unbeschädigt');
  const { messages, errors } = fit.read(); assert.deepEqual(errors, []); assert.equal(messages.recordMesgs.length, done.points.length);
  assert.ok(Math.abs(messages.sessionMesgs[0].totalDistance - done.points.reduce((a, p) => a + p.powerSpeed, 0)) < 0.02, 'die FIT-Datei enthält die Kilometer aus den Watt');
  const quit = commands().slice(from); assert.deepEqual(quit.slice(-3), ['08 01', '01', 'getrennt'], 'beim Beenden wird der Widerstand gelöst');
  assert.ok(targets(quit).length > 1);

  const later = commands().length; await run('teil3');
  const text = commands().slice(later).join('|'); assert.match(text, /05 [^|]+\|08 01\|01\|getrennt/, 'beim Neuladen wird der Widerstand gelöst');
  assert.equal(rides().length, 2); assert.ok(rides().every((f) => journal(f).endedAt));

  const folder = join(work, 'Sammlung'); mkdirSync(join(folder, 'Berge'), { recursive: true }); mkdirSync(join(folder, 'Tempo'));
  const mrc = (body) => `[COURSE HEADER]\nMINUTES PERCENT\n[END COURSE HEADER]\n[COURSE DATA]\n${body}\n[END COURSE DATA]\n`;
  writeFileSync(join(folder, 'Berge/Anstieg_SP12.mrc'), mrc('0 70\n7 90')); writeFileSync(join(folder, 'Tempo/Umbenannt.mrc'), mrc('0 60\n3 60')); writeFileSync(join(folder, 'notiz.txt'), 'kein Training');
  await run('teil4', null, ['--ordner', folder]);
  const own = readdirSync(join(data, 'trainings')).map((f) => JSON.parse(readFileSync(join(data, 'trainings', f), 'utf8')));
  assert.deepEqual(own.map((w) => [w.title ?? w.fileName, w.tags]).sort(), [['Mein Berg', ['Berge', 'Lieblinge']], ['Selbsttest_SP5.mrc', []], ['Umbenannt_SP9.mrc', ['Tempo']]], 'Trainings stehen so auf der Festplatte');
  assert.equal(JSON.parse(readFileSync(join(data, 'profile.json'), 'utf8')).profiles[0].ftp, 205, 'die neue FTP ist gespeichert');
  console.log(`\nSelbsttest bestanden. Bilder: ${pictures}`);
} catch (e) { console.error(`\nSelbsttest FEHLGESCHLAGEN: ${e.message}\nDaten: ${work}`); process.exit(1); }
