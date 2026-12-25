// Candidatar pelo celular, sem extensão (public/celular-envio.js), no build do GitHub Pages e sem internet:
//  - Candidaturas, detalhe e Turbo no celular levam ao fluxo "Candidatar pelo celular"
//  - respostas prontas em inglês com "Copiar" (área de transferência de verdade), marcadas mesmo depois de recarregar
//  - CV em PDF: iPhone usa Compartilhar (Salvar em Arquivos), Android baixa; a trava do PDF continua valendo
//  - "Enviada" só depois que a pessoa confirma; voltar do site (ou a aba recarregar) pergunta "Conseguiu enviar?"
//  - "Continuar no computador": arquivo trancado com código, que abre no outro aparelho com as candidaturas
//  - 320 px sem rolagem para o lado e botões de Copiar com 44 px
// Uso: node test/e2e/m-envio.mjs
import { cleanup, reporter, startStatic, openBrowser, register, devices } from "./lib.mjs";

const R = reporter("Envio pelo celular (sem extensão)");
const site = await startStatic();
const call = (pg, url, method = "GET", body) => pg.evaluate(async ([url, method, body]) => (await import("./local-api.js")).localApi(url, { method, body }), [url, method, body]);
const status = async (pg, id) => (await call(pg, `/api/applications/${id}`)).status;
const JOBS = [["Customer Support Specialist", "Acme Payments", "https://boards.greenhouse.io/acme/jobs/1"], ["Barista", "Bean Co", "https://jobs.lever.co/beanco/2"], ["Retail Assistant", "Shop Ltd", "https://apply.workable.com/shop/j/3"]];
// Folha de Compartilhar falsa: guarda os arquivos (o Chromium sem tela não tem a do sistema).
const SHARE_STUB = () => {
  window.__shared = [];
  navigator.canShare = () => true;
  navigator.share = async (d) => { window.__shared.push(...(d.files || [])); };
};

async function setup(pg) {
  await register(pg, site.url, "Mariana Costa", `mc${Date.now()}@example.com`);
  await pg.click("#wsample"); await pg.waitForFunction(() => location.hash.startsWith("#/start/3") || location.hash.startsWith("#/dashboard"), null, { timeout: 15000 });
  const ids = [];
  for (const [title, company, url] of JOBS) {
    const job = await call(pg, "/api/jobs", "POST", { title, company, location: "Dublin", url, description: "Requirements:\n- 1+ years in customer service\n- Fluent English\nResponsibilities:\n- Help customers in store and by e-mail" });
    await call(pg, `/api/jobs/${job.id}/prepare`, "POST");
    ids.push((await call(pg, "/api/applications")).find((a) => a.job_id === job.id).id);
  }
  return ids;
}
const go = async (pg, hash) => { await pg.evaluate((h) => { location.hash = h; }, hash); await pg.waitForTimeout(900); };

