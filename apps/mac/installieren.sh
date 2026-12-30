#!/usr/bin/env bash
# Baut die App neu und legt sie in den Ordner "Programme". Aufruf über "npm run mac-app-installieren".
# Fahrten, Profile und Trainings liegen nicht in der App und bleiben erhalten.
set -euo pipefail
cd "$(dirname "$0")"
NAME="${APP_NAME:-Cycle Smart}"; ID="${APP_ID:-io.github.wigge75.cycle-smart}" # wie in bauen.sh
TARGET="/Applications/$NAME.app"; NEW="/Applications/.$NAME.neu.app"; OLD="/Applications/.$NAME.alt.app"
running() { if pgrep -f "/$NAME.app/Contents/MacOS/" >/dev/null; then echo "Die App ist offen. Bitte erst beenden (Cmd + Q), dann neu installieren."; exit 1; fi; }
running
if [ -e "$TARGET" ] && [ "$(defaults read "$TARGET/Contents/Info" CFBundleIdentifier)" != "$ID" ]; then echo "In Programme liegt schon eine andere App mit diesem Namen."; exit 1; fi
npm --prefix ../.. run mac-app
running
# Erst vollständig daneben legen und prüfen, dann tauschen
rm -rf "$NEW" "$OLD"; trap 'rm -rf "$NEW"' EXIT
ditto "build/$NAME.app" "$NEW"; codesign --verify --strict "$NEW"
if [ -e "$TARGET" ]; then mv "$TARGET" "$OLD"; fi
if ! mv "$NEW" "$TARGET"; then [ ! -e "$OLD" ] || mv "$OLD" "$TARGET"; echo "Installieren fehlgeschlagen, die bisherige App ist noch da."; exit 1; fi
rm -rf "$OLD" "build/$NAME.app" # nur eine App auf dem Mac, sonst öffnet man versehentlich eine alte
echo "Installiert: $TARGET"
