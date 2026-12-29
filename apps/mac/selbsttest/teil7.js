// Erster Start auf Englisch, ohne Daten
await sees('Who are you?'); english('Neues Profil'); await click('Create profile'); await sees('Please enter 50 to 600 W'); english('Neues Profil mit Fehlern'); picture('39-new');
const files = new DataTransfer(), input = document.querySelector('input[type=file]'); files.items.add(new File(['x'], 'x.json.gz')); input.files = files.files; input.dispatchEvent(new Event('change', { bubbles: true }));
await sees('The file is damaged'); english('Import mit Fehler'); await wait(300);
return 'Teil 7';
