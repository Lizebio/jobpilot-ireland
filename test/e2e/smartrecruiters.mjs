// SmartRecruiters "preenchida para você", de ponta a ponta, num Chrome de verdade com a extensão carregada.
// Formulário simulado (test/fixtures/smartrecruiters/form.html, campos dentro de shadow DOM como no site); nada sai para a internet.
// Uso: node test/e2e/smartrecruiters.mjs
// Confere: a extensão abre o formulário, preenche pelo perfil, anexa o CV no último campo de arquivo,
// não marca consentimento e NUNCA clica em enviar. Só a pessoa envia.
// Formulário de várias páginas (feedback real, 30/12, AECOM): depois que a pessoa toca em Next, a página de perguntas
// ("Preliminary questions") é preenchida sozinha pelo kit de respostas: sponsorship na lista com lupa, aviso prévio,
// pretensão, servidor público e parentes. "Já trabalhou na empresa?" fica para a pessoa quando a fila não sabe a empresa.
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { queueKey, srApplyUrl, answerKit, VISA_DEFAULTS } from "../../src/oneclick.js";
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
const answers = { ...VISA_DEFAULTS.stamp4, visa: "stamp4", notice: "1 month", salary_year: 30000, declarations: true };
const kit = answerKit({ profile: { ...P, ireland: { visaStatus: "stamp4" } }, answers }); // o mesmo que o app manda (extProfile), sem a vaga
const extProfile = { name, email: "mariana@example.com", phone: "+353 85 123 4567", location: "Dublin 8, Ireland", visa: "stamp4", experience: P.experience, kit };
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
  await f1.waitForFunction(() => /Preenchemos/.test([...document.documentElement.children].map((x) => x.shadowRoot?.textContent || "").join(" ")), null, { timeout: 30000 });
  const got = await f1.evaluate(() => {
    const ins = [...document.querySelectorAll("spl-input, spl-dropzone, spl-checkbox")].map((e) => e.shadowRoot.querySelector("input"));
    const v = (n) => ins.find((i) => i.name === n);
    return { first: v("firstName").value, last: v("lastName").value, email: v("email").value, phone: v("phoneNumber").value, city: v("location").value,
      photo: v("photo").files.length, resume: v("resume").files[0]?.name, consent: v("consent").checked, banner: [...document.documentElement.children].map((x) => x.shadowRoot?.textContent || "").join(" ") };
  });
  ok(got.first === "Mariana" && got.last === "Costa" && got.email === "mariana@example.com", `preenche nome e e-mail dentro do shadow DOM (${got.first} ${got.last}, ${got.email})`);
  ok(got.phone === "+353 85 123 4567" && got.city === "Dublin 8, Ireland", "preenche telefone e cidade");
  ok(got.resume === files.cvName && got.photo === 0, "anexa o CV no último campo de arquivo (não no da foto)");
  ok(!got.consent, "consentimento nunca vem marcado");
  ok(/Confira/.test(got.banner) && /Next/.test(got.banner), `o aviso pede para conferir e tocar em Next (${got.banner.slice(0, 90)})`);
  await f1.waitForTimeout(4000);
  ok(submits.length === 0, "nada é enviado sozinho, mesmo com o envio automático ligado");

  // Página 2: a pessoa toca em Next; as perguntas são respondidas sozinhas.
  const btn = (p) => p.evaluate(() => document.querySelector("spl-button").shadowRoot.querySelector("button").click());
  await btn(f1);
  await f1.waitForFunction(() => location.pathname.endsWith("/screening") && document.querySelector("spl-autocomplete")?.dataset.v, null, { timeout: 20000 }).catch(() => {});
  await f1.waitForTimeout(1500);
  const q2 = await f1.evaluate(() => {
    const g = (n) => [...document.querySelectorAll("spl-radio-group")].map((x) => x.shadowRoot.querySelector(`input[name="${n}"]:checked`)?.value).find(Boolean) || "";
    const v = (n) => [...document.querySelectorAll("spl-input")].map((x) => x.shadowRoot.querySelector(`[name="${n}"]`)).find(Boolean)?.value || "";
    const panel = [...document.documentElement.children].map((x) => x.shadowRoot?.textContent || "").join(" ");
    return { prev: g("q_prev"), visa: document.querySelector("spl-autocomplete")?.dataset.v || "", visaDet: v("q_visa_det"), salary: v("q_salary"), notice: v("q_notice"), gov: g("q_gov"), rel: g("q_rel"), panel };
  });
  ok(q2.visa === "No", `sponsorship escolhido na lista com lupa: ${q2.visa || "vazio"}`);
  ok(q2.notice === "1 month" && q2.salary === "€30,000 per year", `aviso prévio e pretensão das respostas prontas (${q2.notice} / ${q2.salary})`);
  ok(q2.gov === "No" && q2.rel === "No", `servidor público e parentes: ${q2.gov}/${q2.rel}`);
  ok(q2.prev === "", "“já trabalhou na Aramark?” fica para a pessoa (a fila não sabe)");
  ok(q2.visaDet === "", "“se precisar de visto, conte qual” (opcional) fica em branco");
  ok(/várias páginas/.test(q2.panel) && /pergunta/.test(q2.panel), `o painel mostra o que respondeu e explica as páginas (${q2.panel.replace(/\s+/g, " ").slice(0, 160)})`);
  ok(submits.length === 0, "a página 2 também não envia");
  await f1.evaluate(() => [...document.querySelectorAll("spl-radio-group")][0].shadowRoot.querySelector('input[value="No"]').click()); // a pessoa responde
  await btn(f1);
  await f1.waitForFunction(() => location.pathname.endsWith("/review"), null, { timeout: 5000 });
  await f1.waitForTimeout(2000);
  ok(submits.length === 0, "na revisão, nada é enviado sozinho");
  const q = await sw.evaluate(async () => (await chrome.storage.local.get("q")).q);
  const it = q.items.find((x) => x.id === "sr1");
  ok(it?.assist && it.st !== "sent" && !Object.keys(q.ledger || {}).length, `a fila não marca como enviada (${it?.st})`);
  await f1.evaluate(() => document.querySelector("spl-button").shadowRoot.querySelector("button").click());
  await f1.waitForTimeout(800);
  ok(submits.length === 1 && submits[0].cv === files.cvName && submits[0].visa === "No" && submits[0].consent === "false", "quando a pessoa clica em Submit, o site recebe o CV e as respostas");
} catch (e) { ok(false, `falhou: ${e.message.split("\n")[0]}`); }
ok(!outside.some((u) => /smartrecruiters/.test(u)), `nenhum site de vaga de verdade foi acessado${outside.length ? ": " + outside.slice(0, 3).join(" ") : ""}`);
ok(!errs.length, `sem erros no navegador${errs.length ? ": " + errs.join(" · ") : ""}`);
await ctx.close(); app.close();
fs.rmSync(TMP, { recursive: true, force: true });
if (fails) { console.log(`\n${fails} falha(s)`); process.exit(1); }
console.log("\nSmartRecruiters (preenchida para você): tudo certo.");
