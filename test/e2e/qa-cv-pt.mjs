// qa: CV em português (Ana, barista, Cork, Stamp 2, iPhone). ID em agents5/qa-bugs.md.
//  QA-12  o "primeiro CV" da tela "Pronto" não pode estar bloqueado sem aviso; CV bloqueado não fica "Pronta para enviar"
// Uso: node test/e2e/qa-cv-pt.mjs   (QA_FEED=<pasta> usa um feed já baixado)
import { reporter, cleanup, startStatic, openBrowser, buildCvFixtures } from "./lib.mjs";
import { qaFeed, firstVisit, text, localApi } from "./qa-lib.mjs";

const R = reporter("qa: CV em português");
const feed = await qaFeed();
const site = await startStatic(feed.dir);
const cvs = Object.fromEntries((await buildCvFixtures()).map((x) => [x.id, x.file]));
const b = await openBrowser({ device: "iPhone 15" }); const pg = await b.page();
try {
  await firstVisit(pg, site.url, cvs.portugues);
  const card = await text(pg, "#fr-cv");
  const [first] = await localApi(pg, "/api/applications");
  const a = await localApi(pg, `/api/applications/${first.id}`);
  const cv = a.cv_data || {};
  const bullets = (cv.experience || []).reduce((n, e) => n + (e.bullets || []).length, 0);
  const blocked = (cv.blockers || []).length > 0 || bullets === 0;
  const warned = /portugu|corrig|inglês|bloque|rascunho/i.test(card + " " + (await text(pg, "#fr-acts")));
  R.check(!blocked || warned, `QA-12 tela “Pronto”: o 1º CV tem ${bullets} item(ns) de experiência e bloqueios [${(cv.blockers || []).join(", ")}]; o cartão avisa? ${warned ? "sim" : "não"} (“${card.slice(0, 90)}”)`, "cv + produto");
  if (blocked && await pg.$("#fr-share")) {
    if (await pg.$("#fr-terms")) await pg.check("#fr-terms");
    await pg.click("#fr-share"); await pg.waitForTimeout(1500);
    const toasts = await pg.evaluate(() => (window.__toasts || []).map((t) => t.text));
    R.check(!toasts.some((t) => /Antes de compartilhar, corrija/.test(t)), `QA-12 o botão principal “Compartilhar o PDF” não pode só dar erro (toasts: ${toasts.join(" / ") || "nenhum"})`, "cv + produto");
  }
  await pg.goto(site.url + "#/pipeline"); await pg.waitForTimeout(2000);
  const pipe = await text(pg, "main");
  R.check(!blocked || !/Pronta para enviar/.test(pipe), `QA-12 Candidaturas: CV bloqueado aparece como “${(pipe.match(/Pronta para enviar|precisa[^.]{0,30}/) || ["?"])[0]}”`, "cv + produto");
  const apps0 = await localApi(pg, "/api/applications");
  const onlyBlocked = apps0.every((x) => x.cv_blocked && x.status === "draft");
  R.check(!onlyBlocked || !/está pronta para enviar|estão prontas para enviar/.test(pipe), `QA-12 aviso do quadro com só CV bloqueado: “${(pipe.match(/[^.]{0,30}prontas? para enviar[^.]{0,10}/) || ["nenhum aviso"])[0]}”`, "qa");
  await pg.goto(site.url + `#/pipeline/${first.id}`); await pg.waitForSelector("#modal select", { timeout: 10000 }).catch(() => {});
  const sel = await pg.$eval("#modal select", (e) => e.options[e.selectedIndex]?.text || "").catch(() => "?");
  R.check(!blocked || !/Pronta para enviar/.test(sel), `QA-12 dentro da candidatura bloqueada, “Situação:” mostra “${sel}”`, "cv + produto");
  await pg.goto(site.url + "#/dashboard"); await pg.waitForTimeout(2000);
  const next = await text(pg, ".card.hero.next");
  R.check(!blocked || !/candidatura pronta|já estão feitos/.test(next), `QA-12 Início com CV bloqueado: “${next.slice(0, 110)}”`, "cv + produto");
} catch (e) { R.check(false, `fluxo: ${e.message.split("\n")[0]}`, "?"); }
R.check(!b.errs.length, `sem erros no navegador${b.errs.length ? ": " + b.errs.slice(0, 3).join(" · ") : ""}`, "?");
await b.close(); site.close(); cleanup();
process.exit(R.done());
