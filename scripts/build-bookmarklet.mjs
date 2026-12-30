// Monta o favorito "StampWise" (public/bookmarklet-code.js): o mesmo preenchedor da extensão (common.js, runner.js e
// page.js) dentro de scripts/bookmarklet-shim.js, que faz o papel da extensão. Compactado com esbuild.
// Rode depois de mudar a extensão: node scripts/build-bookmarklet.mjs (test/bookmarklet.test.js confere que está em dia).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const OUT = path.join(ROOT, "public", "bookmarklet-code.js");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

export async function buildBookmarklet() {
  const { transform } = await import("esbuild");
  const ext = ["extension/common.js", "extension/runner.js", "extension/page.js"].map(read).join("\n;\n");
  const src = read("scripts/bookmarklet-shim.js").replace("/*EXTENSION*/", () => ext);
  const { code } = await transform(src, { minify: true, target: "es2020", charset: "utf8", legalComments: "none" });
  return `// Gerado por scripts/build-bookmarklet.mjs a partir da extensão. Não edite à mão.\nexport const BM_CODE = ${JSON.stringify(code.trim())};\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const out = await buildBookmarklet();
  fs.writeFileSync(OUT, out);
  console.log(`public/bookmarklet-code.js: ${(out.length / 1024).toFixed(1)} KB`);
}
