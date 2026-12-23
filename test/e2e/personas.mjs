// Duas pessoas reais, do cadastro à primeira candidatura, nas duas versões (navegador e servidor).
//  Ana: Stamp 2, mora em Cork, quer vaga de barista ou loja, cola o CV em português, usa o celular.
//  Rafael: Stamp 1G, engenheiro de software em Dublin, CV no formato do PDF do LinkedIn.
// Cada checagem descreve o comportamento CERTO e o papel que responde por ele. Com bug aberto, falha.
// Uso: node test/e2e/personas.mjs   (roda também dentro de run.mjs com E2E_FULL=1)
import { reporter, startStatic, startApp, openBrowser, register, cvPdf, pdfText, search, cvText, cleanup, closeModal, PT, RAW_ERR } from "./lib.mjs";

const R = reporter("Personas: Ana (Stamp 2, Cork) e Rafael (Stamp 1G, Dublin)");
const stamp = Date.now();
const apiGet = (pg, p) => pg.evaluate(async (p) => (window.JOBPILOT_LOCAL ? (await import("./local-api.js")).localApi(p) : (await fetch(p)).json()), p);
const noNaN = (txt) => !/\bNaN\b/.test(txt);
const checkedRows = (pg) => pg.$$eval(".tlist input[data-j]:checked", (els) => els.map((e) => {
  const t = e.closest("label").textContent.replace(/\s+/g, " ").trim();
  return { t, score: +(t.match(/\d+/) || [0])[0] };
}));
const letterBody = (a) => (typeof a.cover_letter === "string" ? a.cover_letter : a.cover_letter?.body || "");

// Cadastro e assistente colando o CV. Devolve o perfil logo depois da leitura e as cidades já marcadas.
async function onboard(pg, base, { name, email, cv, visa, roles = [], place }) {
  await register(pg, base, name, email);
  await pg.click("#wpaste"); await pg.fill("#wtext", cv); await pg.click("#wimport");
  await pg.waitForSelector("#w2", { timeout: 15000 });
  const profile = await apiGet(pg, "/api/profile");
  const places = await pg.$$eval("#wplaces .on", (e) => e.map((x) => x.textContent.trim()));
  await pg.click(`label.radio:has(input[value=${visa}])`);
  for (const r of roles) {
    if (await pg.$(`[data-role="${r}"]`)) { if (!(await pg.$(`[data-role="${r}"].on`))) await pg.click(`[data-role="${r}"]`); }
    else { await pg.fill("#wrole", r); await pg.click("#waddrole"); }
  }
  if (place && !places.includes(place)) await pg.click(`[data-place="${place}"]`); // o que a pessoa faria
  await pg.click("#w2 .btn.primary"); await pg.waitForSelector("#wgo");
  return { profile, places };
}
// Prepara o CV da vaga que tem o texto dado e devolve a candidatura completa.
async function prepare(pg, cardText, cityText) {
  let card = pg.locator("#results .job", { hasText: cardText });
  if (cityText) card = card.filter({ hasText: cityText });
  await card.first().locator("[data-prep]").click();
  await pg.waitForSelector("#modal:not([hidden]) .howto", { timeout: 15000 });
  const apps = await apiGet(pg, "/api/applications");
  return apiGet(pg, `/api/applications/${apps.find((x) => x.title.includes(cardText)).id}`);
}
const tail = (b) => {
  R.check(!b.errs.length, `sem erros no navegador${b.errs.length ? ": " + b.errs.slice(0, 3).join(" · ") : ""}`, "?");
  R.check(!b.outside.some((u) => /greenhouse|smartrecruiters|stripe|toasttab/.test(u)), "nenhum site de vaga de verdade foi acessado", "teste");
};

