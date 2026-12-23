// SmartRecruiters "preenchida para você", de ponta a ponta, num Chrome de verdade com a extensão carregada.
// Formulário simulado (test/fixtures/smartrecruiters/form.html, campos dentro de shadow DOM como no site); nada sai para a internet.
// Uso: node test/e2e/smartrecruiters.mjs
// Confere: a extensão abre o formulário, preenche pelo perfil, anexa o CV no último campo de arquivo,
// não marca consentimento e NUNCA clica em enviar. Só a pessoa envia.
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { queueKey, srApplyUrl } from "../../src/oneclick.js";
import { SAMPLE_PROFILE } from "../../public/sample-profile.js";
import { cvPdfBytes, pdfName } from "../../public/cv-pdf.js";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const EXT = path.join(ROOT, "extension");
const FORM = fs.readFileSync(path.join(ROOT, "test/fixtures/smartrecruiters/form.html"), "utf8");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "stampwise-sr-"));
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) fails++; };

const app = http.createServer((req, res) => res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end("<!doctype html><title>StampWise</title><meta name=application-name content=StampWise><h1>StampWise</h1>"));
await new Promise((r) => app.listen(0, "127.0.0.1", r));
const APP = `http://localhost:${app.address().port}/`;

const P = SAMPLE_PROFILE;
const name = P.personal?.name || P.name || "Mariana Costa";
const extProfile = { name, email: "mariana@example.com", phone: "+353 85 123 4567", location: "Dublin 8, Ireland", visa: "stamp1g", experience: P.experience };
const cv = Buffer.from(cvPdfBytes({ headline: "Kitchen Porter", summary: P.summary, skills: P.skills, experience: P.experience, education: P.education, languages: P.languages }, P)).toString("base64");
const files = { cv, cvName: pdfName(name) };
const posting = "https://jobs.smartrecruiters.com/Aramark/744000000000001-kitchen-porter";
const item = { id: "sr1", key: queueKey({ url: posting }), url: srApplyUrl(posting), title: "Kitchen Porter", company: "Aramark", fills: [], files, assist: true };

