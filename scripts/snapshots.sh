#!/usr/bin/env bash
#
# Captura um print de cada projeto que tem "site" no assets/json/projects.json, usando o
# Firefox em modo headless, e grava em assets/img/projects/live/<slug>.jpg. Também anota no
# JSON o caminho ("snapshot") e a data ("snapshotDate") pra o portfólio mostrar.
#
# Uso: ./scripts/snapshots.sh
# Requer: python3, ImageMagick (convert) e Firefox (normal ou flatpak).

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
JSON="$ROOT/assets/json/projects.json"
OUT_DIR="$ROOT/assets/img/projects/live"
WIDTH=1280
HEIGHT=2000

# O Firefox flatpak só enxerga algumas pastas da home; Downloads é uma delas
WORK_DIR="${XDG_DOWNLOAD_DIR:-$HOME/Downloads}/.portfolio-snapshots"

if command -v firefox >/dev/null 2>&1; then
    FIREFOX=(firefox)
elif flatpak info org.mozilla.firefox >/dev/null 2>&1; then
    FIREFOX=(flatpak run org.mozilla.firefox)
else
    echo "Firefox não encontrado." >&2
    exit 1
fi

command -v convert >/dev/null 2>&1 || { echo "ImageMagick (convert) não encontrado." >&2; exit 1; }

mkdir -p "$OUT_DIR" "$WORK_DIR/profile"
trap 'rm -rf "$WORK_DIR"' EXIT

# O print sai logo depois do carregamento: com "reduzir movimento" ligado, sites que
# respeitam a preferência mostram o estado final em vez de animação pela metade
echo 'user_pref("ui.prefersReducedMotion", 1);' > "$WORK_DIR/profile/user.js"

# slug<TAB>site de cada projeto com site
mapfile -t ENTRIES < <(python3 - "$JSON" <<'PY'
import json, re, sys, unicodedata
for project in json.load(open(sys.argv[1], encoding="utf-8")):
    site = project.get("site")
    if not site:
        continue
    slug = unicodedata.normalize("NFKD", project["name"]).encode("ascii", "ignore").decode()
    slug = re.sub(r"[^a-z0-9]+", "-", slug.lower()).strip("-")
    print(f"{slug}\t{site}")
PY
)

CAPTURED=()

for entry in "${ENTRIES[@]}"; do

    slug="${entry%%$'\t'*}"
    site="${entry#*$'\t'}"
    png="$WORK_DIR/$slug.png"

    echo "→ $site"

    if ! timeout 90 "${FIREFOX[@]}" --headless --new-instance --profile "$WORK_DIR/profile" \
        --window-size="$WIDTH,$HEIGHT" --screenshot "$png" "$site" >/dev/null 2>&1 || [ ! -s "$png" ]; then
        echo "  falhou, mantendo o print anterior (se houver)" >&2
        continue
    fi

    convert "$png" -strip -quality 82 "$OUT_DIR/$slug.jpg"
    CAPTURED+=("$slug")
    echo "  ok: assets/img/projects/live/$slug.jpg"

done

# Grava caminho e data no JSON só dos que deram certo
python3 - "$JSON" "${CAPTURED[@]}" <<'PY'
import datetime, json, re, sys, unicodedata
path, captured = sys.argv[1], set(sys.argv[2:])
projects = json.load(open(path, encoding="utf-8"))
today = datetime.date.today().isoformat()
for project in projects:
    slug = unicodedata.normalize("NFKD", project["name"]).encode("ascii", "ignore").decode()
    slug = re.sub(r"[^a-z0-9]+", "-", slug.lower()).strip("-")
    if slug in captured:
        project["snapshot"] = f"./assets/img/projects/live/{slug}.jpg"
        project["snapshotDate"] = today
with open(path, "w", encoding="utf-8") as file:
    json.dump(projects, file, ensure_ascii=False, indent=4)
    file.write("\n")
PY

echo "Pronto."
