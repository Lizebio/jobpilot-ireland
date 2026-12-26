// Feedback de um iPhone de verdade (26/12), no build do GitHub Pages e sem internet:
//  A. "Que tipo de vaga você procura? Pode escolher mais de uma": o toque marca e desmarca (não pula para a próxima
//     pergunta); "Continuar com N escolhidas" leva todas, e elas vão para "Vagas que procuro" no perfil.
//  B. CV desta vaga › "A vaga pede e não está no CV": tocar em "Excel" põe no perfil (fica salvo) e neste CV, sem
//     refazer o que a pessoa editou; Desfazer tira dos dois.
//  C. Perfil › Competências: sugestões das vagas que a pessoa procura; tocar adiciona.
//  D. A folha do celular recorta o próprio conteúdo (no Safari ele vazava por cima do topo).
// Uso: node test/e2e/m-habilidades.mjs
import fs from "node:fs";
import { cleanup, reporter, startStatic, openBrowser, register, devices } from "./lib.mjs";

const R = reporter("Celular: habilidades e tipo de vaga");
const site = await startStatic();
const call = (pg, url, method = "GET", body) => pg.evaluate(async ([url, method, body]) => (await import("./local-api.js")).localApi(url, { method, body }), [url, method, body]);
const SHOTS = process.env.M_SHOTS || "";
const shot = async (pg, n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await pg.screenshot({ path: `${SHOTS}/${n}.png` }); } };
const skillsOf = async (pg) => ((await call(pg, "/api/profile")).skills || []).map((s) => s.name ?? s);

