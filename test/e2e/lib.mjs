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
// Segunda trava, no próprio navegador: tudo que não é localhost vai para um proxy que não existe. Pega o que escapa
// das rotas do Playwright (service worker da extensão, abas abertas por ela). As rotas simuladas respondem antes.
export const NO_INTERNET = { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" };
export async function openBrowser({ extension = false, device = null, storageState } = {}) {
  let ctx, browser = null;
  // device: nome do Playwright ("iPhone 15") ou as opções direto ({ viewport: { width: 1440, height: 900 } }).
  const opts = { ...(typeof device === "string" ? devices[device] : device || { viewport: { width: 1280, height: 860 } }), acceptDownloads: true };
  if (extension) {
    ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(TMP, "chrome-")), {
      channel: "chromium", headless: true, proxy: NO_INTERNET, ...opts, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
    });
  } else {
    browser = await chromium.launch({ proxy: NO_INTERNET });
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
  // Às vezes a tela abre em "Entrar" (já há conta neste navegador) ou o app ainda troca de tela ao terminar de abrir
  // (máquina lenta no CI): tenta de novo até o formulário de cadastro ficar parado na tela.
  for (let i = 0; ; i++) {
    if (i === 0 || !pg.url().includes("#/criar-conta")) await pg.goto(base + "#/criar-conta");
    if (!(await pg.waitForSelector('.au-pane.on [data-form="register"]', { timeout: 5000 }).catch(() => null))) await pg.click('[data-swap="register"]', { timeout: 3000 }).catch(() => pg.reload());
    await pg.waitForTimeout(400);
    if (await pg.waitForSelector("#au-name", { state: "visible", timeout: 5000 }).catch(() => null)) break;
    if (i === 3) throw new Error("o formulário de cadastro não ficou na tela");
  }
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

// ---------- primeira vez: CVs de teste, toques e rede ----------
import zlib from "node:zlib";
export const CVSRC = path.join(FIX, "cvs");
// Texto comparável: minúsculas, sem acento, sem pontuação e sem espaços (quebras de linha não contam).
export const norm = (s) => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");

// ZIP sem compressão (o bastante para um .docx de teste, sem binário no repositório).
export function zipStore(files) {
  const locals = [], centrals = []; let off = 0;
  for (const [name, data] of Object.entries(files)) {
    const n = Buffer.from(name), d = Buffer.from(data), crc = zlib.crc32(d);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(crc, 14); h.writeUInt32LE(d.length, 18); h.writeUInt32LE(d.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(crc, 16); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(d.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    locals.push(h, n, d); centrals.push(c, n); off += 30 + n.length + d.length;
  }
  const cd = Buffer.concat(centrals), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Object.keys(files).length, 8); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, e]);
}
// .docx a partir de linhas: "[caixa] x" = caixa de texto (o Word grava em mc:Choice e de novo em mc:Fallback); "- x" = item de lista.
export function docxFromLines(src) {
  const x = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const run = (t) => `<w:r><w:t xml:space="preserve">${x(t)}</w:t></w:r>`;
  const body = src.split("\n").filter((l) => l.trim() && !l.startsWith("#")).map((l) => {
    if (l.startsWith("[caixa] ")) { const t = `<w:txbxContent><w:p>${run(l.slice(8))}</w:p></w:txbxContent>`;
      return `<w:p><w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:anchor><a:graphic><a:graphicData><wps:wsp><wps:txbx>${t}</wps:txbx></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice><mc:Fallback><w:pict><v:shape><v:textbox>${t}</v:textbox></v:shape></w:pict></mc:Fallback></mc:AlternateContent></w:r></w:p>`; }
    if (l.startsWith("- ")) return `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>${run(l.slice(2))}</w:p>`;
    return `<w:p>${run(l)}</w:p>`;
  }).join("");
  const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:v="urn:schemas-microsoft-com:vml" mc:Ignorable="wps"';
  return zipStore({
    "[Content_Types].xml": '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    "_rels/.rels": '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    "word/document.xml": `<?xml version="1.0" encoding="UTF-8"?><w:document ${ns}><w:body>${body}</w:body></w:document>`,
  });
}
// Gera os 10 CVs de test/e2e/fixtures/cvs (HTML → PDF no Chromium; escaneado = foto dentro do PDF; .docx montado aqui).
// Devolve [{ id, gab, file }], com gab = o gabarito (o .json ao lado).
export async function buildCvFixtures(out = path.join(TMP, "cvs")) {
  fs.mkdirSync(out, { recursive: true });
  const css = fs.readFileSync(path.join(CVSRC, "_base.css"), "utf8");
  const html = (f) => `<meta charset="utf-8">` + fs.readFileSync(path.join(CVSRC, f), "utf8").replace('<link rel="stylesheet" href="_base.css">', `<style>${css}</style>`);
  const list = fs.readdirSync(CVSRC).filter((f) => f.endsWith(".json")).sort().map((f) => ({ id: f.slice(0, -5), gab: JSON.parse(fs.readFileSync(path.join(CVSRC, f), "utf8")) }));
  const browser = await chromium.launch({ proxy: NO_INTERNET }); const pg = await browser.newPage();
  try {
    for (const it of list) {
      it.file = path.join(out, it.gab.file);
      if (it.gab.kind === "docx") { fs.writeFileSync(it.file, docxFromLines(fs.readFileSync(path.join(CVSRC, it.gab.source), "utf8"))); continue; }
      if (it.gab.scan) {
        await pg.setViewportSize({ width: 794, height: 1123 }); await pg.setContent(html(it.gab.source));
        const png = (await pg.screenshot({ fullPage: true })).toString("base64");
        await pg.setContent(`<style>@page{margin:0}body{margin:0}</style><img src="data:image/png;base64,${png}" style="width:100%;filter:grayscale(1) contrast(1.15);transform:rotate(.6deg)">`);
        await pg.pdf({ path: it.file, format: "A4", printBackground: true }); continue;
      }
      await pg.setContent(html(it.gab.source));
      await pg.pdf({ path: it.file, format: "A4", printBackground: true, ...(it.gab.footer ? { displayHeaderFooter: true, headerTemplate: "<span></span>", footerTemplate: '<div style="font-size:8px;width:100%;text-align:center">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>', margin: { top: "12mm", bottom: "16mm" } } : {}) });
    }
  } finally { await browser.close(); }
  return list;
}

