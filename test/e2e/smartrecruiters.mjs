// SmartRecruiters em 1 clique (extensão 1.8), de ponta a ponta, num Chrome de verdade com a extensão carregada.
// Formulário simulado de 3 páginas (test/fixtures/smartrecruiters/form.html: dados → "Preliminary questions" → revisão, com
// campos dentro de shadow DOM como no site; feedback real de 30/12, AECOM). Nada sai para a internet.
// Uso: node test/e2e/smartrecruiters.mjs
//  A. Envio sozinho (plataforma já conferida 3 vezes): preenche cada página com o perfil e o kit de respostas, toca em Next,
//     clica em Submit e só conta como enviada com a página de "obrigado". Consentimento nunca é marcado.
//  B. Uma das 3 primeiras: percorre as páginas sozinho e para no Submit; a pessoa clica e o envio é registrado.
//  C. Pergunta que só a pessoa sabe ("já trabalhou aqui?" sem a empresa no kit): a vaga para e chama a pessoa, sem enviar.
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
const prof = { ...P, ireland: { visaStatus: "stamp4" } };
const kit = answerKit({ profile: prof, answers }); // o que o app manda no perfil (sem a vaga)
const jobKit = answerKit({ profile: prof, answers, job: { company: "Aramark", title: "Kitchen Porter" } }); // o que vai com cada vaga
const extProfile = { name, email: "mariana@example.com", phone: "+353 85 123 4567", location: "Dublin 8, Ireland", visa: "stamp4", experience: P.experience, kit };
const cv = Buffer.from(cvPdfBytes({ headline: "Kitchen Porter", summary: P.summary, skills: P.skills, experience: P.experience, education: P.education, languages: P.languages }, P)).toString("base64");
const files = { cv, cvName: pdfName(name) };
const mk = (id, n, extra = {}) => { const posting = `https://jobs.smartrecruiters.com/Aramark/74400000000000${n}-kitchen-porter`;
  return { id, key: queueKey({ url: posting }), url: srApplyUrl(posting), title: "Kitchen Porter", company: "Aramark", fills: [], files, kit: jobKit, ...extra }; };

