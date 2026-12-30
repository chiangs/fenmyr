#!/bin/bash
# Fenmyr installer for Linux: puts the app in ~/.local, adds it to your app launcher and opens it.
# On a Mac it builds Fenmyr.app and puts it in Applications instead (packaging/install-mac.sh). On Windows: install.cmd
#   ./install.sh            install (or reinstall) and open
#   ./install.sh --update   get the newest version from GitHub first
#   ./install.sh --update --to v1.1.0   move to that release instead (what Update now does on Stable and Beta)
#   ./install.sh --yes      no questions: installs what's missing with pacman (Homebrew on a Mac) when it can
#   ./install.sh --no-open  install without opening it
# Your boards live in ~/.local/share/fenmyr and are never touched. To remove Fenmyr: ./uninstall.sh
set -e
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*)
  echo "  This installer is for Linux and the Mac. On Windows, run install.cmd in this folder. Nothing was changed."; exit 1;;
esac
cd "$(dirname "$0")"
REPO="$PWD"
LIB="$HOME/.local/lib/fenmyr"
APP="$LIB/app"
BIN="$HOME/.local/bin"
APPS="$HOME/.local/share/applications"
YES=0; OPEN=1; UPDATE=0; TO=""; PREV=""; NAMED=0
for a in "$@"; do
  case "$a" in --update) UPDATE=1;; --yes|-y) YES=1;; --no-open) OPEN=0;; esac
  [ "$PREV" = --to ] && { TO="$a"; NAMED=1; }
  PREV="$a"
done
[ "$PREV" = --to ] && { echo "  --to needs a release, such as --to v1.1.0. Nothing was changed."; exit 1; }
if [ "$NAMED" = 1 ] && ! [[ "$TO" =~ ^v[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$ ]]; then
  echo "  \"$TO\" isn't a release, so nothing was changed. Releases look like v1.1.0 or v1.1.0-beta.2."; exit 1
fi
# A run that was killed while it swapped the app leaves the old one beside its place, and it is then the only Fenmyr there is
put_back() { [ -d "$APP" ] || [ ! -d "$APP.old" ] || mv "$APP.old" "$APP"; }
put_back
ask() { if [ "$YES" = 1 ]; then REPLY="${2:-y}"; else read -r -p "$1" REPLY || true; REPLY="${REPLY:-${2:-y}}"; fi; }

# before anything is fetched, so a Node.js that won't start leaves the clone as it was
for tool in node npm; do
  if command -v "$tool" >/dev/null && ! out="$("$tool" --version 2>&1)"; then
    [ "$tool" = node ] && name="Node.js" || name="npm"
    echo "  $name is installed but won't start, so nothing was changed:"
    printf '%s\n' "$out" | head -n 3 | sed 's/^/    /'
    echo "  Reinstall or update Node.js with your package manager, then run ./install.sh again."; exit 1
  fi
done

if [ -n "$TO" ]; then
  echo "  Getting Fenmyr ${TO#v}…"
  git fetch --tags origin
  git checkout --quiet --detach "refs/tags/$TO"
elif [ "$UPDATE" = 1 ]; then
  echo "  Getting the newest Fenmyr…"
  # a clone left at a release goes back to following main
  git symbolic-ref --quiet HEAD >/dev/null || git checkout --quiet main
  git pull --ff-only
fi
# after the pull, so an update runs the newest Mac installer
if [ "$(uname)" = Darwin ]; then exec ./packaging/install-mac.sh "$@"; fi

echo ""
echo "  🫧  Installing Fenmyr…"

# --- 1. Electron (the window Fenmyr runs in) ---
# Read after the update above, so a pull that moves Fenmyr to a newer Electron gets that one. Fenmyr needs this major
# version: an older Electron is an older Chromium, where what Fenmyr uses may be missing or switched off.
ELECTRON_VERSION="$(node -p "require('./package.json').devDependencies.electron" 2>/dev/null || sed -n 's/.*"electron": "\([0-9.]*\)".*/\1/p' package.json)"
MAJOR="$(printf '%s' "$ELECTRON_VERSION" | sed 's/^[^0-9]*\([0-9]*\).*/\1/')"
major_of() { "$1" --version 2>/dev/null | sed -n 's/^v\{0,1\}\([0-9]*\)\..*/\1/p' | head -n 1; }
# Arch and CachyOS: the system's Electron, kept up to date by pacman, when it is the version Fenmyr needs (electron45,
# or electron when that is 45). Anywhere else, or when the system's is another version: a private copy from npm.
ELECTRON=""
for name in "electron$MAJOR" electron; do
  found="$(command -v "$name" || true)"
  if [ -n "$found" ] && [ "$(major_of "$found")" = "$MAJOR" ]; then ELECTRON="$found"; break; fi
done
if [ -z "$ELECTRON" ] && command -v pacman >/dev/null && pacman -Si "electron$MAJOR" >/dev/null 2>&1; then
  ask "  Fenmyr runs in Electron $MAJOR. Install it with pacman (sudo pacman -S electron$MAJOR)? [Y/n]: " y
  if [[ "$REPLY" =~ ^[Yy] ]]; then sudo pacman -S --needed --noconfirm "electron$MAJOR" && ELECTRON="$(command -v "electron$MAJOR" || true)"; fi
fi
if [ -z "$ELECTRON" ]; then
  OTHER="$(command -v electron || true)"
  [ -n "$OTHER" ] && echo "  The system's Electron is version $(major_of "$OTHER" || true), and Fenmyr needs $MAJOR, so it uses a copy of its own."
  PRIVATE="$LIB/electron/node_modules/electron"
  HAS="$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$PRIVATE/package.json" 2>/dev/null | head -n 1)"
  if [ -x "$PRIVATE/dist/electron" ] && [ "$HAS" = "$ELECTRON_VERSION" ]; then ELECTRON="$PRIVATE/dist/electron"
  elif command -v npm >/dev/null; then
    echo "  Getting Electron $ELECTRON_VERSION (about 100 MB, once)…"
    mkdir -p "$LIB/electron"
    # a project of its own: in a folder with no package.json, npm installs into the nearest one above that has a
    # package.json or a node_modules, such as ~/.local/lib when npm's global packages live there, and removes the
    # packages it finds there as not needed
    [ -f "$LIB/electron/package.json" ] || printf '{ "private": true }\n' > "$LIB/electron/package.json"
    ( cd "$LIB/electron" && npm install --no-audit --no-fund --loglevel=error "electron@$ELECTRON_VERSION" >/dev/null \
      && { [ -x node_modules/electron/dist/electron ] || node node_modules/electron/install.js; } )   # newer Electrons fetch the binary on first use; get it now
    ELECTRON="$PRIVATE/dist/electron"
  else
    echo "  Fenmyr needs Electron $MAJOR. Install it (Arch: sudo pacman -S electron$MAJOR) or Node.js/npm, then run ./install.sh again."; exit 1
  fi
