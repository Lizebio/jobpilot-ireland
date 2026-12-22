// Testes de ponta a ponta num Chrome de verdade, com a extensão carregada.
// Roda as duas versões: a do navegador (GitHub Pages, montada com um feed de vagas de exemplo) e a com servidor.
// Uso: node test/e2e/run.mjs   (precisa do Playwright: npm i --no-save playwright && npx playwright install chromium)
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FIX = path.join(ROOT, "test/e2e/fixtures");
const EXT = path.join(ROOT, "extension");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "stampwise-e2e-"));
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) fails++; };

// ---------- site estático ----------
const SITE = path.join(TMP, "site");
execFileSync("bash", ["scripts/build-pages.sh", SITE], { cwd: ROOT, env: { ...process.env, FEED_SRC: path.join(FIX, "feed") }, stdio: "ignore" });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".zip": "application/zip", ".txt": "text/plain", ".xml": "application/xml" };
const statics = http.createServer((req, res) => {
  let f = path.join(SITE, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!f.startsWith(SITE)) return res.writeHead(403).end();
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
  if (!fs.existsSync(f)) return res.writeHead(404).end();
  res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" }).end(fs.readFileSync(f));
});
await new Promise((r) => statics.listen(0, "127.0.0.1", r));
const STATIC = `http://localhost:${statics.address().port}/`;

// ---------- servidor ----------
const port = await new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
const srv = spawn(process.execPath, ["src/server.js"], {
  cwd: ROOT, stdio: ["ignore", "pipe", "pipe"],
  env: { PATH: process.env.PATH, PORT: String(port), DATA_DIR: path.join(TMP, "data"), FEED_URL: `${STATIC}feed`, NODE_ENV: "test", AUTOPILOT_TICK_MIN: "0" },
});
let srvLog = ""; srv.stdout.on("data", (d) => (srvLog += d)); srv.stderr.on("data", (d) => (srvLog += d));
const SERVER = `http://localhost:${port}/`;
for (let i = 0; i < 100; i++) { try { if ((await fetch(SERVER + "healthz")).ok) break; } catch { /* subindo */ } await new Promise((r) => setTimeout(r, 100)); }

const shadowClick = (p, id) => p.evaluate((id) => { const h = [...document.documentElement.children].find((e) => e.shadowRoot); const b = h?.shadowRoot.getElementById(id); if (b) b.click(); return !!b; }, id);
const panelText = (p) => p.evaluate(() => [...document.documentElement.children].find((e) => e.shadowRoot)?.shadowRoot.textContent || "");