const B = await openBrowser({ device: { ...devices["iPhone 13"], deviceScaleFactor: 1 } });
try {
  const pg = await B.page();
  await register(pg, site.url, "Lucas Ferreira", `lf${Date.now()}@example.com`);
  await pg.click("#wsample"); await pg.waitForFunction(() => location.hash.startsWith("#/start/3") || location.hash.startsWith("#/dashboard"), null, { timeout: 15000 });

  R.section("A. Tipo de vaga: mais de uma escolha");
  await pg.evaluate(async () => {
    const A = await import("./app.js");
    A.state.profile.targetRoles = [];
    A.FR.plan = { stats: {}, questions: [] };
    A.FR.questions = [{ key: "roles", kind: "roles", multi: true, label: "Que tipo de vaga você procura?", help: "Pode escolher mais de uma: toque em todas que servem e depois em Continuar.", writes: ["targetRoles"],
      options: [{ value: "tech", label: "Software", hint: "120 vagas", role: "Software Engineer" }, { value: "data", label: "Data", hint: "40 vagas", role: "Data Analyst" }, { value: "support", label: "Customer service", hint: "300 vagas", role: "Customer Service Representative" }] }];
    A.FR.qi = 0; A.frNext();
  });
  await pg.waitForSelector('.frq[data-q="roles"]');
  R.check(await pg.isDisabled("#fr-multi"), "antes de escolher, “Continuar” fica desligado", "habilidades");
  const opts = await pg.$$(".frq button.fro");
  await opts[0].tap(); await pg.waitForTimeout(250);
  R.check(Boolean(await pg.$('.frq[data-q="roles"]')), "o 1º toque marca e continua na mesma pergunta (antes pulava)", "habilidades");
  await opts[1].tap(); await opts[2].tap(); await opts[2].tap(); await pg.waitForTimeout(200); await shot(pg, "a-tipos");
  const pressed = await pg.$$eval('.frq button.fro[aria-pressed="true"]', (x) => x.length);
  const label = (await pg.textContent("#fr-multi")).trim();
  R.check(pressed === 2 && /2 escolhidas/.test(label), `tocar de novo desmarca: ${pressed} marcadas, botão “${label}”`, "habilidades");
  const box = await pg.$eval(".frq button.fro", (b) => b.getBoundingClientRect().height);
  R.check(box >= 44, `opções com alvo de toque de ${Math.round(box)} px`, "habilidades");
  await pg.tap("#fr-multi");
  await pg.waitForFunction(() => !document.querySelector('.frq[data-q="roles"]'), null, { timeout: 10000 });
  const roles = (await call(pg, "/api/profile")).targetRoles || [];
  R.check(roles.includes("Software Engineer") && roles.includes("Data Analyst") && !roles.includes("Customer Service Representative"), `as 2 áreas vão para “Vagas que procuro”: ${JSON.stringify(roles)}`, "habilidades");

  R.section("B. “A vaga pede e não está no CV”: tocar põe no perfil");
  const job = await call(pg, "/api/jobs", "POST", { title: "Project Coordinator", company: "Acme", location: "Dublin", url: "https://boards.greenhouse.io/acme/jobs/9", description: "Requirements:\n- Project management experience\n- Advanced Tableau skills\nResponsibilities:\n- Coordinate projects" });
  await call(pg, `/api/jobs/${job.id}/prepare`, "POST");
  const id = (await call(pg, "/api/applications")).find((a) => a.job_id === job.id).id;
  await pg.evaluate((h) => { location.hash = h; }, `#/pipeline/${id}`); await pg.waitForSelector("#modal-body .tabs", { timeout: 10000 });
  await pg.click('#modal-body .tabs button[data-t="cv"]'); await pg.waitForSelector('[data-addsk="Tableau"]');
  await pg.fill('[data-cv="summary"]', "Edited by me before adding the skill."); await pg.dispatchEvent('[data-cv="summary"]', "input");
  await pg.$eval(".addsks", (e) => e.scrollIntoView({ block: "center" })); await pg.waitForTimeout(300); await shot(pg, "b-faltam");
  const tb = await pg.$eval('[data-addsk="Tableau"]', (b) => b.getBoundingClientRect().height);
  R.check(tb >= 44, `“+ Tableau” é um botão de ${Math.round(tb)} px`, "habilidades");
  await pg.tap('[data-addsk="Tableau"]');
  await pg.waitForFunction(() => !document.querySelector('[data-addsk="Tableau"]'), null, { timeout: 8000 });
  const app1 = await call(pg, `/api/applications/${id}`);
  R.check((await skillsOf(pg)).includes("Tableau"), "Tableau ficou salvo nas competências do perfil", "habilidades");
  R.check(app1.cv_data.skills.includes("Tableau") && !app1.cv_data.keywords_missing.includes("Tableau"), `e entrou neste CV (${app1.cv_data.skills.slice(0, 4).join(", ")}…)`, "habilidades");
  R.check(app1.cv_data.summary === "Edited by me before adding the skill.", "o que a pessoa editou no CV continua lá", "habilidades");
  R.check(/Tableau está no seu perfil/.test(await pg.textContent("#toast")), "aviso “Tableau está no seu perfil e neste CV.” com Desfazer", "habilidades");
  await pg.click("#toast button"); await pg.waitForSelector('[data-addsk="Tableau"]', { timeout: 8000 });
  const app2 = await call(pg, `/api/applications/${id}`);
  R.check(!(await skillsOf(pg)).includes("Tableau") && !app2.cv_data.skills.includes("Tableau"), "Desfazer tira do perfil e do CV", "habilidades");

  R.section("C. Perfil: sugestões de competências");
  await pg.evaluate(() => { document.querySelector(".modal-close")?.click(); location.hash = "#/profile/base"; }); await pg.waitForSelector("[data-sksug]", { timeout: 10000 });
  await pg.$eval(".sksug", (e) => e.scrollIntoView({ block: "center" })); await pg.waitForTimeout(300); await shot(pg, "c-sugestoes");
  const sug = await pg.$$eval("[data-sksug]", (x) => x.map((b) => b.dataset.sksug));
  const have = await skillsOf(pg);
  R.check(sug.length >= 4 && sug.every((s) => !have.map((h) => h.toLowerCase()).includes(s.toLowerCase())), `${sug.length} sugestões que ainda não estão no perfil (${sug.slice(0, 5).join(", ")}…)`, "habilidades");
  const pick = sug[0];
  await pg.tap(`[data-sksug="${pick}"]`); await pg.waitForTimeout(1600);
  R.check((await skillsOf(pg)).includes(pick) && !(await pg.$(`[data-sksug="${pick}"]`)), `tocar em “${pick}” adiciona e tira das sugestões`, "habilidades");

  R.section("D. Folha do celular recorta o conteúdo");
  await pg.evaluate((h) => { location.hash = h; }, `#/pipeline/${id}`); await pg.waitForSelector("#modal-box, .modal-box", { timeout: 10000 });
  const cs = await pg.$eval(".modal-box", (e) => ({ clip: getComputedStyle(e).clipPath, contain: getComputedStyle(e).contain }));
  R.check(/inset/.test(cs.clip) && /paint/.test(cs.contain), `clip-path ${cs.clip}, contain ${cs.contain}`, "habilidades");

  R.check(!B.errs.length, `sem erro na página${B.errs.length ? ": " + B.errs.join(" | ") : ""}`, "habilidades");
} catch (e) {
  R.check(false, `falhou: ${e.stack || e}`, "habilidades");
} finally { await B.close(); site.close(); cleanup(); }
process.exit(R.done());
