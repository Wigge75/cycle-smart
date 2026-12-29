// Nach dem normalen Beenden mitten in der Fahrt: offene Fahrt speichern. Danach Neuladen während der Fahrt
const stage = sessionStorage.getItem('teil3');
if (stage === 'demo') {
  await sees('Wer fährt heute?'); check(document.querySelector('.leiste').innerText.includes('Demo') && page().includes('Jonas'), 'Demo-Modus: eigene Leiste, Beispielprofile');
  document.querySelector('.person').click(); await sees('Geplant'); go('fahrten'); await sees('Noch keine Fahrten'); check(true, 'Demo sieht keine echten Fahrten');
  sessionStorage.setItem('teil3', 'zurück'); say('wechseln'); await click('Demo beenden'); await wait(10000);
}
if (stage === 'zurück') { await sees('Hallo Test'); check(!document.querySelector('.leiste'), 'zurück bei echten Geräten und Profilen'); return 'Teil 3'; }
const second = page().includes('Deine Fahrt ist noch offen') || await until(() => page().includes('Deine Fahrt ist noch offen'), 'offene Fahrt');
if (!stage) {
  sessionStorage.setItem('teil3', '1');
  await click('Beenden und speichern'); await sees('Gespeichert'); check(second, 'nach dem Beenden der App wird die Fahrt angeboten');
  go('start'); await until(() => [...document.querySelectorAll('button')].find((b) => b.innerText.startsWith('Mit ')), 'verbunden').then((b) => b.click());
  await sees('Freies Fahren'); await wait(5000); say('neuladen'); await wait(60000);
}
check(true, 'nach dem Neuladen wird die Fahrt angeboten');
await click('Verwerfen'); await sees('Fahrt verwerfen?'); await click('Verwerfen'); await until(() => !page().includes('verwerfen'), 'Rückfrage weg');
go('fahrten'); await sees('2 Fahrten'); picture('13-zwei-fahrten');
await click('Geräte'); sessionStorage.setItem('teil3', 'demo'); say('wechseln'); await click('Demo starten'); await wait(10000);
