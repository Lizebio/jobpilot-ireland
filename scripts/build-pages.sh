#!/usr/bin/env bash
# Monta a versão estática (GitHub Pages) em _site/: o frontend + a lógica heurística,
# com a "API" rodando no navegador (public/local-api.js).
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-_site}"
mkdir -p "$OUT"
cp -r public/. "$OUT"/
cp src/heuristic.js src/render.js "$OUT"/
# Liga o modo local antes de carregar o app.
sed -i 's#<script type="module" src="app.js"></script>#<script>window.JOBPILOT_LOCAL = true;</script>\n  <script type="module" src="app.js"></script>#' "$OUT/index.html"
grep -q "JOBPILOT_LOCAL" "$OUT/index.html"
sed -i 's#<script>#<script>window.JOBPILOT_LOCAL = true;</script>\n<script>#' "$OUT/privacy.html"
grep -q "JOBPILOT_LOCAL" "$OUT/privacy.html"
touch "$OUT/.nojekyll"
echo "Versão estática pronta em $OUT/"
