# Cycle Smart

[English](README.md)

Kostenlose Mac-App für Indoor-Cycling mit einem Smart-Trainer. Sie steuert den Widerstand nach Trainingsplan (ERG-Modus), speichert jede Fahrt auf dem eigenen Mac und erzeugt FIT-Dateien für Uploads auf Trainingsplattformen. Ohne Konto, ohne Abo, ohne Server.

**Stand:** in Arbeit, noch keine fertige Version zum Herunterladen. Ein Hobbyprojekt ohne Support.

## Was die App kann

- **Fahren:** nach Trainingsplan oder frei mit gewählter Wattzahl. Die Intensität lässt sich während der Fahrt ändern.
- **Trainings:** 15 Beispiele sind dabei, eigene lädst du als MRC-Dateien, auch ganze Ordner auf einmal.
- **Sicher gespeichert:** Jede Sekunde landet sofort auf der Festplatte. Eine unterbrochene Fahrt kannst du fortsetzen, speichern oder verwerfen.
- **Kalender:** geplante Radtrainings der nächsten zwei Wochen aus intervals.icu, mit deinem eigenen API-Schlüssel.
- **Garmin Connect:** Fahrt als FIT-Datei sichern und dort von Hand importieren.
- **Profile:** mehrere Personen auf einem Mac, jede mit eigener FTP, eigenen Zonen und eigenem Brustgurt.
- **Export und Import:** alle Profile, Trainings und Fahrten in einer Datei, als Sicherung oder für einen anderen Mac.
- **Deutsch und Englisch:** nach der Sprache deines Macs, umstellbar im Profil.
- **Demo-Modus:** alles ohne Trainer ausprobieren, unter „Geräte“.

## Geräte

Die Bluetooth-Steuerung wurde mit einem WAHOO Kickr Core 2 und einem Brustgurt Garmin HRM-Dual getestet. Andere Trainer mit dem Bluetooth-Standard FTMS könnten funktionieren, sind aber nicht geprüft. Neuverbinden nach einem Abbruch und Fortsetzen einer Fahrt sind bisher nur mit simulierten Geräten geprüft.

## Selbst bauen

Nötig sind ein Mac mit Apple-Chip, macOS 14 oder neuer, Xcode und Node.js ab Version 24. Einmalig die Bausteine laden:

```bash
npm install
```

App bauen und in „Programme“ legen, auch bei jedem Update. Die App muss dafür geschlossen sein:

```bash
npm run mac-app-installieren
```

Danach Profil anlegen, unter „Geräte“ den Trainer suchen und Bluetooth erlauben. Andere Apps wie Zwift oder Wahoo dabei schließen.

## Gut zu wissen

- **Tasten beim Fahren:** Leertaste für Pause und Weiter. Pfeil hoch und runter ändern um 1 % oder 5 W, mit Umschalt um 5 % oder 20 W.
- **Tempo und Kilometer** sind aus den Watt berechnet: ebene Strecke, dein Gewicht plus 10 kg Rad.
- **Deine Daten** bleiben auf deinem Mac in `~/Library/Application Support/Cycle Smart`, siehe [Speicherformat](docs/speicherformat.md). Ins Internet geht die App nur, wenn du intervals.icu verbindest, und dann nur dorthin. Der Schlüssel liegt unverschlüsselt in `schluessel.json`, lesbar nur für deinen Mac-Benutzer, und ist nicht im Export.

## Geplant

- Windows, zuerst im Browser

## Entwickeln

| Befehl | Zweck |
|---|---|
| `npm run prototyp` | Oberfläche im Browser, alles simuliert, mit Zeitraffer |
| `npm test` | Tests |
| `npm run typecheck` | Typprüfung |
| `npm run mac-app-selbsttest` | Baut die Mac-App und bedient sie mit simulierten Geräten |

| Ordner | Inhalt |
|---|---|
| [apps/mac](apps/mac/Sources/main.swift) | Mac-App in Swift: Fenster, Bluetooth, Dateien |
| [apps/web](apps/web/src/App.tsx) | Oberfläche und Fahrtsteuerung |
| [packages/core](packages/core/src/index.ts) | Trainings, Ablauf der Fahrt, Kennzahlen, FIT-Datei |
| [packages/bluetooth](packages/bluetooth/src/types.ts) | Trainer und Brustgurt, Neuverbinden, Simulator |

Kommentare im Code sind deutsch. Texte der Oberfläche stehen auf Deutsch im Code, die englischen dazu in [en.ts](apps/web/src/app/en.ts). Fehlt einer, melden es Typprüfung und Tests.

## Lizenz

[MIT](LICENSE) für den Code dieses Projekts. Mitgelieferte Pakete behalten ihre eigene Lizenz: React (MIT) und die Schrift Hanken Grotesk (OFL 1.1). Die FIT-Dateien schreibt eigener Code. Cycle Smart gehört nicht zu Wahoo, Garmin oder intervals.icu.
