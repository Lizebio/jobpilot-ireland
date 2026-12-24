// qa: números que não batem entre telas, com o feed real. Cada checagem tem o ID do defeito em agents5/qa-bugs.md e o dono.
//  QA-01  o que a tela "Pronto" contou é o que o Modo Turbo mostra (mesmos cargos; a vaga do 1º CV aparece no Turbo)
//  QA-02  a mesma vaga tem o mesmo encaixe no plano da 1ª vez e na busca
//  QA-03  "Bom dia" não aparece à 1h da manhã
//  QA-04  1º lote e "Preparar mais": no máximo 2 por empresa (a regra que o próprio app promete)
//  QA-05  "Preparar mais N" muda depois de preparar
// Uso: node test/e2e/qa-numeros.mjs   (QA_FEED=<pasta> usa um feed já baixado)
import { reporter, cleanup, startStatic, openBrowser, buildCvFixtures } from "./lib.mjs";
import { qaFeed, firstVisit, text, planNow, localApi } from "./qa-lib.mjs";

const R = reporter("qa: números entre telas");
const feed = await qaFeed();
const site = await startStatic(feed.dir);
const cvs = Object.fromEntries((await buildCvFixtures()).map((x) => [x.id, x.file]));
const companyKey = (s) => String(s || "").toLowerCase().replace(/\b(inc|ltd|limited|plc|group|ireland)\b|[^a-z0-9]/g, "");
const perCompany = (list) => { const m = {}; for (const x of list) m[companyKey(x.company)] = (m[companyKey(x.company)] || 0) + 1; return m; };

