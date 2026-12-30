// Testseite für Bluefy: Speicher, Download, Teilen, Dateiauswahl und intervals.icu. Nutzt dieselben Wege wie die App.
const $ = (id) => document.getElementById(id), now = () => new Date().toLocaleString('de-DE');
const why = (e) => `${e?.name ?? 'Fehler'}: ${e?.message ?? e}`;
const fresh = () => ({ opened: [], log: [] });
let state = fresh(), storage = 'unbekannt';

// Inhalt der Testdateien: alle Bytewerte, damit eine Umwandlung in Text auffällt. Die Kennung am Anfang nennt den Weg
const SIZE = 20_000, MARK = { L: 'Download', T: 'Teilen' };
const content = (mark) => Uint8Array.from({ length: SIZE }, (_, i) => (i ? (i * 7 + (i >> 8)) & 255 : mark.charCodeAt(0)));
const fileName = (mark) => `cycle-smart-test-${MARK[mark].toLowerCase()}.fit`;

const done = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
let db;
async function files(mode) {
  if (!db) {
    const open = indexedDB.open('ipad-test', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('daten');
    db = await done(open);
  }
  return db.transaction('daten', mode).objectStore('daten');
}
const save = async () => { try { await done((await files('readwrite')).put(JSON.stringify(state), 'stand')); } catch (e) { storage = why(e); $('s-speicher').textContent = `Speichern klappt nicht (${storage})`; } };

const has = (test) => { try { return test() ? 'ja' : 'nein'; } catch (e) { return why(e); } };
let persisted = 'unbekannt';
function report() {
  $('bericht').value = [
    'iPad-Test Cycle Smart', `Browser: ${navigator.userAgent}`, `Touchpunkte: ${navigator.maxTouchPoints}`, '',
    `Sichere Adresse: ${has(() => isSecureContext)}`, `Bluetooth: ${has(() => navigator.bluetooth)}`, `Bildschirm wach halten: ${has(() => navigator.wakeLock)}`,
    `Teilen: ${has(() => navigator.share)}, Dateien teilen: ${has(() => navigator.canShare?.({ files: [new File([content('T')], fileName('T'), { type: 'application/octet-stream' })] }))}`,
    `Packen für den Export: ${has(() => new CompressionStream('gzip'))}`, `Zeitgrenze für Abrufe: ${has(() => AbortSignal.timeout)}`, `Offline-Fähigkeit (Service Worker): ${has(() => navigator.serviceWorker)}`,
    `Speicher: ${storage}, vor Löschen geschützt: ${persisted}`, '', `Geöffnet (${state.opened.length}):`, ...state.opened.map((t) => `  ${t}`), '', 'Ablauf:', ...state.log.map((l) => `  ${l}`),
  ].join('\n');
}
/** Zeigt ein Ergebnis an und merkt es sich, auch wenn Bluefy die Seite danach neu lädt. */
async function note(id, text) { $(`s-${id}`).textContent = text; state.log.push(`${now()} ${id}: ${text}`); report(); await save(); }

$('laden').onclick = () => {
  try {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([content('L')], { type: 'application/octet-stream' })); link.download = fileName('L'); link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    note('laden', 'Ausgelöst. Kam eine Frage oder eine Datei an? Weiter mit Schritt 4');
  } catch (e) { note('laden', `Fehlgeschlagen (${why(e)})`); }
};
$('teilen').onclick = async () => {
  if (!navigator.share) return note('teilen', 'Bluefy kennt das Teilen-Menü nicht');
  try {
    await navigator.share({ files: [new File([content('T')], fileName('T'), { type: 'application/octet-stream' })] });
    note('teilen', 'Teilen-Menü abgeschlossen. Weiter mit Schritt 4');
  } catch (e) { note('teilen', `Nicht geteilt (${why(e)})`); }
};
$('oeffnen').onclick = () => $('datei').click();
$('datei').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer()), mark = String.fromCharCode(bytes[0]), wanted = MARK[mark] && content(mark);
    const same = wanted && bytes.length === SIZE && bytes.every((b, i) => b === wanted[i]);
    await note('oeffnen', same ? `Datei aus „${MARK[mark]}“ ist unbeschädigt (${file.name})` : `Datei passt nicht (${file.name}, ${bytes.length} Bytes)`);
  } catch (x) { await note('oeffnen', `Nicht lesbar (${why(x)})`); }
  e.target.value = '';
};
$('abruf').onclick = async () => {
  $('s-abruf').textContent = 'Läuft …';
  const ask = async (path, body) => {
    try {
      const reply = await fetch(`https://intervals.icu/api/v1/athlete/0${path}`, { method: body ? 'POST' : 'GET', body, credentials: 'omit', cache: 'no-store', headers: { authorization: `Basic ${btoa('API_KEY:nur-ein-test')}` } });
      return reply.status === 401 || reply.status === 403 ? `kommt durch (Antwort ${reply.status}, richtig ohne echten Schlüssel)` : `unerwartete Antwort ${reply.status}`;
    } catch (e) { return `kommt nicht durch (${why(e)})`; }
  };
  const form = new FormData(); form.append('file', new Blob([new Uint8Array(0)]), 'test.fit');
  await note('abruf', `Kalender ${await ask('/events?category=WORKOUT')}. Upload ${await ask('/activities', form)}`);
};
$('kopieren').onclick = async () => {
  try { await navigator.clipboard.writeText($('bericht').value); $('s-kopieren').textContent = 'Kopiert'; }
  catch { $('bericht').focus(); $('bericht').select(); $('s-kopieren').textContent = 'Automatisch geht es nicht. Der Text ist markiert, bitte selbst kopieren'; }
};
$('leeren').onclick = async () => { state = fresh(); state.opened.push(now()); await save(); for (const id of ['laden', 'teilen', 'oeffnen', 'abruf']) $(`s-${id}`).textContent = 'Noch nicht getestet'; $('s-speicher').textContent = 'Zurückgesetzt'; report(); };

(async () => {
  try {
    const old = await done((await files('readonly')).get('stand'));
    if (old) state = JSON.parse(old);
    const before = state.opened.at(-1);
    state.opened.push(now()); storage = 'geht';
    $('s-speicher').textContent = before ? `Daten vom letzten Öffnen sind noch da (${before})` : 'Erstes Öffnen, Testdaten gespeichert';
    await save();
  } catch (e) { storage = why(e); $('s-speicher').textContent = `Speicher geht nicht (${storage})`; }
  report();
  try { persisted = navigator.storage?.persist ? ((await navigator.storage.persist()) ? 'ja' : 'nein') : 'nicht möglich'; } catch (e) { persisted = why(e); }
  report();
})();
