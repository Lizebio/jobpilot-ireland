// Envio automático no Workable, de ponta a ponta, num Chrome de verdade com a extensão carregada.
// Formulário simulado (test/fixtures/workable/form.html); nada sai para a internet.
// Uso: node test/e2e/workable.mjs   (precisa do Playwright: npm i --no-save playwright && npx playwright install chromium)
// Confere: a 1ª é conferida pela pessoa (plataforma nova), a 2ª vai sozinha, a 3ª para no desafio do Turnstile.
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { wkSpec, resolveSpec, suggestAnswers } from "../../src/oneclick.js";
import { SAMPLE_PROFILE } from "../../public/sample-profile.js";
import { cvPdfBytes, pdfName } from "../../public/cv-pdf.js";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const EXT = path.join(ROOT, "extension");
const FIX = path.join(ROOT, "test/fixtures/workable");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "stampwise-wk-"));
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) fails++; };

// Página mínima do app (a ponte da extensão só conversa com páginas do StampWise).
const app = http.createServer((req, res) => res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end("<!doctype html><title>StampWise</title><meta name=application-name content=StampWise><h1>StampWise</h1>"));
await new Promise((r) => app.listen(0, "127.0.0.1", r));
const APP = `http://localhost:${app.address().port}/`;

// Respostas: as sugeridas pelo perfil + o que a pessoa confirmou (privacidade e salário).
const P = SAMPLE_PROFILE;
const A = { ...suggestAnswers(P, {}).values, consent_privacy: true, salary_year: 42000 };
const form = JSON.parse(fs.readFileSync(path.join(FIX, "mock-form.json"), "utf8"));
const cv = Buffer.from(cvPdfBytes({ headline: "Customer Success", summary: P.summary, skills: P.skills, experience: P.experience, education: P.education, languages: P.languages }, P)).toString("base64");
const files = { cv, cvName: pdfName(P.personal?.name || P.name || "Mariana Costa") };
const item = (i, sc, company) => {
  const spec = wkSpec(form, { account: "acme", shortcode: sc });
  const r = resolveSpec(spec, { profile: P, answers: A, job: { company, title: "Account Manager" }, letter: "Dear Hiring Team,\nI would like to apply." });
  if (r.missing.length) throw new Error("faltou resposta: " + JSON.stringify(r.missing));
  return { id: `wk${i}`, key: `wk:acme:${sc}`, url: spec.url, title: "Account Manager", company, fills: r.fills, files };
};

