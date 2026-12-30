// Verbinden, automatischen Upload einschalten, geplantes Training fahren. intervals.icu ist beim ersten Versuch gestört
await sees('Wer fährt heute?'); document.querySelector('.person').click(); await sees('Hallo Test');
go('fahrten'); await until(() => document.querySelector('.fahrten a'), 'Fahrten'); document.querySelector('.fahrten li:last-child a').click(); await sees('dann kannst du Fahrten direkt hochladen'); check(!button('Zu intervals.icu hochladen'), 'ohne Verbindung kein Knopf, nur der Weg dorthin');
go('profil'); await until(() => document.getElementById('key'), 'Schlüsselfeld'); type(document.getElementById('key'), KEY); await click('Kalender verbinden'); await sees('Verbunden mit Testkonto');
const toggle = document.querySelector('.schalter input'); check(!toggle.checked, 'der automatische Upload ist zuerst aus'); toggle.click(); await until(() => document.querySelector('.schalter input').checked, 'eingeschaltet'); toggle.scrollIntoView({ block: 'center' }); await wait(200); picture('40-upload-profil');
await click('Speichern'); await sees('Gespeichert'); check(document.querySelector('.schalter input').checked, 'Speichern lässt den Schalter an');
const stimme = document.querySelector('[aria-labelledby=sprachtitel] input'); check(!stimme.checked, 'die Sprachsteuerung ist zuerst aus'); stimme.click(); await until(() => document.querySelector('[aria-labelledby=sprachtitel] input').checked, 'Sprachsteuerung an'); stimme.scrollIntoView({ block: 'center' }); await wait(200); picture('43-sprachsteuerung');
check(!(await mac('voiceSay', { command: 'up' })), 'ohne Fahrt hört niemand zu');
go('start'); await sees('Schwelle geplant'); await until(() => button('Training starten'), 'KICKR verbunden', 15); await click('Training starten');
await until(() => ridden() >= 5, 'Fahrt läuft', 20); check(page().includes('Hört zu'), 'die Fahrt zeigt, dass das Mikrofon läuft');
await mac('voiceSay', { command: 'up' }); await sees('Power hoch, 105 %'); await wait(200); picture('44-befehl'); await mac('voiceSay', { command: 'down' }); await sees('Power runter, 100 %');
await mac('voiceSay', { command: 'pause' }); await sees('Pausiert seit'); await mac('voiceSay', { command: 'resume' }); await until(() => button('Pause'), 'fährt nach „Weiter“ weiter');
await click('Pause'); await click('Beenden'); await sees('Fahrt\nbeenden?'); await click('Speichern');
await sees('Noch nicht hochgeladen'); check(!(await mac('voiceSay', { command: 'up' })), 'nach der Fahrt ist das Mikrofon aus'); check(page().includes('antwortet mit 503'), 'die Störung wird erklärt'); button('Jetzt versuchen').scrollIntoView({ block: 'center' }); await wait(200); picture('41-upload-wartet');
await wait(1600); await click('Jetzt versuchen'); await sees('Bei intervals.icu angekommen'); check(!button('Jetzt versuchen'), 'der zweite Versuch klappt'); await wait(200); picture('42-upload-fertig');
go('fahrten'); await until(() => document.querySelector('.fahrten a'), 'Fahrten'); document.querySelector('.fahrten li:last-child a').click(); await click('Zu intervals.icu hochladen'); await sees('Bei intervals.icu angekommen'); check(true, 'ältere Fahrt auf Knopfdruck'); await wait(300);
// Eigene Trainings löschen, einzeln und nach Filter
go('bibliothek'); await until(() => document.querySelector('.liste li'), 'Bibliothek'); const all = document.querySelectorAll('.liste li').length, search = document.querySelector('.suche input'), rows = () => document.querySelectorAll('.liste li').length;
check(!page().includes('eigene löschen'), 'ohne Filter kein Knopf für mehrere'); type(search, 'Mein Berg'); await until(() => rows() === 1, 'Suche'); await click('Training löschen'); await click('Ja, löschen'); await sees('Nichts gefunden'); check(true, 'ein Training gelöscht');
type(search, 'e'); await click('2 eigene löschen'); await sees('2 eigene Trainings löschen?'); picture('45-mehrere-loeschen'); await click('Ja, löschen'); await until(() => !page().includes('löschen?') && !page().includes('eigene löschen'), 'gelöscht');
await click('Filter löschen'); await until(() => rows() === all - 3, 'nur die Beispiele'); check(true, 'nach Filter gelöscht, die Beispiele bleiben'); go('fahrten'); await until(() => document.querySelectorAll('.fahrten a').length === 4, 'alle Fahrten'); check(true, 'die Fahrten bleiben'); await wait(300);
// Fahrt löschen
document.querySelector('.fahrten li:last-child a').click(); await click('Fahrt löschen'); await sees('gehen endgültig verloren'); check(page().includes('Bei intervals.icu bleibt die Fahrt'), 'die Rückfrage nennt, was bleibt'); button('Ja, löschen').scrollIntoView({ block: 'center' }); await wait(200); picture('46-fahrt-loeschen');
await click('Abbrechen'); await until(() => button('Fahrt löschen'), 'Rückfrage weg'); check(!page().includes('endgültig'), 'Abbrechen löscht keine Fahrt'); await click('Fahrt löschen'); await click('Ja, löschen');
await until(() => document.querySelectorAll('.fahrten a').length === 3, 'Liste ohne die Fahrt'); check(true, 'Fahrt gelöscht, die anderen bleiben'); await wait(300);
return 'Teil 8';
