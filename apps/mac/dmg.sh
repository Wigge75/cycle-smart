#!/usr/bin/env bash
# Baut "build/Cycle-Smart-<Version>.dmg" zum Weitergeben. Aufruf über "npm run mac-app-dmg".
# Die Version steht in der package.json ganz oben im Projekt.
set -euo pipefail
cd "$(dirname "$0")"
NAME="Cycle Smart"
VERSION="$(node -p 'require("../../package.json").version')"
DMG="build/Cycle-Smart-$VERSION.dmg"; NEW="build/neu.dmg"
# Was andere bekommen, muss sich aus Git genau so wieder bauen lassen
if [ -n "$(git status --porcelain)" ]; then echo "Es gibt Änderungen, die nicht committet sind. Bitte erst committen."; git status --short; exit 1; fi

STAGE="$(mktemp -d)"; MOUNT="$(mktemp -d)"
clean() { hdiutil detach "$MOUNT" -quiet 2>/dev/null || true; rm -rf "$STAGE" "$NEW"; rmdir "$MOUNT" 2>/dev/null || true; }
trap clean EXIT

npm --prefix ../.. run mac-app
ditto "build/$NAME.app" "$STAGE/$NAME.app"
ln -s /Applications "$STAGE/Applications"
cp dmg/*.txt "$STAGE/"
chmod 755 "$STAGE" # mktemp erlaubt sonst nur dem eigenen Benutzer den Zugriff
rm -f "$NEW"
hdiutil create -quiet -volname "$NAME" -srcfolder "$STAGE" -fs HFS+ -format UDZO "$NEW"

# Das fertige DMG öffnen und prüfen, nicht nur seine Zutaten
hdiutil verify -quiet "$NEW"
hdiutil attach -quiet -readonly -nobrowse -noautoopen -mountpoint "$MOUNT" "$NEW"
APP="$MOUNT/$NAME.app"
codesign --verify --deep --strict "$APP"
diff -r "build/$NAME.app" "$APP"
[ "$(defaults read "$APP/Contents/Info" CFBundleShortVersionString)" = "$VERSION" ] || { echo "Die App im DMG hat die falsche Version."; exit 1; }
[ "$(readlink "$MOUNT/Applications")" = /Applications ] || { echo "Die Verknüpfung zu Programme fehlt."; exit 1; }
for f in dmg/*.txt; do cmp "$f" "$MOUNT/$(basename "$f")"; done
hdiutil detach "$MOUNT" -quiet

mv -f "$NEW" "$DMG"
rm -rf "build/$NAME.app" # nur eine App auf dem Mac, sonst öffnet man versehentlich eine alte
echo "Fertig: $PWD/$DMG ($(du -h "$DMG" | cut -f1 | tr -d ' '))"
shasum -a 256 "$DMG"
