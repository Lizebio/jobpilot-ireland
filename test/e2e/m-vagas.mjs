// Vagas no celular (papel vagas): buscar e decidir com o polegar, no iPhone SE (320×568) e no Pixel 7.
// - Busca compacta: uma linha de busca, chips em rolagem; filtros numa folha de baixo com "Ver N vagas"; teclado certo.
// - Lista: cartão mais baixo, o cartão inteiro abre a vaga, Salvar e Não quero de 44 px, arrastar para o lado.
// - "Não quero" em 1 toque, com "Por quê?" e Desfazer na linha (Desfazer desfaz também o que a ordem aprendeu).
// - Detalhe: as ações ficam grudadas no rodapé da folha; Não quero e Compartilhar também lá.
// - Início "Hoje": Não quero no cartão, cartão inteiro tocável, vaga escondida não volta.
// O feed de teste tem as datas puxadas para hoje (as vagas "novas" continuam novas quando o teste roda daqui a meses).
// Uso: node test/e2e/m-vagas.mjs
import fs from "node:fs";
import { firstVisit } from "./qa-lib.mjs";
import path from "node:path";
import { FIX, CVS, TMP, cleanup, reporter, openBrowser, startStatic, devices, register } from "./lib.mjs";

const R = reporter("Vagas no celular (busca, filtros, lista, detalhe, Hoje)");

// Feed de teste com as datas trazidas para perto de agora (mesma distância entre a vaga e a atualização do feed).
const feedDir = path.join(TMP, "feed-vagas"); fs.mkdirSync(feedDir, { recursive: true });
for (const f of fs.readdirSync(path.join(FIX, "feed"))) fs.copyFileSync(path.join(FIX, "feed", f), path.join(feedDir, f));
{
  const idx = JSON.parse(fs.readFileSync(path.join(feedDir, "index.json"), "utf8"));
  const shift = Date.now() - 2 * 3600e3 - Date.parse(idx.updated_at);
  const mv = (d) => (d ? new Date(Date.parse(d) + shift).toISOString() : d);
  idx.updated_at = mv(idx.updated_at); idx.jobs.forEach((j) => (j.posted_at = mv(j.posted_at)));
  fs.writeFileSync(path.join(feedDir, "index.json"), JSON.stringify(idx));
  const metaF = path.join(feedDir, "meta.json");
  if (fs.existsSync(metaF)) { const m = JSON.parse(fs.readFileSync(metaF, "utf8")); for (const k of Object.keys(m)) if (/_at$|^updated/.test(k) && typeof m[k] === "string" && !isNaN(Date.parse(m[k]))) m[k] = mv(m[k]); fs.writeFileSync(metaF, JSON.stringify(m)); }
}
const site = await startStatic(feedDir);

const localApi = (pg, url, opt) => pg.evaluate(async ([url, opt]) => (await import("./local-api.js")).localApi(url, opt || undefined), [url, opt]);
const go = async (pg, hash, sel, ms = 15000) => { await pg.evaluate((h) => { location.hash = h; }, hash); if (sel) await pg.waitForSelector(sel, { timeout: ms }); };
const rect = (pg, sel) => pg.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height }; });
const noOverflow = (pg) => pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
// Arrastar com o dedo (eventos de toque de verdade, pelo protocolo do Chrome).
async function swipe(pg, cdp, sel, dx, dy = 0) {
  await pg.$eval(sel, (e) => e.scrollIntoView({ block: "center" })); await pg.waitForTimeout(300);
  const r = await rect(pg, sel);
  const x = Math.round(r.left + r.w / 2), y = Math.round(r.top + Math.min(40, r.h / 3));
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= 8; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + (dx * i) / 8, y: y + (dy * i) / 8 }] }); await pg.waitForTimeout(16); }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await pg.waitForTimeout(450);
}

