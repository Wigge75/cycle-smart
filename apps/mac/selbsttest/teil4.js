// Ordner laden, Titel ersetzen, Schlagworte, Profil ändern
await sees('Wer fährt heute?'); document.querySelector('.person').click(); await sees('Hallo Test');
go('bibliothek'); await until(() => button('Ordner laden'), 'Ordner laden'); say('klick Ordner laden'); await sees('1 Training geladen', 15); check(page().includes('1 vorhandenes Training hat'), 'Ordner geladen, neuer Titel wird erkannt'); picture('19-ordner');
await click('Titel ersetzen'); await until(() => !page().includes('1 Training geladen'), 'Hinweis weg'); check(page().includes('Umbenannt') && !page().includes('Zweites'), 'Titel ersetzt, nichts doppelt');
const kind = document.querySelector('select[aria-label=Typ]'); check([...kind.options].some((o) => o.value === 'Berge'), 'der Unterordner ist ein Schlagwort'); check([...kind.options].every((o) => !o.value || /\([1-9]\d*\)$/.test(o.text)), 'kein Filtereintrag ohne Training');
Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(kind, 'Berge'); kind.dispatchEvent(new Event('change', { bubbles: true })); await until(() => document.querySelectorAll('.liste li').length === 1, 'Filter nach Schlagwort');
await click('Titel und Schlagworte'); await until(() => document.getElementById('titel'), 'Bearbeiten'); type(document.getElementById('titel'), 'Mein Berg'); type(document.getElementById('schlagworte'), 'Berge, Lieblinge'); picture('20-bearbeiten');
await click('Speichern'); await until(() => document.querySelector('.vorschau').innerText.includes('Mein Berg'), 'neuer Titel'); check(page().includes('Lieblinge'), 'Titel und Schlagworte geändert');
go('profil'); await until(() => document.getElementById('ftp'), 'Profil'); type(document.getElementById('ftp'), '205'); await click('Speichern'); await sees('Gespeichert');

check(!/Server|Google-Konto|intervals\.icu/.test(page()), 'im Profil steht nichts von einem Server');
go('start'); await sees('Letzte Fahrten'); await wait(300); check(document.documentElement.scrollHeight <= innerHeight, 'die Startseite passt ohne Scrollen auf den Bildschirm'); picture('21-start'); await wait(300);
return 'Teil 4';