const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(TMP, "chrome-")), {
  channel: "chromium", headless: true, viewport: { width: 1200, height: 900 }, proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
});
const errs = [], outside = [], submits = [];
try {
  await ctx.route((u) => !["localhost", "127.0.0.1"].includes(u.hostname), (r) => { outside.push(r.request().url()); r.abort(); });
  await ctx.route("https://apply.workable.com/**", (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === "/__wk_submit") { submits.push(Object.fromEntries(u.searchParams)); return r.fulfill({ status: 200, body: "ok" }); }
    const stuck = /STUCK/.test(u.pathname) ? "<script>window.TURNSTILE_STUCK=true</script>" : "";
    return r.fulfill({ contentType: "text/html; charset=utf-8", body: stuck + fs.readFileSync(path.join(FIX, "form.html"), "utf8") });
  });
  const isExt = (w) => w.url().startsWith("chrome-extension://");
  const sw = ctx.serviceWorkers().find(isExt) || await ctx.waitForEvent("serviceworker", { predicate: isExt });
  await new Promise((r) => setTimeout(r, 2000)); // a extensão termina a recuperação de instalação (que adia a fila em 5 s)
  // Sem esperar 25–60 s entre envios; o Workable já tem 2 conferidas: a próxima é conferida e as outras vão sozinhas.
  await sw.evaluate(() => chrome.storage.local.set({ q: { gapMs: 0, rev: { workable: 2 } } }));
  const forms = []; ctx.on("page", (p) => { p.on("pageerror", (e) => errs.push("form: " + e.message)); forms.push(p); });

  const pg = await ctx.newPage();
  pg.on("pageerror", (e) => errs.push(e.message));
  await pg.goto(APP);
  await pg.waitForFunction(() => document.documentElement.dataset.stampwiseExt, null, { timeout: 8000 });
  ok(true, "a ponte da extensão reconhece o app em localhost (extensão carregada da pasta)");
  const items = [item(1, "ABC0000001", "Acme"), item(2, "ABC0000002", "Beta Foods"), item(3, "STUCK00003", "Gamma Retail")];
  const reply = await pg.evaluate((items) => new Promise((done) => {
    window.addEventListener("message", (e) => { if (e.data?.source === "stampwise-ext" && e.data.type === "q-reply" && e.data.rid === 7) done(e.data.reply); });
    window.postMessage({ source: "stampwise-app", type: "q-add", rid: 7, items, cap: 10, auto: true }, location.origin);
  }), items);
  ok(reply?.added?.length === 3, `a fila aceita as 3 vagas do Workable (${JSON.stringify(reply?.refused || reply)})`);

  const formPage = async (sc) => { for (let i = 0; i < 150; i++) { const p = forms.find((x) => !x.isClosed() && x.url().includes(sc)); if (p) return p; await pg.waitForTimeout(200); } return null; };
  const qState = () => sw.evaluate(async () => (await chrome.storage.local.get("q")).q);
  const f1 = await formPage("ABC0000001");
  ok(!!f1, "a extensão abre o formulário do Workable sozinha");
  await f1.waitForFunction(() => /Confira|Preenchemos/.test(document.documentElement.lastElementChild?.shadowRoot?.textContent || ""), null, { timeout: 30000 });
  const got = await f1.evaluate(() => ({
    first: document.querySelector("[name=firstname]").value, last: document.querySelector("[name=lastname]").value, email: document.querySelector("[name=email]").value,
    address: document.querySelector("[name=address]").value, qa1: document.querySelector("[name=QA_1]:checked")?.value, ca2: document.querySelector("[name=CA_2]").dataset.picked,
    salary: document.querySelector("[name=QA_3]").value, cv: document.querySelector("[name=resume]").files[0]?.name, gdpr: document.querySelector("[name=gdpr]").checked,
    letter: document.querySelector("[name=cover_letter]").value, banner: document.documentElement.lastElementChild?.shadowRoot?.textContent || "",
  }));
  ok(got.first === "Mariana" && got.last === "Costa" && /@/.test(got.email), "preenche nome, sobrenome e e-mail pelo nome do campo");
  ok(got.address === "Dublin 8, Ireland", `troca o endereço que o site adivinhou pela localização (${got.address})`);
  ok(got.qa1 === "true", "sim/não em botões de opção: autorizada a trabalhar (Stamp 1G)");
  ok(got.ca2 === "Job board", `lista própria: “Job board”, nunca um site por onde a pessoa não passou (${got.ca2})`);
  ok(got.salary === "€42,000 per year", "pretensão salarial confirmada pela pessoa");
  ok(got.cv === files.cvName && got.gdpr && /Dear Hiring Team/.test(got.letter), "anexa o CV, cola a carta e marca a privacidade autorizada (nome diferente da API)");
  ok(!/Falta/.test(got.banner) && /Submit application/.test(got.banner), "nada obrigatório vazio; o aviso diz o nome do botão do Workable");
  await f1.waitForTimeout(2500);
  ok(submits.length === 0, "plataforma nova: espera a pessoa conferir e clicar em Submit application");
  await f1.click("button[type=submit]");
  const until = async (fn, ms = 45000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await pg.waitForTimeout(300); } return false; };
  ok(await until(async () => (await qState()).items.find((x) => x.id === "wk1")?.st === "sent"), "depois do clique, fica como enviada (com a página de agradecimento como prova)");
  const s1 = (await qState()).items.find((x) => x.id === "wk1");
  ok(/Thanks for applying/i.test(s1.proof?.text || ""), "a prova guarda o texto da confirmação");
  ok(await until(async () => (await qState()).items.find((x) => x.id === "wk2")?.st === "sent") && submits.length === 2, "a 2ª é enviada sozinha, depois do Turnstile entregar o token");
  ok(submits[1]?.qa1 === "true" && submits[1]?.ca2 === "Job board" && submits[1]?.cv === files.cvName, "o envio automático leva as mesmas respostas");
  const stuck = await until(async () => { const x = (await qState()).items.find((y) => y.id === "wk3"); return x?.st === "needs_you" && x.why === "captcha"; }, 60000);
  ok(stuck, `Turnstile com desafio na tela: para e pede a pessoa (sem tentar contornar)${stuck ? "" : ": " + JSON.stringify((await qState()).items.find((y) => y.id === "wk3"), ["st", "why", "detail", "mode", "missing"])}`);
  ok(submits.length === 2, `nada enviado sem o token (${submits.length} envios)`);
  const q = await qState();
  ok(Object.keys(q.ledger).length === 2 && q.rev.workable === 3, "registro permanente das enviadas e contagem das conferidas do Workable");
  ok(!(await sw.evaluate(async () => (await chrome.storage.local.get("q")).q.items.some((x) => x.st === "submitting"))), "nenhum envio ficou pela metade");
} catch (e) { ok(false, `falhou: ${e.message.split("\n")[0]}`); }
ok(!outside.some((u) => /workable/.test(u)), `nenhum site de vaga de verdade foi acessado${outside.length ? ": " + outside.slice(0, 3).join(" ") : ""}`);
ok(!errs.length, `sem erros no navegador${errs.length ? ": " + errs.join(" · ") : ""}`);
await ctx.close(); app.close();
fs.rmSync(TMP, { recursive: true, force: true });
if (fails) { console.log(`\n${fails} falha(s)`); process.exit(1); }
console.log("\nWorkable: tudo certo.");
