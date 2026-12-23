// Segurança dos dados na versão do navegador (GitHub Pages), onde tudo mora neste aparelho:
// duas contas em duas abas, armazenamento cheio, sem internet e troca rápida de tela.
// Cada checagem descreve o comportamento CERTO e o papel que responde por ele. Com bug aberto, falha.
// Uso: node test/e2e/dados.mjs   (roda também dentro de run.mjs com E2E_FULL=1)
import { reporter, startStatic, startApp, openBrowser, register, search, cleanup, RAW_ERR } from "./lib.mjs";

const R = reporter("Dados na versão do navegador");
const dumpProfiles = (pg) => pg.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith("jobpilot-data-v1:")).map((k) => {
  const p = JSON.parse(localStorage.getItem(k)).profile.personal; return [k.split(":")[1], { name: p.name, headline: p.headline }];
})));
const local = (pg, p, opts) => pg.evaluate(async ([p, o]) => (await import("./local-api.js")).localApi(p, o || {}), [p, opts]);
const toasts = (pg) => pg.evaluate(() => window.__toasts || []);

// 1) Computador compartilhado: Ana numa aba, Rafael entra noutra. Nada de um pode ir parar no outro.
async function twoAccounts(base) {
  R.section("Duas contas em duas abas");
  const b = await openBrowser();
  try {
    const A = await b.page();
    await register(A, base, "Ana Souza", "ana@example.com");
    await A.goto(base + "#/profile"); await A.waitForSelector("[data-bind='personal.headline']");
    const B = await b.page();
    await B.goto(base + "#/dashboard"); await B.waitForTimeout(800);
    await local(B, "/api/auth/logout", { method: "POST" });
    await local(B, "/api/auth/register", { method: "POST", body: { name: "Rafael Lima", email: "rafael@example.com", password: "senha1234" } });
    await B.goto(base + "#/profile"); await B.reload(); await B.waitForSelector("[data-bind='personal.headline']");
    await B.fill("[data-bind='personal.headline']", "Senior Software Engineer"); await B.waitForTimeout(1500);

    await A.bringToFront();
    await A.fill("[data-bind='personal.headline']", "Barista").catch(() => {}); // Ana continua digitando na aba dela
    await A.waitForTimeout(1500);
    const d = await dumpProfiles(A);
    R.check(d["rafael@example.com"]?.name === "Rafael Lima" && d["rafael@example.com"]?.headline === "Senior Software Engineer",
      `o perfil do Rafael continua dele (está: ${JSON.stringify(d["rafael@example.com"])})`, "plataforma");
    R.check(d["ana@example.com"]?.name === "Ana Souza", "o perfil da Ana continua dela", "plataforma");
    await A.goto(base + "#/profile"); await A.waitForTimeout(1200);
    const shown = await A.inputValue("[data-bind='personal.name']").catch(() => "");
    R.check(shown !== "Rafael Lima", "a aba da Ana não passa a mostrar os dados do Rafael", "plataforma");
  } catch (e) { R.check(false, `teste das duas abas parou: ${e.message.split("\n")[0]}`, "?"); }
  await b.close();
}

// 2) Armazenamento quase cheio com vagas antigas da própria pessoa (meses de buscas).
async function storageFull(base) {
  R.section("Armazenamento cheio");
  const b = await openBrowser();
  try {
    const pg = await b.page();
    await register(pg, base, "Ana Souza", "ana.full@example.com");
    await pg.click("#wsample"); await pg.waitForSelector("#wgo");
    // Enche o banco desta conta com vagas salvas por buscas antigas, até sobrar quase nada.
    const left = await pg.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("jobpilot-data-v1:"));
      const db = JSON.parse(localStorage.getItem(key));
      const filler = "Lorem ipsum dolor sit amet, customer service role in Dublin. ".repeat(130);
      let n = 0;
      const put = () => { localStorage.setItem(key, JSON.stringify(db)); };
      for (;;) {
        const batch = Array.from({ length: 50 }, () => ({ id: db.seq++, kind: "job", source: "feed", external_id: "old-" + n++, title: "Old job " + n, company: "Old Co", location: "Dublin",
          url: null, description: filler, match_score: 30, match_data: {}, created_at: "2026-06-01T00:00:00Z", apply: null }));
        db.jobs.push(...batch);
        try { put(); } catch { db.jobs.splice(-50); break; }
      }
      for (;;) { db.jobs.push({ id: db.seq++, kind: "job", source: "feed", external_id: "old-" + n++, title: "Old job", company: "Old Co", location: "Dublin", description: filler.slice(0, 600), match_score: 30, match_data: {}, created_at: "2026-06-01T00:00:00Z" }); try { put(); } catch { db.jobs.pop(); put(); break; } }
      return { jobs: db.jobs.length, chars: localStorage.getItem(key).length };
    });
    console.log(`  banco cheio: ${left.jobs} vagas, ${left.chars} caracteres`);
    await search(pg, base, "Barista", "");
    const t1 = (await toasts(pg)).map((t) => t.text);
    R.check(!t1.some((t) => RAW_ERR.test(t)), `com o armazenamento cheio, a busca não mostra erro técnico${t1.filter((t) => RAW_ERR.test(t)).map((t) => `: “${t.slice(0, 90)}”`).join("")}`, "plataforma");
    R.check((await pg.$$("#results .job")).length > 0, "a busca continua mostrando vagas (resultado de busca não precisa ocupar espaço)", "plataforma");
    await pg.goto(base + "#/profile"); await pg.waitForSelector("[data-bind='personal.headline']");
    await pg.fill("[data-bind='personal.headline']", "Barista and retail assistant with 3 years' experience"); await pg.waitForTimeout(1500);
    await pg.reload(); await pg.waitForSelector("[data-bind='personal.headline']");
    R.check((await pg.inputValue("[data-bind='personal.headline']")).startsWith("Barista and retail"), "o perfil continua salvando com o armazenamento cheio (o app libera o espaço das vagas antigas)", "plataforma");
  } catch (e) { R.check(false, `teste do armazenamento parou: ${e.message.split("\n")[0]}`, "?"); }
  await b.close();
}

