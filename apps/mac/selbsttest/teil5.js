// Neuer Rechner ohne Daten. PACK ist der Export aus Teil 4
await sees('Wer bist du?'); picture('27-neuer-rechner'); check(!!button('Daten importieren'), 'Import geht vor dem ersten Profil');
const choose = (bytes) => { const files = new DataTransfer(), input = document.querySelector('input[type=file]'); files.items.add(new File([bytes], 'export.json.gz')); input.files = files.files; input.dispatchEvent(new Event('change', { bubbles: true })); };
const bytes = Uint8Array.from(atob(PACK), (c) => c.charCodeAt(0));
choose(bytes.slice(0, 500)); await sees('Die Datei ist beschädigt'); check(true, 'abgeschnittene Datei wird erklärt');
choose(bytes); await sees('Wer fährt heute?'); document.querySelector('.person').click(); await sees('Hallo Test'); check(document.querySelectorAll('.letzte li').length === 2, 'beide Fahrten sind da');
go('bibliothek'); await sees('Mein Berg'); check(page().includes('Umbenannt'), 'Trainings mit Titeln sind da'); check(document.querySelectorAll('.liste .stern[aria-pressed=true]').length === 1, 'der Favorit ist mit umgezogen');
go('profil'); await until(() => document.getElementById('ftp')?.value === '205', 'Profil mit FTP'); check(page().includes('Kalender verbinden'), 'der Schlüssel kommt nicht mit');
choose(bytes); await sees('Nichts Neues in der Datei.'); check(true, 'zweimal importieren schadet nicht');
go('start'); await sees('Letzte Fahrten'); check(document.documentElement.scrollHeight <= innerHeight, 'die Startseite passt ohne Scrollen auf den Bildschirm'); await wait(300);
return 'Teil 5';
