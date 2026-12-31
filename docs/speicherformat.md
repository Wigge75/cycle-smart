# Speicherformat der Fahrten

Version 1. Code: [journal.ts](../packages/core/src/journal.ts) (Format), [archive.ts](../apps/web/src/speicher/archive.ts) (Ablauf), [Files.swift](../apps/mac/Sources/Files.swift) (Festplatte).

Alles liegt in `~/Library/Application Support/Cycle Smart`, außerhalb der App. Ein Neubau, Ersetzen oder Löschen der App ändert dort nichts.

| Datei | Inhalt |
|---|---|
| `fahrten/<id>.jsonl` | Die Fahrt selbst, maßgeblich. Eine Zeile JSON je Ereignis, wird nur verlängert |
| `fahrten/<id>.json` | Kurzfassung für die Liste. Fehlt sie, erzeugt die App sie aus der Fahrt neu |
| `trainings/<id>.json` | Geladene MRC-Datei im Original, dazu eigener Titel, Schlagworte, Uhrzeit der letzten Änderung und die Profile, denen es gehört |
| `kalender.json` | Letzter Stand der geplanten Trainings aus intervals.icu. Lässt sich jederzeit neu holen |
| `uploads.json` | Je Fahrt, ob sie bei intervals.icu angekommen ist, noch wartet oder abgelehnt wurde |
| `schluessel.json` | Schlüssel für intervals.icu je Profil, unverschlüsselt, Rechte 600 |
| `sprache.txt` | Gewählte Sprache: `auto`, `de` oder `en`. Fehlt sie, gilt `auto` |
| `profile.json`, `geraete.json` | Profile samt Favoriten (`favorites`, Kennungen der Trainings) und bekannte Geräte, dazu die Tasten des Klickers |

## Zeilen einer Fahrt

| `type` | Wann | Inhalt |
|---|---|---|
| `head` | erste Zeile | `version`, `id`, Beginn, Abstand zu UTC in Minuten, Stand der App, Werte des Fahrers, Training, Gerätenamen |
| `point` | jede gefahrene Sekunde | `t` (Sekunde ohne Pausen), `at` (Uhrzeit in ms), `power`, `cadence`, `heartRate`, `target`, `powerSpeed` und `trainerSpeed` (beide m/s) |
| `state` | bei geänderter Intensität oder Zielwatt | was zum Fortsetzen nötig ist, samt Abschnitten |
| `log` | bei Ereignissen | Verbindungen, Abbrüche, Fehler, Pausen |
| `belt` | jede Meldung des Brustgurts, auch in Pausen | `at`, `bpm` (0 heißt: kein Puls gefunden), `contact` (Hautkontakt, `null` wenn der Gurt ihn nicht meldet), `rr` (Abstände der Herzschläge in ms) |
| `end` | beim Beenden | Uhrzeit. Ohne diese Zeile ist die Fahrt offen und wird beim nächsten Start angeboten |

- Beim Löschen einer beendeten Fahrt verschwinden erst die Kurzfassung, dann die Fahrt und ihr Eintrag in `uploads.json`.
- Fehlende Messwerte sind `null`, nicht 0. Pausen erkennt man am Sprung in `at`.
- `belt` dient nur der Fehlersuche bei falschem Puls. Anzeige, Zusammenfassung und FIT-Datei nutzen `heartRate` aus `point`. Fahrten aus älteren Versionen haben diese Zeilen nicht, ältere Versionen überspringen sie.
- Jede Zeile ist auf der Festplatte, bevor die nächste kommt. Ein Absturz kostet höchstens die letzte Sekunde.
- Eine abgerissene Zeile wird übersprungen. Doppelte Sekunden sind unschädlich, die letzte gilt.
- Dateien mit höherer Version fasst die App nicht an.

## Tempo und Kilometer

- `powerSpeed` ist aus den Watt gerechnet (ebene Strecke) und gilt für Anzeige, Zusammenfassung und Gesamtstrecke. Strecke in m = Summe von `powerSpeed` über alle Sekunden. Auch die FIT-Datei nimmt diese Werte.
- Das verwendete Fahrergewicht steht im Kopf unter `rider.weight`. Dazu kommen fest 10 kg Rad (`BIKE_KG` in [metrics.ts](../packages/core/src/metrics.ts)). Spätere Änderungen am Profil ändern alte Fahrten nicht.
- `trainerSpeed` ist das vom KICKR gemeldete Tempo. Es dient nur dem Vergleich und wird nicht angezeigt.

## FIT-Datei

Entsteht auf Knopfdruck aus der gespeicherten Fahrt, Code: [fit.ts](../packages/core/src/fit.ts) (Inhalt), [fitwriter.ts](../packages/core/src/fitwriter.ts) (Format). Sie wird nicht in der App abgelegt und lässt sich jederzeit neu erzeugen.

- Sportart Radfahren, Unterart Indoor. Ein Datenpunkt je gefahrener Sekunde, fehlende Werte bleiben leer.
- Jeder Abschnitt des Trainings ist eine Runde, freies Fahren eine einzige. Pausen halten die Uhr an.
- TSS und Intensitätsfaktor nutzen den FTP zu Beginn der Fahrt. Die App zeigt sie nicht an.
- Dieselbe Datei geht auch zu intervals.icu, Code: [uploads.ts](../apps/web/src/speicher/uploads.ts).
- Dieselbe Fahrt ergibt immer dieselbe Datei. Garmin sollte einen zweiten Import daran als doppelt erkennen, das ist noch nicht geprüft.

## Exportdatei

`Cycle Smart <Datum>.json.gz`, Code: [transfer.ts](../apps/web/src/speicher/transfer.ts). Gepackter Text, eine Zeile JSON je Eintrag:

1. Kopf: `format`, `version`, `createdAt`
2. je Datei `name` und `text`: `profile.json`, eigene Trainings und beendete Fahrten im Original
3. Ende: `end` mit der Anzahl. Fehlt es, lehnt der Import die Datei ab

Der Import ergänzt nur, was fehlt, und überschreibt keine Fahrt. Schlüssel, Kalender, der Stand der Uploads und bekannte Geräte sind nicht enthalten.
