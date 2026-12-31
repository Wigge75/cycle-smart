// Selbsttest der Mac-App: echte Oberfläche, echte Swift-Brücke, echte Dateien, simulierter KICKR, Brustgurt und Klicker.
// Eigener Datenordner, die Fahrten des Nutzers bleiben unberührt. Prüft nicht den Funk. Dauer: rund 2 Minuten.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { gunzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { readFit } from '../../../packages/core/src/fitreader.ts';
import { fitName, readJournal } from '../../../packages/core/src/index.ts';

const here = dirname(fileURLToPath(import.meta.url)), name = process.env.APP_NAME || 'Cycle Smart', exe = join(here, `../build/${name}.app/Contents/MacOS/${name}`);
const work = mkdtempSync(join(tmpdir(), 'cycle-smart-selbsttest-')), data = join(work, 'daten'), pictures = join(work, 'bilder');
mkdirSync(data); mkdirSync(pictures);

/** Startet die App mit einem Teil. `killAt`: hartes Beenden, sobald dieser Text gemeldet wird. */
function run(part, killAt, { args = [], values = '', folder = data, language = 'de' } = {}) {
  const script = join(work, `${part}.js`);
  writeFileSync(script, values + readFileSync(join(here, 'hilfen.js'), 'utf8') + readFileSync(join(here, 'englisch.js'), 'utf8') + readFileSync(join(here, `${part}.js`), 'utf8'));
  return new Promise((done, fail) => {
    console.log(`\n${part}`);
    const app = spawn(exe, ['--selbsttest', script, '--daten', folder, '--bilder', pictures, '--sprache', language, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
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

/** Ersatz für intervals.icu mit einem gültigen Schlüssel. */
const KEY = 'schluessel-selbsttest';
const uploaded = []; let firstTry = 0;
const icu = createServer(async (q, r) => {
  const ok = q.headers.authorization === `Basic ${Buffer.from(`API_KEY:${KEY}`).toString('base64')}`, day = (n) => new Date(Date.now() + n * 86_400_000 - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 19);
  if (q.method === 'POST') {
    const parts = []; for await (const p of q) parts.push(p);
    firstTry ||= Date.now();
    if (Date.now() < firstTry + 1500) return r.writeHead(503).end('gestört'); // erst nicht erreichbar, dann doch
    const form = await new Response(Buffer.concat(parts), { headers: { 'content-type': q.headers['content-type'] } }).formData();
    uploaded.push({ ok, url: new URL(q.url, 'http://x'), file: Buffer.from(await form.get('file').arrayBuffer()) });
    return r.writeHead(ok ? 201 : 401, { 'content-type': 'application/json' }).end('{"id":"i1","activities":[{"id":"i1"}]}');
  }
  const long = { workout_filename: 'plan.mrc', workout_file_base64: Buffer.from('[COURSE HEADER]\nMINUTES PERCENT\n[END COURSE HEADER]\n[COURSE DATA]\n0 45\n10 70\n10 95\n18 95\n18 50\n22 50\n22 95\n30 95\n30 50\n40 40\n[END COURSE DATA]\n').toString('base64') };
  r.writeHead(ok ? 200 : 401, { 'content-type': 'application/json' }).end(JSON.stringify(!ok ? { status: 401 } : q.url.endsWith('/athlete/0') ? { name: 'Testkonto' } : [
    { id: 1, type: 'VirtualRide', start_date_local: day(0), name: 'Schwelle geplant', ...long }, { id: 2, type: 'Ride', start_date_local: day(2), name: 'Lockere Ausfahrt' }, { id: 3, type: 'Run', start_date_local: day(1), name: 'Lauf', ...long },
    ...[3, 5, 8, 10].map((n) => ({ id: n + 10, type: 'VirtualRide', start_date_local: day(n), name: `Training in ${n} Tagen`, ...long }))]));
}).listen(0, '127.0.0.1');
await new Promise((done) => icu.once('listening', done)); icu.unref();

try {
  const first = await run('teil1', 'BEREIT'), shown = Number(/BEREIT (\d+)/.exec(first)[1]);
  const killed = journal(rides()[0]);
  console.log(`  Auf der Festplatte nach dem harten Beenden: ${killed.points.length} s, angezeigt waren ${shown} s`);
  assert.ok(killed.points.length >= shown - 1, 'höchstens eine Sekunde fehlt'); assert.equal(killed.endedAt, null);
  assert.ok(killed.points.some((p) => p.heartRate > 100) && killed.points.every((p) => p.trainerSpeed > 0 && p.powerSpeed > 0 && p.cadence > 0), 'alle Werte sind aufgezeichnet');
  assert.ok(killed.belt.length && killed.belt.every((b) => b.bpm > 0 && b.contact === true && b.rr[0] === 500), 'auch die Rohdaten des Gurts');
  const { remote, keys } = JSON.parse(readFileSync(join(data, 'geraete.json'), 'utf8'));
  assert.deepEqual([remote, keys], [{ id: 'KLICKER', name: 'Zwift Click SIM' }, { up: 'A', down: 'Z', awake: false }], 'Klicker und Tasten sind gemerkt');
  assert.ok(Math.max(...targets(commands())) === 220, 'die Wattgrenze gilt auch am Gerät');

  console.log('\nApp neu bauen'); execFileSync(join(here, '../bauen.sh'), { stdio: 'pipe' });
  const from = commands().length, resumed = await run('teil2');
  assert.ok(Number(/FORTGESETZT (\d+)/.exec(resumed)[1]) === killed.points.length, 'an derselben Stelle fortgesetzt');
  assert.match(resumed, /Verbindung verloren[\s\S]*wieder verbunden[\s\S]*fortgesetzt/, 'das Protokoll nennt Abbruch und Fortsetzen');
  const done = journal(rides()[0]);
  assert.ok(done.endedAt && done.points.length >= killed.points.length + 5); assert.deepEqual(done.points.slice(0, killed.points.length), killed.points, 'die ersten Sekunden sind unverändert');
  assert.ok(done.points.every((p, i) => p.t === i + 1), 'keine Sekunde fehlt oder ist doppelt');
  const fit = readFit(readFileSync(join(data, fitName(done)))); assert.equal(fit.record.length, done.points.length);
  assert.ok(Math.abs(fit.session[0].totalDistance - done.points.reduce((a, p) => a + p.powerSpeed, 0)) < 0.02, 'die FIT-Datei enthält die Kilometer aus den Watt');
  const quit = commands().slice(from); assert.deepEqual(quit.slice(-3), ['08 01', '01', 'getrennt'], 'beim Beenden wird der Widerstand gelöst');
  assert.ok(targets(quit).length > 1);

  const later = commands().length; await run('teil3');
  const text = commands().slice(later).join('|'); assert.match(text, /05 [^|]+\|08 01\|01\|getrennt/, 'beim Neuladen wird der Widerstand gelöst');
  assert.equal(rides().length, 2); assert.ok(rides().every((f) => journal(f).endedAt));

  const folder = join(work, 'Sammlung'); mkdirSync(join(folder, 'Berge'), { recursive: true }); mkdirSync(join(folder, 'Tempo'));
  const mrc = (body) => `[COURSE HEADER]\nMINUTES PERCENT\n[END COURSE HEADER]\n[COURSE DATA]\n${body}\n[END COURSE DATA]\n`;
  writeFileSync(join(folder, 'Berge/Anstieg_SP12.mrc'), mrc('0 70\n7 90')); writeFileSync(join(folder, 'Tempo/Umbenannt.mrc'), mrc('0 60\n3 60')); writeFileSync(join(folder, 'notiz.txt'), 'kein Training');
  await run('teil4', null, { args: ['--ordner', folder, '--intervals', `http://127.0.0.1:${icu.address().port}`], values: `const KEY = '${KEY}';\n` });
  const own = readdirSync(join(data, 'trainings')).map((f) => JSON.parse(readFileSync(join(data, 'trainings', f), 'utf8')));
  assert.deepEqual(own.map((w) => [w.title ?? w.fileName, w.tags]).sort(), [['Mein Berg', ['Berge', 'Lieblinge']], ['Selbsttest_SP5.mrc', []], ['Umbenannt_SP9.mrc', ['Tempo']]], 'Trainings stehen so auf der Festplatte');
  assert.equal(JSON.parse(readFileSync(join(data, 'profile.json'), 'utf8')).profiles[0].ftp, 205, 'die neue FTP ist gespeichert');
  assert.deepEqual(JSON.parse(readFileSync(join(data, 'profile.json'), 'utf8')).profiles[0].favorites, readdirSync(join(data, 'trainings')).filter((f) => JSON.parse(readFileSync(join(data, 'trainings', f), 'utf8')).title === 'Mein Berg').map((f) => f.slice(0, -5)), 'der Favorit steht im Profil');
  assert.equal(statSync(join(data, 'schluessel.json')).mode & 0o777, 0o600, 'die Schlüsseldatei liest nur der Nutzer');
  for (const f of readdirSync(data, { recursive: true, withFileTypes: true })) if (f.isFile() && f.name !== 'schluessel.json') assert.ok(!readFileSync(join(f.parentPath, f.name)).includes(KEY), `kein Schlüssel in ${f.name}`);

  // Umzug auf einen leeren Rechner
  const pack = readFileSync(join(data, readdirSync(data).find((f) => f.endsWith('.json.gz')))), fresh = join(work, 'neuer-rechner'); mkdirSync(fresh);
  assert.ok(!gunzipSync(pack).includes(KEY), 'kein Schlüssel im Export');
  await run('teil5', null, { folder: fresh, values: `const PACK = '${pack.toString('base64')}';\n` });
  for (const f of rides()) assert.deepEqual(readFileSync(join(fresh, 'fahrten', f)), readFileSync(join(data, 'fahrten', f)), 'Fahrten Byte für Byte gleich');
  assert.deepEqual(readdirSync(join(fresh, 'trainings')).sort(), readdirSync(join(data, 'trainings')).sort());

  // Englisch: alle Seiten und eine Fahrt, daneben ein erster Start ohne Daten
  const empty = join(work, 'leer'); mkdirSync(empty);
  const [english] = await Promise.all([run('teil6', null, { folder: fresh, language: 'en', args: ['--intervals', `http://127.0.0.1:${icu.address().port}`] }), run('teil7', null, { folder: empty, language: 'en' })]);
  const copied = /KOPIERT\n([\s\S]*?)\nENDE/.exec(english)[1];
  assert.match(copied, /connection lost[\s\S]*connected again after/); assert.doesNotMatch(copied, /[äöüß„]|\b(Fahrt|Gerät|verbunden|getrennt|nicht|keine)\b/i, 'das Protokoll ist ganz englisch');
  assert.equal(readFileSync(join(fresh, 'sprache.txt'), 'utf8'), 'auto');

  // Geplantes Training fahren, die Fahrt geht von selbst zu intervals.icu
  await run('teil8', null, { folder: fresh, args: ['--intervals', `http://127.0.0.1:${icu.address().port}`], values: `const KEY = '${KEY}';\n` });
  assert.deepEqual(readdirSync(join(fresh, 'trainings')), [], 'gelöschte Trainings sind auch von der Festplatte weg');
  assert.equal(uploaded.length, 2, 'jede Fahrt kommt genau einmal an'); assert.ok(uploaded.every((u) => u.ok && u.url.pathname === '/api/v1/athlete/0/activities'));
  const [auto, byHand] = uploaded.map((u) => ({ query: Object.fromEntries(u.url.searchParams), seconds: readFit(u.file).record.length }));
  assert.equal(auto.query.paired_event_id, '1', 'dem geplanten Training zugeordnet'); assert.equal(auto.query.name, 'Schwelle geplant'); assert.ok(auto.seconds >= 5);
  assert.ok(!('paired_event_id' in byHand.query)); assert.ok(byHand.seconds > 0);
  const states = JSON.parse(readFileSync(join(fresh, 'uploads.json'), 'utf8')).rides; assert.deepEqual(Object.keys(states), [auto.query.external_id], 'die gelöschte Fahrt ist auch hier vergessen'); assert.ok(Object.values(states).every((u) => u.state === 'done'));
  const left = readdirSync(join(fresh, 'fahrten')); assert.equal(left.length, 6, 'drei Fahrten mit je zwei Dateien'); assert.ok(!left.some((f) => f.startsWith(byHand.query.external_id)), 'die gelöschte Fahrt ist von der Festplatte weg');
  console.log(`\nSelbsttest bestanden. Bilder: ${pictures}`);
} catch (e) { console.error(`\nSelbsttest FEHLGESCHLAGEN: ${e.message}\nDaten: ${work}`); process.exit(1); }
