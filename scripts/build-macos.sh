#!/usr/bin/env bash
set -euo pipefail

# Build the macOS desktop app: frontend/build/backend (Python runtime + the Workbench backend), the app icon, then
# electron-builder's .dmg installer in frontend/dist. Run on the Mac whose architecture the app is for (arm64 or x64).
#
#   bash scripts/build-macos.sh                       # the host's architecture
#   HX_UNBOUND_ARCH=x64 bash scripts/build-macos.sh   # an explicit one

HERE="$(cd "$(dirname "$0")" && pwd -P)"
REPO="$(cd "$HERE/.." && pwd -P)"
FRONTEND="$REPO/frontend"

if [ "$(uname -s)" != "Darwin" ]; then
  echo "build-macos.sh must run on macOS (Darwin)." >&2
  exit 1
fi

ARCH="${HX_UNBOUND_ARCH:-$(uname -m)}"
case "$ARCH" in
  arm64|aarch64) ARCH="arm64" ;;
  x86_64|amd64) ARCH="x64" ;;
  *) echo "Unsupported architecture: $ARCH" >&2; exit 1 ;;
esac

# 1. The backend bundle: backend/src, the converter and its own Python runtime (the renderer is packaged by Electron).
python3 "$HERE/bundle-backend.py" --arch "$ARCH" "$@"

# 2. The app icon (electron-builder reads resources/icon.icns; resources/icon.png is the source).
ICON="$FRONTEND/resources/icon.icns"
if [ ! -f "$ICON" ] && [ -f "$FRONTEND/resources/icon.png" ]; then
  WORK="$(mktemp -d)"
  SET="$WORK/AppIcon.iconset"
  mkdir -p "$SET"
  for size in 16 32 128 256 512; do
    sips -z "$size" "$size" "$FRONTEND/resources/icon.png" --out "$SET/icon_${size}x${size}.png" >/dev/null
    sips -z $((size * 2)) $((size * 2)) "$FRONTEND/resources/icon.png" --out "$SET/icon_${size}x${size}@2x.png" >/dev/null
  done
  iconutil -c icns "$SET" -o "$ICON"
  rm -rf "$WORK"
fi

# 3. The React renderer (Vite) and electron-builder: the .app in frontend/dist/mac-<arch>, and its .dmg installer.
cd "$FRONTEND"
if [ ! -d node_modules ]; then
  npm install
fi
npm run build
CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --config "$REPO/electron-builder.config.cjs" --mac dmg --"$ARCH"