async function firstTime(pg) {
  // A 1ª vez inteira, como a pessoa faz (CV, perguntas, tela "Pronto"); depois a Ana muda para Dublin, em cozinha
  // (o feed de teste tem vagas novas assim lá).
  await firstVisit(pg, site.url, path.join(CVS, "ana-pt.txt"));
  await pg.goto(site.url + "#/dashboard"); await pg.waitForSelector(".pagehead", { timeout: 20000 }); await pg.waitForTimeout(1000);
  // Pelo próprio app (a mesma instância do app.js): o perfil novo é gravado pelo caminho normal.
  await pg.evaluate(async () => {
    const A = await import(new URL("app.js", location.href).href);
    const p = structuredClone(A.state.profile);
    p.targetRoles = ["Catering Assistant", "Kitchen Porter", "Chef"]; p.ireland = { ...p.ireland, counties: ["Dublin"] }; p.personal = { ...p.personal, location: "Dublin, Ireland" }; if (p.prefs) delete p.prefs.plan;
    await A.api("/api/profile", { method: "PUT", body: p }); A.state.profile = p;
  });
  await pg.reload(); await pg.waitForSelector(".pagehead", { timeout: 20000 });
  await pg.evaluate(() => { localStorage.removeItem("sw-swipe-tip"); });
}