async function ana(base, mode) {
  R.section(`Ana no celular, ${mode}`);
  const b = await openBrowser({ device: "Pixel 7" });
  const pg = await b.page();
  try {
    const { profile, places } = await onboard(pg, base, { name: "Ana Souza", email: `ana.${mode}.${stamp}@example.com`, cv: cvText("ana-pt.txt"), visa: "stamp2", roles: ["Barista", "Retail Assistant"], place: "Cork" });
    const exp = profile.experience || [];
    R.check(exp.length === 2 && exp.every((e) => e.role && e.company), `CV em português: os 2 empregos vêm com cargo e empresa (${exp.map((e) => `“${e.role}” @ “${e.company}”`).join(", ")})`, "cv");
    R.check(!exp.some((e) => (e.bullets || []).some((x) => /Vendedora - Renner/.test(x))), "o cabeçalho do emprego seguinte não vira bullet", "cv");
    R.check(places.includes("Cork") && !places.includes("Dublin"), `o assistente já marca Cork, onde ela mora, e não Dublin (marcados: ${places.join(", ") || "nenhum"})`, "design");
    R.check(!(await pg.isChecked("#wpilot")), "o piloto automático não vem ligado sem ela escolher (ele gasta as candidaturas grátis)", "design");
    await pg.uncheck("#wpilot").catch(() => {});
    await pg.click("#wgo"); await pg.waitForSelector("#sf"); await pg.waitForTimeout(800);
    const loc = await pg.inputValue("[name=location]");
    R.check(loc === "Cork", `a primeira busca é em Cork (está em “${loc}”)`, "design");

    // Primeira candidatura: Barista em Cork.
    await search(pg, base, "Barista", "Cork");
    const a = await prepare(pg, "Barista", "Cork");
    const cvExp = a.cv_data?.experience || [];
    R.check(cvExp.length > 0 && cvExp.every((e) => e.role && e.company), "CV da vaga: todo emprego tem cargo e empresa (nada de “—” sozinho)", "cv");
    const pdf = await cvPdf(pg);
    if (pdf.blocked) R.check(true, "o download do PDF fica bloqueado enquanto há português no CV");
    else {
      const hit = (await pdfText(pdf.buf)).match(PT)?.[0];
      R.check(!hit, `o PDF baixado não tem português, ou o download fica bloqueado até traduzir${hit ? ` (achei “${hit}”)` : ""}`, "cv + design");
    }
    await closeModal(pg);

    // Vaga Greenhouse (data com fuso -05:00) na lista.
    await search(pg, base, "Sales", "");
    R.check(noNaN(await pg.textContent("#results")), "a lista de vagas não mostra “há NaN dias”", "design");

    // Turbo no celular: aqui não existe extensão.
    await pg.goto(base + "#/turbo"); await pg.waitForSelector("#tf");
    await pg.fill("#tf [name=roles]", "Barista, Sales Assistant, Customer Service"); await pg.selectOption("#tf [name=location]", "");
    await pg.click("#tgo"); await pg.waitForSelector(".tstat", { timeout: 20000 });
    R.check(!/Instale a extensão/.test(await pg.textContent("#turbo")), "no celular o Turbo não pede para instalar a extensão (ela só existe no computador)", "design");

    await pg.goto(base + "#/help"); await pg.waitForSelector("#extensao");
    R.check(!/nunca clica em Enviar|último clique é seu/i.test(await pg.textContent("#app")), "a Ajuda não contradiz o Turbo (“nunca clica em Enviar”, “o último clique é seu”)", "design");

    const bad = (await pg.evaluate(() => window.__toasts)).filter((t) => RAW_ERR.test(t.text));
    R.check(!bad.length, `nenhum aviso com erro técnico${bad.map((t) => `: “${t.text}” em ${t.at}`).join("")}`, "design");
  } catch (e) { R.check(false, `o fluxo da Ana parou: ${e.message.split("\n").filter((l) => /Timeout|waiting for|Error/.test(l)).slice(0, 2).join(" ")}`, "?"); }
  tail(b);
  await b.close();
}

// Turbo com a extensão: o que ele marca sozinho para a Ana.
async function anaTurbo(base, mode) {
  R.section(`Ana no computador, com a extensão (Turbo), ${mode}`);
  const b = await openBrowser({ extension: true });
  const pg = await b.page();
  try {
    await pg.goto(base); await pg.waitForFunction(() => document.documentElement.dataset.stampwiseExt, null, { timeout: 8000 });
    await onboard(pg, base, { name: "Ana Souza", email: `ana.turbo.${mode}.${stamp}@example.com`, cv: cvText("ana-pt.txt"), visa: "stamp2", roles: ["Barista", "Retail Assistant"], place: "Cork" });
    await pg.uncheck("#wpilot");
    await pg.goto(base + "#/turbo"); await pg.waitForSelector("#tf");
    await pg.fill("#tf [name=roles]", "Barista, Retail Assistant, Sales Assistant, Customer Service"); await pg.selectOption("#tf [name=location]", "");
    await pg.click("#tgo"); await pg.waitForSelector(".tstat", { timeout: 20000 });
    const sel = await checkedRows(pg);
    console.log(`  marcadas: ${sel.map((x) => x.t.slice(0, 70)).join(" | ") || "nenhuma"}`);
    R.check(!sel.some((x) => /Manager|Senior|Enterprise/i.test(x.t)), "não marca vaga de gestão ou sênior para estudante de Stamp 2 com inglês B1", "cv");
    R.check(sel.every((x) => x.score >= 60), `nada abaixo de 60% vem marcado (${sel.map((x) => x.score).join(", ") || "-"})`, "design");
  } catch (e) { R.check(false, `o Turbo da Ana parou: ${e.message.split("\n").filter((l) => /Timeout|waiting for|Error/.test(l)).slice(0, 2).join(" ")}`, "?"); }
  tail(b);
  await b.close();
}

