// Orçamento da 1ª tela: o JS que o navegador baixa e roda antes de a página responder (app.js + imports estáticos
// + os await import() do topo, o mesmo grafo dos <link rel="modulepreload">). Medido em gzip, como o GitHub Pages entrega.
// Antes da rodada 5: 223 KB; depois do motor sob demanda, 130-140; com as telas em módulos (screen-*.js), 86. Se este teste falhar, carregue o que for novo com import() na hora em que for usado.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { moduleGraph } from "../src/swbuild.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const BUDGET_KB = 85; // 79 KB na rodada 7 (oneclick.js fora da 1ª tela; tinha chegado a 99); 86 depois de dividir o app.js por tela (rodada 5); antes 140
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
  const warm = app.slice(app.indexOf("function warmReader"), app.indexOf("function warmReader") + 1700);
  assert.match(warm, /saveData/);
  assert.match(warm, /effectiveType === "4g"/);
  assert.match(warm, /if \(fast[^{]*\{\s*await cf\?\.warmPdf/); // o worker do PDF baixa e prepara o pdf.js (public/cv-file.js)
  assert.match(warm, /KEEP_READER/); // e o service worker guarda o que desceu antes de ele controlar a página
  // Só para o cache: nada de import()/JSON.parse do pdf.js ou do índice do feed na página (quem lê são os workers).
  assert.doesNotMatch(warm, /import\(u\)[^\n]*unpdf|unpdf[^\n]*import\(u\)/);
  assert.doesNotMatch(warm, /index\.json"\)\.then\(\(r\) => \(?r\.ok \? r\.json/);
  const sw = fs.readFileSync(path.join(ROOT, "public/sw.js"), "utf8");
  // O service worker não baixa o leitor (antes baixava no activate e o pdf.js descia 2 vezes): só copia do cache
  // HTTP do navegador, sem rede (rodada 7).
  const act = sw.slice(sw.indexOf('addEventListener("activate"'), sw.indexOf('addEventListener("message"'));
  assert.doesNotMatch(act, /fetch\(/);
  const keep = sw.slice(sw.indexOf("async function keepReader"), sw.indexOf("async function fromShell"));
  assert.match(keep, /cache: "only-if-cached"/);
  assert.equal((keep.match(/fetch\(/g) || []).length, 1);
});

test("local-api: rotas leves não carregam o motor; as outras esperam engineReady", async () => {
  const src = fs.readFileSync(path.join(ROOT, "public/local-api.js"), "utf8");
  assert.doesNotMatch(src, /^import .* from "\.\/(heuristic|feed|search)\.js"/m);
  const LIGHT = new RegExp(src.match(/const LIGHT = \/(.+)\/;/)[1]);
  for (const p of ["/api/me", "/api/stats", "/api/profile", "/api/applications", "/api/applications/3", "/api/auth/login", "/api/jobs?kind=job", "/api/jobs/4", "/api/jobs/4/save"]) assert.ok(LIGHT.test(p), p);
  for (const p of ["/api/search", "/api/jobs", "/api/jobs/4/prepare", "/api/jobs/prepare-batch", "/api/feed/job", "/api/profile/import", "/api/autopilot/run", "/api/applications/2/followup", "/api/applications/2/interview-prep", "/api/jobs/4/analyze", "/api/jobs/4/track", "/api/sources"]) assert.ok(!LIGHT.test(p), p);
});

test("telas em módulos: fora da 1ª tela, e os nomes que importam do app.js existem lá", async () => {
  const mods = await moduleGraph("app.js", async (f) => readAny(f));
  const app = fs.readFileSync(path.join(ROOT, "public/app.js"), "utf8");
  const exported = new Set(app.match(/\nexport \{([^}]*)\}/)[1].split(",").map((x) => x.trim()).filter(Boolean));
  const files = fs.readdirSync(path.join(ROOT, "public")).filter((f) => /^screen-.*\.js$/.test(f));
  assert.ok(files.length >= 8, files.join(","));
  for (const f of files) {
    assert.ok(!mods.includes(f), `${f} entrou na 1ª tela`);
    assert.ok(app.includes(`import("./${f}")`), `${f} não está em SCREENS do app.js`);
    const src = fs.readFileSync(path.join(ROOT, "public", f), "utf8");
    const imp = src.match(/^import \{([^}]*)\} from "\.\/app\.js";/m)[1].split(",").map((x) => x.trim()).filter(Boolean);
    for (const n of imp) assert.ok(exported.has(n), `${f} importa ${n}, que o app.js não exporta`);
    const own = src.match(/\nexport \{([^}]*)\};\s*$/)[1].split(",").map((x) => x.trim()).filter(Boolean);
    for (const [, n, g] of app.matchAll(/^function (\w+)\(\.\.\.a\) \{ return screen\("(\w+)"\)/gm)) if (app.includes(`${g}: () => import("./${f}")`)) assert.ok(own.includes(n), `${f} não exporta ${n}`);
  }
});
