// qa: a busca por um cargo mostra esse cargo primeiro (Lucas, barista, Dublin, iPhone). ID em agents5/qa-bugs.md.
//  QA-24  "chef de partie" e "receptionist" em Dublin: o 1º resultado é do cargo buscado, não do perfil
// Uso: node test/e2e/qa-busca.mjs   (QA_FEED=<pasta> usa um feed já baixado)
import { reporter, cleanup, startStatic, openBrowser, buildCvFixtures } from "./lib.mjs";
import { qaFeed, firstVisit } from "./qa-lib.mjs";

const R = reporter("qa: busca por cargo");
const feed = await qaFeed();
const site = await startStatic(feed.dir);
const cvs = Object.fromEntries((await buildCvFixtures()).map((x) => [x.id, x.file]));
const b = await openBrowser({ device: "iPhone 15" }); const pg = await b.page();
try {
  await firstVisit(pg, site.url, cvs.barista);
  for (const [q, re] of [["chef de partie", /chef de partie/i], ["receptionist", /receptionist|front desk/i], ["recepcionista", /receptionist|front desk|reception/i]]) {
    await pg.goto(site.url + "#/search"); await pg.waitForSelector("#sf [name=keywords]");
    await pg.fill("#sf [name=keywords]", q); await pg.fill("#sf [name=location]", "Dublin");
    await pg.press("#sf [name=keywords]", "Enter"); await pg.waitForTimeout(3500);
    const titles = await pg.$$eval("main .job [data-sel]", (e) => e.map((x) => (x.getAttribute("aria-label") || "").replace(/^Selecionar /, "")));
    const pos = titles.findIndex((t) => re.test(t)) + 1;
    R.check(pos === 1, `QA-24 busca “${q}” em Dublin: 1º do cargo na posição ${pos || "nenhuma"} de ${titles.length} (topo: ${titles.slice(0, 3).join(" · ")})`, "produto + inteligencia");
  }
} catch (e) { R.check(false, `fluxo: ${e.message.split("\n")[0]}`, "?"); }
R.check(!b.errs.length, `sem erros no navegador${b.errs.length ? ": " + b.errs.slice(0, 3).join(" · ") : ""}`, "?");
await b.close(); site.close(); cleanup();
process.exit(R.done());
