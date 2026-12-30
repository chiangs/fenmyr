#!/bin/bash
# Removes Fenmyr. Your boards and settings stay unless you say otherwise.
#   ./uninstall.sh          remove the app, then ask about your boards and settings
#   ./uninstall.sh --purge  also delete your boards and settings, without asking
#                           (linked project folders, and the boards in them, stay where they are)
#   ./uninstall.sh --yes    remove the app, keep your boards and settings, no questions
LIB="$HOME/.local/lib/fenmyr"
DATA="${XDG_DATA_HOME:-$HOME/.local/share}/fenmyr"
CONF="${XDG_CONFIG_HOME:-$HOME/.config}/Fenmyr"    # Electron keeps the app's settings here (name, theme, the tour…)
[ "$(uname)" = Darwin ] && CONF="$HOME/Library/Application Support/Fenmyr"
PURGE=0; YES=0
for a in "$@"; do case "$a" in --purge) PURGE=1;; --yes|-y) YES=1;; esac; done

echo ""
echo "  Removing Fenmyr…"
pkill -f "lectron[^ ]* .*$LIB/app( |$)" 2>/dev/null || true
pkill -x fenmyr 2>/dev/null || true   # the AppImage
pkill -f "Fenmyr.app/Contents/MacOS/Fenmyr" 2>/dev/null && sleep 1 || true   # the Mac app
for d in /Applications "$HOME/Applications"; do [ -d "$d/Fenmyr.app" ] && rm -rf "$d/Fenmyr.app" && echo "  ✓ Removed $d/Fenmyr.app"; rm -rf "$d/Fenmyr.app.new" "$d/Fenmyr.app.old"; done
# the Electron the app ran on, which pacman may own (electron, or a versioned one such as electron45)
USED="$(sed -n 's/.*"electron": *"\([^"]*\)".*/\1/p' "$LIB/app/install.json" 2>/dev/null)"
rm -rf "$LIB"
rm -f "$HOME/.local/bin/fenmyr" "$HOME/.local/share/applications/fenmyr.desktop"
for f in "$HOME"/Applications/Fenmyr*.AppImage; do [ -e "$f" ] && rm -f "$f" && echo "  ✓ Removed $f"; done
command -v update-desktop-database >/dev/null && update-desktop-database "$HOME/.local/share/applications" >/dev/null 2>&1 || true
echo "  ✓ The app is gone."

if [ -d "$DATA" ] || [ -d "$CONF" ]; then
  if [ "$PURGE" = 1 ]; then REPLY=y
  elif [ "$YES" = 1 ]; then REPLY=n
  else
    n=$(ls "$DATA/boards" 2>/dev/null | grep -c '\.json$' || true)
    echo "  Linked project folders, and the boards in them, stay where they are."
    read -r -p "  Also delete your $n board(s) and settings? This can't be undone. [y/N]: " REPLY
  fi
  if [[ "$REPLY" =~ ^[Yy] ]]; then rm -rf "$DATA" "$CONF"; echo "  ✓ Boards and settings deleted. Linked project folders stay where they are."
  else echo "  Your boards are still in $DATA (reinstall any time and they'll be right there)."; fi
fi
PKG="$(command -v pacman >/dev/null && [ -n "$USED" ] && pacman -Qqo "$USED" 2>/dev/null || true)"
[ -n "$PKG" ] && echo "  (Electron stays installed, since other apps may use it. Remove it with: sudo pacman -Rs $PKG)"
echo ""