async function run(BASE, label) {
  console.log(`\n== ${label}`);
  const local = BASE === STATIC;
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(TMP, "chrome-")), {
    channel: "chromium", headless: true, viewport: { width: 1280, height: 860 }, acceptDownloads: true,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  const errs = [];
  // Sites de vaga simulados (nada sai para a internet).
  await ctx.route("https://boards.greenhouse.io/**", (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: fs.readFileSync(path.join(FIX, "greenhouse.html"), "utf8") }));
  await ctx.route("https://www.irishjobs.ie/**", (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: fs.readFileSync(path.join(FIX, "irishjobs.html"), "utf8") }));
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent("serviceworker");
  const pg = await ctx.newPage();
  pg.on("pageerror", (e) => errs.push(e.message));
  pg.on("response", (r) => r.status() >= 400 && !/\/api\/me/.test(r.url()) && errs.push(`HTTP ${r.status()} ${r.url()}`));
  try {
    await pg.goto(BASE); await pg.waitForSelector(".hero");
    ok((await pg.textContent("#precos")).includes("€4,90"), "página inicial mostra os passes");
    await pg.waitForFunction(() => document.documentElement.dataset.stampwiseExt, null, { timeout: 8000 });
    ok(true, "o site reconhece a extensão");
    await pg.click(".lp-nav [data-go=start]"); await pg.waitForSelector('.au-pane.on [data-form="register"]'); await pg.waitForTimeout(300);
    const email = `mariana${Date.now()}@test.ie`;
    await pg.fill("#au-name", "Mariana Costa"); await pg.fill('[data-form="register"] [name=email]', email); await pg.fill('[data-form="register"] [name=password]', "password123");
    await pg.check('[data-form="register"] [name=terms]'); await pg.click('[data-form="register"] .au-btn'); await pg.waitForSelector(".wizard");
    await pg.click("#wsample"); await pg.waitForSelector("#wgo");

    // Busca no feed de vagas reais (português → inglês)
    for (const q of ["cozinha", "limpeza"]) {
      await pg.goto(BASE + "#/search"); await pg.waitForSelector("#sf");
      await pg.fill("[name=keywords]", q); await pg.fill("[name=location]", "");
      await pg.click("#sf .btn.primary");
      await pg.waitForFunction(() => document.querySelector("#results .jobs") || (document.querySelector("#results .empty") && !/Faça uma busca/.test(document.querySelector("#results").textContent)), null, { timeout: 20000 });
      ok((await pg.$$("#results .jobs .job")).length > 0, `busca “${q}” encontra vagas`);
    }

    await pg.goto(BASE + "#/help"); await pg.waitForSelector("#extensao");
    ok((await pg.textContent("#extensao")).includes("instalada"), "Ajuda mostra a extensão instalada");
    const prof = await sw.evaluate(async () => (await chrome.storage.local.get("profile")).profile);
    ok(prof?.name === "Mariana Costa" && prof.phone && prof.linkedin, "a extensão aprendeu o perfil");
    const zip = await pg.request.get(BASE + "stampwise-extension.zip");
    ok(zip.ok() && (await zip.body()).readUInt32LE(0) === 0x04034b50, "a extensão pode ser baixada");

    // Capturar vaga no IrishJobs
    const ij = await ctx.newPage(); ij.on("pageerror", (e) => errs.push("irishjobs: " + e.message));
    await ij.goto("https://www.irishjobs.ie/job/kitchen-porter-12345"); await ij.waitForTimeout(1200);
    ok(await shadowClick(ij, "cap"), "IrishJobs mostra “Capturar vaga”");
    await pg.waitForFunction(() => /Kitchen Porter/.test(document.querySelector("#modal:not([hidden])")?.textContent || ""), null, { timeout: 10000 }).catch(() => {});
    ok(/Kitchen Porter/.test(await pg.textContent("#modal")), "a vaga capturada abre no StampWise");
    const jobs = await pg.evaluate(async (local) => local ? null : (await (await fetch("/api/jobs?kind=job")).json()), local);
    const kp = local
      ? await pg.evaluate(() => { for (const k of Object.keys(localStorage)) { try { const j = JSON.parse(localStorage.getItem(k))?.jobs?.find?.((x) => x.title === "Kitchen Porter" && x.source === "extension"); if (j) return j; } catch { /* outra chave */ } } return null; })
      : jobs.find((j) => j.title === "Kitchen Porter" && j.source === "extension");
    ok(kp?.company === "The Green Table" && /Dublin/.test(kp.location) && kp.apply_email === "jobs@greentable.ie", "salva com empresa, cidade e e-mail da vaga");
    await ij.close();

    // Preparar candidatura e "Abrir e preencher" no Greenhouse
    await pg.keyboard.press("Escape"); await pg.waitForTimeout(300);
    await pg.goto(BASE + "#/jobs"); await pg.waitForSelector("#addman"); await pg.waitForTimeout(300);
    await pg.click("#addman"); await pg.waitForSelector("#mt");
    await pg.fill("#mt", "Barista"); await pg.fill("#mc", "Bean Co"); await pg.fill("#ml", "Dublin"); await pg.fill("#mu", "https://boards.greenhouse.io/beanco/jobs/123");
    await pg.fill("#md", "Barista for a busy specialty coffee shop in Dublin. Customer service, latte art, cash handling, teamwork. Full-time.");
    await pg.click("#mgo"); await pg.waitForSelector("#prep"); await pg.click("#prep"); await pg.waitForSelector("#extfill", { timeout: 15000 });
    if (local) {
      const [dl] = await Promise.all([pg.waitForEvent("download"), pg.click("#cvpdf")]);
      const f = path.join(TMP, "cv.pdf"); await dl.saveAs(f);
      ok(fs.readFileSync(f).subarray(0, 5).toString() === "%PDF-", "Baixar PDF entrega um PDF de verdade");
    }
    const [gh] = await Promise.all([ctx.waitForEvent("page"), pg.click("#extfill")]);
    gh.on("pageerror", (e) => errs.push("greenhouse: " + e.message));
    await gh.waitForLoadState(); await gh.waitForTimeout(2500);
    const v = (s) => gh.inputValue(s);
    ok((await v("#first_name")) === "Mariana" && (await v("#last_name")) === "Costa", "preenche nome e sobrenome");
    ok((await v("#email")) === email && (await v("#phone")).includes("353") && (await v("#li")).includes("linkedin"), "preenche e-mail, telefone e LinkedIn");
    ok((await gh.evaluate(() => window.cityModel())) === "Dublin 8, Ireland", "preenche campo controlado (React)");
    const files = await gh.evaluate(() => ["resume", "cover_letter"].map((id) => document.getElementById(id).files[0]?.name || ""));
    ok(files[0] === "Mariana_Costa_CV.pdf" && files[1] === "Mariana_Costa_Cover_Letter.pdf", "anexa CV e carta em PDF");
    ok((await v("#sal")) === "" && (await v("#spon")) === "" && !(await gh.isChecked("#gdpr")), "salário, visto e consentimento ficam para a pessoa");
    ok(/2 perguntas para você/.test(await panelText(gh)), "painel avisa o que falta responder");
    await gh.fill("#phone", "+353 1 234 5678"); await shadowClick(gh, "fill"); await gh.waitForTimeout(300);
    ok((await v("#phone")) === "+353 1 234 5678", "não sobrescreve o que a pessoa digitou");
    ok(!(await gh.evaluate(() => window.submitted)), "nunca envia sozinho");
  } catch (e) { ok(false, `falhou: ${e.message.split("\n")[0]}`); }
  ok(!errs.length, `sem erros no navegador${errs.length ? ": " + errs.join(" · ") : ""}`);
  await ctx.close();
}

try {
  await run(STATIC, "versão do navegador (GitHub Pages)");
  await run(SERVER, "versão com servidor");
} finally {
  srv.kill(); statics.close();
  fs.rmSync(TMP, { recursive: true, force: true });
}
if (fails) { console.log(`\n${fails} falha(s)`); if (srvLog.includes("Error")) console.log(srvLog.slice(-2000)); process.exit(1); }
console.log("\nTudo certo.");