const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(TMP, "chrome-")), {
  channel: "chromium", headless: true, viewport: { width: 1200, height: 900 }, proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
});
const errs = [], outside = [], submits = [];
try {
  await ctx.route((u) => !["localhost", "127.0.0.1"].includes(u.hostname), (r) => { outside.push(r.request().url()); r.abort(); });
  await ctx.route("https://jobs.smartrecruiters.com/**", (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === "/__sr_submit") { submits.push(Object.fromEntries(u.searchParams)); return r.fulfill({ status: 200, body: "ok" }); }
    return r.fulfill({ contentType: "text/html; charset=utf-8", body: FORM });
  });
  const isExt = (w) => w.url().startsWith("chrome-extension://");
  const sw = ctx.serviceWorkers().find(isExt) || await ctx.waitForEvent("serviceworker", { predicate: isExt });
  await new Promise((r) => setTimeout(r, 2000));
  // Envio automático ligado e plataforma já "conferida": mesmo assim o SmartRecruiters nunca vai sozinho.
  await sw.evaluate((p) => chrome.storage.local.set({ profile: p, q: { gapMs: 0, rev: { smartrecruiters: 9 } } }), extProfile);
  const forms = []; ctx.on("page", (p) => { p.on("pageerror", (e) => errs.push("form: " + e.message)); forms.push(p); });

  const pg = await ctx.newPage();
  pg.on("pageerror", (e) => errs.push(e.message));
  await pg.goto(APP);
  const hello = await pg.waitForFunction(() => document.documentElement.dataset.stampwiseExt, null, { timeout: 8000 }).then(() => true).catch(() => false);
  ok(hello, "a ponte da extensão reconhece o app em localhost");
  const sr = await pg.evaluate(() => new Promise((done) => {
    window.addEventListener("message", (e) => { if (e.data?.source === "stampwise-ext" && e.data.type === "hello") done(!!e.data.sr); });
    window.postMessage({ source: "stampwise-app", type: "ready" }, location.origin);
    setTimeout(() => done(null), 3000);
  }));
  ok(sr === true, "a extensão 1.3 avisa o app que preenche o SmartRecruiters (sr: true)");
  const reply = await pg.evaluate((items) => new Promise((done) => {
    window.addEventListener("message", (e) => { if (e.data?.source === "stampwise-ext" && e.data.type === "q-reply" && e.data.rid === 9) done(e.data.reply); });
    window.postMessage({ source: "stampwise-app", type: "q-add", rid: 9, items, cap: 10, auto: true }, location.origin);
  }), [item]);
  ok(reply?.added?.length === 1, `a fila aceita a vaga do SmartRecruiters (${JSON.stringify(reply?.refused || reply)})`);

  let f1 = null;
  for (let i = 0; i < 150 && !f1; i++) { f1 = forms.find((x) => !x.isClosed() && x.url().includes("744000000000001")); if (!f1) await pg.waitForTimeout(200); }
  ok(!!f1 && /oga=true/.test(f1.url()), "a extensão abre o formulário (link ?oga=true)");
  await f1.waitForFunction(() => /clica em Enviar/.test(document.documentElement.lastElementChild?.shadowRoot?.textContent || ""), null, { timeout: 30000 });
  const got = await f1.evaluate(() => {
    const ins = [...document.querySelectorAll("spl-input, spl-dropzone, spl-checkbox")].map((e) => e.shadowRoot.querySelector("input"));
    const v = (n) => ins.find((i) => i.name === n);
    return { first: v("firstName").value, last: v("lastName").value, email: v("email").value, phone: v("phoneNumber").value, city: v("location").value,
      photo: v("photo").files.length, resume: v("resume").files[0]?.name, consent: v("consent").checked, banner: document.documentElement.lastElementChild?.shadowRoot?.textContent || "" };
  });
  ok(got.first === "Mariana" && got.last === "Costa" && got.email === "mariana@example.com", `preenche nome e e-mail dentro do shadow DOM (${got.first} ${got.last}, ${got.email})`);
  ok(got.phone === "+353 85 123 4567" && got.city === "Dublin 8, Ireland", "preenche telefone e cidade");
  ok(got.resume === files.cvName && got.photo === 0, "anexa o CV no último campo de arquivo (não no da foto)");
  ok(!got.consent, "consentimento nunca vem marcado");
  ok(/Confira tudo/.test(got.banner), "o aviso pede para a pessoa conferir e clicar em Enviar");
  await f1.waitForTimeout(4000);
  ok(submits.length === 0, "nada é enviado sozinho, mesmo com o envio automático ligado");
  const q = await sw.evaluate(async () => (await chrome.storage.local.get("q")).q);
  const it = q.items.find((x) => x.id === "sr1");
  ok(it?.assist && it.st !== "sent" && !Object.keys(q.ledger || {}).length, `a fila não marca como enviada (${it?.st})`);
  await f1.evaluate(() => document.querySelector("spl-button").shadowRoot.querySelector("button").click());
  await f1.waitForTimeout(800);
  ok(submits.length === 1 && submits[0].cv === files.cvName, "quando a pessoa clica, o site recebe o CV anexado");
} catch (e) { ok(false, `falhou: ${e.message.split("\n")[0]}`); }
ok(!outside.some((u) => /smartrecruiters/.test(u)), `nenhum site de vaga de verdade foi acessado${outside.length ? ": " + outside.slice(0, 3).join(" ") : ""}`);
ok(!errs.length, `sem erros no navegador${errs.length ? ": " + errs.join(" · ") : ""}`);
await ctx.close(); app.close();
fs.rmSync(TMP, { recursive: true, force: true });
if (fails) { console.log(`\n${fails} falha(s)`); process.exit(1); }
console.log("\nSmartRecruiters (preenchida para você): tudo certo.");