fi
command -v fc-list >/dev/null || echo "  (fontconfig isn't installed, so Fenmyr won't list your fonts: sudo pacman -S fontconfig)"

# --- 2. build it ---
if ! command -v npm >/dev/null && command -v pacman >/dev/null; then
  ask "  Fenmyr is built with Node.js and npm. Install them with pacman (sudo pacman -S nodejs npm)? [Y/n]: " y
  if [[ "$REPLY" =~ ^[Yy] ]]; then sudo pacman -S --needed --noconfirm nodejs npm; fi
fi
command -v npm >/dev/null || { echo "  Fenmyr is built with Node.js and npm. Install them (Arch: sudo pacman -S nodejs npm), then run ./install.sh again."; exit 1; }
echo "  Building Fenmyr…"
# a working copy with the developer tools builds with those; anywhere else, only the build's own packages are fetched
[ -d node_modules/typescript ] || npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error >/dev/null
npm run build --silent

# --- 3. the app itself ---
# The new one is made whole beside the old one before Fenmyr is closed, so what can go wrong with a copy leaves the open
# Fenmyr as it was.
rm -rf "$APP.new" "$APP.old"
stop() { rm -rf "$APP.new" || true; echo "  $1"; exit 1; }
mkdir -p "$APP.new/assets" \
  && cp -R dist web package.json LICENSE NOTICE THIRD-PARTY-NOTICES.md "$APP.new/" \
  && cp assets/icon.png "$APP.new/assets/icon.png" \
  || stop "Fenmyr couldn't be copied into $LIB, so nothing was changed."
# remember where this copy came from and which commit it is, so Settings → Update now can pull, reinstall and tell what's new
COMMIT="$(git rev-parse HEAD 2>/dev/null || true)"
printf '{ "repo": "%s", "electron": "%s", "commit": "%s" }\n' "$REPO" "$ELECTRON" "$COMMIT" > "$APP.new/install.json" \
  || stop "Fenmyr couldn't be copied into $LIB, so nothing was changed."

