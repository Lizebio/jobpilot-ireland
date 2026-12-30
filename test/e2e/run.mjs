// Testes de ponta a ponta num Chrome de verdade, com a extensão carregada.
// Roda as duas versões: a do navegador (GitHub Pages, montada com um feed de vagas de exemplo) e a com servidor.
// Uso: node test/e2e/run.mjs   (precisa do Playwright: npm i --no-save playwright && npx playwright install chromium)
// Roda também test/e2e/workable.mjs, smartrecruiters.mjs, ashby.mjs, csp.mjs, seguranca.mjs, personas.mjs e dados.mjs (cada um roda sozinho: node test/e2e/personas.mjs). E2E_FULL=0 pula personas e dados.
import { spawn, spawnSync, execFileSync } from "node:child_process";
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
    channel: "chromium", headless: true, viewport: { width: 1280, height: 860 }, acceptDownloads: true, proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" },
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  const errs = [];
  // Nada sai para a internet: endereço de fora sem simulação é cortado (a última rota registrada vale primeiro).
  const outside = [];
  await ctx.route((u) => !["localhost", "127.0.0.1"].includes(u.hostname), (r) => { outside.push(r.request().url()); r.abort(); });
  // Sites de vaga simulados.
  await ctx.route("https://boards.greenhouse.io/**", (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: fs.readFileSync(path.join(FIX, "greenhouse.html"), "utf8") }));
  // Formulário novo do Greenhouse (envio automático) e a API pública de perguntas.
  const submits = [], tokens = [];
  await ctx.route("https://boards-api.greenhouse.io/**", (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: fs.readFileSync(path.join(FIX, "gh-questions.json"), "utf8") }));
  await ctx.route("https://job-boards.greenhouse.io/**", (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === "/__submit") { submits.push(u.search); return r.fulfill({ status: 200, body: "ok" }); }
    const tk = u.searchParams.get("token");
    if (tk && !u.pathname.includes("confirmation") && !tokens.includes(tk)) tokens.push(tk);
    const code = tokens.indexOf(tk) === 2; // a terceira vaga pede o código do e-mail
    return r.fulfill({ contentType: "text/html; charset=utf-8", body: (code ? "<script>window.NEED_CODE=true</script>" : "") + fs.readFileSync(path.join(FIX, "gh-form.html"), "utf8") });
  });
  await ctx.route("https://www.irishjobs.ie/**", (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: fs.readFileSync(path.join(FIX, "irishjobs.html"), "utf8") }));
  // O site pode ter o próprio service worker (public/sw.js): pega só o da extensão.
  const isExt = (w) => w.url().startsWith("chrome-extension://");
  const sw = ctx.serviceWorkers().find(isExt) || await ctx.waitForEvent("serviceworker", { predicate: isExt });
  const pg = await ctx.newPage();
  pg.on("pageerror", (e) => errs.push(e.message));
  pg.on("response", (r) => r.status() >= 400 && !/\/api\/me/.test(r.url()) && errs.push(`HTTP ${r.status()} ${r.url()}`));
  try {
    await pg.goto(BASE); await pg.waitForSelector(".hero");
    // Sem link de pagamento, contato e responsável (o site de hoje), a página diz "grátis no lançamento" e não fala
    // de Stripe nem de passe. Com os três, os passes aparecem.
    { const pr = await pg.textContent("#precos"); ok(pr.includes("€4,90") || (/Grátis durante o lançamento/.test(pr) && !/Stripe|passe/i.test(pr)), "página inicial: preços só quando dá para pagar, senão “grátis no lançamento”"); }
    await pg.waitForFunction(() => document.documentElement.dataset.stampwiseExt, null, { timeout: 8000 });
    ok(true, "o site reconhece a extensão");
    // Versão do navegador: "Começar grátis" entra como convidado (sem senha); a conta com senha fica em #/criar-conta.
    if (local) { await pg.click(".lp-nav [data-go=start]"); if (!(await pg.waitForSelector("#wzero", { timeout: 8000 }).catch(() => null))) { await pg.click(".lp-nav [data-go=start]"); await pg.waitForSelector("#wzero"); } /* CI lento: 1º toque antes do app carregar */ ok(true, "versão do navegador: “Começar grátis” abre “Como quer começar?” sem pedir senha"); await pg.evaluate(() => localStorage.clear()); await pg.goto(BASE + "#/criar-conta"); await pg.reload(); }
    else await pg.click(".lp-nav [data-go=start]");
    await pg.waitForSelector('.au-pane.on [data-form="register"]'); await pg.waitForTimeout(300);
    const email = `mariana${Date.now()}@test.ie`;
    await pg.fill("#au-name", "Mariana Costa"); await pg.fill('[data-form="register"] [name=email]', email); await pg.fill('[data-form="register"] [name=password]', "password123");
    await pg.check('[data-form="register"] [name=terms]'); await pg.click('[data-form="register"] .au-btn'); await pg.waitForSelector(".wizard");
    await pg.click("#wsample"); await pg.waitForSelector("#wgo");

    // Nota do CV e respostas prontas
    await pg.goto(BASE + "#/profile/review"); await pg.waitForSelector(".revbars", { timeout: 15000 });
    ok(+(await pg.textContent("#pform .strength .big")) >= 85, "perfil de exemplo tem nota alta na avaliação do CV");
    await pg.goto(BASE + "#/profile/answers"); await pg.waitForSelector("[data-ans=consent_privacy]");
    ok((await pg.inputValue("[data-ans=consent_privacy]")) === "" && (await pg.inputValue("[data-ans=sponsor_future]")) === "true", "autorizações começam desligadas; sponsorship vem do visto (Stamp 1G)");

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
    // Visto pelas respostas prontas (Stamp 1G: vai precisar no futuro), com a mesma regra do envio automático.
    // Salário (nenhuma pretensão salva) e consentimento ficam para a pessoa.
    ok((await v("#sal")) === "" && !(await gh.isChecked("#gdpr")), "salário sem pretensão salva e consentimento ficam para a pessoa");
    ok((await v("#spon")) === "1", `sponsorship pelas respostas prontas (Stamp 1G → Yes): ${await v("#spon")}`);
    ok(/1 pergunta para você/.test(await panelText(gh)), `painel avisa o que falta responder (${(await panelText(gh)).replace(/\s+/g, " ").slice(-200)})`);
    await gh.fill("#phone", "+353 1 234 5678"); await shadowClick(gh, "fill"); await gh.waitForTimeout(300);
    ok((await v("#phone")) === "+353 1 234 5678", "não sobrescreve o que a pessoa digitou");
    ok(!(await gh.evaluate(() => window.submitted)), "nunca envia sozinho");
    await gh.close();

    // ---------- Modo Turbo: envio automático pela extensão ----------
    // Sem esperar 25–60 s entre envios; 2 já "conferidas", então a 1ª é conferida pela pessoa e as outras vão sozinhas.
    await sw.evaluate(() => chrome.storage.local.set({ q: { gapMs: 0, reviewed: 2 } }));
    const runners = []; ctx.on("page", (p) => { p.on("pageerror", (e) => errs.push("form: " + e.message)); runners.push(p); });
    await pg.goto(BASE + "#/turbo"); await pg.waitForSelector("#tf");
    // Inclui um cargo de gerente de propósito: sem ele, o filtro de nível (QA-22) tira as vagas de chefia, que a Mariana nunca teve.
    await pg.fill("#tf [name=roles]", "Customer Support, Customer Success, Support Specialist, Customer Success Operations Manager"); // a área do perfil de exemplo (Mariana) await pg.selectOption("#tf [name=location]", "");
    await pg.evaluate(() => { const r = document.querySelector("#tf [name=min]"); r.value = "0"; r.dispatchEvent(new Event("input")); });
    await pg.click("#tgo"); await pg.waitForSelector(".tstat", { timeout: 20000 });
    ok(/Responda uma vez/.test(await pg.textContent("#turbo")), "Turbo mostra as respostas que faltam para liberar vagas");
    await pg.click('.tneeds .btn.primary[data-ans-need]'); await pg.waitForSelector("#ansf");
    for (const [k, v] of [["consent_privacy", "true"], ["how_heard", "job_board"]]) if (await pg.$(`#ansf [data-ans=${k}]`)) await pg.selectOption(`#ansf [data-ans=${k}]`, v);
    await pg.click("#ansf .btn.primary"); await pg.waitForSelector("#modal", { state: "hidden" });
    const readyN = (await pg.$$(".tlist input[data-j]")).length;
    ok(readyN >= 3, `vagas liberadas para envio em 1 clique (${readyN})`);
    await pg.click("#tnone");
    for (let i = 0; i < 3; i++) { await pg.locator(".tlist input[data-j]:not(:checked):not(:disabled)").first().click(); await pg.waitForTimeout(150); }
    ok((await pg.textContent("#tn2")) === "3", "escolhe 3 vagas");
    await pg.click("#tgen");
    const formPage = async (n) => { for (let i = 0; i < 100; i++) { const p = runners.filter((x) => !x.isClosed() && /embed\/job_app\?/.test(x.url()))[n === undefined ? 0 : n]; if (p) return p; await pg.waitForTimeout(200); } return null; };
    const f1 = await formPage();
    ok(!!f1, "a extensão abre o formulário da vaga sozinha");
    await f1.waitForFunction(() => /Confira|Preenchemos/.test([...document.documentElement.children].find((e) => e.shadowRoot)?.shadowRoot.textContent || ""), null, { timeout: 30000 });
    const got = await f1.evaluate(() => ({ first: first_name.value, email: email.value, q2: document.querySelector("#question_2").closest(".select").querySelector(".select__single-value")?.textContent,
      q3: document.querySelector("#question_3").closest(".select").querySelector(".select__single-value")?.textContent, q4: document.querySelector("#question_4").closest(".select").querySelector(".select__single-value")?.textContent,
      loc: document.querySelector("#candidate-location").value, lat: latitude.value, cv: resume.files[0]?.name, chip: resume.parentElement.textContent, gdpr: gdpr_consent.checked,
      country: document.querySelector("#country").closest(".select").querySelector(".select__single-value")?.textContent,
      q5: [...document.querySelectorAll("[name='question_5[]']:checked")].map((c) => c.labels[0].textContent).join(","), banner: document.documentElement.lastElementChild?.shadowRoot?.textContent || "" }));
    ok(got.first === "Mariana" && got.email === email, "preenche nome e e-mail pelo nome do campo");
    ok(got.q2 === "Yes" && got.q3 === "Yes", "visto: autorizada a trabalhar e vai precisar de sponsorship no futuro (Stamp 1G)");
    ok(got.q4 === "Job board", "escolhe a opção da lista (estilo react-select)");
    ok(got.loc === "Dublin, County Dublin, Ireland" && got.lat === "53.35", "cidade: escolhe a sugestão da Irlanda (não Dublin, Ohio)");
    ok(got.country === "Ireland", "país do telefone (obrigatório, fora da API): Ireland, não Iceland");
    ok(got.q5 === "Ireland", "grupo de checkboxes: marca só a Irlanda");
    ok(!/Falta/.test(got.banner), `nada obrigatório ficou vazio, nem com o reCAPTCHA invisível na página${got.banner ? ": " + got.banner.slice(0, 120) : ""}`);
    ok(got.cv === "Mariana_Costa_CV.pdf" && got.chip.includes("Mariana_Costa_CV.pdf") && got.gdpr, "anexa o CV e marca o consentimento autorizado");
    await f1.waitForTimeout(1500);
    ok(submits.length === 0, "primeiros envios: espera a pessoa conferir e clicar em Submit");
    await f1.click("button[type=submit]");
    const sentN = (n) => pg.waitForFunction((n) => document.querySelectorAll(".tcard.sent").length >= n, n, { timeout: 45000 }).then(() => true, () => false);
    ok(await sentN(1), "depois do Submit, a candidatura aparece como enviada (com a página de confirmação)");
    const qDump = async () => JSON.stringify((await sw.evaluate(async () => (await chrome.storage.local.get("q")).q))?.items?.map((x) => [x.st, x.why, x.mode, x.score, x.tries]));
    const s2 = await sentN(2) && submits.length >= 2;
    ok(s2, `a próxima é enviada sozinha, sem clique${s2 ? "" : " " + await qDump()}`);
    if (!await pg.waitForSelector("[data-code] input", { timeout: 45000 }).then(() => true, () => false)) throw new Error("sem pedido de código: " + await qDump());
    ok(true, "quando o site pede o código do e-mail, o app pede para a pessoa colar");
    await pg.fill("[data-code] input", "AB12CD34"); await pg.click("[data-code] button");
    ok(await sentN(3), "com o código, termina o envio");
    ok(submits.length === 4 && submits.filter((x) => /code-ok/.test(x)).length === 1, `cada vaga enviada uma vez só (${submits.length} envios)`);
    ok(/ver confirmação/.test(await pg.textContent("#turbo")), "mostra o link da confirmação como prova");
    await pg.waitForTimeout(800);
    const apps = local ? await pg.evaluate(async () => (await import("./local-api.js")).localApi("/api/applications", {})) : await pg.evaluate(async () => (await fetch("/api/applications")).json());
    ok(apps.filter((a) => a.status === "applied").length === 3, "as 3 candidaturas ficam como enviadas no app");
    await pg.goto(BASE + "#/turbo"); await pg.waitForSelector("#tf");
    const qs = await sw.evaluate(async () => (await chrome.storage.local.get("q")).q);
    ok(Object.keys(qs.ledger).length === 3 && qs.items.every((x) => x.st === "sent"), "a extensão guarda o registro permanente das enviadas");

    // ---------- Início "Hoje" (hoje.js) e resumo diário da extensão 1.4 ----------
    await pg.goto(BASE + "#/hoje");
    const hj = await pg.waitForSelector("#hoje-box .hj-card:not(.sk), #hoje-box .hj-empty, #hoje-box .hj-err", { timeout: 30000 }).then(() => true, () => false);
    ok(hj && !(await pg.$("#hoje-box .hj-err")), "o Início mostra as novas de hoje (ou o estado vazio), sem erro");
    ok(!(await pg.$$eval("#hoje-box .hj-sel", (xs) => xs.some((x) => x.checked))), "nenhuma vaga vem marcada");
    {
      // Título longo não pode passar da borda do cartão no celular (o body esconde a rolagem lateral, então só medindo).
      await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(200);
      const out = await pg.$$eval("#hoje-box .hj-card[data-j]", (cs) => cs.flatMap((c) => { const r = c.getBoundingClientRect(); return [...c.querySelectorAll("*")].filter((e) => e.getBoundingClientRect().right > r.right + 1).map((e) => e.className || e.tagName); }));
      ok(!out.length, `no celular, nada sai do cartão da vaga${out.length ? ": " + out.slice(0, 3).join(", ") : ""}`);
      await pg.setViewportSize({ width: 1280, height: 860 });
    }
    const daily = await (async () => { for (let i = 0; i < 30; i++) { const d = await sw.evaluate(async () => (await chrome.storage.local.get("daily")).daily); if (d?.roles?.length) return d; await pg.waitForTimeout(300); } return null; })();
    ok(daily?.on === true && daily.roles.length > 0 && Array.isArray(daily.apps), `o app liga o resumo diário da extensão e manda cargo e candidaturas (cargos: ${JSON.stringify(daily?.roles)}, candidaturas sem resposta: ${daily?.apps?.length})`);
  } catch (e) { ok(false, `falhou: ${e.message.split("\n")[0]}`); }
  ok(!outside.some((u) => /greenhouse|irishjobs/.test(u)), `nenhum site de vaga de verdade foi acessado${outside.length ? ": " + outside.slice(0, 3).join(" ") : ""}`);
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
{
  // Workable, personas (Ana e Rafael) e segurança dos dados. E2E_FULL=0 pula os dois últimos.
  for (const f of ["workable.mjs", "smartrecruiters.mjs", "ashby.mjs", "csp.mjs", "seguranca.mjs", "toque.mjs", ...(process.env.E2E_FULL === "0" ? [] : ["personas.mjs", "dados.mjs"])]) {
    const r = spawnSync(process.execPath, [path.join(ROOT, "test/e2e", f)], { stdio: "inherit" });
    if (r.status !== 0) { console.log(`\n${f} falhou`); process.exit(1); }
  }
}
console.log("\nTudo certo.");
