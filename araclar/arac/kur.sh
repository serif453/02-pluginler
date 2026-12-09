#!/bin/sh
# 02 Plugin Aracı kurulumu: gereken paketleri indirir, uygulama menüsüne ekler.
# Kullanım: sh araclar/arac/kur.sh   (depo klasöründen ya da herhangi bir yerden)
set -e
ARAC="$(cd "$(dirname "$0")" && pwd)"
DEPO="$(cd "$ARAC/../.." && pwd)"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js yok. Önce şunu çalıştırın: sudo pacman -S --needed nodejs npm chromium"
  exit 1
fi

echo "Paketler indiriliyor (Playwright, hls.js)..."
(cd "$DEPO/araclar/kaydedici" && npm ci --no-audit --no-fund)

SIMGELER="$HOME/.local/share/icons/hicolor/scalable/apps"
UYGULAMALAR="$HOME/.local/share/applications"
mkdir -p "$SIMGELER" "$UYGULAMALAR"
cp "$ARAC/simge.svg" "$SIMGELER/02-plugin-araci.svg"

cat > "$UYGULAMALAR/02-plugin-araci.desktop" <<MASAUSTU
[Desktop Entry]
Type=Application
Name=02 Plugin Aracı
Comment=Site kaydı ve plugin denemesi
Exec=node "$ARAC/sunucu.js"
Icon=02-plugin-araci
Terminal=false
StartupWMClass=02-plugin-araci
StartupNotify=false
Categories=Development;
MASAUSTU

command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$UYGULAMALAR" >/dev/null 2>&1 || true
echo "Kuruldu. Uygulama menüsünde \"02 Plugin Aracı\" adıyla açılır."