open_fenmyr() {
  if [ "$OPEN" = 1 ] && [ -x "$BIN/fenmyr" ] && { [ -n "$WAYLAND_DISPLAY" ] || [ -n "$DISPLAY" ]; }; then
    nohup "$BIN/fenmyr" >/dev/null 2>&1 &
  else return 1; fi
}
# Close the open Fenmyr and wait until it has quit, for up to 10 s: it holds the one-Fenmyr lock, so a new one opened
# while it is still quitting closes at once. Only the app itself is told to quit, and it ends its own page: a page that is
# stopped looks like a crash, so Fenmyr loaded it again and seemed to have reopened just before it closed.
OPEN_APP="lectron[^ ]* .*$APP( |$)"
MAIN=""
for pid in $(pgrep -f "$OPEN_APP" || true); do
  case "$(ps -ww -o args= -p "$pid")" in *" --type="*) ;; *) MAIN="$MAIN $pid";; esac
done
# From here on nobody is left with nothing open: a run that stops, or is stopped, opens the Fenmyr that was there
ended() {
  code=$?
  [ "$code" != 0 ] || exit 0
  # a second Ctrl+C waits for this, and what the output went to may have gone with the first. Not '', which Fenmyr would inherit
  trap : INT HUP TERM PIPE
  put_back || true
  rm -rf "$APP.new" || true
  [ ! -d "$APP" ] || open_fenmyr || true
  exit "$code"
}
trap ended EXIT
trap 'trap : INT HUP TERM PIPE; stop "The installer was stopped before it finished."' INT HUP TERM PIPE
if [ -n "$MAIN" ]; then
  kill $MAIN 2>/dev/null || true
  for _ in $(seq 50); do pgrep -f "$OPEN_APP" >/dev/null || break; sleep 0.2; done
  pkill -9 -f "$OPEN_APP" 2>/dev/null || true
fi
if [ -d "$APP" ]; then mv "$APP" "$APP.old" || stop "The installed Fenmyr couldn't be replaced, so it is as it was."; fi
if ! mv "$APP.new" "$APP"; then
  [ -d "$APP.old" ] || stop "Fenmyr couldn't be put in place in $LIB."
  put_back || stop "The new Fenmyr couldn't be put in place, and the one before it is in $APP.old. Run ./install.sh again."
  stop "The new Fenmyr couldn't be put in place, so the one before it is back."
fi
rm -rf "$APP.old" || true

# --- 4. a command, and an entry in your app launcher ---
mkdir -p "$BIN" "$APPS"
cat > "$BIN/fenmyr" <<SH
#!/bin/sh
# Fenmyr (installed by $REPO/install.sh). Extra Electron flags, one per line, go in ~/.config/fenmyr-flags.conf
FLAGS=""
[ -f "\${XDG_CONFIG_HOME:-\$HOME/.config}/fenmyr-flags.conf" ] && FLAGS="\$(grep -v '^\s*#' "\${XDG_CONFIG_HOME:-\$HOME/.config}/fenmyr-flags.conf")"
exec "$ELECTRON" --ozone-platform-hint=auto \$FLAGS "$LIB/app" "\$@"
SH
chmod +x "$BIN/fenmyr"
sed -e "s#^Exec=.*#Exec=$BIN/fenmyr %U#" -e "s#^Icon=.*#Icon=$LIB/app/assets/icon.png#" packaging/fenmyr.desktop > "$APPS/fenmyr.desktop"
command -v update-desktop-database >/dev/null && update-desktop-database "$APPS" >/dev/null 2>&1 || true

echo "  ✓ Fenmyr is installed. Open it from your app launcher, or run: fenmyr"
case ":$PATH:" in *":$BIN:"*) ;; *) echo "  (~/.local/bin isn't on your PATH, so run it as $BIN/fenmyr or add that folder to PATH)";; esac
command -v claude >/dev/null || [ -x "$HOME/.local/bin/claude" ] || [ -x "$HOME/.claude/local/claude" ] || echo "  (Myra thinks with Claude Code. Install it from claude.com/claude-code so she can help on your boards.)"
command -v whisper-cli >/dev/null || command -v whisper-cpp >/dev/null || echo "  (Optional: to have voice memos written out, install whisper.cpp. Settings → Connections → whisper.cpp says how.)"

# --- 5. open it ---
if open_fenmyr; then echo "  🫧  Opening Fenmyr…"; fi
echo ""
