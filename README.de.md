# Cycle Smart

[English](README.md)

Kostenlose App für Indoor-Cycling mit einem Smart-Trainer, für den Mac und als Beta für das iPad. Sie steuert den Widerstand nach Trainingsplan (ERG-Modus), speichert jede Fahrt auf dem eigenen Gerät und erzeugt FIT-Dateien für Uploads auf Trainingsplattformen. Ohne Konto, ohne Abo, ohne Server.

**[Download für den Mac](https://github.com/Wigge75/cycle-smart/releases/latest)** (Apple-Chip, macOS 14 oder neuer), siehe [Installieren](#installieren).

**[Auf dem iPad öffnen](https://wigge75.github.io/cycle-smart/app/)** (Beta, in der App Bluefy), siehe [Auf dem iPad](#auf-dem-ipad-beta).

**Stand:** benutzbar, aber noch jung. Ein Hobbyprojekt ohne Support.

## Was die App kann

- **Fahren:** nach Trainingsplan oder frei mit gewählter Wattzahl. Die Intensität lässt sich während der Fahrt ändern.
- **Fernbedienung:** Intensität oder Zielwatt mit einem Zwift Click v2 am Lenker ändern, siehe [Zwift Click](#zwift-click).
- **Sprachsteuerung:** „Power hoch“, „Power runter“, „Pause“ und „Weiter“, einschaltbar im Profil. Dein Mac erkennt die Befehle selbst. Noch nicht beim Fahren mit Ventilator und Musik geprüft.
- **Trainings:** 15 Beispiele sind dabei, eigene lädst du als MRC-Dateien, auch ganze Ordner auf einmal. Löschen geht einzeln oder für alles, was ein Filter zeigt. Favoriten markierst du mit einem Stern und kannst nur sie anzeigen.
- **Sicher gespeichert:** Jede Sekunde landet sofort auf der Festplatte. Eine unterbrochene Fahrt kannst du fortsetzen, speichern oder verwerfen, eine beendete später löschen.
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

### Zwift Click

Du brauchst ihn nicht zum Fahren. Es geht nur der **rechte** Klicker des Zwift Click v2, der mit A, B, Y, Z und Plus. Der linke braucht laut anderen Projekten regelmäßig eine Freischaltung durch Zwift. Die App warnt beim Suchen, wenn sich ein Klicker als der linke meldet.

- **Einrichten:** Such unter „Geräte“ den Klicker und drück dabei eine Taste, damit er aufwacht.
- **Tasten:** A geht hoch, Z runter, beides änderbar. Ein Druck ändert im Training 1 %, beim freien Fahren 5 W. Halten zählt einmal.
- **Schlaf:** Rund eine Minute nach dem letzten Druck schläft er ein, die Fahrt läuft normal weiter. Zum Wecken hältst du eine Taste etwa 4 Sekunden.
- **Wachhalten (experimentell):** Auf Wunsch startet die App ihn während der Fahrt nach 45 Sekunden ohne Druck neu. Er ist dann ein paar Sekunden weg. Der Befehl ist nicht offiziell dokumentiert, deshalb ist das zuerst ausgeschaltet.

**Teststand:** Mit einem echten Zwift Click v2 in einem kurzen Test geprüft: Suchen samt Warnung vor dem linken Klicker, Tasten, Einschlafen, Wecken und Wachhalten. Eine lange Fahrt damit steht noch aus.

## Installieren

Nötig sind ein Mac mit Apple-Chip (M1 oder neuer) und macOS 14 oder neuer.

1. Lade die `.dmg`-Datei aus dem [neuesten Release](https://github.com/Wigge75/cycle-smart/releases/latest) und öffne sie.
2. Zieh „Cycle Smart“ auf „Programme“ und öffne die App dort. macOS blockiert sie beim ersten Mal, klick auf „Fertig“.
3. Öffne die Systemeinstellungen, „Datenschutz & Sicherheit“, scroll zu „Sicherheit“ und klick auf „Dennoch öffnen“.
4. Leg ein Profil an, such unter „Geräte“ deinen Trainer und erlaube Bluetooth. Schließ dabei andere Apps wie Zwift oder Wahoo.

macOS warnt, weil Apple nur Apps von Entwicklern mit bezahltem Konto prüft und dieses Projekt keines hat. Für ein Update beendest du die App und ersetzt sie durch die neue Version. Deine Daten bleiben erhalten, eventuell musst du die App noch einmal erlauben.

## Auf dem iPad (Beta)

Die iPad-Version läuft als Webseite. Safari und Chrome können auf dem iPad kein Bluetooth, deshalb brauchst du den kostenlosen Browser [Bluefy](https://apps.apple.com/de/app/id1492822055). Er gehört nicht zu diesem Projekt.

1. Installiere Bluefy und erlaube Bluetooth, wenn es danach fragt.
2. Öffne `https://wigge75.github.io/cycle-smart/app/` in Bluefy und leg ein Profil an.
3. Schließ andere Apps wie Zwift oder Wahoo. Tritt kurz in die Pedale, damit der Trainer aufwacht, tipp unter „Geräte“ auf „Verbinden“ und wähl ihn in der Liste aus. Das ist nach jedem Öffnen der Seite einmal nötig.
4. Lass die Seite beim Fahren sichtbar. Wechselst du die App oder sperrst das iPad, hält die Fahrt an.

**Exportiere deine Daten regelmäßig.** Profile, Trainings und Fahrten liegen nur in Bluefy auf diesem iPad. iOS kann diesen Speicher löschen, und eine Kopie gibt es sonst nirgends. Unter „Profil“ sichert „Daten exportieren“ alles in einer Datei, etwa in iCloud Drive. Auch die Mac-App kann sie importieren.

**Gut zu wissen:** Zum Öffnen der Seite brauchst du Internet. Die Sprachsteuerung gibt es nur am Mac. Hältst du den Klicker wach, blendet Bluefy bei jedem Neustart eine Meldung über die Trennung ein. Die App kann das nicht verhindern. Der Schlüssel für intervals.icu liegt unverschlüsselt im Browser, andere Seiten unter `wigge75.github.io` könnten ihn technisch lesen. Die Seite liegt bei GitHub, das wie bei jeder Webseite deine IP-Adresse sieht.

**Teststand:** auf einem iPad mit Bluefy, einem Wahoo KICKR CORE 2, einem Brustgurt und einem Zwift Click v2, nur in kurzen Fahrten. Eine lange Fahrt steht noch aus.

## Selbst bauen

Zusätzlich nötig sind Xcode und Node.js ab Version 24. Einmalig die Bausteine laden:

```bash
npm install
```

App bauen und in „Programme“ legen, auch bei jedem Update. Die App muss dafür geschlossen sein:

```bash
npm run mac-app-installieren
```

## Gut zu wissen

- **Tasten beim Fahren:** Leertaste für Pause und Weiter. Pfeil hoch und runter ändern um 1 % oder 5 W, mit Umschalt um 5 % oder 20 W.
- **Tempo und Kilometer** sind aus den Watt berechnet: ebene Strecke, dein Gewicht plus 10 kg Rad.
- **Deine Daten** bleiben am Mac in `~/Library/Application Support/Cycle Smart`, siehe [Speicherformat](docs/speicherformat.md). Ins Internet geht die App nur, wenn du intervals.icu verbindest, und dann nur dorthin. Fahrten lädt sie nur hoch, wenn du den Knopf drückst oder den automatischen Upload einschaltest. Der Schlüssel liegt unverschlüsselt in `schluessel.json`, lesbar nur für deinen Mac-Benutzer, und ist nicht im Export.

## Entwickeln

| Befehl | Zweck |
|---|---|
| `npm run prototyp` | Oberfläche im Browser, alles simuliert, mit Zeitraffer |
| `npm test` | Tests |
| `npm run typecheck` | Typprüfung |
| `npm run mac-app-selbsttest` | Baut die Mac-App und bedient sie mit simulierten Geräten |
| `npm run ipad-seite` | Baut die iPad-Seite nach `build/seite`, GitHub veröffentlicht sie mit jedem Release |
| `npm run mac-app-dmg` | Baut das DMG für einen Release, Version aus der `package.json` |

| Ordner | Inhalt |
|---|---|
| [apps/mac](apps/mac/Sources/main.swift) | Mac-App in Swift: Fenster, Bluetooth, Dateien |
| [apps/web](apps/web/src/App.tsx) | Oberfläche und Fahrtsteuerung |
| [packages/core](packages/core/src/index.ts) | Trainings, Ablauf der Fahrt, Kennzahlen, FIT-Datei |
| [packages/bluetooth](packages/bluetooth/src/types.ts) | Trainer, Brustgurt und Klicker, Neuverbinden, Simulator |

Kommentare im Code sind deutsch. Texte der Oberfläche stehen auf Deutsch im Code, die englischen dazu in [en.ts](apps/web/src/app/en.ts). Fehlt einer, melden es Typprüfung und Tests.

## Lizenz

[MIT](LICENSE) für den Code dieses Projekts. Mitgelieferte Pakete behalten ihre eigene Lizenz: React (MIT) und die Schrift Hanken Grotesk (OFL 1.1), siehe [Lizenztexte](apps/web/public/THIRD-PARTY-LICENSES.txt). Die FIT-Dateien schreibt eigener Code. Cycle Smart gehört nicht zu Zwift, Wahoo, Garmin oder intervals.icu und wird von ihnen nicht unterstützt.
