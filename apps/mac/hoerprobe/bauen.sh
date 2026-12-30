#!/usr/bin/env bash
# Baut "build/Hoerprobe.app", ein Testprogramm für die Sprachsteuerung. Gehört nicht zur App.
set -euo pipefail
cd "$(dirname "$0")"
ID="io.github.wigge75.cycle-smart.hoerprobe"; APP="build/Hoerprobe.app"; C="$APP/Contents"
rm -rf "$APP"; mkdir -p "$C/MacOS"
swiftc -swift-version 5 -O -target arm64-apple-macosx14.0 ../Sources/Speech.swift main.swift -o "$C/MacOS/Hoerprobe"
"$C/MacOS/Hoerprobe" --selbsttest
cat > "$C/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>$ID</string>
<key>CFBundleName</key><string>Hörprobe</string>
<key>CFBundleExecutable</key><string>Hoerprobe</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundleDevelopmentRegion</key><string>de</string>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSMicrophoneUsageDescription</key><string>Hört auf „Power hoch“, „Power runter“, „Pause“ und „Weiter“. Nichts wird gespeichert.</string>
<key>NSSpeechRecognitionUsageDescription</key><string>Erkennt die Befehle direkt auf diesem Mac. Der Ton verlässt ihn nicht.</string>
</dict></plist>
P
codesign --force --sign - --identifier "$ID" -r="designated => identifier \"$ID\"" "$APP"
codesign --verify --strict "$APP"
echo "Fertig: $PWD/$APP"
