// Findet deutsche Reste auf der Seite, auch in Beschriftungen für Screenreader und Hinweisen am Mauszeiger.
const GERMAN = /[^\n]*(?:[äöüß„]|\b(?:und|oder|der|die|das|dein|deine|nicht|noch|kein|keine|mit|von|bis|auf|ab|ist|sind|Fahrt|Fahrten|Gerät|Puls|Brustgurt|Ziel|Weiter|Beenden|Speichern|Suchen|Heute|Geplant|Erholung|Grundlage|Schwelle|Anaerob|leicht|mittel|hart|Uhr|Schlagworte|Sprache|verbunden|getrennt)\b)[^\n]*/i;
const english = (where) => {
  const names = ['aria-label', 'title', 'placeholder', 'data-titel'], labels = [...document.querySelectorAll(names.map((n) => `[${n}]`).join())].flatMap((e) => names.map((n) => e.getAttribute(n) ?? ''));
  const rest = GERMAN.exec([document.title, page(), ...labels, ...[...document.querySelectorAll('option')].map((o) => o.text)].join('\n'));
  check(!rest, `${where} ist ganz englisch${rest ? `, außer: ${rest[0]}` : ''}`);
};
