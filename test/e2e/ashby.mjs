// Ashby (preenchida para você e, desde a 1.8, 1 clique) e o resumo diário da extensão 1.4, num Chrome de verdade com a extensão carregada.
// Formulário simulado (test/fixtures/ashby/form.html); feed de teste servido em localhost; nada sai para a internet.
// Uso: node test/e2e/ashby.mjs
// Confere: (1) a extensão abre o formulário do Ashby, preenche pelo perfil, anexa o CV no campo Resume (não no
// "Autofill from resume"), não marca consentimento e NUNCA clica em Submit; (2) a rodada diária lê o feed do site,
// conta as vagas novas no cargo, mostra o número no ícone e a notificação, e não põe nada na fila.
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { queueKey, ashbyApplyUrl, answerKit } from "../../src/oneclick.js";
import { SAMPLE_PROFILE } from "../../public/sample-profile.js";
import { cvPdfBytes, pdfName } from "../../public/cv-pdf.js";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const EXT = path.join(ROOT, "extension");
const FORM = fs.readFileSync(path.join(ROOT, "test/fixtures/ashby/form.html"), "utf8");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "stampwise-ab-"));
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) fails++; };

// App mínimo + feed do dia (o GitHub Pages responde a qualquer origem; aqui o mesmo cabeçalho).
const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const FEED = { updated_at: new Date().toISOString(), auto: { greenhouse: true, workable: true, smartrecruiters: true, ashby: true }, jobs: [
  { id: "gh-acme-1", title: "Customer Success Manager", company: "Acme", location: "Dublin, Ireland", posted_at: ago(5), ats: "greenhouse", oc: "form" },
  { id: "ab-wayflyer-1", title: "Customer Success Manager (EMEA)", company: "Wayflyer", location: "Dublin", posted_at: ago(20), ats: "ashby", oc: "assist" },
  { id: "gh-acme-2", title: "Customer Success Manager", company: "Acme", location: "Dublin", posted_at: ago(24 * 20), ats: "greenhouse", oc: "form" },
  { id: "gh-acme-3", title: "Software Engineer", company: "Acme", location: "Dublin", posted_at: ago(2), ats: "greenhouse", oc: "form" },
] };
const app = http.createServer((req, res) => {
  if (req.url.startsWith("/feed/index.json")) return res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }).end(JSON.stringify(FEED));
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end("<!doctype html><title>StampWise</title><meta name=application-name content=StampWise><h1>StampWise</h1>");
});
await new Promise((r) => app.listen(0, "127.0.0.1", r));
const APP = `http://localhost:${app.address().port}/`;

const P = SAMPLE_PROFILE;
const name = P.personal?.name || P.name || "Mariana Costa";
const extProfile = { name, email: "mariana@example.com", phone: "+353 85 123 4567", location: "Dublin 8, Ireland", visa: "stamp1g", linkedin: "https://www.linkedin.com/in/mariana", experience: P.experience };
const cv = Buffer.from(cvPdfBytes({ headline: "Customer Success", summary: P.summary, skills: P.skills, experience: P.experience, education: P.education, languages: P.languages }, P)).toString("base64");
const files = { cv, cvName: pdfName(name) };
const posting = "https://jobs.ashbyhq.com/wayflyer/6326ad30-84e0-43a8-860b-6b2eb720aec5";
const item = { id: "ab1", key: queueKey({ url: posting }), url: ashbyApplyUrl(posting), title: "Customer Success Manager", company: "Wayflyer", fills: [], files, assist: true, score: 82, posted: ago(20) };