// ---------------- iPhone SE ----------------
{
  const B = await openBrowser({ device: { ...devices["iPhone SE"], deviceScaleFactor: 1 } });
  const pg = await B.page();
  try {
    await firstTime(pg);
    R.section("iPhone SE (320×568): busca");
    await pg.goto(site.url + "#/search"); await pg.waitForSelector("#sf");
    await pg.waitForSelector("#results .jobs .job", { timeout: 20000 });
    const form = await rect(pg, "#sf");
    R.check(form.h <= 190, `formulário de busca compacto: ${Math.round(form.h)} px de altura (antes 286)`, "vagas");
    const nF = await pg.$$eval("[data-filters]", (bs) => bs.filter((b) => b.getClientRects().length && getComputedStyle(b).display !== "none").length);
    R.check(nF === 1 && !(await pg.isVisible("#ocf")) && !(await pg.isVisible("#sf details.more")), `um botão “Filtros” só (${nF}) no lugar dos 3 filtros e de “Sites pesquisados”`, "vagas");
    const kw = await pg.$eval("[name=keywords]", (e) => ({ type: e.type, hint: e.getAttribute("enterkeyhint"), fs: parseFloat(getComputedStyle(e).fontSize), ac: e.getAttribute("autocomplete") }));
    R.check(kw.type === "search" && kw.hint === "search" && kw.fs >= 16 && kw.ac === "off", `campo de busca: teclado com “Buscar”, letra ${kw.fs} px (o iPhone não dá zoom)`, "vagas");
    R.check(await noOverflow(pg), "nada passa da largura da tela", "vagas");

    await pg.fill("[name=keywords]", "sales"); await pg.fill("[name=location]", "Ireland");
    await pg.focus("[name=keywords]"); await pg.keyboard.press("Enter");
    await pg.waitForFunction(() => document.querySelector("#rbar-n")?.textContent.includes("sales"), null, { timeout: 15000 });
    await pg.waitForTimeout(800);
    R.check(!(await pg.evaluate(() => document.activeElement?.matches("input"))), "Enter fecha o teclado (o campo perde o foco)", "vagas");
    const jtop = (await rect(pg, "#results .jobs .job")).top;
    R.check(jtop >= 0 && jtop < 568 - 64, `depois de buscar, a 1ª vaga aparece na tela (y=${Math.round(jtop)})`, "vagas");
    const bar = await rect(pg, "#rbar");
    R.check(await pg.isVisible("#rbar") && bar.top >= 40 && bar.top <= 70, `barra “N vagas · Filtros” grudada no topo (y=${Math.round(bar.top)})`, "vagas");

    R.section("iPhone SE: cartão");
    const hs = await pg.$$eval("#results .jobs > .job", (js) => js.slice(0, 6).map((j) => Math.round(j.getBoundingClientRect().height)));
    const avg = Math.round(hs.reduce((a, b) => a + b, 0) / hs.length);
    R.check(avg <= 300, `cartão mais baixo: média ${avg} px (${hs.join(", ")}; antes 348 a 400)`, "vagas");
    R.check(!(await pg.isVisible("#results .jobs > .job .jdet")), "sem o botão “Detalhes” repetido", "vagas");
    const tgt = await pg.$$eval("#results .jobs > .job:first-child :is([data-save], [data-nope])", (bs) => bs.map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }));
    R.check(tgt.length === 2 && tgt.every(([w, h]) => w >= 44 && h >= 44), `Salvar e Não quero com 44×44 px ou mais (${tgt.map((x) => x.join("×")).join(", ")})`, "vagas");
    const firstTitle = await pg.textContent("#results .jobs > .job:first-child .t");
    await pg.tap("#results .jobs > .job:first-child .c");
    await pg.waitForSelector("#modal:not([hidden]) .mhead", { timeout: 10000 });
    R.check((await pg.textContent("#modal h2")).trim() === firstTitle.trim(), "tocar no cartão (fora dos botões) abre a vaga", "vagas");

    R.section("iPhone SE: detalhe da vaga");
    await pg.waitForTimeout(500); // a folha termina de subir
    const act = await rect(pg, "#modal .jact");
    R.check(act.bottom <= 568 + 1 && act.top > 300 && await pg.isVisible("#modal .jact #prep"), `“Preparar CV e carta” já visível no rodapé da folha (y=${Math.round(act.top)} a ${Math.round(act.bottom)}; antes a 1.006 px)`, "vagas");
    await pg.$eval(".modal-box", (b) => b.scrollTo(0, b.scrollHeight / 2)); await pg.waitForTimeout(200);
    const act2 = await rect(pg, "#modal .jact");
    R.check(act2.bottom <= 568 + 1 && act2.top > 300, "a barra continua no rodapé ao rolar a descrição", "vagas");
    R.check(await pg.isVisible("#nopejob") && await pg.isVisible("#sharejob") && await pg.isVisible("#savejob"), "no detalhe: Salvar, Não quero e Compartilhar (ou Copiar link)", "vagas");
    await pg.tap("#nopejob");
    await pg.waitForFunction(() => document.querySelector("#modal").hidden, null, { timeout: 5000 });
    await pg.waitForTimeout(600);
    const t1 = await pg.evaluate(() => window.__toasts.map((t) => t.text).join(" | "));
    const titles = () => pg.$$eval("#results .jobs .job .t", (ts) => ts.map((t) => t.textContent.trim()));
    R.check(/Vaga escondida/.test(t1) && !(await titles()).includes(firstTitle.trim()), "Não quero no detalhe: fecha, esconde a vaga e avisa", "vagas");
    await pg.click("#toast .toast-act"); await pg.waitForTimeout(1200);
    R.check((await titles()).includes(firstTitle.trim()), "Desfazer traz a vaga de volta", "vagas");

    R.section("iPhone SE: Não quero em 1 toque");
    await pg.waitForSelector("#results .jobs > .job [data-nope]");
    const n0 = await pg.$$eval("#results .jobs > .job", (x) => x.length);
    await pg.tap("#results .jobs > .job:first-child [data-nope]");
    await pg.waitForSelector("#results .nope-row [data-why]", { timeout: 3000 });
    R.check(!(await pg.isVisible("#modal:not([hidden])")) && (await pg.$$eval("#results .jobs > .job", (x) => x.length)) === n0 - 1, "1 toque: o cartão some na hora, sem janela", "vagas");
    await pg.tap("#results .nope-row [data-why=area]");
    R.check(/Entendido/.test(await pg.textContent("#results .nope-row")), "o motivo é opcional e fica na mesma linha", "vagas");
    const learned = () => pg.evaluate(() => { const p = JSON.parse(localStorage.getItem("sw-prefs:guest") || "{}"); return { f: Object.values(p.f || {}).reduce((a, [u, d]) => a + u + d, 0), hide: Object.keys(p.hide || {}).length }; });
    const L1 = await learned();
    await pg.tap("#results .nope-row [data-undo]"); await pg.waitForTimeout(300);
    const L2 = await learned();
    R.check(L1.f > 0 && L1.hide === 1 && L2.f === 0 && L2.hide === 0 && (await pg.$$eval("#results .jobs > .job", (x) => x.length)) === n0, `Desfazer devolve o cartão e esquece o que aprendeu (sinais ${L1.f}→${L2.f})`, "vagas");

    R.section("iPhone SE: arrastar");
    const cdp = await pg.context().newCDPSession(pg);
    const tip = await pg.isVisible(".swtip");
    await swipe(pg, cdp, "#results .jobs > .job:first-child", 0, -160); // rolar não é arrastar
    R.check(!(await pg.$("#results .nope-row")) && (await pg.$("#modal")).isHidden(), "arrastar para cima rola a lista e não esconde nada", "vagas");
    await swipe(pg, cdp, "#results .jobs > .job:first-child", -200);
    R.check(!!(await pg.$("#results .nope-row")), `arrastar para a esquerda = Não quero${tip ? " (com a dica na 1ª vez)" : ""}`, "vagas");
    R.check(!(await pg.isVisible("#modal:not([hidden])")), "o arrasto não abre a vaga", "vagas");
    await pg.tap("#results .nope-row [data-undo]");
    await pg.waitForSelector("#results .jobs > .job:first-child", { timeout: 8000 }); // CI é mais lento: espera o cartão voltar
    const sid = await pg.$eval("#results .jobs > .job:first-child", (j) => j.dataset.id);
    await swipe(pg, cdp, "#results .jobs > .job:first-child", 200);
    await pg.waitForTimeout(800);
    R.check(await pg.$eval(`#results .job[data-id="${sid}"] [data-save]`, (b) => b.disabled).catch(() => false), "arrastar para a direita = Salvar", "vagas");
    R.check(!(await pg.isVisible(".swtip")), "a dica some depois do 1º arrasto", "vagas");

    R.section("iPhone SE: folha de filtros");
    await pg.evaluate(() => window.scrollTo(0, 0));
    await pg.tap("#rbar [data-filters]");
    await pg.waitForSelector("#modal:not([hidden]) .fsheet"); await pg.waitForTimeout(500); // a folha termina de subir
    const box = await rect(pg, ".modal-box");
    R.check(box.bottom >= 567 && box.top > 20, `os filtros abrem numa folha de baixo (y=${Math.round(box.top)} a ${Math.round(box.bottom)})`, "vagas");
    const before = await pg.textContent("#fs-go");
    await pg.tap('.fsheet .frow:has([data-f="oc"])');
    await pg.waitForTimeout(500);
    const label = await pg.textContent("#fs-go"), n = +(label.match(/\d+/) || [NaN])[0];
    await pg.tap("#fs-go"); await pg.waitForTimeout(500);
    const shownN = await pg.$$eval("#results .jobs .job", (x) => x.length);
    R.check(/Ver \d+ vaga/.test(label) && n === shownN, `“${before.trim()}” vira “${label.trim()}” e a lista mostra ${shownN}`, "vagas");
    R.check(/\(1\)/.test(await pg.textContent("#rbar [data-filters]")) && /\b1 clique|bolt/.test(await pg.innerHTML("#results")), "o botão mostra “Filtros (1)” e a lista só tem envio em 1 clique", "vagas");
    await pg.tap("#rbar [data-filters]"); await pg.waitForSelector("#modal:not([hidden]) .fsheet");
    await pg.tap("#fs-clear"); await pg.tap("#fs-go"); await pg.waitForTimeout(400);
    R.check(!/\(\d\)/.test(await pg.textContent("#rbar [data-filters]")), "Limpar tira os filtros", "vagas");
    R.check(await noOverflow(pg), "nada passa da largura da tela (lista)", "vagas");

    R.section("iPhone SE: anúncio sem competências reconhecíveis");
    const whys = await pg.$$eval("#results .jobs .job", (js) => js.map((j) => j.textContent.replace(/\s+/g, " ")));
    R.check(whys.length && !whys.some((t) => /\b0 (de 0 )?competência/.test(t)), `nenhum cartão fala em “0 competências” (${whys.length} cartões)`, "vagas");
    const sdr = await pg.$("#results .jobs .job:has(.t:text-matches('Sales Development', 'i')) .c");
    if (sdr) {
      await sdr.tap(); await pg.waitForSelector("#modal:not([hidden]) .mhead", { timeout: 10000 });
      const txt = (await pg.textContent("#modal")).replace(/\s+/g, " ");
      R.check(!/0 de 0 competências/.test(txt) && /não lista competências|competências que a vaga pede/.test(txt), "detalhe de anúncio sem competências: nada de “0 de 0”, diz para ler a descrição", "vagas");
      await pg.tap(".modal-close"); await pg.waitForFunction(() => document.querySelector("#modal").hidden);
    } else R.check(false, "a vaga Sales Development Representative 2 (sem competências) não apareceu na busca “sales”", "vagas");

    R.section("iPhone SE: Início “Hoje”");
    await go(pg, "#/dashboard", ".hj-card[data-j]", 20000);
    const cards = await pg.$$eval(".hj-card[data-j]", (x) => x.length);
    const skipT = await pg.$eval(".hj-card[data-j] .hj-skip", (b) => { const r = b.getBoundingClientRect(), a = getComputedStyle(b, "::after"); const px = (v) => parseFloat(v) || 0; return [Math.round(r.width - px(a.left) - px(a.right)), Math.round(r.height - px(a.top) - px(a.bottom))]; }).catch(() => [0, 0]);
    R.check(cards > 0 && skipT[0] >= 44 && skipT[1] >= 44, `${cards} vaga(s) nova(s), cada uma com “Não quero” (${skipT.join("×")} px de toque)`, "vagas");
    const hjTitle = (await pg.textContent(".hj-card[data-j] .hj-t")).trim();
    await pg.tap(".hj-card[data-j] .hj-c");
    await pg.waitForSelector("#modal:not([hidden]) .mhead", { timeout: 10000 });
    R.check((await pg.textContent("#modal h2")).trim() === hjTitle, "tocar no cartão do Hoje abre a vaga", "vagas");
    await pg.tap(".modal-close"); await pg.waitForFunction(() => document.querySelector("#modal").hidden);
    await pg.waitForSelector(".hj-card[data-j] .hj-skip", { timeout: 15000 });
    const skipTitle = (await pg.textContent(".hj-card[data-j]:has(.hj-skip) .hj-t")).trim();
    await pg.tap(".hj-card[data-j] .hj-skip");
    await pg.waitForSelector(".hj .nope-row, .hj-list .nope-row", { timeout: 3000 });
    R.check(!(await pg.$$eval(".hj-card[data-j] .hj-t", (t) => t.map((x) => x.textContent.trim()))).includes(skipTitle) && await pg.isVisible(".hj-list .nope-row [data-undo]"), "Não quero no Hoje: o cartão vira a linha com Desfazer", "vagas");
    await pg.reload(); await go(pg, "#/dashboard", ".hj-card[data-j], .hj-empty", 20000); await pg.waitForTimeout(800);
    R.check(!(await pg.$$eval(".hj-card[data-j] .hj-t", (t) => t.map((x) => x.textContent.trim()))).includes(skipTitle), "a vaga escondida não volta no Início", "vagas");
    R.check(await noOverflow(pg), "nada passa da largura da tela (Início)", "vagas");
    await cdp.detach().catch(() => {});
  } catch (e) { R.check(false, `iPhone SE: ${e.stack || e}`, "vagas"); }
  R.check(!B.errs.length, `iPhone SE sem erros no navegador${B.errs.length ? ": " + B.errs.slice(0, 3).join(" · ") : ""}`, "vagas");
  R.check(!B.outside.length, `nada sai do aparelho${B.outside.length ? ": " + B.outside.slice(0, 3).join(" · ") : ""}`, "vagas");
  await B.close();
}

