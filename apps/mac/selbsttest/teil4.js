// Ordner laden, Titel ersetzen, Schlagworte, Profil ändern
await sees('Wer fährt heute?'); document.querySelector('.person').click(); await sees('Hallo Test');
go('bibliothek'); await until(() => button('Ordner laden'), 'Ordner laden'); say('klick Ordner laden'); await sees('1 Training geladen', 15); check(page().includes('1 vorhandenes Training hat'), 'Ordner geladen, neuer Titel wird erkannt'); picture('19-ordner');
await click('Titel ersetzen'); await until(() => !page().includes('1 Training geladen'), 'Hinweis weg'); check(page().includes('Umbenannt') && !page().includes('Zweites'), 'Titel ersetzt, nichts doppelt');
const kind = document.querySelector('select[aria-label=Typ]'); check([...kind.options].some((o) => o.value === 'Berge'), 'der Unterordner ist ein Schlagwort'); check([...kind.options].every((o) => !o.value || /\([1-9]\d*\)$/.test(o.text)), 'kein Filtereintrag ohne Training');
Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(kind, 'Berge'); kind.dispatchEvent(new Event('change', { bubbles: true })); await until(() => document.querySelectorAll('.liste li').length === 1, 'Filter nach Schlagwort');
await click('Titel und Schlagworte'); await until(() => document.getElementById('titel'), 'Bearbeiten'); type(document.getElementById('titel'), 'Mein Berg'); type(document.getElementById('schlagworte'), 'Berge, Lieblinge'); picture('20-bearbeiten');
await click('Speichern'); await until(() => document.querySelector('.vorschau').innerText.includes('Mein Berg'), 'neuer Titel'); check(page().includes('Lieblinge'), 'Titel und Schlagworte geändert');
// Favoriten: Stern setzen und danach filtern
await click('Filter löschen'); const listed = () => document.querySelectorAll('.liste li').length; await until(() => listed() > 2, 'alle Trainings'); const everything = listed();
await click('Favoriten'); await sees('Noch keine Favoriten'); check(!!button('Filter löschen'), 'ohne Favoriten steht dort, wie es geht'); await click('Filter löschen'); await until(() => listed() === everything, 'wieder alle');
await click('Mein Berg als Favorit', document.querySelector('.liste')); await click('Lockere Runde 30 min als Favorit', document.querySelector('.liste')); await click('Favoriten'); await until(() => listed() === 2, 'nur Favoriten'); check(!page().includes('eigene löschen'), 'Favoriten lassen sich nicht auf einen Klick löschen'); await wait(200); picture('47-favoriten');
await click('Lockere Runde 30 min als Favorit', document.querySelector('.liste')); await until(() => listed() === 1, 'Stern entfernt'); check(document.querySelector('.liste').innerText.includes('Mein Berg'), 'eigene Trainings und Beispiele als Favorit');
document.querySelector('.liste button.t').click(); await until(() => document.querySelector('.vorschau').innerText.includes('Mein Berg'), 'Favorit geöffnet');
await click('Training löschen'); await sees('„Mein Berg“ löschen?'); picture('21-loeschen'); await click('Abbrechen'); await until(() => !page().includes('löschen?'), 'Rückfrage weg'); check(page().includes('Mein Berg'), 'Abbrechen löscht nichts');
go('profil'); await until(() => document.getElementById('ftp'), 'Profil'); type(document.getElementById('ftp'), '205'); await click('Speichern'); await sees('Gespeichert');

// Kalender: Schlüssel eingeben, falscher zuerst. intervals.icu spielt lauf.mjs auf diesem Mac
const keyField = () => document.getElementById('key');
go('start'); await sees('Verbinde im Profil intervals.icu'); check(true, 'ohne Schlüssel erklärt die Startseite den Weg'); go('profil'); await until(keyField, 'Schlüsselfeld'); keyField().scrollIntoView({ block: 'center' }); await wait(200); picture('22-schluessel');
type(keyField(), 'falscher-schluessel'); await click('Kalender verbinden'); await sees('nimmt den Schlüssel nicht an'); check(true, 'falscher Schlüssel wird erklärt');
type(keyField(), KEY); await click('Kalender verbinden'); await sees('Verbunden mit Testkonto'); check(!keyField(), 'richtiger Schlüssel verbindet und verschwindet'); button('Schlüssel ersetzen').scrollIntoView({ block: 'center' }); await wait(200); picture('23-verbunden');
go('start'); await sees('Schwelle geplant'); check(document.querySelector('.heute h1').innerText === 'Schwelle geplant' && page().includes('Heute, 40 min'), 'das Training von heute steht auf der Startseite'); check(page().includes('Ohne Wattvorgaben') && page().includes('Lockere Ausfahrt') && !page().includes('Lauf'), 'nur Radtrainings, ohne Watt mit Hinweis');
scrollTo(0, 0); const start = document.querySelector('.heute .knopf').getBoundingClientRect(); check(start.bottom <= innerHeight, 'der Startknopf ist ohne Scrollen zu sehen');
await wait(200); picture('24-kalender'); await click('Dunkel').catch(() => {}); await wait(400); picture('25-kalender-dunkel'); await wait(300);
check(document.documentElement.scrollHeight <= innerHeight, 'die Startseite passt ohne Scrollen auf den Bildschirm');
go('profil'); await click('Daten exportieren'); await sees('Exportiert: 2 Fahrten und 3 Trainings.'); check(true, 'Export geschrieben'); button('Daten exportieren').scrollIntoView({ block: 'center' }); await wait(200); picture('26-daten'); await wait(300);
return 'Teil 4';
