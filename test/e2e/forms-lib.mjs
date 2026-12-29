// Base dos testes forms-*.mjs: abre um formulário real (HTML da sonda em test/fixtures/forms/) num Chromium sem internet,
// com um chrome.runtime falso no lugar do service worker, e roda os scripts de verdade da extensão (common, runner, page).
// Nada sai para a internet: toda URL que não é a da fixture é abortada e anotada.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FIX = path.join(ROOT, "test/fixtures/forms");

let fails = 0;
export const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) fails++; };
export const done = () => { console.log(fails ? `\n${fails} falha(s)` : "\ntudo certo"); process.exit(fails ? 1 : 0); };

// O mesmo perfil que a ponte guarda para a extensão (extProfile em public/app.js).
export const PROFILE = { name: "Mariana Costa", email: "mariana.costa@example.com", phone: "+353 83 123 4567", location: "Dublin 8, Ireland",
  linkedin: "https://www.linkedin.com/in/mariana-costa", github: "", website: "", visa: "stamp4", experience: [{ company: "Acme Foods", role: "Customer Success Specialist" }] };
// PDF mínimo (o conteúdo não importa: o teste confere o nome e a lista de arquivos do campo).
export const FILES = { cv: Buffer.from("%PDF-1.4\n% StampWise teste\n").toString("base64"), cvName: "Mariana_Costa_CV.pdf", coverPdf: Buffer.from("%PDF-1.4\n% carta\n").toString("base64"), coverName: "Mariana_Costa_Cover_Letter.pdf" };

let browser;
// opts: url, fixture, choices (opções das listas por id do campo), hello (resposta ao runner-hello),
// onFilled (resposta ao "filled"), thanks (o envio mostra "Thank you"), storage ({ profile, pending }).
export async function openForm(opts) {
  browser ||= await chromium.launch({ headless: true, proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" } });
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  const outside = [], events = [];
  const u = new URL(opts.url);
  const html = fs.readFileSync(path.join(FIX, opts.fixture), "utf8")
    .replace("<body>", `<body><script>window.__OPTS=${JSON.stringify(opts.choices || {})};window.__FX_THANKS=${opts.thanks ? "true" : "false"}</script>`)
    .replace("</body>", `${opts.extraHtml || ""}<script src="/__fx_shim.js"></script></body>`);
  await ctx.route("**/*", (r) => {
    const q = new URL(r.request().url());
    if (q.hostname === u.hostname && q.pathname === "/__fx_shim.js") return r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(path.join(FIX, "shim.js"), "utf8") });
    if (q.hostname === u.hostname && r.request().resourceType() === "document") return r.fulfill({ contentType: "text/html; charset=utf-8", body: html });
    outside.push(q.href); return r.abort();
  });
  // chrome.runtime falso: cada mensagem vai para o Node (o papel do service worker), que responde como a fila responderia.
  await ctx.exposeBinding("__ext", async (_src, raw) => {
    const m = JSON.parse(raw);
    if (m.type === "storage-get") return JSON.stringify(opts.storage || {});
    events.push(m);
    if (m.type === "runner-hello") return JSON.stringify(opts.hello ?? { mode: null });
    if (m.ev === "filled") return JSON.stringify(opts.onFilled ?? { go: "review", assist: true });
    if (m.ev === "submitting") return JSON.stringify({ ok: true });
    return JSON.stringify({ ok: true });
  });
  await ctx.addInitScript(() => {
    const call = (m) => window.__ext(JSON.stringify(m)).then((r) => (r ? JSON.parse(r) : r));
    const fake = {
      runtime: { id: "fx", sendMessage: (m) => call(m), onMessage: { addListener() {} } },
      storage: { local: { get: () => call({ type: "storage-get" }), set: async () => {} }, onChanged: { addListener() {} } },
    };
    Object.defineProperty(window, "chrome", { value: fake, configurable: true, writable: true });
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(opts.url);
  // Os três de uma vez, como o Chrome injeta os content scripts (o runner conta com o page.js já carregado).
  await page.addScriptTag({ content: ["common.js", "runner.js", "page.js"].map((f) => fs.readFileSync(path.join(process.env.FORMS_EXT || path.join(ROOT, "extension"), f), "utf8")).join(";\n") });
  const waitEv = async (pred, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { const e = events.find(pred); if (e) return e; await page.waitForTimeout(100); } return null; };
  return { page, ctx, events, outside, errs, waitEv, fx: () => page.evaluate(() => window.__FX) };
}
export const closeAll = async () => { await browser?.close(); };