// ---------------- Barra "Preparar as marcadas" do Hoje (PWA-1) ----------------
// Conta de exemplo (customer success) com cargos de recrutamento em Dublin: o feed de teste tem várias em 1 clique.
{
  const B = await openBrowser({ device: { ...devices["iPhone SE"], deviceScaleFactor: 1 } });
  const pg = await B.page();
  const hit = (a, b) => a && b && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const state = () => pg.evaluate(() => {
    const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; };
    const bar = document.querySelector(".hj-bar");
    return { bar: r(bar), pos: bar && getComputedStyle(bar).position, tab: r(document.querySelector(".tabbar")), sum: r(document.querySelector(".hj-sum")),
      texts: [...document.querySelectorAll(".hj-card[data-j] :is(.hj-t, .hj-c)")].map(r).filter((x) => x.bottom > 0 && x.top < innerHeight), last: r([...document.querySelectorAll(".hj-card[data-j]")].at(-1)) };
  });
  try {
    R.section("iPhone SE: barra do Hoje não cobre o que está embaixo (PWA-1)");
    await register(pg, site.url, "Ana Souza", `ana.hj.${Date.now()}@example.com`);
    await pg.click("#wsample"); await pg.waitForFunction(() => location.hash.startsWith("#/start/3") || location.hash.startsWith("#/dashboard"), null, { timeout: 15000 });
    await go(pg, "#/dashboard", ".pagehead"); await pg.waitForTimeout(1200);
    // A pessoa respondeu as 2 perguntas que as vagas pedem (no app, em Respostas); aqui direto no perfil.
    await pg.evaluate(async () => {
      const A = await import(new URL("app.js", location.href).href);
      const p = structuredClone(A.state.profile);
      p.targetRoles = ["Recruiter", "Customer Success Manager"]; p.answers = { ...p.answers, consent_privacy: true, how_heard: "LinkedIn" }; if (p.prefs) delete p.prefs.plan;
      await A.api("/api/profile", { method: "PUT", body: p }); A.state.profile = p;
    });
    await pg.reload(); await pg.waitForSelector(".hj-bar", { timeout: 20000 }); await pg.waitForTimeout(800);
    await pg.$eval(".hj-sum", (e) => e.scrollIntoView({ block: "center" })); await pg.waitForTimeout(300);
    let st = await state();
    R.check(st.pos === "static" && !hit(st.bar, st.sum) && !st.texts.some((t) => hit(t, st.bar)), `sem vaga marcada a barra fica no lugar dela, depois da lista (${st.pos}): não cobre o resumo nem os cartões`, "vagas");
    await pg.tap("[data-hj=all]"); await pg.waitForTimeout(400);
    await pg.$eval(".hj-sum", (e) => e.scrollIntoView({ block: "start" })); await pg.waitForTimeout(300);
    st = await state();
    R.check(st.pos === "sticky" && st.bar.bottom <= st.tab.top + 1 && st.bar.bottom > st.tab.top - 40, `com vagas marcadas a barra gruda logo acima das abas (${Math.round(st.bar.bottom)} ≤ ${Math.round(st.tab.top)})`, "vagas");
    await pg.$eval(".hj-card[data-j]:last-of-type", (e) => e.scrollIntoView({ block: "end" })); await pg.waitForTimeout(300);
    st = await state();
    R.check(!hit(st.last, st.bar) && !st.texts.some((t) => hit(t, st.bar)), `no fim da lista nenhum texto de cartão fica embaixo da barra (último cartão até ${Math.round(st.last.bottom)}, barra a partir de ${Math.round(st.bar.top)})`, "vagas");
    await pg.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await pg.waitForTimeout(300);
    st = await state();
    R.check(!st.texts.some((t) => hit(t, st.bar) || hit(t, st.tab)), "rolando até o fim da página, nada fica embaixo da barra nem das abas", "vagas");
  } catch (e) { R.check(false, `barra do Hoje: ${e.stack || e}`, "vagas"); }
  R.check(!B.errs.length, `barra do Hoje sem erros no navegador${B.errs.length ? ": " + B.errs.slice(0, 3).join(" · ") : ""}`, "vagas");
  await B.close();
}

