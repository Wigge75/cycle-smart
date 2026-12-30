// Erster Start bis zum harten Beenden mitten in der Fahrt
await sees('Wer bist du?'); picture('1-profil');
await click('Profil anlegen'); check(page().includes('Bitte 50 bis 600 W'), 'leeres Profil wird abgelehnt');
for (const [id, v] of Object.entries({ name: 'Test', ftp: '200', maxHeartRate: '185', weight: '75', maxWatts: '220' })) type(document.getElementById(id), v);
await click('Profil anlegen'); await sees('Hallo Test'); picture('2-start');
check(!document.querySelector('.leiste'), 'keine Demo-Leiste mit echten Geräten');

go('bibliothek'); await sees('MRC-Dateien laden');
const mrc = (name, body) => new File([`[COURSE HEADER]\nMINUTES PERCENT\n[END COURSE HEADER]\n[COURSE DATA]\n${body}\n[END COURSE DATA]\n`], name);
const files = new DataTransfer();
files.items.add(mrc('Selbsttest_SP5.mrc', '0 50\n0.2 100\n0.2 150\n5 150')); files.items.add(mrc('Zweites_SP9.mrc', '0 60\n3 60')); files.items.add(mrc('Kopie.mrc', '0 60\n3 60')); files.items.add(new File(['x'], 'falsch.mrc'));
const input = document.querySelector('input[type=file]'); input.files = files.files; input.dispatchEvent(new Event('change', { bubbles: true }));
await sees('2 Trainings geladen'); check(page().includes('1 schon vorhanden') && page().includes('1 nicht lesbar'), 'Import meldet Doppelte und Unlesbare');
check(page().includes('Wird auf 220 Watt begrenzt'), 'Hinweis auf die Wattgrenze'); picture('3-bibliothek');

go('geraete'); await sees('Noch nicht ausgewählt'); picture('4-geraete');
const row = (i) => document.querySelectorAll('section.geraet')[i];
await click('Smart-Trainer: Suchen'); await sees('Sucht …'); check(page().includes('Tritt kurz in die Pedale'), 'Rückmeldung beim Suchen'); picture('5-suche');
await click('KICKR SIM'); await until(() => row(0).innerText.includes('Verbunden'), 'KICKR verbunden');
await click('Brustgurt: Suchen'); await until(() => row(1).innerText.includes('HRM SIM'), 'Brustgurt gefunden'); check(!row(1).innerText.includes('KICKR SIM'), 'KICKR steht nicht bei den Brustgurten'); await click('HRM SIM'); await until(() => row(1).innerText.includes('Verbunden'), 'Brustgurt verbunden');
await until(() => /\d+\s*W/.test(row(0).innerText), 'Watt kommen an');
check(page().includes('Es geht nur der rechte Klicker') && !page().includes('Tasten am Klicker'), 'Erklärung zum Klicker, Belegung erst nach der Auswahl');
await click('Klicker: Suchen'); await sees('Zwift Click SIM'); check(/Zwift Click SIM[\s\S]*der rechte[\s\S]*Zwift Click L[\s\S]*wohl der linke Klicker/.test(row(2).innerText), 'der rechte Klicker steht oben, vor dem linken wird gewarnt'); picture('6a-klicker'); await wait(300);
await click('Zwift Click SIM'); await until(() => row(2).innerText.includes('Verbunden'), 'Klicker verbunden'); check(!document.querySelector('.tasten input').checked, 'Wachhalten ist ausgeschaltet');
const press = (name) => mac('testPress', { bits: { A: [0xef, 0xff, 0xff, 0xff, 0x0f], Z: [0xff, 0xfe, 0xff, 0xff, 0x0f], B: [0xdf, 0xff, 0xff, 0xff, 0x0f] }[name] });
await click('Hoch: A'); await press('B'); await sees('Hoch: B'); await click('Hoch: B'); await press('A'); await sees('Hoch: A'); check(page().includes('Runter: Z'), 'Klicker-Tasten lassen sich belegen'); picture('6-verbunden');

go('bibliothek'); await click('Training starten', await until(() => { const b = [...document.querySelectorAll('.liste button')].find((x) => x.innerText.includes('Selbsttest')); b?.click(); return b && document.querySelector('.vorschau'); }, 'Training gefunden'));
await until(() => ridden() >= 5, 'Fahrt läuft', 15);
const before = ridden(); await mac('testDrop', { seconds: 2 }); await sees('getrennt', 3); check(/Bis 0:\d\d ist alles gespeichert/.test(page()), 'Abbruch zeigt den gespeicherten Stand'); picture('7-abbruch');
await until(() => ridden() > before + 1, 'verbindet sich selbst neu und fährt weiter', 15);
await click('Intensität erhöhen'); await sees('101 %');
await press('A'); await sees('102 %'); await press('Z'); await sees('101 %'); const awake = ridden(); await mac('testSleep'); await sees('Klicker schläft', 3); await until(() => !page().includes('Klicker schläft'), 'Klicker wieder da', 5); await press('A'); await sees('102 %'); await press('Z'); await sees('101 %');
await until(() => ridden() > awake, 'die Fahrt läuft ohne Klicker weiter', 5);
await click('Pause'); await sees('Pausiert seit'); const paused = ridden(); await wait(2500); check(ridden() === paused, 'Pause hält die Zeit an'); await click('Weiter');
await until(() => ridden() >= 16, 'zweiter Abschnitt', 20); picture('8-fahrt');
say('ausblenden'); await wait(400); const hidden = ridden(), t0 = Date.now(); let ticks = 0; const timer = setInterval(() => ticks++, 100); await wait(8000); clearInterval(timer);
const gone = (Date.now() - t0) / 1000, rode = ridden() - hidden; say(`  Im Hintergrund: ${rode} s gefahren in ${gone.toFixed(1)} s, ${ticks} von 80 Takten, Seite „${document.visibilityState}“`);
check(Math.abs(rode - gone) <= 1.5 && ticks > 60, 'im Hintergrund läuft die Fahrt ungebremst weiter'); say('einblenden');
await until(() => ridden() >= 28, 'weiter bis zum Absturz', 20);
say(`BEREIT ${ridden()}`); await wait(60000);
