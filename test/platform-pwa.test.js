// PWA de verdade num Chromium (pula sem Playwright): o app abre e busca sem internet, e a versão nova
// entra pelo fluxo "Atualizar" sem misturar arquivos de duas versões.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const require = createRequire(import.meta.url);
let chromium = null;
try { ({ chromium } = require("playwright")); } catch { /* sem Playwright: o teste é pulado */ }

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
// Igual ao GitHub Pages: site em /jobpilot-ireland/ e cache HTTP de 10 minutos.
function serve(dir) {
  return new Promise((ok) => {
    const s = http.createServer((req, res) => {
      const u = new URL(req.url, "http://x");
      if (!u.pathname.startsWith("/jobpilot-ireland/")) return res.writeHead(404).end();
      let f = path.join(dir, decodeURIComponent(u.pathname.slice("/jobpilot-ireland/".length)) || "index.html");
      if (!f.startsWith(dir) || !fs.existsSync(f)) return res.writeHead(404).end();
      if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
      res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream", "Cache-Control": "max-age=600" }).end(fs.readFileSync(f));
    }).listen(0, "127.0.0.1", () => ok(s));
  });
}

test("offline e atualização no navegador", { skip: !chromium && "Playwright não instalado", timeout: 120000 }, async () => {
  const site = fs.mkdtempSync(path.join(os.tmpdir(), "stampwise-pwa-"));
  execFileSync("bash", ["scripts/build-pages.sh", site], { cwd: ROOT, env: { ...process.env, FEED_SRC: path.join(ROOT, "test/e2e/fixtures/feed") }, stdio: "ignore" });
  const srv = await serve(site);
  const BASE = `http://localhost:${srv.address().port}/jobpilot-ireland/`;
  let browser;
  try { browser = await chromium.launch(); } catch (e) { srv.close(); return test.skip?.("Chromium indisponível: " + e.message); }
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const version = () => page.evaluate(() => new Promise((ok) => {
    const c = navigator.serviceWorker.controller; if (!c) return ok(null);
    setTimeout(() => ok(null), 3000); // service worker trocando de versão pode não responder: tenta de novo (o teste travava o npm test)
    navigator.serviceWorker.addEventListener("message", (e) => e.data?.type === "version" && ok(e.data.version), { once: true });
    c.postMessage({ type: "VERSION" });
  }));
  try {
    await page.goto(BASE);
    await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 30000 });
    const v1 = await version();
    assert.match(v1, /^[0-9a-f]{12}$/);
    // Conta, perfil e uma busca (guarda o índice e as descrições no aparelho).
    await page.evaluate(async () => {
      const L = await import("./local-api.js"); const { SAMPLE_PROFILE } = await import("./sample-profile.js");
      await L.localApi("/api/auth/register", { method: "POST", body: { name: "Ana", email: "ana@example.com", password: "12345678" } });
      await L.localApi("/api/profile", { method: "PUT", body: SAMPLE_PROFILE });
      localStorage.setItem("jp-onboarded:ana@example.com", "1"); localStorage.setItem("jp-started", "1");
      const r = await L.localApi("/api/search", { method: "POST", body: { keywords: "chef", location: "" } });
      // A busca não baixa descrições (celular: 4,8 MB); abrir a vaga baixa a dela, e o service worker guarda.
      localStorage.setItem("t-opened", (await L.localApi(`/api/jobs/${r.jobs[0].id}`)).external_id);
    });

    await ctx.setOffline(true);
    await page.goto(BASE + "#/dashboard");
    await page.reload(); // abre o app de novo, agora sem internet
    await page.waitForSelector("#main", { timeout: 20000 }).catch(async (e) => { throw new Error(`${e.message}\n${(await page.textContent("body")).slice(0, 300)} ${errors.join(" | ")}`); });
    const off = await page.evaluate(async () => {
      const { searchJobs } = await import("./search.js");
      const quick = await searchJobs("analist", { delay: 0 });
      const L = await import("./local-api.js");
      const full = await L.localApi("/api/search", { method: "POST", body: { keywords: "chef", location: "" } });
      const opened = full.jobs.find((j) => j.external_id === localStorage.getItem("t-opened"));
      return { quick: quick.jobs.length, corrected: quick.corrected, full: full.jobs.length, openedFull: Boolean(opened && !opened.desc_partial) };
    });
    assert.ok(off.quick > 0, "busca enquanto digita funciona sem internet");
    assert.equal(off.corrected, "analyst");
    assert.ok(off.full > 0 && off.openedFull, "descrições já guardadas servem sem internet");
    await ctx.setOffline(false);

    // Versão nova publicada: muda um arquivo e refaz o sw.js (como o build do dia).
    fs.appendFileSync(path.join(site, "ui.js"), "\n// nova versão\n");
    execFileSync(process.execPath, ["scripts/sw-build.mjs", site], { cwd: ROOT, stdio: "ignore" });
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));
    let v2 = v1;
    for (let i = 0; i < 60 && v2 === v1; i++) {
      await page.waitForTimeout(500);
      const hasWaiting = await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => Boolean(r?.waiting))).catch(() => false);
      if (hasWaiting) await page.evaluate(() => import("./offline.js").then((o) => o.apply())).catch(() => {}); // o botão "Atualizar"
      v2 = (await version().catch(() => null)) || v1;
    }
    assert.notEqual(v2, v1, "a versão nova entrou");
    // A versão nova responde já durante o "activate" (que apaga o cache velho): espera a ativação terminar.
    // Sem isto o teste oscilava com a máquina carregada (rodada 6).
    await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.active?.state === "activated", null, { timeout: 15000 }).catch(() => {});
    const caches = await page.evaluate(async () => { for (let i = 0; i < 50; i++) { const k = (await caches.keys()).filter((x) => x.startsWith("stampwise-shell-")); if (k.length === 1) return k; await new Promise((r) => setTimeout(r, 100)); } return caches.keys(); });
    assert.deepEqual(caches.filter((k) => k.startsWith("stampwise-shell-")), [`stampwise-shell-${v2}`], "o cache da versão velha saiu");
    const ui = await page.evaluate(() => fetch("ui.js").then((r) => r.text()));
    assert.match(ui, /nova versão/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