async function rafael(base, mode) {
  R.section(`Rafael no computador, com a extensão, ${mode}`);
  const b = await openBrowser({ extension: true });
  const pg = await b.page();
  try {
    await pg.goto(base); await pg.waitForFunction(() => document.documentElement.dataset.stampwiseExt, null, { timeout: 8000 });
    const { profile } = await onboard(pg, base, { name: "Rafael Lima", email: `rafael.${mode}.${stamp}@example.com`, cv: cvText("rafael-linkedin.txt"), visa: "stamp1g", roles: ["Software Engineer"], place: "Dublin" });
    const exp = profile.experience || [];
    R.check(exp[0]?.role === "Senior Software Engineer" && exp[0]?.company === "Nubank", `CV do LinkedIn: 1º emprego “Senior Software Engineer” @ “Nubank” (veio “${exp[0]?.role}” @ “${exp[0]?.company}”)`, "cv");
    R.check(exp[1]?.role === "Software Engineer" && /Stone/.test(exp[1]?.company || ""), `2º emprego “Software Engineer” @ “Stone Pagamentos” (veio “${exp[1]?.role}” @ “${exp[1]?.company}”)`, "cv");
    R.check(!exp.flatMap((e) => e.bullets || []).some((x) => /^São Paulo, Brazil$|Software Engineer Stone/.test(x)), "a cidade e o cabeçalho do próximo emprego não viram bullet", "cv");
    await pg.uncheck("#wpilot"); await pg.click("#wgo"); await pg.waitForSelector("#sf");

    await search(pg, base, "Software Engineer", "Dublin");
    R.check(noNaN(await pg.textContent("#results")), "a lista de vagas Greenhouse não mostra “há NaN dias”", "design");
    const a = await prepare(pg, "Fintech");
    R.check((a.cv_data?.experience || []).every((e) => e.role && e.company), "CV da vaga: todo emprego tem cargo e empresa", "cv");
    const pdf = await cvPdf(pg);
    const t = pdf.blocked ? "" : await pdfText(pdf.buf);
    R.check(/Nubank/.test(t) && /Senior Software Engineer/.test(t), "o PDF mostra “Senior Software Engineer” e “Nubank”", "cv");
    R.check(!/my last job/i.test(letterBody(a)), "a carta não chama um emprego antigo de “my last job”", "cv");
    await closeModal(pg);

    await pg.goto(base + "#/turbo"); await pg.waitForSelector("#tf");
    await pg.fill("#tf [name=roles]", "Software Engineer"); await pg.selectOption("#tf [name=location]", "Dublin");
    await pg.click("#tgo"); await pg.waitForSelector(".tstat", { timeout: 20000 });
    const n = (await pg.$$(".tlist input[data-j]")).length;
    R.check(n >= 3, `o Turbo libera vagas de engenharia em 1 clique (${n})`, "?");
    const sel = await checkedRows(pg);
    R.check(sel.every((x) => x.score >= 60), `nada abaixo de 60% vem marcado (${sel.map((x) => x.score).join(", ") || "-"})`, "design");
  } catch (e) { R.check(false, `o fluxo do Rafael parou: ${e.message.split("\n").filter((l) => /Timeout|waiting for|Error/.test(l)).slice(0, 2).join(" ")}`, "?"); }
  tail(b);
  await b.close();
}

const stat = await startStatic();
const app = await startApp(stat.url + "feed");
let code = 1;
try {
  for (const [base, mode] of [[stat.url, "navegador"], [app.url, "servidor"]]) {
    await ana(base, mode);
    await anaTurbo(base, mode);
    await rafael(base, mode);
  }
  code = R.done();
} finally { app.stop(); stat.close(); cleanup(); }
process.exit(code);
