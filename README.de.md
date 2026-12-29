# Cycle Smart

[English](README.md)

Kostenlose Mac-App für Indoor-Cycling mit einem Smart-Trainer. Sie steuert den Widerstand nach Trainingsplan (ERG-Modus), speichert jede Fahrt auf dem eigenen Mac und erzeugt FIT-Dateien für Uploads auf Trainingsplattformen. Ohne Konto, ohne Abo, ohne Server.

**Stand:** benutzbar, aber noch jung. Es gibt keine fertige App zum Herunterladen, du [baust sie selbst](#selbst-bauen). Ein Hobbyprojekt ohne Support.

## Was die App kann

- **Fahren:** nach Trainingsplan oder frei mit gewählter Wattzahl. Die Intensität lässt sich während der Fahrt ändern.
- **Trainings:** 15 Beispiele sind dabei, eigene lädst du als MRC-Dateien, auch ganze Ordner auf einmal.
- **Sicher gespeichert:** Jede Sekunde landet sofort auf der Festplatte. Eine unterbrochene Fahrt kannst du fortsetzen, speichern oder verwerfen.
- **Kalender:** geplante Radtrainings der nächsten zwei Wochen aus intervals.icu, mit deinem eigenen API-Schlüssel.
- **Upload:** Fahrten auf Knopfdruck oder automatisch zu intervals.icu, passend zum geplanten Training. Der Upload ist mit dem echten intervals.icu geprüft, die Zuordnung zum geplanten Training bisher nur mit einem nachgebauten.
- **Andere Plattformen:** Fahrt als FIT-Datei sichern und etwa bei Garmin Connect oder Strava von Hand importieren. intervals.icu gibt Fahrten nicht dorthin weiter.
- **Profile:** mehrere Personen auf einem Mac, jede mit eigener FTP, eigenen Zonen und eigenem Brustgurt.
- **Export und Import:** alle Profile, Trainings und Fahrten in einer Datei, als Sicherung oder für einen anderen Mac.
- **Deutsch und Englisch:** nach der Sprache deines Macs, umstellbar im Profil.
- **Demo-Modus:** alles ohne Trainer ausprobieren, unter „Geräte“.

## Geräte

Getestet mit einem Wahoo KICKR CORE 2 und einem Brustgurt Garmin HRM-Dual, bisher in einem kurzen Training von 6 Minuten:

- Der Widerstand folgt den Zielwatt, auch wenn du die Intensität änderst.
- Die Fahrt hält an, wenn du nicht mehr trittst, und geht beim Treten weiter.
- Nach dem Ziehen des Netzsteckers am Trainer verbindet sich die App neu, und die Fahrt geht weiter, sobald du trittst.
- Die FIT-Datei lässt sich bei Garmin Connect importieren, und geplante Trainings aus intervals.icu erscheinen.

Bisher nur mit simulierten Geräten geprüft: eine Fahrt fortsetzen, nachdem die App beendet wurde oder abgestürzt ist. Andere Trainer mit dem Bluetooth-Standard FTMS könnten funktionieren, sind aber nicht geprüft.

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
- **Deine Daten** bleiben auf deinem Mac in `~/Library/Application Support/Cycle Smart`, siehe [Speicherformat](docs/speicherformat.md). Ins Internet geht die App nur, wenn du intervals.icu verbindest, und dann nur dorthin. Fahrten lädt sie nur hoch, wenn du den Knopf drückst oder den automatischen Upload einschaltest. Der Schlüssel liegt unverschlüsselt in `schluessel.json`, lesbar nur für deinen Mac-Benutzer, und ist nicht im Export.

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

[MIT](LICENSE) für den Code dieses Projekts. Mitgelieferte Pakete behalten ihre eigene Lizenz: React (MIT) und die Schrift Hanken Grotesk (OFL 1.1), siehe [Lizenztexte](apps/web/public/THIRD-PARTY-LICENSES.txt). Die FIT-Dateien schreibt eigener Code. Cycle Smart gehört nicht zu Wahoo, Garmin oder intervals.icu.