// Ana: barista, CV em português, Cork, Stamp 2, iPhone. Rafael: engenheiro sênior, Dublin, desktop sem extensão.
for (const [who, cv, device] of [["Ana", "portugues", "iPhone 15"], ["Rafael", "engenheiro", null]]) {
  R.section(`${who} (${device || "desktop"})`);
  const b = await openBrowser({ device }); const pg = await b.page();
  try {
    await firstVisit(pg, site.url, cvs[cv]);
    const plan = await planNow(pg);
    const shown = { matched: +(await text(pg, "[data-n=matched]")).replace(/\D/g, ""), ready: +(await text(pg, "[data-n=ready]")).replace(/\D/g, "") };
    const first = (await localApi(pg, "/api/applications"))[0];

    // QA-04/05: "Preparar mais" na própria tela "Pronto" (só no desktop, onde o botão aparece com mais vagas).
    const btn = device ? null : await pg.$("#fr-more");
    if (btn) {
      const label = (await btn.textContent()).trim();
      await btn.click();
      await pg.waitForFunction(() => !document.querySelector("#fr-more .spin"), null, { timeout: 90000 }).catch(() => {});
      await pg.waitForTimeout(800);
      const after = ((await pg.textContent("#fr-more").catch(() => "")) || "").trim();
      R.check(after !== label, `QA-05 [${who}] depois de “${label}” o botão muda (agora: “${after || "sumiu"}”)`, "design");
      const apps = await localApi(pg, "/api/applications");
      const o2 = Object.entries(perCompany(apps)).filter(([, n]) => n > 2);
      R.check(!o2.length, `QA-04 [${who}] depois de “Preparar mais”: no máximo 2 candidaturas prontas por empresa (${o2.map(([k, n]) => `${k}: ${n}`).join(", ") || "ok"}; total ${apps.length})`, "inteligencia");
    }

    // QA-01: o Turbo abre com os cargos que o plano usou, e a vaga do 1º CV está entre as que ele acha.
    await pg.goto(site.url + "#/turbo"); await pg.waitForSelector("#tgo");
    const field = await pg.inputValue("#turbo input[name=roles]").catch(() => "");
    const missing = plan.terms.slice(0, 5).filter((t) => !field.toLowerCase().includes(t.toLowerCase()));
    R.check(!missing.length, `QA-01 [${who}] o Turbo abre com os cargos da tela “Pronto” (plano: ${plan.terms.slice(0, 5).join(", ")}; campo do Turbo: “${field}”; perfil: ${JSON.stringify(plan.targetRoles)})`, "automacao + inteligencia");
    await pg.click("#tgo");
    await pg.waitForFunction(() => /vagas encontradas/.test(document.querySelector("#turbo")?.textContent || ""), null, { timeout: 30000 }).catch(() => {});
    await pg.waitForTimeout(1500);
    const turboTxt = await text(pg, "#turbo");
    const found = +((turboTxt.match(/(\d+)\s*vagas encontradas/) || [])[1] || NaN);
    R.check(!first || turboTxt.includes(first.title), `QA-01 [${who}] a vaga do 1º CV (“${first?.title}” @ ${first?.company}) aparece no Turbo`, "automacao + inteligencia");
    const oneTurbo = Math.max(...[...turboTxt.matchAll(/(\d+)\s*(?:vagas )?saem em 1 clique/g)].map((m) => +m[1]), 0);
    R.check(Math.abs(oneTurbo - shown.ready) <= Math.max(3, shown.ready * 0.15), `QA-01 [${who}] “Pronto” disse ${shown.matched} vagas e ${shown.ready} que saem pelo StampWise; o Turbo achou ${found} e ${oneTurbo} em 1 clique`, "automacao + inteligencia");

    // QA-02: encaixe do plano × encaixe da busca, vaga por vaga (mesmo id do feed).
    const byExt = {};
    for (const t of plan.terms.slice(0, 6)) for (const j of (await localApi(pg, "/api/search", { keywords: t, location: plan.counties[0] || "" })).jobs || []) byExt[String(j.external_id)] = j.match_score;
    const diffs = plan.batch.filter((x) => byExt[x.id] != null && Math.abs(byExt[x.id] - x.score) > 3).map((x) => `${x.title} @ ${x.company}: plano ${x.score} × busca ${byExt[x.id]}`);
    R.check(!diffs.length, `QA-02 [${who}] mesmo encaixe na tela “Pronto” e na busca${diffs.length ? ": " + diffs.slice(0, 4).join(" · ") : ""}`, "inteligencia");
    const under = plan.batch.filter((x) => byExt[x.id] != null && byExt[x.id] < 50).map((x) => `${x.title} @ ${x.company} (${byExt[x.id]}%)`);
    R.check(!under.length, `QA-02 [${who}] nenhuma vaga do 1º lote tem menos de 50% na busca${under.length ? ": " + under.join(" · ") : ""}`, "inteligencia");

    // QA-04: no máximo 2 por empresa no 1º lote (o app promete "no máximo 2 por empresa por mês").
    const over = Object.entries(perCompany(plan.batch)).filter(([, n]) => n > 2);
    R.check(!over.length, `QA-04 [${who}] 1º lote com no máximo 2 por empresa (${over.map(([k, n]) => `${k}: ${n}`).join(", ") || "ok"})`, "inteligencia");
    const dupTitle = plan.batch.length - new Set(plan.batch.map((x) => companyKey(x.company) + "|" + x.title.toLowerCase())).size;
    R.check(!dupTitle, `QA-04 [${who}] 1º lote sem o mesmo cargo repetido na mesma empresa (${dupTitle} repetido(s))`, "inteligencia");

  } catch (e) { R.check(false, `[${who}] fluxo: ${e.message.split("\n")[0]}`, "?"); }
  R.check(!b.errs.length, `[${who}] sem erros no navegador${b.errs.length ? ": " + b.errs.slice(0, 3).join(" · ") : ""}`, "?");
  await b.close();
}

// QA-03: relógio da pessoa em Dublin à 01:10.
R.section("Saudação de madrugada");
{
  const b = await openBrowser({ device: { viewport: { width: 1280, height: 860 }, timezoneId: "Europe/Dublin" } }); const pg = await b.page();
  try {
    await pg.clock.setFixedTime(new Date("2026-12-24T01:10:00Z"));
    await firstVisit(pg, site.url, cvs.portugues);
    await pg.goto(site.url + "#/dashboard"); await pg.waitForSelector(".pagehead h1");
    const h = await text(pg, ".pagehead h1");
    R.check(!/^Bom dia/.test(h), `QA-03 à 01:10 o Início diz “${h}”`, "design");
  } catch (e) { R.check(false, `QA-03 fluxo: ${e.message.split("\n")[0]}`, "?"); }
  await b.close();
}

site.close(); cleanup();
if (!feed.real) console.log("⚠ rodou com o feed congelado: QA-01/02/04 podem passar sem provar nada");
process.exit(R.done());
