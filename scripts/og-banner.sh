#!/usr/bin/env bash
#
# Gera o banner das prévias de link (og:image / twitter:image) a partir de
# scripts/og-banner.html: troca {{years}} pelos anos programando (ano atual menos o
# "codingSince" do assets/js/config.js), tira o print em 2400x1260 com o Firefox headless e
# grava em assets/img/og-banner-<ano>.jpg. O ano vai no nome do arquivo pra Discord,
# WhatsApp e LinkedIn não reaproveitarem a imagem antiga do cache deles. As meta tags do
# index.html são atualizadas pro arquivo novo e o banner anterior é apagado.
#
# Uso: ./scripts/og-banner.sh
# Requer: ImageMagick (convert) e Firefox (normal ou flatpak).

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEMPLATE="$ROOT/scripts/og-banner.html"
PHOTO="$ROOT/assets/img/me 3.png"
INDEX="$ROOT/index.html"
WIDTH=2400
HEIGHT=1260

# O Firefox flatpak só enxerga algumas pastas da home; Downloads é uma delas
WORK_DIR="${XDG_DOWNLOAD_DIR:-$HOME/Downloads}/.portfolio-og-banner"

if command -v firefox >/dev/null 2>&1; then
    FIREFOX=(firefox)
elif flatpak info org.mozilla.firefox >/dev/null 2>&1; then
    FIREFOX=(flatpak run org.mozilla.firefox)
else
    echo "Firefox não encontrado." >&2
    exit 1
fi

command -v convert >/dev/null 2>&1 || { echo "ImageMagick (convert) não encontrado." >&2; exit 1; }

SINCE="$(grep -oE 'codingSince:[[:space:]]*[0-9]{4}' "$ROOT/assets/js/config.js" | grep -oE '[0-9]{4}')"
YEAR="${OG_YEAR:-$(date +%Y)}"  # OG_YEAR=2030 simula outro ano
YEARS=$((YEAR - SINCE))
NAME="og-banner-$YEAR.jpg"

rm -rf "$WORK_DIR"
mkdir -p "$WORK_DIR/profile"
trap 'rm -rf "$WORK_DIR"' EXIT

echo 'user_pref("ui.prefersReducedMotion", 1);' > "$WORK_DIR/profile/user.js"
cp "$PHOTO" "$WORK_DIR/photo.png"
sed -e "s/{{years}}/$YEARS/g" -e "s/{{photo}}/photo.png/g" "$TEMPLATE" > "$WORK_DIR/banner.html"

echo "→ $YEARS+ anos ($SINCE-$YEAR)"

timeout 90 "${FIREFOX[@]}" --headless --new-instance --profile "$WORK_DIR/profile" \
    --window-size="$WIDTH,$HEIGHT" --screenshot "$WORK_DIR/banner.png" "file://$WORK_DIR/banner.html" >/dev/null 2>&1 || true

if [ ! -s "$WORK_DIR/banner.png" ]; then
    echo "Falhou: o Firefox não gerou o print." >&2
    exit 1
fi

# Remove banners antigos e grava o novo
find "$ROOT/assets/img" -maxdepth 1 -name 'og-banner*.jpg' ! -name "$NAME" -delete
convert "$WORK_DIR/banner.png" -resize "${WIDTH}x${HEIGHT}!" -strip -quality 86 \
    -sampling-factor 4:2:0 -interlace JPEG "$ROOT/assets/img/$NAME"

# Meta tags apontando pro arquivo novo
sed -i -E "s#assets/img/og-banner[^\"]*\.jpg#assets/img/$NAME#g" "$INDEX"

echo "Pronto: assets/img/$NAME"