// ---------------- Pixel 7 e computador ----------------
{
  const B = await openBrowser({ device: { ...devices["Pixel 7"], deviceScaleFactor: 1 } });
  const pg = await B.page();
  try {
    await firstTime(pg);
    R.section("Pixel 7 (412×915)");
    await pg.goto(site.url + "#/search"); await pg.waitForSelector("#results .jobs .job", { timeout: 20000 });
    R.check(await noOverflow(pg) && await pg.isVisible("#rbar [data-filters]"), "busca compacta e sem rolagem para o lado", "vagas");
    const t = (await pg.textContent("#results .jobs > .job:first-child .t")).trim();
    await pg.tap("#results .jobs > .job:first-child .c"); await pg.waitForSelector("#modal:not([hidden]) .jact");
    R.check((await pg.textContent("#modal h2")).trim() === t && (await rect(pg, "#modal .jact")).bottom <= 916, "toque no cartão abre a vaga com as ações no rodapé", "vagas");
  } catch (e) { R.check(false, `Pixel 7: ${e.stack || e}`, "vagas"); }
  R.check(!B.errs.length, `Pixel 7 sem erros no navegador${B.errs.length ? ": " + B.errs.slice(0, 3).join(" · ") : ""}`, "vagas");
  await B.close();

  const D = await openBrowser();
  const pd = await D.page();
  try {
    await firstTime(pd);
    R.section("Computador (1280×860): nada muda para quem usa mouse");
    await pd.goto(site.url + "#/search"); await pd.waitForSelector("#results .jobs .job", { timeout: 20000 });
    R.check(await pd.isVisible("#ocf") && !(await pd.isVisible(".chiprow [data-filters]")) && !(await pd.isVisible("#rbar")), "os 3 filtros continuam em chips; sem folha nem barra de celular", "vagas");
    R.check(await pd.isVisible("#results .jobs > .job .jdet") && /Não quero/.test(await pd.textContent("#results .jobs > .job [data-nope]")), "cartão com Detalhes e “Não quero” escrito", "vagas");
  } catch (e) { R.check(false, `computador: ${e.stack || e}`, "vagas"); }
  R.check(!D.errs.length, `computador sem erros${D.errs.length ? ": " + D.errs.slice(0, 3).join(" · ") : ""}`, "vagas");
  await D.close();
}
site.close(); cleanup();
process.exit(R.done());
