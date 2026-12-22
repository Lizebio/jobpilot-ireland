#!/usr/bin/env bash
# Monta a versão estática (GitHub Pages) em _site/: o frontend + a lógica heurística,
# com a "API" rodando no navegador (public/local-api.js).
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-_site}"
mkdir -p "$OUT"
cp -r public/. "$OUT"/
cp src/heuristic.js src/render.js "$OUT"/
# Leitor de PDF no navegador (o mesmo do servidor), para enviar o CV em PDF também nesta versão.
UNPDF=node_modules/unpdf/dist
[ -f "$UNPDF/pdfjs.mjs" ] || { echo "Rode npm ci antes (falta $UNPDF)"; exit 1; }
mkdir -p "$OUT/vendor/unpdf"
cp "$UNPDF"/*.mjs "$OUT/vendor/unpdf/" && rm -f "$OUT/vendor/unpdf/"*.d.mts
cp -r "$UNPDF/licenses" "$OUT/vendor/unpdf/"
sed -i 's#import("unpdf/pdfjs")#import("./pdfjs.mjs")#g; s#import("\#pdfjs-decoders")#import("./pdfjs-decoders.mjs")#g' "$OUT/vendor/unpdf/index.mjs"
! grep -q 'import("unpdf/pdfjs")\|import("#pdfjs-decoders")' "$OUT/vendor/unpdf/index.mjs"
# Liga o modo local antes de carregar o app.
sed -i 's#<script type="module" src="app.js"></script>#<script>window.JOBPILOT_LOCAL = true;</script>\n  <script type="module" src="app.js"></script>#' "$OUT/index.html"
grep -q "JOBPILOT_LOCAL" "$OUT/index.html"
sed -i 's#<script>#<script>window.JOBPILOT_LOCAL = true;</script>\n<script>#' "$OUT/privacy.html"
grep -q "JOBPILOT_LOCAL" "$OUT/privacy.html"
touch "$OUT/.nojekyll"
echo "Versão estática pronta em $OUT/"
