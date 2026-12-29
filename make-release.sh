#!/bin/bash
# Publishes the version in package.json as a GitHub Release, with the newest WHATSNEW.md section as its notes.
#   ./make-release.sh          publish it; a stable release builds the AppImage first and attaches it
#   ./make-release.sh --dry    print the release command instead of running it; a stable release still builds its AppImage
#   ./make-release.sh --arm64  also build the AppImage for 64-bit ARM (a stable release only)
# People download a stable AppImage from https://github.com/chiangs/fenmyr/releases/latest
# The AppImage updates itself from those releases (src/host/update.ts looks for Fenmyr-<arch>.AppImage).
#
# A version with a prerelease part (1.1.0-beta.2) is published as a GitHub prerelease with no AppImage: the tag and its
# notes alone. The AppImage follows Stable only and comes with the first stable release, so /releases/latest, and every
# AppImage on its default path, stays on the last stable release. A beta is installed from the code, with
# ./install.sh --to v1.1.0-beta.2, or .\install.cmd -To v1.1.0-beta.2 on Windows, and clones on Beta find it by its tag. The tag marks the commit that was built, so
# HEAD has to be on GitHub first.
#
# To cut a beta:
#   1. Set "version" in package.json to 1.1.0-beta.N.
#   2. Add its section to WHATSNEW.md, for example "## December 2026 · 1.1.0-beta.1".
#   3. Merge.
#   4. Run ./make-release.sh from main. It builds nothing.
set -e
cd "$(dirname "$0")"
V="$(node -p "require('./package.json').version")"
DRY=0; ARCHS="--x64"
for a in "$@"; do case "$a" in --dry) DRY=1;; --arm64) ARCHS="--x64 --arm64";; esac; done

# the updater only reads tags that look like this, so any other version would be published and never found
[[ "$V" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$ ]] || { echo "  package.json says version \"$V\", which isn't a release name like 1.1.0 or 1.1.0-beta.2."; exit 1; }
PRE=(); case "$V" in *-*) PRE=(--prerelease);; esac
SHA="$(git rev-parse HEAD)"
if [ "$DRY" != 1 ] && [ -z "$(git for-each-ref --count=1 --contains HEAD refs/remotes/origin)" ]; then
  echo "  This commit isn't on GitHub yet. Push it first, so the release tag marks the commit that was built."; exit 1
fi

ASSETS=()
if [ ${#PRE[@]} = 0 ]; then
  [ -d node_modules/electron-builder ] || npm ci --no-audit --no-fund
  echo "  Building Fenmyr $V…"
  rm -rf build/release
  npm run build --silent
  npx electron-builder --linux AppImage $ARCHS --publish never
  ls -1 build/release/*.AppImage | sed 's/^/  ✓ /'
  ASSETS=(build/release/*.AppImage)
fi
if [ "$DRY" = 1 ]; then
  echo "  Would run: gh release create v$V${ASSETS[*]:+ ${ASSETS[*]}} --title \"Fenmyr $V\" --target $SHA${PRE[*]:+ ${PRE[*]}} --notes <the newest WHATSNEW.md section>"
  exit 0
fi

# release notes: the newest section of WHATSNEW.md
NOTES="$(awk '/^## /{n++} n==1 && /^- /' WHATSNEW.md)"
if [ ${#PRE[@]} = 0 ]; then
  FOOTER="**Download:** the AppImage below (x86_64 for most computers). Make it runnable (\`chmod +x Fenmyr-x86_64.AppImage\`, or Properties → Allow executing) and open it. Arch/CachyOS need \`fuse2\` for AppImages: \`sudo pacman -S fuse2\`.
Prefer installing from the code? \`git clone https://github.com/chiangs/fenmyr && cd fenmyr && ./install.sh\`
On Windows 11, in PowerShell: \`git clone https://github.com/chiangs/fenmyr; cd fenmyr; .\install.cmd\`"
else
  FOOTER="**Install:** from the code, on Linux or a Mac: \`git clone https://github.com/chiangs/fenmyr && cd fenmyr && ./install.sh --to v$V\`
On Windows 11, in PowerShell: \`git clone https://github.com/chiangs/fenmyr; cd fenmyr; .\install.cmd -To v$V\`
A beta has no AppImage. It comes with the first stable release."
fi
gh release create "v$V" "${ASSETS[@]}" --title "Fenmyr $V" --target "$SHA" "${PRE[@]}" --notes "$NOTES

$FOOTER"
echo "  ✓ Published v$V${PRE[*]:+ as a prerelease}"
