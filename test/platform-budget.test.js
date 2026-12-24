// Orçamento da 1ª tela: o JS que o navegador baixa e roda antes de a página responder (app.js + imports estáticos
// + os await import() do topo, o mesmo grafo dos <link rel="modulepreload">). Medido em gzip, como o GitHub Pages entrega.
// Antes da rodada 5: 223 KB. Se este teste falhar, carregue o que for novo com import() na hora em que for usado.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { moduleGraph } from "../src/swbuild.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const BUDGET_KB = 140; // app.js sozinho tem ~92 KB (cresce com as telas novas); para chegar a 90 KB no total é preciso dividir o app.js por tela
const readAny = (f) => { for (const d of ["public", "src"]) { const p = path.join(ROOT, d, f); if (fs.existsSync(p)) return fs.readFileSync(p); } throw new Error(`não achei ${f}`); };

test(`1ª tela: no máximo ${BUDGET_KB} KB gzip de JS`, async () => {
  const mods = ["app.js", ...(await moduleGraph("app.js", async (f) => readAny(f)))];
  const sizes = mods.map((m) => [m, gzipSync(readAny(m), { level: 9 }).length]);
  const total = sizes.reduce((s, [, n]) => s + n, 0);
  const list = sizes.sort((a, b) => b[1] - a[1]).map(([m, n]) => `${m} ${(n / 1024).toFixed(1)}`).join(", ");
  assert.ok(total <= BUDGET_KB * 1024, `1ª tela com ${(total / 1024).toFixed(1)} KB gzip (limite ${BUDGET_KB}): ${list}`);
});

test("1ª tela não carrega o motor do CV, a busca, o PDF nem o OCR", async () => {
  const mods = await moduleGraph("app.js", async (f) => readAny(f));
  for (const heavy of ["heuristic.js", "lexicon.js", "jobtext.js", "review.js", "answers.js", "feed.js", "search.js", "cv-pdf.js", "firstrun.js", "cvread.js"])
    assert.ok(!mods.includes(heavy), `${heavy} entrou na 1ª tela`);
  assert.ok(!mods.some((m) => m.startsWith("vendor/")), "vendor/ (pdf.js, OCR) entrou na 1ª tela");
});

test("leitor de PDF: pré-carga só com rede boa e sem economia de dados (app e service worker)", () => {
  const app = fs.readFileSync(path.join(ROOT, "public/app.js"), "utf8");
  const warm = app.slice(app.indexOf("function warmReader"), app.indexOf("function warmReader") + 900);
  assert.match(warm, /saveData/);
  assert.match(warm, /effectiveType === "4g"/);
  assert.match(warm, /fast \? \["\.\/vendor\/unpdf\/index\.mjs", "\.\/vendor\/unpdf\/pdfjs\.mjs"\]/);
  const sw = fs.readFileSync(path.join(ROOT, "public/sw.js"), "utf8");
  const act = sw.slice(sw.indexOf('addEventListener("activate"'), sw.indexOf('addEventListener("message"'));
  assert.match(act, /saveData/);
  assert.ok(act.indexOf("saveData") < act.indexOf("vendor/unpdf"), "a regra vem antes de baixar o leitor");
});

test("local-api: rotas leves não carregam o motor; as outras esperam engineReady", async () => {
  const src = fs.readFileSync(path.join(ROOT, "public/local-api.js"), "utf8");
  assert.doesNotMatch(src, /^import .* from "\.\/(heuristic|feed|search)\.js"/m);
  const LIGHT = new RegExp(src.match(/const LIGHT = \/(.+)\/;/)[1]);
  for (const p of ["/api/me", "/api/stats", "/api/profile", "/api/applications", "/api/applications/3", "/api/auth/login", "/api/jobs?kind=job", "/api/jobs/4", "/api/jobs/4/save"]) assert.ok(LIGHT.test(p), p);
  for (const p of ["/api/search", "/api/jobs", "/api/jobs/4/prepare", "/api/jobs/prepare-batch", "/api/feed/job", "/api/profile/import", "/api/autopilot/run", "/api/applications/2/followup", "/api/applications/2/interview-prep", "/api/jobs/4/analyze", "/api/jobs/4/track", "/api/sources"]) assert.ok(!LIGHT.test(p), p);
});
