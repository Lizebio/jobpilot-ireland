// qa (rodada 7, passada final): busca no celular depois da folha de filtros. ID em agents7/achados.md.
//  QA-M13 mudar um filtro depois do Buscar não reabre a prévia "enquanto digita" por cima da lista,
//         e a prévia no celular diz "1 clique no computador"
// Uso: node test/e2e/qa-m-busca.mjs   (QA_FEED=<pasta> usa um feed já baixado; sem ela baixa o publicado)
import path from "node:path";
import { reporter, cleanup, startStatic, openBrowser, buildCvFixtures, TMP } from "./lib.mjs";
import { qaFeed, firstVisit } from "./qa-lib.mjs";

const R = reporter("qa: busca e filtros no celular");
const feed = await qaFeed();
const site = await startStatic(feed.dir);
const cvs = await buildCvFixtures(path.join(TMP, "cvs"));
const b = await openBrowser({ device: "Pixel 7" }); const pg = await b.page();
const live = () => pg.evaluate(() => { const el = document.querySelector("#live"); return el && el.innerHTML.trim() && el.offsetHeight > 0 ? el.innerText.replace(/\s+/g, " ").slice(0, 120) : ""; });
try {
  await firstVisit(pg, site.url, cvs.find((c) => c.id === "linkedin").file, {});
  await pg.goto(site.url + "#/search"); await pg.waitForSelector("#sf");
  await pg.click("#sf .btn.primary"); await pg.waitForSelector("#results .job", { timeout: 20000 }); await pg.waitForTimeout(500);
  R.check(!(await live()), `depois do Buscar a prévia está fechada: “${await live()}”`, "vagas");
  for (const step of ["liga", "desliga"]) {
    await pg.click("[data-filters] >> visible=true"); await pg.waitForSelector("#fs-go", { state: "visible" });
    await pg.click("#modal >> text=Meio período"); await pg.waitForTimeout(400);
    await pg.click("#fs-go"); await pg.waitForTimeout(800);
    R.check(!(await live()), `QA-M13 filtro “Meio período” (${step}) não reabre a prévia em cima da lista: “${await live()}”`, "vagas");
  }
  // A prévia de quem digita continua funcionando, e no celular não promete 1 clique.
  await pg.fill("#sf [name=keywords]", "customer success"); await pg.waitForTimeout(1500);
  const prev = await live();
  R.check(!!prev, `digitando, a prévia aparece: “${prev}”`, "vagas");
  const tags = await pg.$$eval("#live .tag.oc", (els) => els.map((e) => e.textContent.trim()));
  R.check(tags.every((t) => /computador/.test(t)), `QA-M13 etiqueta de 1 clique na prévia (${tags.length}): “${tags[0] || "nenhuma"}”`, "vagas");
  R.check(!b.errs.length, `sem erros no navegador ${b.errs.slice(0, 2).join(" | ")}`, "?");
} catch (e) { R.check(false, `fluxo: ${e.message.split("\n")[0]}`, "qa"); }
finally { await b.close(); site.close(); cleanup(); }
process.exit(R.done());
