// "Não quero", selo "Nova" e o cartão "O que a ordem das vagas aprendeu" (src/rank.js, public/prefs.js), na versão do navegador.
import { startStatic, openBrowser, register, reporter, cleanup } from "./lib.mjs";

const R = reporter("Ordem das vagas e Não quero");
const site = await startStatic();
const { ctx, browser, errs } = await openBrowser();
try {
  const pg = await ctx.newPage();
  await register(pg, site.url, "Ana Souza", `ana.rank.${Date.now()}@example.com`);
  const search = async (q) => {
    await pg.goto(site.url + "#/search"); await pg.waitForSelector("#sf");
    await pg.fill("[name=keywords]", q); await pg.fill("[name=location]", "");
    await pg.click("#sf .btn.primary");
    await pg.waitForSelector("#results .jobs .job", { timeout: 20000 });
    return pg.$$eval("#results .jobs > .job .t", (ts) => ts.map((t) => t.textContent));
  };
  const before = await search("software engineer");
  R.check(before.length > 1, `a busca mostra vagas (${before.length})`, "inteligencia");
  R.check((await pg.$$("#results [data-nope]")).length > 0, "cada vaga tem o botão Não quero", "inteligencia");
  await pg.click("#results .jobs > .job [data-nope]");
  await pg.waitForSelector(".nope-row [data-why=cidade]");
  await pg.click(".nope-row [data-why=cidade]");
  await pg.waitForTimeout(300);
  const left = await pg.$$eval("#results .jobs > .job .t", (ts) => ts.map((t) => t.textContent));
  R.check(left.length === before.length - 1 && !left.includes(before[0]), "Não quero tira a vaga da lista na hora", "inteligencia");
  const again = await search("software engineer");
  R.check(!again.includes(before[0]), "a vaga continua escondida na próxima busca", "inteligencia");
  await pg.goto(site.url + "#/account"); await pg.waitForSelector("#prefs-reset");
  R.check(/1 vaga escondida/.test(await pg.textContent("body")), "Meus dados mostra o que a ordem aprendeu", "inteligencia");
  await pg.click("#prefs-reset"); await pg.waitForTimeout(500);
  const back = await search("software engineer");
  R.check(back.includes(before[0]), "Esquecer preferências traz a vaga de volta", "inteligencia");
  R.check(!errs.length, `sem erros no navegador${errs.length ? ": " + errs.join(" | ") : ""}`);
} finally { await browser?.close(); await ctx.close().catch(() => {}); site.close(); cleanup(); }
process.exit(R.done());
