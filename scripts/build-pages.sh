#!/usr/bin/env bash
# Monta a versão estática (GitHub Pages) em _site/: o frontend + a lógica heurística,
# com a "API" rodando no navegador (public/local-api.js).
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-_site}"
mkdir -p "$OUT"
cp -r public/. "$OUT"/
# Manifest válido (um erro de JSON derruba a instalação, o "Compartilhar" e o "Abrir com" sem aviso nenhum).
node -e 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))' "$OUT/manifest.webmanifest"
cp src/heuristic.js src/render.js src/feed.js src/rank.js src/places.js src/jobpack.js src/oneclick.js src/lexicon.js src/jobtext.js src/review.js src/answers.js src/search-core.js src/worktype.js src/cvread.js src/firstrun.js src/interview.js "$OUT"/
# Vagas reais: FEED_SRC aponta para a pasta gerada por scripts/fetch-jobs.mjs (o workflow faz isso todo dia).
if [ -n "${FEED_SRC:-}" ] && [ -f "$FEED_SRC/index.json" ]; then mkdir -p "$OUT/feed" && cp "$FEED_SRC"/*.json "$OUT/feed/"; fi
# Leitor de PDF no navegador (o mesmo do servidor), para enviar o CV em PDF também nesta versão.
UNPDF=node_modules/unpdf/dist
[ -f "$UNPDF/pdfjs.mjs" ] || { echo "Rode npm ci antes (falta $UNPDF)"; exit 1; }
mkdir -p "$OUT/vendor/unpdf"
cp "$UNPDF"/*.mjs "$OUT/vendor/unpdf/" && rm -f "$OUT/vendor/unpdf/"*.d.mts
cp -r "$UNPDF/licenses" "$OUT/vendor/unpdf/"
sed -i 's#import("unpdf/pdfjs")#import("./pdfjs.mjs")#g; s#import("\#pdfjs-decoders")#import("./pdfjs-decoders.mjs")#g' "$OUT/vendor/unpdf/index.mjs"
! grep -q 'import("unpdf/pdfjs")\|import("#pdfjs-decoders")' "$OUT/vendor/unpdf/index.mjs"
# Leitor de fotos de CV (OCR), hospedado no próprio site e baixado só quando chega uma foto ou PDF escaneado.
OCR=node_modules/tesseract.js
[ -f "$OCR/dist/worker.min.js" ] || { echo "Rode npm ci antes (falta $OCR)"; exit 1; }
mkdir -p "$OUT/vendor/ocr/lang"
cp "$OCR/dist/tesseract.esm.min.js" "$OCR/dist/worker.min.js" "$OUT/vendor/ocr/"
cp node_modules/tesseract.js-core/tesseract-core-{relaxedsimd-lstm,simd-lstm,lstm}.wasm.js "$OUT/vendor/ocr/"
cp node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz node_modules/@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz "$OUT/vendor/ocr/lang/"
cp "$OCR/LICENSE.md" "$OUT/vendor/ocr/LICENSE-tesseract.js.md" && cp node_modules/tesseract.js-core/LICENSE "$OUT/vendor/ocr/LICENSE-tesseract.js-core"
# Liga o modo local antes de carregar o app. Em arquivo, não inline: a CSP do site não aceita script inline.
echo 'window.JOBPILOT_LOCAL = true;' > "$OUT/local-mode.js"
sed -i 's#<script type="module" src="app.js"></script>#<script src="local-mode.js"></script>\n  <script type="module" src="app.js"></script>#' "$OUT/index.html"
grep -q 'src="local-mode.js"' "$OUT/index.html"
for f in privacy.html terms.html; do
  sed -i 's#<script src="site-config.js"></script>#<script src="local-mode.js"></script>\n  <script src="site-config.js"></script>#' "$OUT/$f"
  grep -q 'src="local-mode.js"' "$OUT/$f"
done
# Página inicial pronta no HTML (busca e prévias de link), robots.txt e sitemap.
node scripts/prerender.mjs "$OUT" "${SITE_URL:-https://lizebio.github.io/jobpilot-ireland/}"
# Extensão do navegador para baixar (Ajuda → Extensão).
node scripts/zip-extension.mjs "$OUT/stampwise-extension.zip"
node scripts/zip-extension.mjs --firefox "$OUT/stampwise-firefox.zip" # Firefox (computador e Android): o pacote para o addons.mozilla.org
touch "$OUT/.nojekyll"
# Service worker: versão e lista de arquivos do app para abrir sem internet (por último: depende de todos os arquivos).
node scripts/sw-build.mjs "$OUT"
echo "Versão estática pronta em $OUT/"