const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(TMP, "chrome-")), {
  channel: "chromium", headless: true, viewport: { width: 1200, height: 900 }, proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
});
const errs = [], outside = [], submits = [];
try {
  await ctx.route((u) => !["localhost", "127.0.0.1"].includes(u.hostname), (r) => { outside.push(r.request().url()); r.abort(); });
  await ctx.route("https://jobs.ashbyhq.com/**", (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === "/__ab_submit") { submits.push(Object.fromEntries(u.searchParams)); return r.fulfill({ status: 200, body: "ok" }); }
    return r.fulfill({ contentType: "text/html; charset=utf-8", body: FORM });
  });
  const isExt = (w) => w.url().startsWith("chrome-extension://");
  const sw = ctx.serviceWorkers().find(isExt) || await ctx.waitForEvent("serviceworker", { predicate: isExt });
  await new Promise((r) => setTimeout(r, 2000));
  // Envio automático ligado e Ashby já "conferido" 9 vezes: mesmo assim nunca vai sozinho.
  await sw.evaluate((p) => chrome.storage.local.set({ profile: p, q: { gapMs: 0, rev: { ashby: 9 } } }), extProfile);
  const forms = []; ctx.on("page", (p) => { p.on("pageerror", (e) => errs.push("form: " + e.message)); forms.push(p); });

  const pg = await ctx.newPage();
  pg.on("pageerror", (e) => errs.push(e.message));
  await sw.evaluate((u) => chrome.storage.local.set({ appUrl: u }), APP); // o app manda o endereço junto do perfil
  await pg.goto(APP);
  await pg.waitForFunction(() => document.documentElement.dataset.stampwiseExt, null, { timeout: 8000 });
  const ask = (type, data = {}, rid = Math.floor(Math.random() * 1e6)) => pg.evaluate(({ type, data, rid }) => new Promise((done) => {
    window.addEventListener("message", (e) => { if (e.data?.source === "stampwise-ext" && e.data.type === "q-reply" && e.data.rid === rid) done(e.data.reply); });
    window.postMessage({ source: "stampwise-app", type, rid, ...data }, location.origin);
    setTimeout(() => done(null), 8000);
  }), { type, data, rid });
  const hello = await pg.evaluate(() => new Promise((done) => {
    window.addEventListener("message", (e) => { if (e.data?.source === "stampwise-ext" && e.data.type === "hello") done(e.data); });
    window.postMessage({ source: "stampwise-app", type: "ready" }, location.origin);
    setTimeout(() => done(null), 3000);
  }));
  ok(hello?.ashby === true && hello?.daily === true && hello?.version === "1.8.1", `a extensão 1.8.1 avisa o app: Ashby e resumo diário (${JSON.stringify(hello)})`);

  // ---------- 1. Ashby, preenchida para você ----------
  const reply = await ask("q-add", { items: [item], cap: 10, auto: true });
  ok(reply?.added?.length === 1, `a fila aceita a vaga do Ashby (${JSON.stringify(reply?.refused || reply)})`);
  let f1 = null;
  for (let i = 0; i < 300 && !f1; i++) { f1 = forms.find((x) => !x.isClosed() && x.url().includes("6326ad30")); if (!f1) await pg.waitForTimeout(200); }
  ok(!!f1 && /\/application$/.test(f1.url()), "a extensão abre o formulário do Ashby (/application)");
  await f1.waitForFunction(() => /Confira tudo/.test(document.documentElement.lastElementChild?.shadowRoot?.textContent || ""), null, { timeout: 30000 });
  const got = await f1.evaluate(() => ({ name: document.querySelector("[name=_systemfield_name]").value, email: document.querySelector("[name=_systemfield_email]").value,
    cv: document.querySelector("[name=_systemfield_resume]").files[0]?.name, autofill: document.getElementById("af").files.length, why: document.querySelector("[name=why]").value,
    consent: document.querySelector("[name=consent]").checked, dbg: [...document.querySelectorAll("*")].filter((e) => e.shadowRoot).map((e) => e.tagName + ":" + e.shadowRoot.textContent.slice(0, 300)).join(" || "), banner: document.documentElement.lastElementChild?.shadowRoot?.textContent || "" }));
  ok(got.name === name && got.email === "mariana@example.com", `preenche nome e e-mail (${got.name}, ${got.email})${got.name ? "" : " " + got.dbg}`);
  ok(got.cv === files.cvName && got.autofill === 0, "anexa o CV no campo Resume, nunca no “Autofill from resume”");
  ok(!got.consent && !got.why, "consentimento nunca marcado; pergunta própria da empresa fica para a pessoa");
  ok(/Confira tudo/.test(got.banner), "o aviso pede para a pessoa conferir e clicar em Submit Application");
  await f1.waitForTimeout(3500);
  ok(submits.length === 0, "nada é enviado sozinho, mesmo com o envio automático ligado");
  let q = await sw.evaluate(async () => (await chrome.storage.local.get("q")).q);
  const it = q.items.find((x) => x.id === "ab1");
  ok(it?.ats === "ashby" && it.assist && it.st === "review" && it.score === 82, `fila: Ashby em modo preenchida, esperando a pessoa (${it?.st})`);
  await f1.fill("[name=why]", "I like the product.");
  await f1.click("#go");
  const until = async (fn, ms = 30000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await pg.waitForTimeout(300); } return false; };
  ok(await until(async () => (await sw.evaluate(async () => (await chrome.storage.local.get("q")).q)).items.find((x) => x.id === "ab1")?.st === "sent"), "depois do clique da pessoa: enviada, com a página de confirmação como prova");
  q = await sw.evaluate(async () => (await chrome.storage.local.get("q")).q);
  ok(submits.length === 1 && submits[0].cv === files.cvName && /successfully submitted/i.test(q.items.find((x) => x.id === "ab1")?.proof?.text || ""), "o site recebeu o CV; a prova guarda o texto da confirmação");

  // ---------- 1b. Extensão 1.8: Ashby em 1 clique (item sem assist, como o app novo manda) ----------
  // A pergunta aberta (“Why do you want to join …?”) vai com o pacote de respostas (texto em inglês só com fatos do perfil e
  // da vaga): a vaga sai sozinha e só conta como enviada com a confirmação.
  const p2 = "https://jobs.ashbyhq.com/otherco/7a1b2c3d-0000-4000-8000-000000000001";
  const r2 = await ask("q-add", { items: [{ ...item, id: "ab2", assist: false, company: "OtherCo", kit: answerKit({ profile: { ...P, personal: { location: "Dublin 8" } }, answers: {}, job: { title: "Customer Success Manager", company: "OtherCo" } }), key: queueKey({ url: p2 }), url: ashbyApplyUrl(p2) }], cap: 10, auto: true });
  ok(r2?.added?.length === 1, `fila aceita a vaga do Ashby sem assist (${JSON.stringify(r2?.refused || r2)})`);
  ok(await until(async () => ["needs_you", "sent", "unconfirmed"].includes((await sw.evaluate(async () => (await chrome.storage.local.get("q")).q)).items.find((x) => x.id === "ab2")?.st), 40000), "a fila termina a vaga");
  q = await sw.evaluate(async () => (await chrome.storage.local.get("q")).q);
  const it2 = q.items.find((x) => x.id === "ab2");
  ok(!it2.assist && it2.mode === "auto", `Ashby agora vai no modo automático (${it2.mode})`);
  ok(it2.st === "sent", `enviada sozinha, com a confirmação (${it2.st}${it2.missing?.length ? ": falta " + it2.missing.join(" | ") : ""})`);
  ok(submits.length === 2 && /Customer Success Manager/.test(submits[1].why || "") && /OtherCo/.test(submits[1].why || ""), `“Why…?” respondida pelo pacote: ${(submits[1]?.why || "").slice(0, 90)}…`);
  ok(submits[1]?.consent === "false", "consentimento continua sem marcar");
  await ask("q-remove", { ids: ["ab2"] }); // a parte 2 conta a fila do zero

  // ---------- 2. Resumo diário ----------
  const d0 = await ask("q-daily", { on: true, roles: ["Customer Success Manager"], places: ["Dublin"], apps: [{ id: "77", title: "Account Manager", company: "Beta", at: new Date(Date.now() - 8 * 864e5).toISOString() }] });
  ok(d0?.ok && d0.on, "o app liga o resumo diário e manda o cargo");
  // Ligar no app já faz uma rodada silenciosa (só o número no ícone). Espera ela terminar e simula o alarme das 7h.
  await until(async () => (await sw.evaluate(async () => (await chrome.storage.local.get("daily")).daily?.last)) > 0, 15000);
  const quiet = await sw.evaluate(async () => (await chrome.storage.local.get("daily")).daily);
  ok(quiet.fresh?.length === 2 && !(await sw.evaluate(() => new Promise((ok) => chrome.notifications.getAll(ok))))["sw-daily"], "ao ligar no app: conta as novas sem notificação (a pessoa já está no app)");
  const r = await sw.evaluate(async () => { await chrome.storage.local.set({ daily: { ...(await chrome.storage.local.get("daily")).daily, last: 0, seen: [], fresh: [], nudged: {} } }); return globalThis.__swDaily(); });
  ok(r?.ok && r.fresh === 2 && r.form === 1 && r.assist === 1, `conta só as novas no cargo: 2 (1 em 1 clique, 1 preenchida) (${JSON.stringify(r)})`);
  ok(r?.nudges === 1 && /Responderam\?/.test(r.text?.message || "") && /Nada é enviado sem você/.test(r.text?.message || ""), `pergunta “Responderam?” e diz que nada é enviado sem a pessoa: ${r?.text?.message}`);
  const badge = await sw.evaluate(() => chrome.action.getBadgeText({}));
  ok(badge === "3", `número no ícone: 2 novas + 1 follow-up (${badge})`);
  const notes = await sw.evaluate(() => new Promise((ok) => chrome.notifications.getAll(ok)));
  ok(Object.keys(notes || {}).includes("sw-daily"), "mostra a notificação do resumo");
  const again = await sw.evaluate(() => globalThis.__swDaily({ quiet: true }));
  ok(again?.fresh === 0 && again?.nudges === 0, "a mesma vaga e a mesma pergunta não voltam no dia seguinte");
  q = await sw.evaluate(async () => (await chrome.storage.local.get("q")).q);
  ok(q.items.length === 1, "a rodada diária não põe nada na fila");
  await ask("q-daily-seen");
  ok(await sw.evaluate(() => chrome.action.getBadgeText({})) === "1", "abrir as novas no app zera a parte das novas (fica o follow-up)");
  const alarm = await sw.evaluate(() => chrome.alarms.get("daily"));
  const h = alarm ? new Date(alarm.scheduledTime).getHours() : -1;
  ok(h === 7 && !alarm.periodInMinutes, `próxima rodada às 7h do relógio da pessoa, remarcada a cada rodada (${alarm && new Date(alarm.scheduledTime).toString()})`);
  await ask("q-daily", { on: false, roles: ["x"] });
  ok(!(await sw.evaluate(() => chrome.alarms.get("daily"))), "desligar no app tira o alarme");
} catch (e) { ok(false, `falhou: ${e.message.split("\n")[0]}`); }
ok(!outside.some((u) => /ashbyhq|github\.io/.test(u)), `nenhum site de verdade foi acessado${outside.length ? ": " + outside.slice(0, 3).join(" ") : ""}`);
ok(!errs.length, `sem erros no navegador${errs.length ? ": " + errs.join(" · ") : ""}`);
await ctx.close(); app.close();
fs.rmSync(TMP, { recursive: true, force: true });
if (fails) { console.log(`\n${fails} falha(s)`); process.exit(1); }
console.log("\nAshby e resumo diário: tudo certo.");
