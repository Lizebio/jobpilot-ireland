// Entrevista e oferta no navegador (build Pages, sem internet): public/entrevista.js + src/interview.js.
//  - candidatura marcada como "Entrevista" abre direto na preparação; respostas, data e checklist ficam salvos
//  - treino em voz alta, lembrete no calendário (.ics), e-mails com o nome de quem entrevista
//  - "Oferta" abre a conferência: abaixo do mínimo aparece em vermelho; o Início mostra o próximo passo certo
//  - no celular, nada passa da largura da tela
// Uso: node test/e2e/entrevista.mjs
import fs from "node:fs";
import { reporter, cleanup, startStatic, openBrowser, register, closeModal } from "./lib.mjs";

const R = reporter("Entrevista e oferta");
const site = await startStatic();
const call = (pg, url, method = "GET", body) => pg.evaluate(async ([url, method, body]) => (await import("./local-api.js")).localApi(url, { method, body }), [url, method, body]);

async function setup(pg) {
  await register(pg, site.url, "Mariana Costa", `mc${Date.now()}@example.com`);
  await pg.click("#wsample"); await pg.waitForFunction(() => location.hash.startsWith("#/start/3") || location.hash.startsWith("#/dashboard"), null, { timeout: 15000 });
  const job = await call(pg, "/api/jobs", "POST", { title: "Customer Support Specialist", company: "Acme Payments", location: "Dublin", salary: "€30,000 a year",
    description: "Requirements:\n- 2+ years in customer support\n- Zendesk and Salesforce\n- Fluent English and Portuguese\nResponsibilities:\n- Answer tickets by chat and e-mail\n- Help enterprise clients get started" });
  const prep = await call(pg, `/api/jobs/${job.id}/prepare`, "POST");
  const id = prep.id || prep.application?.id || (await call(pg, "/api/applications")).find((a) => a.job_id === job.id)?.id;
  await call(pg, `/api/applications/${id}`, "PATCH", { status: "interview" });
  return id;
}
const open = async (pg, id) => { await pg.goto(`${site.url}#/pipeline/${id}`); await pg.waitForSelector("#modal:not([hidden])"); };

