// Peças comuns dos e2e de personas e de dados: monta o site, sobe o servidor, abre o Chrome sem internet
// e registra cada checagem com o papel responsável, para saber quem conserta o quê.
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
export const { chromium, devices } = require("playwright");
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const FIX = path.join(ROOT, "test/e2e/fixtures");
export const CVS = path.join(ROOT, "test/fixtures/cvs");
export const EXT = path.join(ROOT, "extension");
export const cvText = (name) => fs.readFileSync(path.join(CVS, name), "utf8");

// Resultado: ✓/✗ por checagem, com o dono entre colchetes. No fim, um resumo das falhas por dono.
export function reporter(title) {
  const fails = [];
  console.log(`\n### ${title}`);
  return {
    section: (s) => console.log(`\n== ${s}`),
    check(ok, msg, owner = "") {
      console.log(`${ok ? "✓" : "✗"} ${msg}${owner ? `  [${owner}]` : ""}`);
      if (!ok) fails.push({ msg, owner });
      return ok;
    },
    done() {
      if (!fails.length) { console.log("\nTudo certo."); return 0; }
      const by = {};
      for (const f of fails) (by[f.owner || "?"] ||= []).push(f.msg);
      console.log(`\n${fails.length} falha(s):`);
      for (const [o, list] of Object.entries(by)) console.log(`  ${o}: ${list.length}\n${list.map((m) => `    - ${m}`).join("\n")}`);
      return 1;
    },
  };
}

export const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "stampwise-personas-"));
export const cleanup = () => fs.rmSync(TMP, { recursive: true, force: true });

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".zip": "application/zip", ".txt": "text/plain", ".xml": "application/xml" };

// Versão do navegador (GitHub Pages), montada com o feed de teste e servida num servidor estático.
export async function startStatic(feedDir = path.join(FIX, "personas-feed")) {
  const site = path.join(TMP, "site-" + Math.random().toString(36).slice(2, 7));
  execFileSync("bash", ["scripts/build-pages.sh", site], { cwd: ROOT, env: { ...process.env, FEED_SRC: feedDir }, stdio: "ignore" });
  const srv = http.createServer((req, res) => {
    let f = path.join(site, decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (!f.startsWith(site)) return res.writeHead(403).end();
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
    if (!fs.existsSync(f)) return res.writeHead(404).end();
    res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" }).end(fs.readFileSync(f));
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  return { url: `http://localhost:${srv.address().port}/`, close: () => srv.close() };
}

// Versão com servidor, com banco temporário e só o feed de teste como fonte de vagas.
export async function startApp(feedUrl) {
  const port = await new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
  const proc = spawn(process.execPath, ["src/server.js"], {
    cwd: ROOT, stdio: ["ignore", "pipe", "pipe"],
    env: { PATH: process.env.PATH, PORT: String(port), DATA_DIR: path.join(TMP, "data-" + port), FEED_URL: feedUrl, JOB_SOURCES: "feed", NODE_ENV: "test", AUTOPILOT_TICK_MIN: "0" },
  });
  let log = ""; proc.stdout.on("data", (d) => (log += d)); proc.stderr.on("data", (d) => (log += d));
  const url = `http://localhost:${port}/`;
  for (let i = 0; i < 100; i++) { try { if ((await fetch(url + "healthz")).ok) break; } catch { /* subindo */ } await new Promise((r) => setTimeout(r, 100)); }
  return { url, stop: () => proc.kill(), log: () => log };
}

// Chrome sem internet: tudo fora de localhost é cortado; a API de perguntas do Greenhouse vem da fixture.
// Guarda erros de página, respostas >= 400 e todos os toasts mostrados.
export async function openBrowser({ extension = false, device = null, storageState } = {}) {
  let ctx, browser = null;
  const opts = { ...(device ? devices[device] : { viewport: { width: 1280, height: 860 } }), acceptDownloads: true };
  if (extension) {
    ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(TMP, "chrome-")), {
      channel: "chromium", headless: true, ...opts, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
    });
  } else {
    browser = await chromium.launch();
    ctx = await browser.newContext({ ...opts, ...(storageState ? { storageState } : {}) });
  }
  const outside = [], errs = [];
  await ctx.route((u) => !["localhost", "127.0.0.1"].includes(u.hostname), (r) => { outside.push(r.request().url()); r.abort(); });
  await ctx.route("https://boards-api.greenhouse.io/**", (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: fs.readFileSync(path.join(FIX, "gh-questions.json"), "utf8") }));
  await ctx.addInitScript(() => {
    window.__toasts = [];
    const watch = () => {
      const t = document.getElementById("toast");
      if (!t) return setTimeout(watch, 50);
      new MutationObserver(() => { const s = t.textContent.trim(); if (s && window.__toasts.at(-1)?.text !== s) window.__toasts.push({ text: s, at: location.hash }); }).observe(t, { childList: true, characterData: true, subtree: true });
    };
    watch();
  });
  const page = async () => {
    const pg = await ctx.newPage();
    pg.on("pageerror", (e) => errs.push(e.message));
    pg.on("response", (r) => r.status() >= 400 && !/\/api\/me/.test(r.url()) && errs.push(`HTTP ${r.status()} ${r.url()}`));
    return pg;
  };
  if (extension) await extWorker(ctx);
  return { ctx, page, outside, errs, close: async () => { await ctx.close(); await browser?.close(); } };
}

