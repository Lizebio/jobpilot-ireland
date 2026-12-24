// qa: feed parado há dias (workflow quebrado ou sem rede). ID em agents5/qa-bugs.md.
//  QA-19  com o feed de 10 dias atrás, a Busca e o "Hoje" não dizem "atualizadas todo dia" sem avisar a data
// Uso: node test/e2e/qa-feed-velho.mjs   (QA_FEED=<pasta> usa um feed já baixado)
import fs from "node:fs";
import path from "node:path";
import { reporter, cleanup, startStatic, openBrowser, buildCvFixtures } from "./lib.mjs";
import { qaFeed, firstVisit, text } from "./qa-lib.mjs";

const R = reporter("qa: feed velho");
const feed = await qaFeed();
const updated = JSON.parse(fs.readFileSync(path.join(feed.dir, "index.json"), "utf8")).updated_at;
const site = await startStatic(feed.dir);
const cvs = Object.fromEntries((await buildCvFixtures()).map((x) => [x.id, x.file]));
const b = await openBrowser({ device: "iPhone 15" }); const pg = await b.page();
try {
  await pg.clock.install({ time: new Date(Date.parse(updated) + 10 * 864e5) });
  await firstVisit(pg, site.url, cvs.linkedin);
  const d = new Date(updated), dm = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
  const dated = (t) => t.includes(dm) || /desatualiz|sem atualiza|parad[oa]/i.test(t);
  await pg.goto(site.url + "#/search"); await pg.waitForTimeout(3500);
  const s0 = await text(pg, "main"), k = s0.indexOf("Vagas reais"), s = k >= 0 ? s0.slice(Math.max(0, k - 120), k + 160) : s0.slice(0, 400); // só o cabeçalho (os cartões têm "há N dias")
  R.check(!/atualizadas todo dia/.test(s) || dated(s), `QA-19 Busca com feed de ${dm} e hoje = +10 dias: “${(s.match(/Vagas reais[^)]*\)/) || [""])[0]}”`, "plataforma");
  await pg.goto(site.url + "#/dashboard"); await pg.waitForTimeout(3500);
  const h = await text(pg, "main"); const i = h.indexOf("Para você hoje");
  const hj = i >= 0 ? h.slice(i, i + 260) : h.slice(0, 260);
  R.check(!/Nenhuma vaga nova/.test(hj) || dated(hj), `QA-19 “Para você hoje” com feed parado há 10 dias: “${hj.slice(0, 160)}”`, "automacao");
} catch (e) { R.check(false, `fluxo: ${e.message.split("\n")[0]}`, "?"); }
R.check(!b.errs.length, `sem erros no navegador${b.errs.length ? ": " + b.errs.slice(0, 3).join(" · ") : ""}`, "?");
await b.close(); site.close(); cleanup();
process.exit(R.done());
