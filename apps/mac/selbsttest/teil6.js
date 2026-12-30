// Auf Englisch mit den Daten aus Teil 5: alle Seiten, eine Fahrt mit allen Zuständen, Sprachwechsel
const stage = sessionStorage.getItem('teil6'), choose = (i, next) => { sessionStorage.setItem('teil6', next); say('wechseln'); document.querySelectorAll('input[name=sprache]')[i].click(); return wait(10000); };
if (stage === 'deutsch') { await sees('Leistungszonen'); check(document.documentElement.lang === 'de' && page().includes('Darstellung'), 'Wechsel zu Deutsch, die Seite bleibt offen'); await choose(0, 'automatisch'); }
if (stage === 'automatisch') { await sees('Power zones'); check(document.documentElement.lang === 'en', 'zurück zur Sprache des Geräts'); return 'Teil 6'; }

await sees('Who is riding today?'); english('Profilwahl'); document.querySelector('.person').click(); await sees('Hello Test'); english('Startseite'); picture('30-start');
check(document.documentElement.scrollHeight <= innerHeight, 'die Startseite passt ohne Scrollen auf den Bildschirm');
go('bibliothek'); await sees('Load MRC files'); english('Bibliothek'); picture('31-library'); button('Loosen the legs 45 min') ?? await until(() => page().includes('Loosen the legs 45 min'), 'Beispiele haben englische Namen');
go('fahrten'); await sees('2 rides'); english('Fahrten'); document.querySelector('.fahrten a').click(); await sees('All rides'); await wait(200); english('Fahrt aus der Liste');
go('profil'); await sees('Power zones'); english('Profil'); picture('32-profile');
type(document.getElementById('ftp'), '20'); document.getElementById('ftp').focus(); document.getElementById('ftp').blur(); await sees('Not saved yet'); document.querySelectorAll('input[name=sprache]')[1].click(); await sees('Please save first'); english('Profil mit Fehler'); type(document.getElementById('ftp'), '205'); await click('Save'); await sees('Saved');
type(document.getElementById('key'), 'falscher-schluessel'); await click('Connect calendar'); await sees('does not accept the key'); english('Fehler von intervals.icu');

go('geraete'); await sees('Not selected yet'); english('Geräte'); const row = (i) => document.querySelectorAll('section.geraet')[i];
await click('Smart trainer: Search'); await sees('Searching …'); english('Suche'); await click('KICKR SIM'); await until(() => row(0).innerText.includes('Connected'), 'KICKR verbunden');
await click('Chest strap: Search'); await click('HRM SIM'); await until(() => row(1).innerText.includes('Connected'), 'Brustgurt verbunden');
await click('Clicker: Search'); await sees('Zwift Click SIM'); english('Klicker suchen'); picture('33a-clicker'); await wait(300); await click('Zwift Click SIM'); await until(() => row(2).innerText.includes('Connected'), 'Klicker verbunden');
await click('Up: A'); await sees('Press a button …'); english('Tasten belegen'); await click('Up: Press a button …'); english('Geräte verbunden'); picture('33-devices');

go('bibliothek'); await click('Start workout', await until(() => { const b = [...document.querySelectorAll('.liste button')].find((x) => x.innerText.includes('Selbsttest')); b?.click(); return b && document.querySelector('.vorschau'); }, 'Training gefunden'));
const seconds = () => { const m = /(\d+):(\d\d) ridden/.exec(page()); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
await until(() => seconds() >= 5, 'Fahrt läuft', 15); english('Fahrbildschirm'); picture('34-ride');
await click('Pause'); await sees('Paused for'); english('Pause'); await click('Resume'); await wait(1500);
const before = seconds(); await mac('testDrop', { seconds: 2 }); await sees('offline', 3); english('Abbruch'); picture('35-lost'); await until(() => seconds() > before + 1, 'fährt weiter', 15);
await click('Pause'); await click('End'); await sees('End\nride?'); english('Beenden'); picture('36-end'); await click('Discard'); await sees('Discard\nride?'); english('Verwerfen'); picture('37-discard'); await click('Back'); await click('Save'); await sees('As a FIT file');
english('Zusammenfassung'); picture('38-summary'); await click('Copy log'); await sees('Copied');
go('profil'); await sees('Power zones'); await choose(1, 'deutsch');
