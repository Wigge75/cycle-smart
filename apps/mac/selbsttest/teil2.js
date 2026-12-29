// Neu gebaute App nach dem harten Beenden: fortsetzen, beenden, Liste, Protokoll. Dann frei fahren und normal beenden
await sees('Deine Fahrt ist noch offen'); picture('9-offen');
await click('Fortsetzen'); const start = await until(ridden, 'Fahrbildschirm'); say(`FORTGESETZT ${start}`);
await until(() => ridden() >= start + 5, 'KICKR verbindet sich ohne Auswahl, die Fahrt läuft weiter', 15);
check(page().includes('101 %'), 'Intensität ist erhalten');
await click('Pause'); await click('Beenden'); await sees('Fahrt\nbeenden?'); await click('Speichern'); await sees('Gespeichert'); picture('10-zusammenfassung');
await click('FIT-Datei sichern'); await sees('FIT-Datei gesichert'); picture('10b-fit');
await click('Protokoll kopieren'); await sees('Kopiert');
go('fahrten'); await sees('1 Fahrt'); picture('11-fahrten'); document.querySelector('.fahrten a').click(); await sees('Alle Fahrten');
go('bibliothek'); await sees('Selbsttest'); check(true, 'geladene Trainings sind noch da');
go('start'); await sees('Letzte Fahrten'); picture('12-start');
await until(() => [...document.querySelectorAll('button')].find((b) => b.innerText.startsWith('Mit '))?.click() ?? page().includes('Zielwatt'), 'freies Fahren startet');
await sees('Freies Fahren'); await wait(6000); return 'Teil 2';