// Conta toques: cada clique, campo, caixa marcada ou arquivo escolhido é 1 toque (o seletor de arquivos do celular conta 2).
export function meter(pg) {
  const m = { taps: 0, log: [], t0: Date.now() };
  const note = (s) => m.log.push(`${((Date.now() - m.t0) / 1000).toFixed(1)}s #${m.taps} ${s}`);
  m.reset = () => { m.taps = 0; m.log = []; m.t0 = Date.now(); };
  m.tap = async (sel, label = sel) => { m.taps++; await pg.click(sel); note(label); };
  m.tapEl = async (el, label) => { m.taps++; await el.click(); note(label); };
  m.fill = async (sel, v, label = sel) => { m.taps++; await pg.fill(sel, v); note(label); };
  m.check = async (sel, label = sel) => { m.taps++; await pg.check(sel); note(label); };
  m.pick = async (sel, file, label = "escolher arquivo") => { m.taps += 2; await pg.setInputFiles(sel, file); note(label); };
  m.drop = async (sel, file, label = "soltar arquivo") => { const r = await dropFileOn(pg, sel, file); note(label); return r; }; // arrastar não é toque
  return m;
}
// Solta um arquivo de verdade (DataTransfer com File) no elemento. Devolve true se a página pegou o drop (preventDefault).
export async function dropFileOn(pg, sel, file) {
  const ext = path.extname(file).toLowerCase();
  const type = { ".pdf": "application/pdf", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ".txt": "text/plain", ".jpg": "image/jpeg", ".png": "image/png" }[ext] || "";
  return pg.evaluate(async ({ sel, b64, name, type }) => {
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer(); dt.items.add(new File([bin], name, { type }));
    const el = document.querySelector(sel) || document.body; let caught = false;
    for (const t of ["dragenter", "dragover", "drop"]) { const ev = new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt }); el.dispatchEvent(ev); if (t === "drop") caught = ev.defaultPrevented; }
    return caught;
  }, { sel, b64: fs.readFileSync(file).toString("base64"), name: path.basename(file), type });
}
// Registro de rede do contexto: no modo Pages, até a pessoa enviar, só GET da mesma origem e nenhum dado do CV em pedido nenhum.
export function netLog(ctx, base) {
  const origin = new URL(base).origin, reqs = [];
  ctx.on("request", (q) => reqs.push({ at: Date.now(), m: q.method(), u: q.url(), body: q.postData() || "" }));
  return {
    reqs,
    offenders({ from = 0, until = Infinity, secrets = [] } = {}) {
      const sec = secrets.filter(Boolean).map((s) => String(s));
      return reqs.filter((r) => r.at >= from && r.at <= until && !r.u.startsWith("chrome-extension://") && !r.u.startsWith("data:") && !r.u.startsWith("blob:"))
        .filter((r) => r.m !== "GET" || !r.u.startsWith(origin) || sec.some((s) => r.u.includes(s) || r.u.includes(encodeURIComponent(s)) || r.body.includes(s)))
        .map((r) => `${r.m} ${r.u.slice(0, 120)}`);
    },
  };
}
