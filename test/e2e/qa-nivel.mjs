// qa: nível da vaga no "Preparar mais" (desktop sem extensão). ID em agents5/qa-bugs.md.
//  QA-22  quem nunca foi gerente/sênior não recebe CV pronto para vaga de Manager/Senior/Head/Lead
// Uso: node test/e2e/qa-nivel.mjs   (QA_FEED=<pasta> usa um feed já baixado)
import { reporter, cleanup, startStatic, openBrowser, buildCvFixtures } from "./lib.mjs";
import { qaFeed, firstVisit, localApi } from "./qa-lib.mjs";

const R = reporter("qa: nível das vagas preparadas");
const feed = await qaFeed();
const site = await startStatic(feed.dir);
const cvs = Object.fromEntries((await buildCvFixtures()).map((x) => [x.id, x.file]));
const UP = /\b(manager|senior|sr\.?|head|lead|director|principal|staff)\b/i;
// "Customer Success Manager" e "Account Manager" são cargos de execução (a mesma exceção de src/firstrun.js).
const IC = /\b(customer success|account|success) manager\b/i;
for (const [who, cv] of [["Mariana", "linkedin"], ["Mark", "word"]]) {
  const b = await openBrowser({ device: { viewport: { width: 1366, height: 860 } } }); const pg = await b.page();
  try {
    await firstVisit(pg, site.url, cvs[cv]);
    const p = await localApi(pg, "/api/profile");
    const was = (p.experience || []).some((e) => UP.test(e.role || ""));
    if (await pg.$("#fr-more")) { await pg.click("#fr-more"); await pg.waitForFunction(() => !document.querySelector("#fr-more .spin"), null, { timeout: 90000 }).catch(() => {}); }
    const apps = await localApi(pg, "/api/applications");
    const up = apps.filter((a) => UP.test(a.title.replace(IC, ""))).map((a) => `${a.title} @ ${a.company}`);
    R.check(was || !up.length, `QA-22 [${who}] cargos no perfil: ${(p.experience || []).map((e) => e.role).join(", ")}; ${apps.length} CV(s) prontos, de nível acima: ${up.join(" | ") || "nenhum"}`, "inteligencia");
  } catch (e) { R.check(false, `[${who}] fluxo: ${e.message.split("\n")[0]}`, "?"); }
  await b.close();
}
site.close(); cleanup();
process.exit(R.done());
