// Monta o favorito "StampWise" (public/bookmarklet-code.js): o mesmo preenchedor da extensão (answers.js, common.js, runner.js
// e page.js) dentro de scripts/bookmarklet-shim.js, que faz o papel da extensão. Compactado com esbuild.
// Também gera extension/answers.js: as regras de resposta de src/oneclick.js (classifyLabel, pickOption, kitAnswer) para
// responder, na página, as perguntas dos formulários sem lista oficial (SmartRecruiters e outros).
// Rode depois de mudar a extensão: node scripts/build-bookmarklet.mjs (test/bookmarklet.test.js confere que está em dia).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const OUT = path.join(ROOT, "public", "bookmarklet-code.js");
export const ANSWERS = path.join(ROOT, "extension", "answers.js");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

export async function buildAnswers() {
  const { build } = await import("esbuild");
  const r = await build({ stdin: { contents: 'export { kitAnswer } from "./src/oneclick.js";', resolveDir: ROOT, loader: "js" }, bundle: true, minify: true,
    format: "iife", globalName: "SWOC", target: "es2020", charset: "utf8", legalComments: "none", write: false });
  return `// Gerado por scripts/build-bookmarklet.mjs a partir de src/oneclick.js. Não edite à mão.\nif (!globalThis.SWOC) { ${r.outputFiles[0].text.trim()}\nglobalThis.SWOC = SWOC; }\n`;
}
export async function buildBookmarklet(answers) {
  const { transform } = await import("esbuild");
  answers ??= await buildAnswers();
  const ext = [answers, ...["extension/common.js", "extension/runner.js", "extension/page.js"].map(read)].join("\n;\n");
  const raw = read("scripts/bookmarklet-shim.js").replace("/*EXTENSION*/", () => ext);
  // Versão = impressão digital do código: o app manda a dele junto com os dados e o favorito antigo avisa para trocar.
  const ver = (await import("node:crypto")).createHash("sha256").update(raw).digest("hex").slice(0, 10);
  const { code } = await transform(raw.replace("__BMV__", ver), { minify: true, target: "es2020", charset: "utf8", legalComments: "none" });
  return `// Gerado por scripts/build-bookmarklet.mjs a partir da extensão. Não edite à mão.\nexport const BM_VER = "${ver}";\nexport const BM_CODE = ${JSON.stringify(code.trim())};\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const answers = await buildAnswers();
  fs.writeFileSync(ANSWERS, answers);
  const out = await buildBookmarklet(answers);
  fs.writeFileSync(OUT, out);
  console.log(`extension/answers.js: ${(answers.length / 1024).toFixed(1)} KB`);
  console.log(`public/bookmarklet-code.js: ${(out.length / 1024).toFixed(1)} KB`);
}
