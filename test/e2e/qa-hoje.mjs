// qa: o Início e o "Para você hoje" (Ana, barista, Cork, Stamp 2, iPhone). IDs em agents5/qa-bugs.md.
//  QA-16  "Para você hoje" só mostra vagas dos lugares da pessoa (ou avisa que abriu para a Irlanda toda)
//  QA-17  sair da tela "Pronto" antes do 1º CV terminar não deixa o Início sem nome e com "0 prontas"
// Uso: node test/e2e/qa-hoje.mjs   (QA_FEED=<pasta> usa um feed já baixado)
import { reporter, cleanup, startStatic, openBrowser, buildCvFixtures, dropFileOn } from "./lib.mjs";
import { qaFeed, firstVisit, text, localApi } from "./qa-lib.mjs";

const R = reporter("qa: Início e Hoje");
const feed = await qaFeed();
const site = await startStatic(feed.dir);
const cvs = Object.fromEntries((await buildCvFixtures()).map((x) => [x.id, x.file]));

R.section("QA-17: sair cedo da tela Pronto");
{
  const b = await openBrowser({ device: "iPhone 15" }); const pg = await b.page();
  try {
    // Mesmo caminho do firstVisit, mas toca no Início assim que a tela "Pronto" aparece (o 1º CV ainda está sendo feito).
    await pg.goto(site.url); await pg.waitForSelector(".hero");
    await dropFileOn(pg, "body", cvs.portugues);
    await pg.waitForSelector(".fr", { timeout: 20000 });
    for (let i = 0; i < 30 && !(await pg.$("#fr-magic")); i++) {
      const step = await pg.getAttribute(".fr", "data-step").catch(() => null);
      if (step === "confira") await pg.click("#fr-ok");
      else if (step === "q") { const q = await pg.getAttribute(".frq", "data-q"); const pre = await pg.$(".frq button.fro.pre"); if (pre) await pre.click(); else if (/^consent|declarations/.test(q)) await pg.click('.frq button.fro[data-v="true"]'); else if (await pg.$("#fr-skip")) await pg.click("#fr-skip"); else { await pg.click(".frq button.fro"); if (await pg.$("#fr-multi:not([disabled])")) await pg.click("#fr-multi"); } }
      else if (step === "diff") await pg.click("#fr-merge");
      await pg.waitForTimeout(400);
    }
    const preparing = !(await pg.$("#fr-cv .fr-cvcard"));
    await pg.evaluate(() => (location.hash = "#/dashboard"));
    await pg.waitForSelector(".pagehead h1", { timeout: 15000 });
    await pg.waitForTimeout(6000); // tempo de sobra para o 1º CV terminar
    const h1 = await text(pg, ".pagehead h1"), next = await text(pg, ".card.hero.next");
    const apps = await localApi(pg, "/api/applications");
    R.check(/,\s*Ana/.test(h1), `QA-17 Início depois de sair cedo${preparing ? " (o CV ainda estava sendo feito)" : ""}: “${h1}”`, "produto");
    R.check(!(apps.length && /Prepare seu primeiro CV/.test(next)), `QA-17 com ${apps.length} candidatura(s) pronta(s), o próximo passo é “${next.slice(0, 60)}”`, "produto");
  } catch (e) { R.check(false, `QA-17 fluxo: ${e.message.split("\n")[0]}`, "?"); }
  await b.close();
}

R.section("QA-16: Para você hoje");
{
  const b = await openBrowser({ device: "iPhone 15" }); const pg = await b.page();
  try {
    await firstVisit(pg, site.url, cvs.portugues);
    const p = await localApi(pg, "/api/profile");
    await pg.goto(site.url + "#/dashboard"); await pg.waitForTimeout(5000);
    const cards = await pg.$$eval(".hj-card .hj-c", (e) => e.map((x) => x.textContent.trim()));
    const box = await text(pg, ".hj, .hj-list");
    // Cork + vizinhos que ela aceitou (firstrun NEAR) + remoto.
    const ok = /cork|kerry|waterford|limerick|remote|remoto|ireland \(remote/i;
    const far = cards.filter((c) => !ok.test(c));
    const warned = /toda a Irlanda|outras cidades|fora de/i.test(box);
    R.check(!far.length || warned, `QA-16 lugares da Ana: ${JSON.stringify(p.ireland?.counties)}; “Para você hoje” mostra ${cards.length} vaga(s), ${far.length} longe sem aviso: ${far.slice(0, 3).join(" | ")}`, "automacao");
  } catch (e) { R.check(false, `QA-16 fluxo: ${e.message.split("\n")[0]}`, "?"); }
  R.check(!b.errs.length, `sem erros no navegador${b.errs.length ? ": " + b.errs.slice(0, 3).join(" · ") : ""}`, "?");
  await b.close();
}
site.close(); cleanup();
process.exit(R.done());
