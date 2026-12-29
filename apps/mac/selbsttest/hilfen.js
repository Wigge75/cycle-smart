// Gemeinsamer Anfang aller Teile: bedient die echte Oberfläche wie ein Mensch, über sichtbare Texte.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (text) => alert(text);
const check = (ok, text) => { if (!ok) throw new Error(`Nicht erfüllt: ${text}. Seite: ${document.body.innerText.slice(0, 400)}`); say(`  ok  ${text}`); };
const until = async (f, text, seconds = 10) => { for (let i = 0; i < seconds * 10; i++) { const v = f(); if (v) return v; await wait(100); } throw new Error(`Zeit abgelaufen: ${text}. Seite: ${document.body.innerText.slice(0, 400)}`); };
const page = () => document.body.innerText;
const sees = (text, seconds) => until(() => page().includes(text), `„${text}“ erscheint`, seconds);
const button = (text, inside = document) => [...inside.querySelectorAll('button,a')].find((b) => (b.innerText.trim() || b.ariaLabel) === text || b.ariaLabel === text);
const click = async (text, inside) => (await until(() => button(text, inside), `Knopf „${text}“`)).click();
const type = (input, value) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); };
const mac = (op, args = {}) => window.webkit.messageHandlers.mac.postMessage({ op, ...args });
const picture = (name) => say(`bild ${name}`); // hält die Seite kurz an, danach ist die Anzeige einen Moment alt
const go = (path) => { location.hash = `/${path}`; };
/** Gefahrene Sekunden laut Bildschirm. */
const ridden = () => { const m = /(\d+):(\d\d) gefahren/.exec(page()); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