// 3) Sem internet: o app instalado tem que abrir e buscar no que já baixou.
async function offline(base) {
  R.section("Sem internet");
  const b = await openBrowser();
  try {
    const pg = await b.page();
    await register(pg, base, "Ana Souza", "ana.off@example.com");
    await pg.click("#wsample"); await pg.waitForSelector("#wgo");
    await search(pg, base, "Barista", "");
    await pg.goto(base + "#/dashboard"); await pg.waitForTimeout(2500); // tempo para o app guardar o que precisa
    await b.ctx.setOffline(true);
    const opened = await pg.reload().then(() => pg.waitForSelector("#app .pagehead, #app h1", { timeout: 10000 }).then(() => true, () => false), () => false);
    R.check(opened, "sem internet, recarregar abre o app (não a tela de erro do navegador)", "plataforma");
    if (opened) {
      await search(pg, base, "Kitchen Porter", "").catch(() => {});
      R.check((await pg.$$("#results .job")).length > 0, "sem internet, a busca acha vagas no que já foi baixado", "plataforma");
    } else R.check(false, "sem internet, a busca acha vagas no que já foi baixado", "plataforma");
    await b.ctx.setOffline(false);
  } catch (e) { R.check(false, `teste sem internet parou: ${e.message.split("\n")[0]}`, "?"); }
  await b.close();
}

// 4) Trocar de tela antes da anterior terminar de carregar (toque rápido no celular).
async function fastNav(base, mode) {
  R.section(`Troca rápida de tela, ${mode}`);
  const b = await openBrowser({ device: "Pixel 7" });
  try {
    const pg = await b.page();
    await register(pg, base, "Ana Souza", `ana.nav.${Date.now()}@example.com`);
    await pg.click("#wsample"); await pg.waitForSelector("#wgo");
    await search(pg, base, "Barista", "");
    await pg.locator("#results [data-prep]").first().click();
    await pg.waitForSelector("#modal:not([hidden]) .howto", { timeout: 15000 });
    await pg.keyboard.press("Escape");
    await pg.evaluate(() => { location.hash = "#/turbo"; });
    await pg.waitForTimeout(2500);
    const bad = (await toasts(pg)).filter((t) => RAW_ERR.test(t.text));
    R.check(!bad.length, `fechar a candidatura e abrir o Turbo na hora não mostra erro técnico${bad.map((t) => `: “${t.text}”`).join("")}`, "design");
    const where = await pg.evaluate(() => `${location.hash} · ${(document.querySelector("main h1, main h2, h1, h2")?.textContent || "").trim().slice(0, 60)}`);
    R.check(!!(await pg.$("#tf")), `e a tela certa (Turbo) fica aberta (está em ${where})`, "design");
  } catch (e) { R.check(false, `teste da troca rápida parou: ${e.message.split("\n")[0]}`, "?"); }
  R.check(!b.errs.length, `sem erros no navegador${b.errs.length ? ": " + b.errs.slice(0, 3).join(" · ") : ""}`, "?");
  await b.close();
}

const stat = await startStatic();
const app = await startApp(stat.url + "feed");
let code = 1;
try {
  await twoAccounts(stat.url);
  await storageFull(stat.url);
  await offline(stat.url);
  await fastNav(stat.url, "navegador");
  await fastNav(app.url, "servidor");
  code = R.done();
} finally { app.stop(); stat.close(); cleanup(); }
process.exit(code);
