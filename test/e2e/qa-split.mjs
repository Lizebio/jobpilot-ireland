// qa: regressões da divisão em telas (screen-*.js), desktop sem extensão. IDs em agents5/qa-bugs.md.
//  QA-26  excluir uma candidatura não deixa erro solto nem o endereço da candidatura apagada
//  QA-27  "Colar vaga": "Zendesk Ireland" é a empresa e "Dublin" o local (não o contrário)
//  QA-28  marcou o aceite dos termos na tela "Pronto": baixar o PDF na candidatura não pede de novo
// Uso: node test/e2e/qa-split.mjs   (QA_FEED=<pasta> usa um feed já baixado)
import { reporter, cleanup, startStatic, openBrowser, buildCvFixtures } from "./lib.mjs";
import { qaFeed, firstVisit, localApi } from "./qa-lib.mjs";

const R = reporter("qa: regressões das telas em módulo");
const feed = await qaFeed();
const site = await startStatic(feed.dir);
const cvs = Object.fromEntries((await buildCvFixtures()).map((x) => [x.id, x.file]));
const b = await openBrowser({ device: { viewport: { width: 1366, height: 860 }, acceptDownloads: true } }); const pg = await b.page();
pg.on("dialog", (d) => d.accept());
try {
  await firstVisit(pg, site.url, cvs.linkedin);
  await pg.click("#fr-open"); await pg.waitForSelector("#modal-body .tabs", { timeout: 15000 }); // tocar ao lado do aviso registra o aceite
  const [a] = await localApi(pg, "/api/applications");

  R.section("Termos");
  await pg.goto(site.url + "#/pipeline/" + a.id); await pg.waitForSelector("#cvpdf");
  const dl = await Promise.all([pg.waitForEvent("download", { timeout: 15000 }), pg.click("#cvpdf")]).then(([d]) => d.suggestedFilename()).catch(() => null);
  const toast = await pg.evaluate(() => document.getElementById("toast")?.innerText || "");
  R.check(!!dl, `QA-28 PDF baixado depois de marcar o aceite no “Pronto”: ${dl || `não (aviso: “${toast}”)`}`, "produto");

  R.section("Excluir");
  const n0 = b.errs.length;
  await pg.goto(site.url + "#/pipeline/" + a.id); await pg.waitForSelector("#delapp");
  await pg.click("#delapp"); await pg.waitForTimeout(2000);
  const hash = new URL(pg.url()).hash, errs = b.errs.slice(n0);
  R.check(!errs.length && !hash.includes(String(a.id)), `QA-26 depois de excluir: endereço ${hash}, erros: ${errs.join(" · ") || "nenhum"}`, "produto");

  R.section("Colar vaga");
  await pg.goto(site.url + "#/search"); await pg.waitForSelector("#sf");
  await (await pg.$("main #addlink, main button:has-text('Colar vaga')")).click(); await pg.waitForSelector("#md");
  await pg.fill("#md", "Customer Support Agent\nZendesk Ireland\nDublin\nWe are hiring a Customer Support Agent to answer chats in English and Portuguese.");
  const got = await pg.evaluate(() => ({ t: document.querySelector("#mt").value, c: document.querySelector("#mc").value, l: document.querySelector("#ml").value }));
  R.check(got.t === "Customer Support Agent" && got.c === "Zendesk Ireland" && got.l === "Dublin", `QA-27 cargo “${got.t}”, empresa “${got.c}”, local “${got.l}”`, "design");
} catch (e) { R.check(false, `fluxo: ${e.message.split("\n")[0]}`, "?"); }
R.check(!b.errs.length, `sem erros no navegador${b.errs.length ? ": " + b.errs.slice(0, 3).join(" · ") : ""}`, "?");
await b.close(); site.close(); cleanup();
process.exit(R.done());
