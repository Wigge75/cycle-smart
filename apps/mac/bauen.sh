#!/usr/bin/env bash
# Baut "build/Cycle Smart.app" aus der fertigen Oberfläche (apps/web/dist) und dem Swift-Teil.
# Aufruf über "npm run mac-app". Fahrten liegen nicht im Programmpaket und bleiben beim Neubau erhalten.
set -euo pipefail
cd "$(dirname "$0")"
# Apps, die auf dieser aufbauen, setzen APP_NAME, APP_ID, APP_NUMBER und ZUSATZ_MAC. Von Name und Kennung hängen Datenordner und Erlaubnisse ab.
NAME="${APP_NAME:-Cycle Smart}"; ID="${APP_ID:-io.github.wigge75.cycle-smart}"
VERSION="${APP_NUMBER:-$(node -p 'require("../../package.json").version')}"
# ZUSATZ_MAC: Ordner mit Swift-Dateien, die Sources/Zusatz.swift ersetzen
SOURCES=(); for f in Sources/*.swift; do if [ -z "${ZUSATZ_MAC:-}" ] || [ "$f" != Sources/Zusatz.swift ]; then SOURCES+=("$f"); fi; done
if [ -n "${ZUSATZ_MAC:-}" ]; then SOURCES+=("$ZUSATZ_MAC"/*.swift); fi
WEB="../web/dist"; [ -f "$WEB/index.html" ] || { echo "Erst die Oberfläche bauen: npm run build"; exit 1; }
if pgrep -f "$PWD/build/$NAME.app/Contents/MacOS/" >/dev/null; then echo "Die App ist offen. Bitte erst beenden (Cmd + Q), dann neu bauen."; exit 1; fi
NEW="build/neu/$NAME.app"; C="$NEW/Contents"
rm -rf build/neu; mkdir -p "$C/MacOS" "$C/Resources"
swiftc -swift-version 5 -O -target arm64-apple-macosx14.0 "${SOURCES[@]}" -o "$C/MacOS/$NAME"
cp -R "$WEB" "$C/Resources/web"
cp ../../LICENSE ../web/public/THIRD-PARTY-LICENSES.txt "$C/Resources/"
swift Icon.swift ../web/public/icon.svg build/neu/App.iconset
iconutil -c icns build/neu/App.iconset -o "$C/Resources/App.icns"
cat > "$C/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>$ID</string>
<key>CFBundleName</key><string>$NAME</string>
<key>CFBundleExecutable</key><string>$NAME</string>
<key>CFBundleIconFile</key><string>App</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>$VERSION</string>
<key>CFBundleVersion</key><string>$VERSION</string>
<key>CFBundleDevelopmentRegion</key><string>en</string>
<key>CFBundleLocalizations</key><array><string>de</string><string>en</string></array>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>LSApplicationCategoryType</key><string>public.app-category.healthcare-fitness</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSBluetoothAlwaysUsageDescription</key><string>Connects your smart trainer, chest strap and clicker for your workout.</string>
<key>NSMicrophoneUsageDescription</key><string>Listens for your commands while you ride if you turn on voice control. Nothing is recorded.</string>
<key>NSSpeechRecognitionUsageDescription</key><string>Recognizes your commands on this Mac. The sound never leaves it.</string>
</dict></plist>
P
mkdir "$C/Resources/de.lproj" "$C/Resources/en.lproj"
echo 'NSBluetoothAlwaysUsageDescription = "Verbindet Smart-Trainer, Brustgurt und Klicker für dein Training.";
NSMicrophoneUsageDescription = "Hört während der Fahrt auf deine Befehle, wenn du die Sprachsteuerung einschaltest. Nichts wird aufgenommen.";
NSSpeechRecognitionUsageDescription = "Erkennt deine Befehle auf diesem Mac. Der Ton verlässt ihn nicht.";' > "$C/Resources/de.lproj/InfoPlist.strings"
echo 'NSBluetoothAlwaysUsageDescription = "Connects your smart trainer, chest strap and clicker for your workout.";
NSMicrophoneUsageDescription = "Listens for your commands while you ride if you turn on voice control. Nothing is recorded.";
NSSpeechRecognitionUsageDescription = "Recognizes your commands on this Mac. The sound never leaves it.";' > "$C/Resources/en.lproj/InfoPlist.strings"
# Ohne Apple-Konto signiert. Die feste Anforderung sorgt dafür, dass macOS die Erlaubnis für Bluetooth und Mikrofon nach einem Neubau behält.
codesign --force --sign - --identifier "$ID" -r="designated => identifier \"$ID\"" "$NEW"
codesign --verify --strict "$NEW"
rm -rf "build/$NAME.app"; mv "$NEW" "build/$NAME.app"; rm -rf build/neu
echo "Fertig: $PWD/build/$NAME.app"