const b = await openBrowser();
try {
  const pg = await b.page();
  const id = await setup(pg);

  R.section("Preparação");
  await open(pg, id);
  await pg.waitForSelector(".iv-q", { timeout: 15000 });
  R.check(await pg.$eval('#modal-body .tabs button.on', (x) => x.dataset.t) === "prep", "candidatura em “Entrevista” abre direto na aba Entrevista", "entrevista");
  const qs = await pg.$$eval(".iv-q summary b", (x) => x.map((e) => e.textContent));
  R.check(qs.length >= 10, `${qs.length} perguntas prováveis (área + vaga + Irlanda)`, "entrevista");
  R.check(qs.some((q) => /right to work in Ireland/.test(q)) && qs.some((q) => /difficult customer/.test(q)), "tem a pergunta do visto e a de atendimento", "entrevista");
  const body = await pg.textContent(".iv");
  R.check(!/\u2014/.test(body), "nenhum travessão longo", "entrevista");
  R.check(/Exemplo tirado do seu perfil/.test(body), "exemplos STAR dizem de onde vieram", "entrevista");

  await pg.click(".iv-q:first-of-type summary");
  const ta = '.iv-q:first-of-type textarea';
  await pg.fill(ta, "I'm a bilingual customer success professional. I want this role because Acme Payments serves Brazil.");
  await pg.fill("#iv-date", "2027-01-12T10:30"); await pg.dispatchEvent("#iv-date", "change");
  await pg.selectOption("#iv-kind", "video");
  await pg.fill("#iv-who", "Sarah Byrne"); await pg.dispatchEvent("#iv-who", "change");
  await pg.check("#iv-day input[type=checkbox] >> nth=0");
  R.check(/1 de|2 de|3 de|\d+ de \d+/.test(await pg.textContent("#iv-ready")), `progresso: ${await pg.textContent("#iv-ready")} respostas prontas`, "entrevista");
  R.check(/Em \d+ dias|Amanhã|Hoje/.test(await pg.textContent("#iv-cd")), `contagem até a entrevista: “${await pg.textContent("#iv-cd")}”`, "entrevista");

  const [dl] = await Promise.all([pg.waitForEvent("download"), pg.click("#iv-ics")]);
  const ics = fs.readFileSync(await dl.path(), "utf8");
  R.check(/BEGIN:VEVENT/.test(ics) && /TRIGGER:-PT2H/.test(ics) && /Acme Payments/.test(ics), "lembrete no calendário (.ics) com aviso 2 horas antes", "entrevista");

  await pg.click('[data-mail="thanks"]');
  const thanks = await pg.inputValue("#iv-mb");
  R.check(/^Dear Sarah,/.test(thanks) && /Kind regards,\nMariana Costa/.test(thanks), "e-mail de agradecimento com o nome de quem entrevista e assinatura", "entrevista");
  R.check(await pg.isVisible(".iv-gapnote"), "aviso de lacuna [..] antes de mandar", "entrevista");

  await pg.click("#iv-train"); await pg.waitForSelector(".iv-tq");
  R.check(!(await pg.$(".iv-ta")), "treino: a resposta só aparece quando a pessoa pede", "entrevista");
  await pg.click("#iv-ts");
  R.check(/bilingual customer success/.test(await pg.textContent(".iv-ta")), "treino mostra a resposta que a pessoa escreveu", "entrevista");
  await pg.click("#iv-tx");

  R.section("Fica salvo");
  await pg.waitForTimeout(900);
  await closeModal(pg); await pg.reload(); await open(pg, id); await pg.waitForSelector(".iv-q");
  R.check(/bilingual customer success/.test(await pg.inputValue(ta)), "resposta editada continua lá depois de recarregar", "entrevista");
  R.check(await pg.inputValue("#iv-who") === "Sarah Byrne" && (await pg.inputValue("#iv-date")).startsWith("2027-01-12"), "data e entrevistador salvos", "entrevista");
  R.check(await pg.isChecked("#iv-day input[type=checkbox] >> nth=0"), "item do checklist continua marcado", "entrevista");

  R.section("Oferta");
  await pg.selectOption("#st", "offer");
  await pg.waitForSelector("#of-amt", { timeout: 15000 });
  R.check(await pg.$eval('#modal-body .tabs button.on', (x) => x.dataset.t) === "offer", "“Oferta” abre direto na conferência", "entrevista");
  R.check(await pg.inputValue("#of-amt") === "30000" && await pg.inputValue("#of-unit") === "year", "valor do anúncio já vem preenchido", "entrevista");
  await pg.fill("#of-amt", "13"); await pg.selectOption("#of-unit", "hour"); await pg.fill("#of-hrs", "39");
  await pg.waitForTimeout(200);
  const res = await pg.textContent("#of-res");
  R.check(/Abaixo do salário mínimo/.test(res) && /14,15/.test(res) && (await pg.$$(".iv-ck.bad")).length >= 1, "€13 por hora aparece como abaixo do mínimo legal", "entrevista");
  R.check(/Seu visto permite/.test(res), "Stamp 1G: visto ok", "entrevista");
  R.check((await pg.$$("#of-res a[href^='https://']")).length >= 3, "itens com link para a fonte oficial", "entrevista");
  if (process.env.IV_SHOT2) await (await pg.$("#modal-body")).screenshot({ path: process.env.IV_SHOT2 }).catch(() => {});
  await pg.click('[data-mail="written"]');
  R.check(/in writing/.test(await pg.inputValue("#iv-mb")), "e-mail pronto para pedir a oferta por escrito", "entrevista");
  await pg.waitForTimeout(800);

  R.section("Início");
  await closeModal(pg); await pg.goto(`${site.url}#/dashboard`); await pg.waitForSelector("main");
  await pg.waitForTimeout(800);
  R.check(/Confira a oferta da Acme Payments/.test(await pg.textContent("main")), "o próximo passo no Início é conferir a oferta", "entrevista");
  R.check(!b.errs.length, `sem erros no console (${b.errs.slice(0, 3).join(" | ")})`, "entrevista");
  await b.close();

  R.section("Celular");
  const m = await openBrowser({ device: "iPhone 15" });
  const mp = await m.page();
  const mid = await setup(mp);
  await open(mp, mid); await mp.waitForSelector(".iv-q");
  await mp.click(".iv-q:first-of-type summary");
  // Abas que rolam de lado (.tabs) podem passar da tela; o resto não.
  const over = await mp.evaluate(() => [...document.querySelectorAll("#modal *")].filter((e) => !e.closest(".tabs") && e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.className || e.tagName).slice(0, 5));
  await mp.screenshot({ path: process.env.IV_SHOT || "/dev/null" }).catch(() => {});
  R.check(!over.length, `nada passa da largura da tela no iPhone (${over.join(", ")})`, "entrevista");
  R.check(!m.errs.length, `sem erros no console no celular (${m.errs.slice(0, 3).join(" | ")})`, "entrevista");
  await m.close();
} finally { site.close(); cleanup(); }
process.exitCode = R.done();