// Service worker da extensão (o site também pode ter o seu, então filtra por chrome-extension://).
export async function extWorker(ctx) {
  const isExt = (w) => w.url().startsWith("chrome-extension://");
  return ctx.serviceWorkers().find(isExt) || ctx.waitForEvent("serviceworker", { predicate: isExt });
}

export async function register(pg, base, name, email, password = "senha1234") {
  await pg.goto(base + "#/criar-conta");
  // Às vezes a tela abre em "Entrar" (já há conta neste navegador): troca para "Criar conta".
  if (!(await pg.waitForSelector('.au-pane.on [data-form="register"]', { timeout: 5000 }).catch(() => null))) {
    await pg.click('[data-swap="register"]').catch(() => pg.reload());
    await pg.waitForSelector('.au-pane.on [data-form="register"]');
  }
  await pg.waitForTimeout(400);
  await pg.fill("#au-name", name); await pg.fill('[data-form="register"] [name=email]', email); await pg.fill('[data-form="register"] [name=password]', password);
  await pg.check('[data-form="register"] [name=terms]'); await pg.click('[data-form="register"] .au-btn');
  await pg.waitForSelector(".wizard");
}

// "Baixar PDF" da candidatura aberta. Sem botão (ou desativado) = download bloqueado.
export async function cvPdf(pg) {
  const el = await pg.$("#cvpdf, a[href*='.pdf?dl=1']");
  if (!el || (await el.isDisabled().catch(() => false))) return { blocked: true };
  const href = await el.getAttribute("href");
  if (href) {
    const r = await pg.request.get(new URL(href, pg.url()).toString());
    return r.ok() ? { buf: await r.body() } : { blocked: true };
  }
  const dl = await Promise.all([pg.waitForEvent("download", { timeout: 8000 }), el.click()]).then(([d]) => d, () => null);
  if (!dl) return { blocked: true };
  const f = path.join(TMP, "dl-" + Date.now() + ".pdf"); await dl.saveAs(f);
  return { buf: fs.readFileSync(f) };
}

// Fecha o modal e espera a tela de trás terminar de redesenhar (trocar de tela no meio quebra; ver dados.mjs).
export async function closeModal(pg) {
  await pg.keyboard.press("Escape");
  await pg.waitForSelector("#modal", { state: "hidden" }).catch(() => {});
  await pg.waitForLoadState("networkidle").catch(() => {});
  await pg.waitForTimeout(600);
}

export async function pdfText(buf) {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const { text } = await extractText(await getDocumentProxy(new Uint8Array(buf)), { mergePages: true });
  return text;
}

// Palavras comuns em português que não aparecem num CV em inglês.
export const PT = /\b(não|você|experiência|atendimento|preparava|atendia|abertura|fechamento|vendedora|formação|ensino|médio|nativo|intermediário|básico|loja|clientes|caixa|meta|vendas|organização|vitrine|completo)\b/i;
// Erro técnico cru (em inglês) mostrado para a pessoa.
export const RAW_ERR = /Failed to|exceeded the quota|TypeError|undefined|null|NaN|\bError\b/;

// Busca na tela "Vagas" e espera a lista (ou o aviso de nada encontrado).
export async function search(pg, base, keywords, location) {
  await pg.goto(base + "#/search"); await pg.waitForSelector("#sf");
  await pg.fill("[name=keywords]", keywords); if (location !== undefined) await pg.fill("[name=location]", location);
  const n0 = await pg.evaluate(() => (window.__toasts || []).length);
  await pg.click("#sf .btn.primary");
  // Termina com a lista, com o aviso de nada encontrado ou com um aviso de erro (toast).
  await pg.waitForFunction((n0) => document.querySelector("#results .jobs") || (document.querySelector("#results .empty") && !/Faça uma busca/.test(document.querySelector("#results").textContent))
    || (window.__toasts || []).slice(n0).some((t) => !/encontrada/.test(t.text)), n0, { timeout: 20000 });
}
