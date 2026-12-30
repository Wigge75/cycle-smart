# Cycle Smart: Kontext für die Planung

## Für wen
Eine kostenlose, quelloffene App für alle mit einem Smart-Trainer, nicht nur für den Entwickler.

## Grundsätze
- Kein Konto, kein Abo, kein eigener Server. Externe Dienste sind freiwillig.
- Fahren, Speichern und Export funktionieren ohne Internet.
- Nichts auf persönliche Geräte, Konten oder Gewohnheiten zuschneiden.
- Voreinstellungen sind vorsichtig: Daten verlassen das Gerät nur nach Zustimmung.
- Einrichtung und Fehler so erklären, dass es ohne Vorwissen klappt.
- Alle Texte auf Deutsch und Englisch.
- Nur als getestet nennen, was an echten Geräten geprüft ist.

## Entscheidungen
- Automatischer Upload zuerst nur zu intervals.icu, mit Zuordnung zum geplanten Training.
- intervals.icu reicht Fahrten nicht an Strava oder Garmin weiter (Stand Dezember 2026). Dafür gibt es den FIT-Export.

## Prüfen
- Während der Arbeit nur prüfen, was zur Änderung passt: bei Texten und kleinen Anpassungen `npm run typecheck` und der betroffene Test, etwa `node --test apps/web/src/app/i18n.test.ts`.
- Alles prüfen erst vor dem Hochladen zu GitHub: `npm run typecheck`, `npm test` und `npm run mac-app-selbsttest` (rund 2 Minuten).

## Release
- Für ein neues Release die Version in der `package.json` erhöhen und [docs/release-notizen.md](docs/release-notizen.md) anpassen, Englisch und Deutsch, mit der Version in der ersten Zeile.
- Nach dem Merge auf `main` baut GitHub das DMG und legt einen Release-Entwurf an. Veröffentlicht wird von Hand. Ohne neue Version ändert sich kein Release.
- Mit dem Veröffentlichen geht auch die iPad-Version online ([ipad.yml](.github/workflows/ipad.yml)). Name der Datenbank und Adresse müssen bleiben, sonst sind die Fahrten der Nutzer weg.