const B = await openBrowser({ device: { ...devices["iPhone 13"], deviceScaleFactor: 1 } });
try {
  await B.ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(site.url).origin });
  await B.ctx.addInitScript(SHARE_STUB);
  const pg = await B.page();
  const [a1, a2, a3] = await setup(pg);

  R.section("Caminhos até o envio pelo celular");
  await go(pg, "#/pipeline"); await pg.waitForSelector(".kanban");
  R.check(await pg.isVisible('a[href="#/turbo/celular"]') && await pg.isVisible("#topc"), "Candidaturas: “Enviar pelo celular” e “Continuar no computador” no aviso de prontas", "envio");
  await go(pg, `#/pipeline/${a1}`); await pg.waitForSelector("#celgo");
  await pg.click("#celgo");
  await pg.waitForSelector(".ce", { timeout: 10000 });
  R.check(pg.url().endsWith(`#/turbo/celular/${a1}`) && await pg.isHidden("#modal"), "detalhe da candidatura › “Candidatar pelo celular” abre o fluxo da vaga e fecha a janela", "envio");
  await go(pg, "#/turbo/fila"); await pg.waitForSelector(".ce");
  R.check(/#\/turbo\/celular\/\d+$/.test(pg.url()), "no celular, o modo manual (#/turbo/fila) vira o fluxo do celular", "envio");
  await go(pg, "#/turbo/envios");
  R.check(await pg.isVisible('#turbo a[href="#/turbo/celular"]') && await pg.isVisible("#turbo [data-topc]"), "Envios no celular: enviar pelo celular ou continuar no computador", "envio");

  R.section("Respostas prontas");
  await pg.goto(`${site.url}#/turbo/celular/${a1}`); await pg.waitForSelector(".ce-f");
  const vals = await pg.$$eval(".ce-f", (x) => Object.fromEntries(x.map((e) => [e.dataset.k, e.querySelector(".ce-v").textContent])));
  R.check(vals.first === "Mariana" && vals.last === "Costa" && /@/.test(vals.email || ""), `nome, sobrenome e e-mail do perfil (${vals.first} / ${vals.last})`, "envio");
  R.check(Object.values(vals).every((v) => v.trim()), "nenhuma resposta vazia na lista", "envio");
  R.check(["work_auth", "sponsor_now"].every((k) => /^(Yes|No)$/.test(vals[k] || "")), `visto em inglês: work_auth=${vals.work_auth}, sponsor_now=${vals.sponsor_now}`, "envio");
  R.check(/^Dear /.test(vals.letter || "") || (vals.letter || "").length > 200, "a carta da vaga está na lista para copiar", "envio");
  R.check(/Greenhouse/.test(await pg.textContent(".ce-steps")), "dica do formulário pelo sistema da vaga (Greenhouse)", "envio");
  await pg.click('[data-copy="first"]');
  R.check(await pg.evaluate(() => navigator.clipboard.readText()) === "Mariana", "Copiar põe o valor na área de transferência", "envio");
  await pg.click('[data-copy="email"]');
  R.check(await pg.evaluate(() => navigator.clipboard.readText()) === vals.email, "Copiar e-mail copia o e-mail certo", "envio");
  await pg.reload(); await pg.waitForSelector(".ce-f");
  R.check(await pg.$$eval(".ce-f.done", (x) => x.map((e) => e.dataset.k).sort().join()) === "email,first", "campos copiados continuam marcados depois de recarregar", "envio");

  R.section("CV em PDF no iPhone");
  await pg.click("#ce-cv");
  if (await pg.$(".terms-ck")) { await pg.check(".terms-ck"); }
  await pg.waitForFunction(() => window.__shared.length > 0, null, { timeout: 15000 }).catch(() => {});
  const shared = await pg.evaluate(async () => Promise.all(window.__shared.map(async (f) => ({ name: f.name, type: f.type, head: await f.slice(0, 5).text() }))));
  R.check(shared.length === 1 && shared[0].type === "application/pdf" && shared[0].head === "%PDF-" && /CV/.test(shared[0].name), `iPhone: Compartilhar com o PDF do CV (${shared[0]?.name})`, "envio");
  R.check(/Salvar em Arquivos/.test(await pg.textContent("#ce-savehint")), "iPhone: diz para escolher “Salvar em Arquivos”", "envio");

  R.section("“Enviada” só quando a pessoa confirma");
  const [pop] = await Promise.all([pg.waitForEvent("popup", { timeout: 5000 }).catch(() => null), pg.click("#ce-open")]);
  R.check(Boolean(pop), "Abrir o site da vaga abre outra aba", "envio");
  await pop?.close().catch(() => {});
  R.check(await status(pg, a1) === "ready", "abrir o site e copiar não marca como enviada", "envio");
  // A aba do StampWise foi fechada pelo celular enquanto a pessoa estava no site: ao voltar, pergunta.
  await pg.evaluate(() => { const s = JSON.parse(localStorage.getItem("sw-cel")); s.opened.at -= 60000; localStorage.setItem("sw-cel", JSON.stringify(s)); });
  await pg.reload(); await pg.waitForSelector(".ce-ask", { timeout: 5000 }).catch(() => {});
  R.check(/Conseguiu enviar/.test((await pg.textContent("#ce-back")) || ""), "voltando do site (aba recarregada): “Conseguiu enviar?”", "envio");
  await pg.click('[data-back="sent"]'); await pg.waitForSelector("#ce-yes");
  R.check(await status(pg, a1) === "ready", "“Sim, enviei” pede confirmação antes de marcar", "envio");
  await pg.click("#ce-no"); await pg.waitForTimeout(300);
  R.check(await status(pg, a1) === "ready", "“Ainda não” não marca nada", "envio");
  await pg.click("#ce-sent"); await pg.click("#ce-yes");
  await pg.waitForFunction((id) => !location.hash.endsWith(`/${id}`), a1, { timeout: 8000 }).catch(() => {});
  R.check(await status(pg, a1) === "applied", "confirmado: vira Enviada", "envio");
  const ev = (await call(pg, `/api/applications/${a1}`)).events.map((e) => e.detail || e.type).join(" | ");
  R.check(!/Enviada pelo StampWise/.test(ev), "o histórico não diz que o StampWise enviou", "envio");
  R.check(/#\/turbo\/celular\/\d+$/.test(pg.url()) && !pg.url().endsWith(`/${a1}`), "depois de confirmar vai para a próxima vaga", "envio");
  await pg.waitForSelector("#ce-skip"); await pg.click("#ce-skip"); await pg.waitForTimeout(600);
  R.check([a2, a3].some((id) => pg.url().endsWith(`/${id}`)), "Pular vai para outra vaga sem marcar", "envio");
  R.check(await status(pg, a2) === "ready" && await status(pg, a3) === "ready", "as puladas continuam Prontas para enviar", "envio");

  R.section("Tela pequena");
  await pg.setViewportSize({ width: 320, height: 640 }); await pg.waitForTimeout(300);
  const wide = await pg.evaluate(() => document.documentElement.scrollWidth);
  R.check(wide <= 320, `320 px: nada passa da largura (${wide} px)`, "envio");
  const tiny = await pg.$$eval(".ce-cp, #ce-cv, #ce-open, #ce-sent, #ce-skip", (x) => x.map((e) => { const r = e.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5 ? `${e.id || e.className} ${Math.round(r.width)}×${Math.round(r.height)}` : ""; }).filter(Boolean));
  R.check(!tiny.length, `Copiar, Salvar, Abrir e Já enviei com 44 px ou mais${tiny.length ? ": " + tiny.slice(0, 4).join(" · ") : ""}`, "envio");
  await pg.setViewportSize({ width: 390, height: 844 });

  R.section("Continuar no computador");
  await pg.evaluate(() => { window.__shared = []; });
  await go(pg, "#/turbo/envios"); await pg.click("#turbo [data-topc]");
  await pg.waitForSelector("#ce-mk"); await pg.click("#ce-mk");
  await pg.waitForSelector("#ce-code", { timeout: 20000 });
  const code = (await pg.textContent("#ce-code")).trim();
  R.check(/^[0-9A-Z]{5}-[0-9A-Z]{5}$/.test(code), `código de 10 caracteres na tela (${code})`, "envio");
  await pg.click("#ce-send"); await pg.waitForFunction(() => window.__shared.length > 0, null, { timeout: 10000 }).catch(() => {});
  const back = await pg.evaluate(async (code) => {
    const f = window.__shared[0]; if (!f) return null;
    const sh = await import(new URL("share.js", location.href).href);
    const wrong = await sh.importTransfer(f, "AAAAA-AAAAA").then(() => "abriu", () => "recusou");
    const d = JSON.parse((await sh.importTransfer(f, code)).data);
    return { name: f.name, wrong, raw: JSON.stringify(d).includes("Bean Co") };
  }, code);
  R.check(back && /\.stampwise/.test(back.name), `arquivo trancado vai pelo Compartilhar (${back?.name})`, "envio");
  R.check(back?.wrong === "recusou" && back?.raw, "com o código certo abre com as candidaturas; com outro código, não", "envio");
  await pg.keyboard.press("Escape").catch(() => {});
  await pg.goto(`${site.url}#/turbo/celular/${a2}`); await pg.waitForSelector(".ce-f");
  R.check(/levou esta candidatura para o computador/.test((await pg.textContent("#ce-pcnote").catch(() => "")) || ""), "vaga levada para o computador: o celular pergunta se já enviou por lá (evita 2 envios)", "envio");
  await pg.click("[data-pchere]"); await pg.reload(); await pg.waitForSelector(".ce-f");
  R.check(!(await pg.$("#ce-pcnote")) && await status(pg, a2) === "ready", "“Não, vou enviar daqui” tira o aviso e não marca nada", "envio");
  R.check(!B.errs.length, `sem erros no navegador${B.errs.length ? ": " + B.errs.slice(0, 3).join(" · ") : ""}`, "envio");
} catch (e) {
  R.check(false, `erro: ${e.stack || e}`, "envio");
} finally { await B.close(); }

// Android: o PDF baixa (vai para Downloads, onde o botão de anexar do site encontra).
const A = await openBrowser({ device: { ...devices["Pixel 5"], deviceScaleFactor: 1 } });
try {
  const pg = await A.page();
  const [a1] = await setup(pg);
  await pg.goto(`${site.url}#/turbo/celular/${a1}`); await pg.waitForSelector("#ce-cv");
  R.section("CV em PDF no Android");
  R.check(/Downloads/.test(await pg.textContent("#ce-savehint")), "Android: diz que o PDF vai para Downloads", "envio");
  const dlP = pg.waitForEvent("download", { timeout: 15000 }).catch(() => null);
  await pg.click("#ce-cv");
  if (await pg.waitForSelector(".terms-ck", { timeout: 1500 }).catch(() => null)) await pg.check(".terms-ck");
  const dl = await dlP;
  R.check(Boolean(dl) && /\.pdf$/.test(dl.suggestedFilename()), `Android: baixa o PDF (${dl?.suggestedFilename()})`, "envio");
  R.check(!A.errs.length, `sem erros no navegador${A.errs.length ? ": " + A.errs.slice(0, 3).join(" · ") : ""}`, "envio");
} catch (e) {
  R.check(false, `erro: ${e.stack || e}`, "envio");
} finally { await A.close(); site.close(); cleanup(); }
process.exit(R.done());
