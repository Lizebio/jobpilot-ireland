// Feedback real (27/12): uma vaga de 1 clique travou em "O PDF fica bloqueado até corrigir o CV. Há texto em português
// na carta", pedindo revisão. O app tem que corrigir sozinho:
//  A. Carta (e CV) guardados com português: ao abrir a candidatura, o app gera de novo em inglês, sem pedir nada,
//     e o PDF fica liberado.
//  B. Perfil com pontos e cargos em português: o CV da vaga sai em inglês (tradução certeira entra sozinha,
//     o resto fica de fora), a candidatura fica "Pronta para enviar" e o perfil não muda.
// Uso: node test/e2e/m-portugues.mjs
import { cleanup, reporter, startStatic, openBrowser, register, devices } from "./lib.mjs";

const R = reporter("Celular: português corrigido sozinho");
const site = await startStatic();
const call = (pg, url, method = "GET", body) => pg.evaluate(async ([url, method, body]) => (await import("./local-api.js")).localApi(url, { method, body }), [url, method, body]);
const JOB = { title: "Product Data Analyst", company: "Acme Cars", location: "Dublin", url: "https://boards.greenhouse.io/acme/jobs/7",
  description: "We are looking for a Product Data Analyst in Dublin.\nRequirements:\n- Strong SQL\n- Power BI or Tableau dashboards\n- Excellent communication\nYou will build reports and dashboards for product managers." };

const B = await openBrowser({ device: { ...devices["iPhone 13"], deviceScaleFactor: 1 } });
try {
  const pg = await B.page();
  await register(pg, site.url, "Ana Lima", `al${Date.now()}@example.com`);
  await pg.click("#wsample"); await pg.waitForFunction(() => location.hash.startsWith("#/start/3") || location.hash.startsWith("#/dashboard"), null, { timeout: 15000 });

  // Perfil de analista escrito em português (como quem preencheu à mão depois de uma importação que falhou).
  const p = await call(pg, "/api/profile");
  p.personal = { ...p.personal, name: "Ana Lima", email: "ana@example.com", phone: "0851112233", location: "Dublin" };
  p.ireland = { ...(p.ireland || {}), visaStatus: "stamp4", counties: ["Dublin"] };
  p.skills = [{ name: "SQL" }, { name: "Power BI" }, { name: "Excel" }];
  p.experience = [
    { role: "Analista de Dados Pleno", company: "Grupo Sol", location: "", start: "2022", end: "Present", bullets: ["Criei consultas SQL avançadas e pacotes ETL", "Montei dashboards no Power BI para a diretoria", "Fiz um vitrinismo maravilhoso"], hidden: [] },
    { role: "Assistente de MIS", company: "Central Fone", location: "", start: "2020", end: "2022", bullets: ["Preparava relatórios semanais para a gerência"], hidden: [] },
  ];
  await call(pg, "/api/profile", "PUT", p);
  const job = await call(pg, "/api/jobs", "POST", JOB);
  await call(pg, `/api/jobs/${job.id}/prepare`, "POST");
  const id = (await call(pg, "/api/applications")).find((a) => a.job_id === job.id).id;

  R.section("B. Perfil em português: CV da vaga em inglês, sem travar");
  const a0 = await call(pg, `/api/applications/${id}`);
  const cv = a0.cv_data, flat = JSON.stringify(cv.experience);
  R.check(cv.experience[0].role === "Mid-Level Data Analyst" && cv.experience[1].role === "MIS Assistant", `cargos traduzidos: ${cv.experience.map((e) => e.role).join(", ")}`, "portugues");
  R.check(/Created advanced SQL queries and ETL packages/.test(flat) && /Prepared weekly reports for management/.test(flat), "pontos com tradução certeira entram já em inglês", "portugues");
  R.check(!/vitrinismo|Criei|Preparava/.test(flat), "ponto sem tradução segura fica fora (nada de chute)", "portugues");
  R.check(a0.status === "ready" && !a0.cv_data.needs_fix, `candidatura pronta para enviar (status: ${a0.status})`, "portugues");
  R.check(/Criei consultas/.test(JSON.stringify((await call(pg, "/api/profile")).experience)), "o perfil continua como a pessoa escreveu", "portugues");

  R.section("A. Carta guardada com português: o app refaz sozinho");
  const letter = { ...a0.cover_letter, body: a0.cover_letter.body.replace("Kind regards,", "Tenho experiência com dashboards e gosto muito de trabalhar com dados.\n\nKind regards,") };
  await call(pg, `/api/applications/${id}`, "PATCH", { cover_letter: letter });
  await pg.evaluate((h) => { location.hash = h; }, `#/pipeline/${id}`); await pg.waitForSelector("#modal-body .tabs", { timeout: 10000 });
  await pg.waitForFunction(() => !/português/.test(document.querySelector("#pdfblock")?.textContent || "") && document.querySelector("#cvpdf") && !document.querySelector("#cvpdf").disabled, null, { timeout: 15000 }).catch(() => {});
  const blockTxt = (await pg.textContent("#pdfblock").catch(() => "")) || "";
  R.check(!blockTxt.trim(), `sem aviso de bloqueio${blockTxt.trim() ? `: “${blockTxt.trim().slice(0, 120)}”` : ""}`, "portugues");
  R.check(!(await pg.isDisabled("#cvpdf")), "“Baixar PDF” liberado", "portugues");
  const a1 = await call(pg, `/api/applications/${id}`);
  R.check(!/Tenho experiência/.test(a1.cover_letter.body) && /^Dear Hiring Manager/.test(a1.cover_letter.body), "a carta foi refeita em inglês", "portugues");
  R.check(!B.errs.length, `sem erro na página${B.errs.length ? ": " + B.errs.join(" | ") : ""}`, "portugues");
} catch (e) {
  R.check(false, `falhou: ${e.stack || e}`, "portugues");
} finally { await B.close(); site.close(); cleanup(); }
process.exit(R.done());