const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(TMP, "chrome-")), {
  channel: "chromium", headless: true, viewport: { width: 1200, height: 900 }, proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
});
const errs = [], outside = [], submits = [];
const shadowTxt = (p) => p.evaluate(() => [...document.documentElement.children].map((x) => x.shadowRoot?.textContent || "").join(" "));
try {
  await ctx.route((u) => !["localhost", "127.0.0.1"].includes(u.hostname), (r) => { outside.push(r.request().url()); r.abort(); });
  await ctx.route("https://jobs.smartrecruiters.com/**", (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === "/__sr_submit") { submits.push(Object.fromEntries(u.searchParams)); return r.fulfill({ status: 200, body: "ok" }); }
    // Vaga 4: um captcha aparece na página 2 (como o DataDome no site real); some quando "a pessoa resolve" (o teste tira).
    const cap = /744000000000004/.test(u.pathname) ? `<script>addEventListener("load",()=>{const go=window.toScreening;window.toScreening=()=>{go();const f=document.createElement("iframe");f.title="captcha";f.id="cap";f.style.cssText="width:300px;height:80px;display:block";document.body.prepend(f);};});</script>` : "";
    return r.fulfill({ contentType: "text/html; charset=utf-8", body: FORM.replace("</body>", cap + "</body>") });
  });
  const isExt = (w) => w.url().startsWith("chrome-extension://");
  const sw = ctx.serviceWorkers().find(isExt) || await ctx.waitForEvent("serviceworker", { predicate: isExt });
  await new Promise((r) => setTimeout(r, 2000));
  const forms = []; ctx.on("page", (p) => { p.on("pageerror", (e) => errs.push("form: " + e.message)); forms.push(p); });
  const pg = await ctx.newPage();
  pg.on("pageerror", (e) => errs.push(e.message));
  await pg.goto(APP);
  ok(await pg.waitForFunction(() => document.documentElement.dataset.stampwiseExt, null, { timeout: 8000 }).then(() => true).catch(() => false), "a ponte da extensão reconhece o app em localhost");
  const hello = await pg.evaluate(() => new Promise((done) => {
    window.addEventListener("message", (e) => { if (e.data?.source === "stampwise-ext" && e.data.type === "hello") done(e.data); });
    window.postMessage({ source: "stampwise-app", type: "ready" }, location.origin);
    setTimeout(() => done(null), 3000);
  }));
  ok(hello?.srSend === true, "a extensão 1.8 avisa o app que envia SmartRecruiters (srSend)");
  let rid = 10;
  const add = (items) => pg.evaluate(([items, rid]) => new Promise((done) => {
    window.addEventListener("message", (e) => { if (e.data?.source === "stampwise-ext" && e.data.type === "q-reply" && e.data.rid === rid) done(e.data.reply); });
    window.postMessage({ source: "stampwise-app", type: "q-add", rid, items, cap: 10, auto: true }, location.origin);
  }), [items, rid++]);
  const qItem = async (id) => (await sw.evaluate(async () => (await chrome.storage.local.get("q")).q)).items.find((x) => x.id === id);
  const formOf = async (n) => { for (let i = 0; i < 150; i++) { const f = forms.find((x) => !x.isClosed() && x.url().includes(`74400000000000${n}`)); if (f) return f; await pg.waitForTimeout(200); } return null; };
  const waitSt = async (id, sts, ms = 60000) => { const t0 = Date.now(); let it; while (Date.now() - t0 < ms) { it = await qItem(id); if (sts.includes(it?.st)) return it; await pg.waitForTimeout(400); } return it; };

  console.log("== A. Envio sozinho (SmartRecruiters já conferida 3 vezes)");
  await sw.evaluate((p) => chrome.storage.local.set({ profile: p, q: { gapMs: 0, auto: true, rev: { smartrecruiters: 3 } } }), extProfile);
  const rA = await add([mk("srA", 1)]);
  ok(rA?.added?.length === 1, `a fila aceita a vaga (${JSON.stringify(rA?.refused || rA)})`);
  const fA = await formOf(1);
  ok(!!fA && /oga=true/.test(fA.url()), "a extensão abre o formulário (link ?oga=true)");
  const itA = await waitSt("srA", ["sent", "needs_you", "unconfirmed"]);
  ok(itA?.st === "sent" && /thank you/i.test(itA?.proof?.text || ""), `enviada e confirmada pela página de “obrigado” (${itA?.st}${itA?.why ? ": " + itA.why + " " + (itA.detail || "") : ""})`);
  const sA = submits[0] || {};
  ok(sA.first === "Mariana" && sA.email === "mariana@example.com" && sA.cv === files.cvName, `página 1: nome, e-mail e CV (${sA.first} ${sA.email} ${sA.cv})`);
  ok(sA.visa === "No" && sA.notice === "1 month" && sA.salary === "€30,000 per year", `página 2: sponsorship=${sA.visa}, aviso=${sA.notice}, pretensão=${sA.salary}`);
  ok(sA.prev === "No" && sA.gov === "No" && sA.rel === "No", `“já trabalhou na Aramark?”=${sA.prev} (pelo CV), governo=${sA.gov}, parentes=${sA.rel}`);
  ok(sA.consent === "false" && sA.visaDet === "" && sA.extra === "0", "consentimento não marcado, “se precisa de visto” em branco, CV não repetido");
  ok(submits.length === 1, "um envio só");

  console.log("== B. Uma das 3 primeiras: a pessoa clica em Submit");
  await sw.evaluate(async () => { const { q } = await chrome.storage.local.get("q"); q.rev = { smartrecruiters: 0 }; await chrome.storage.local.set({ q }); });
  await add([mk("srB", 2)]);
  const fB = await formOf(2);
  await fB.waitForFunction(() => location.pathname.endsWith("/review"), null, { timeout: 40000 }).catch(() => {});
  await fB.waitForTimeout(1500);
  ok(/\/review$/.test(new URL(fB.url()).pathname), "percorre as páginas sozinho até a revisão");
  ok(submits.length === 1, "e não clica em Submit sozinho");
  ok(/clique em Submit/.test(await shadowTxt(fB)), "o aviso pede só o clique em Submit");
  await fB.click("spl-button");
  const itB = await waitSt("srB", ["sent", "unconfirmed", "needs_you"], 20000);
  ok(itB?.st === "sent" && submits.length === 2 && submits[1].visa === "No", `quando a pessoa clica, envia e registra (${itB?.st})`);

  console.log("== C. Pergunta que só a pessoa sabe");
  await sw.evaluate(async () => { const { q } = await chrome.storage.local.get("q"); q.rev = { smartrecruiters: 5 }; await chrome.storage.local.set({ q }); });
  const rC = await add([mk("srC", 3, { kit: null, company: "Sodexo" })]); // sem a empresa no kit: "já trabalhou na Aramark?" não dá para saber
  ok(rC?.added?.length === 1, `a fila aceita (empresa diferente: no máximo 2 por empresa no mês) ${JSON.stringify(rC?.refused || "")}`);
  const fC = await formOf(3);
  const itC = await waitSt("srC", ["needs_you", "sent", "unconfirmed"]);
  ok(itC?.st === "needs_you", `para e chama a pessoa (${itC?.st} ${itC?.why || ""} ${itC?.detail || ""})`);
  ok(/Aramark/.test(itC?.detail || "") && /Falta você responder/.test(await shadowTxt(fC)), "diz qual pergunta falta, na fila e na página");
  ok(submits.length === 2, "nada enviado");
  await sw.evaluate(async () => { const { q } = await chrome.storage.local.get("q"); q.items = q.items.filter((x) => x.id !== "srC"); await chrome.storage.local.set({ q }); });

  console.log("== D. Captcha no meio: a pessoa resolve só ele e o resto é sozinho");
  await sw.evaluate(async () => { const { q } = await chrome.storage.local.get("q"); q.rev = { smartrecruiters: 5 }; await chrome.storage.local.set({ q }); });
  await add([mk("srD", 4, { company: "Compass" })]);
  const fD = await formOf(4);
  const itD1 = await waitSt("srD", ["needs_you", "sent"]);
  ok(itD1?.st === "needs_you" && itD1.why === "captcha", `para no captcha e chama a pessoa (${itD1?.st} ${itD1?.why || ""})`);
  ok(/Resolva só ela/.test(await shadowTxt(fD)) && submits.length === 2, "o aviso pede só a verificação; nada enviado ainda");
  await fD.evaluate(() => document.getElementById("cap").remove()); // a pessoa resolveu
  const itD = await waitSt("srD", ["sent", "unconfirmed"]);
  ok(itD?.st === "sent" && submits.length === 3 && submits[2].visa === "No", `depois da verificação, continua e envia sozinho, sem outro clique (${itD?.st} ${itD?.why||""} envios=${submits.length} visa=${submits[2]?.visa})`);
} catch (e) { ok(false, `falhou: ${e.message.split("\n")[0]}`); }
ok(!outside.some((u) => /smartrecruiters/.test(u)), `nenhum site de vaga de verdade foi acessado${outside.length ? ": " + outside.slice(0, 3).join(" ") : ""}`);
ok(!errs.length, `sem erros no navegador${errs.length ? ": " + errs.join(" · ") : ""}`);
await ctx.close(); app.close();
fs.rmSync(TMP, { recursive: true, force: true });
if (fails) { console.log(`\n${fails} falha(s)`); process.exit(1); }
console.log("\nSmartRecruiters em 1 clique: tudo certo.");
