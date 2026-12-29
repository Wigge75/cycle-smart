// Verbinden, automatischen Upload einschalten, geplantes Training fahren. intervals.icu ist beim ersten Versuch gestört
await sees('Wer fährt heute?'); document.querySelector('.person').click(); await sees('Hallo Test');
go('fahrten'); await until(() => document.querySelector('.fahrten a'), 'Fahrten'); document.querySelector('.fahrten li:last-child a').click(); await sees('dann kannst du Fahrten direkt hochladen'); check(!button('Zu intervals.icu hochladen'), 'ohne Verbindung kein Knopf, nur der Weg dorthin');
go('profil'); await until(() => document.getElementById('key'), 'Schlüsselfeld'); type(document.getElementById('key'), KEY); await click('Kalender verbinden'); await sees('Verbunden mit Testkonto');
const toggle = document.querySelector('.schalter input'); check(!toggle.checked, 'der automatische Upload ist zuerst aus'); toggle.click(); await until(() => document.querySelector('.schalter input').checked, 'eingeschaltet'); toggle.scrollIntoView({ block: 'center' }); await wait(200); picture('40-upload-profil');
await click('Speichern'); await sees('Gespeichert'); check(document.querySelector('.schalter input').checked, 'Speichern lässt den Schalter an');
go('start'); await sees('Schwelle geplant'); await until(() => button('Training starten'), 'KICKR verbunden', 15); await click('Training starten');
await until(() => ridden() >= 5, 'Fahrt läuft', 20); await click('Pause'); await click('Beenden'); await sees('Fahrt\nbeenden?'); await click('Speichern');
await sees('Noch nicht hochgeladen'); check(page().includes('antwortet mit 503'), 'die Störung wird erklärt'); button('Jetzt versuchen').scrollIntoView({ block: 'center' }); await wait(200); picture('41-upload-wartet');
await wait(1600); await click('Jetzt versuchen'); await sees('Bei intervals.icu angekommen'); check(!button('Jetzt versuchen'), 'der zweite Versuch klappt'); await wait(200); picture('42-upload-fertig');
go('fahrten'); await until(() => document.querySelector('.fahrten a'), 'Fahrten'); document.querySelector('.fahrten li:last-child a').click(); await click('Zu intervals.icu hochladen'); await sees('Bei intervals.icu angekommen'); check(true, 'ältere Fahrt auf Knopfdruck'); await wait(300);
return 'Teil 8';
