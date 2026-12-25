// A casca do app no celular (build Pages, sem internet), num "iPhone" e num "Android" emulados no Chromium:
//  - voltar do Android/gesto de voltar: fecha a janela (sheet) e o menu "Mais" sem sair da tela; depois volta de tela
//  - uma janela que levou a outra tela não deixa um "voltar morto" no histórico
//  - a rolagem volta ao lugar ao voltar para a lista; tocar na aba atual sobe ao topo
//  - telas do menu "Mais" têm "voltar" no cabeçalho
//  - teclado aberto (visualViewport menor): barra de baixo some, a janela fica acima do teclado
//  - janela como sheet: arrastar para baixo fecha; rolagem não vaza para a tela de trás
//  - campos com teclado certo (e-mail, telefone, número, busca) e preenchimento automático
// Uso: node test/e2e/m-navegacao.mjs
import { reporter, cleanup, startStatic, openBrowser, register } from "./lib.mjs";

const R = reporter("Celular: navegação, voltar, teclado e janelas");
const site = await startStatic();
const call = (pg, url, method = "GET", body) => pg.evaluate(async ([url, method, body]) => (await import("./local-api.js")).localApi(url, { method, body }), [url, method, body]);
const IPHONE = { viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" };
const ANDROID = { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1,
  userAgent: "Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36" };
const modalOpen = (pg) => pg.evaluate(() => !document.getElementById("modal").hidden);
const hash = (pg) => pg.evaluate(() => location.hash);
const settle = (pg, ms = 700) => pg.waitForTimeout(ms);
const back = async (pg) => { await pg.evaluate(() => history.back()); await settle(pg); };

async function setup(pg) {
  await register(pg, site.url, "Ana Souza", `ana${Date.now()}@example.com`);
  await pg.click("#wsample"); await pg.waitForFunction(() => location.hash.startsWith("#/start/3") || location.hash.startsWith("#/dashboard"), null, { timeout: 15000 });
  const job = await call(pg, "/api/jobs", "POST", { title: "Barista", company: "Cafe Uno", location: "Cork", description: "Make coffee.\nServe customers.\nCash handling." });
  const prep = await call(pg, `/api/jobs/${job.id}/prepare`, "POST");
  const id = prep.id || prep.application?.id || (await call(pg, "/api/applications")).find((a) => a.job_id === job.id)?.id;
  await pg.evaluate(() => { location.hash = "#/dashboard"; }); await settle(pg, 1200);
  return id;
}
// Busca com resultados (lista longa para rolar).
async function searchList(pg) {
  await pg.evaluate(() => { location.hash = "#/search"; }); await pg.waitForSelector("#sf");
  await pg.fill("#sf [name=keywords]", "customer"); await pg.fill("#sf [name=location]", "");
  await pg.click("#sf .btn.primary"); await pg.waitForSelector("#results .job", { timeout: 15000 });
  await settle(pg);
}

const kb = async (pg, h) => { await pg.evaluate((h) => { const vv = window.visualViewport; Object.defineProperty(vv, "height", { configurable: true, get: () => innerHeight - h }); Object.defineProperty(vv, "offsetTop", { configurable: true, get: () => 0 }); vv.dispatchEvent(new Event("resize")); }, h); await pg.waitForTimeout(400); };
async function semCv(pg, label) {
  await register(pg, site.url, "Bruna Lima", `bl${Date.now()}@example.com`);
  await pg.waitForSelector("#wzero", { timeout: 8000 }); await pg.click("#wzero");
  await pg.waitForSelector(".wz-step #wz-next", { timeout: 8000 }); await settle(pg, 500);
  for (let i = 0; i < 2; i++) {
    const fld = await pg.$(".wz-step .wq.cur input:not([type=radio]):not([type=checkbox]), .wz-step .wq.cur textarea");
    if (fld) { await fld.focus(); await kb(pg, 300); }
    const w = await pg.evaluate(() => { const b = document.getElementById("wz-next").getBoundingClientRect(), f = document.activeElement.getBoundingClientRect(); return { b: Math.round(b.bottom), t: Math.round(b.top), f: Math.round(f.bottom), vis: innerHeight - 300, q: document.querySelector(".wq.cur .wq-t")?.textContent?.slice(0, 30) }; });
    if (fld) R.check(w.b <= w.vis + 1 && w.f <= w.t, `${label}: sem CV, “${w.q}”: campo e “Continuar” acima do teclado (campo ${w.f}, botão ${w.t}–${w.b}, visível até ${w.vis})`);
    await kb(pg, 0); await pg.evaluate(() => document.activeElement?.blur());
    if (fld) await fld.fill("Teste");
    await pg.click("#wz-next"); await settle(pg, 600);
  }
}

for (const [label, device] of [["iPhone", IPHONE], ["Android", ANDROID]]) {
  const B = await openBrowser({ device });
  try {
    const pg = await B.page();
    const appId = await setup(pg);
    R.section(`${label}: voltar fecha janela e menu`);
    await searchList(pg);
    await pg.locator("#results [data-open]").first().click(); await pg.waitForSelector("#modal:not([hidden])");
    await back(pg);
    R.check(!(await modalOpen(pg)) && (await hash(pg)) === "#/search", `${label}: voltar com a vaga aberta fecha a janela e fica na busca (${await hash(pg)})`);
    R.check(await pg.locator("#results .job").count() > 0, `${label}: a lista continua na tela depois de fechar`);
    // QA-M5: aviso com botão ("Vaga salva · Ver salvas") fica logo acima da barra de baixo, sem cobrir o topo da lista;
    // tocar no texto dispensa. (A busca no celular já não mostra "N vagas encontradas": o resumo da lista diz.)
    await pg.locator("#results [data-save]").first().click();
    await pg.waitForFunction(() => /salva/i.test(document.getElementById("toast").textContent) && document.getElementById("toast").classList.contains("show"), null, { timeout: 5000 });
    await settle(pg, 300);
    const t = await pg.evaluate(() => { const t = document.getElementById("toast"), r = t.getBoundingClientRect(), tb = document.querySelector(".tabbar").getBoundingClientRect(); return { low: t.classList.contains("low"), b: Math.round(r.bottom), tb: Math.round(tb.top), top: Math.round(r.top) }; });
    R.check(t.low && t.b <= t.tb && t.top > 200, `${label}: o aviso fica acima da barra de baixo, sem cobrir o topo da lista (${t.top}–${t.b}, barra em ${t.tb})`);
    await pg.click("#toast > span"); await settle(pg, 300);
    R.check(!(await pg.evaluate(() => document.getElementById("toast").classList.contains("show"))), `${label}: tocar no aviso o dispensa`);
    await back(pg);
    R.check((await hash(pg)) === "#/dashboard", `${label}: o segundo voltar leva à tela anterior (${await hash(pg)})`);

    await pg.click("#moreb"); await settle(pg, 300);
    R.check(await pg.evaluate(() => document.getElementById("sheet").classList.contains("open") && document.getElementById("moreb").getAttribute("aria-expanded") === "true"), `${label}: “Mais” abre o menu (aria-expanded)`);
    R.check(await pg.evaluate(() => document.getElementById("sheet").contains(document.activeElement)), `${label}: o foco entra no menu “Mais”`);
    await back(pg);
    R.check(!(await pg.evaluate(() => document.getElementById("sheet").classList.contains("open"))) && (await hash(pg)) === "#/dashboard", `${label}: voltar fecha o menu “Mais” sem sair do Início`);
    await pg.click("#moreb"); await settle(pg, 300); await pg.keyboard.press("Escape"); await settle(pg, 300);
    R.check(!(await pg.evaluate(() => document.getElementById("sheet").classList.contains("open"))), `${label}: Esc fecha o menu “Mais”`);

    R.section(`${label}: janela que leva a outra tela`);
    await pg.evaluate(() => { location.hash = "#/search"; }); await settle(pg, 1200);
    await pg.locator("#results [data-open]").first().click(); await pg.waitForSelector("#modal:not([hidden])");
    await pg.evaluate(() => { location.hash = "#/jobs"; }); await settle(pg, 1200); // como um link dentro da janela
    R.check(!(await modalOpen(pg)) && (await hash(pg)) === "#/jobs", `${label}: link dentro da janela abre a outra tela e fecha a janela`);
    await back(pg);
    R.check((await hash(pg)) === "#/search" && !(await modalOpen(pg)), `${label}: voltar leva de volta à busca`);
    await back(pg);
    R.check((await hash(pg)) === "#/dashboard", `${label}: sem “voltar morto”: o próximo voltar já sai da busca (${await hash(pg)})`);

    R.section(`${label}: rolagem`);
    await pg.evaluate(() => { location.hash = "#/search"; }); await settle(pg, 1200);
    const can = await pg.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    const y0 = Math.min(900, can - 10);
    await pg.evaluate((y) => scrollTo(0, y), y0); await settle(pg, 300);
    await pg.click('.tabbar [data-nav="pipeline"]'); await settle(pg, 1200);
    R.check((await pg.evaluate(() => scrollY)) < 5, `${label}: tela nova abre no topo`);
    await back(pg); await settle(pg, 600);
    const y1 = await pg.evaluate(() => scrollY);
    R.check(Math.abs(y1 - y0) < 40, `${label}: voltar para a busca devolve a rolagem (${Math.round(y1)} de ${y0})`);
    await pg.click('.tabbar [data-nav="search"]'); await settle(pg, 900);
    R.check((await pg.evaluate(() => scrollY)) < 5 && (await hash(pg)) === "#/search", `${label}: tocar na aba atual sobe ao topo`);

    R.section(`${label}: cabeçalho`);
    await pg.click("#moreb"); await settle(pg, 300);
    await pg.click('#sheet [data-nav="help"]'); await settle(pg, 1200);
    const tb = await pg.$(".topbar .tb-back");
    R.check(!!tb && await tb.isVisible(), `${label}: tela do menu “Mais” tem “voltar” no cabeçalho`);
    R.check(await pg.evaluate(() => /Ajuda/.test(document.querySelector(".topbar .tb-title")?.textContent || "")), `${label}: o cabeçalho diz em que tela a pessoa está`);
    if (tb) { await tb.click(); await settle(pg, 1000); }
    R.check((await hash(pg)) === "#/search", `${label}: “voltar” do cabeçalho volta para a tela de antes (${await hash(pg)})`);
    R.check(!(await pg.$(".topbar .tb-back")), `${label}: abas principais não mostram “voltar”`);
    const safe = await pg.evaluate(() => { const s = (sel) => getComputedStyle(document.querySelector(sel)); return { tb: s(".topbar").paddingTop, nav: s(".tabbar").paddingBottom }; });
    R.check(!!safe.tb && !!safe.nav, `${label}: cabeçalho e barra de baixo respeitam as áreas seguras (${safe.tb} / ${safe.nav})`);

    R.section(`${label}: teclado`);
    await pg.click('.tabbar [data-nav="dashboard"]'); await settle(pg, 900);
    await pg.click("#moreb"); await settle(pg, 300); await pg.click('#sheet [data-nav="profile"]'); await settle(pg, 1500);
    const kb = async (h) => { await pg.evaluate((h) => { const vv = window.visualViewport; Object.defineProperty(vv, "height", { configurable: true, get: () => innerHeight - h }); Object.defineProperty(vv, "offsetTop", { configurable: true, get: () => 0 }); vv.dispatchEvent(new Event("resize")); }, h); await settle(pg, 400); };
    await pg.focus('[data-bind="personal.phone"]'); await kb(300);
    const st = await pg.evaluate(() => ({ cls: document.body.classList.contains("kb-open"), tab: getComputedStyle(document.querySelector(".tabbar")).display, kb: getComputedStyle(document.documentElement).getPropertyValue("--kb").trim(),
      field: document.activeElement.getBoundingClientRect().bottom }));
    R.check(st.cls && st.tab === "none" && st.kb === "300px", `${label}: teclado aberto esconde a barra de baixo (${st.tab}, --kb ${st.kb})`);
    R.check(st.field <= (await pg.evaluate(() => innerHeight)) - 300, `${label}: o campo focado fica acima do teclado (${Math.round(st.field)} px)`);
    await kb(0);
    R.check(!(await pg.evaluate(() => document.body.classList.contains("kb-open"))) && (await pg.evaluate(() => getComputedStyle(document.querySelector(".tabbar")).display)) !== "none", `${label}: teclado fechado: a barra volta`);

    R.section(`${label}: campos`);
    const f = await pg.evaluate(() => { const g = (s) => document.querySelector(s); const a = (s, k) => g(s)?.getAttribute(k);
      return { name: a('[data-bind="personal.name"]', "autocomplete"), email: a('[data-bind="personal.email"]', "autocomplete"), cap: a('[data-bind="personal.email"]', "autocapitalize"),
        phone: a('[data-bind="personal.phone"]', "autocomplete"), li: a('[data-bind="personal.linkedin"]', "inputmode"), web: a('[data-bind="personal.website"]', "inputmode") }; });
    R.check(f.name === "name" && f.email === "email" && f.cap === "off" && f.phone === "tel", `${label}: perfil: nome, e-mail e telefone com preenchimento automático (${JSON.stringify(f)})`);
    R.check(f.li === "url" && f.web === "url", `${label}: LinkedIn e site com teclado de endereço`);
    await pg.evaluate(() => { location.hash = "#/search"; }); await settle(pg, 1200);
    const s = await pg.evaluate(() => [...document.querySelectorAll("#sf input[name]:not([type=checkbox])")].map((i) => i.getAttribute("enterkeyhint")));
    R.check(s.length >= 2 && s.every((x) => x === "search"), `${label}: busca com tecla “Buscar” no teclado (${s.join(",")})`);

    R.section(`${label}: janela como sheet`);
    await pg.locator("#results [data-open]").first().click(); await pg.waitForSelector("#modal:not([hidden])"); await settle(pg, 400);
    const sh = await pg.evaluate(() => { const m = getComputedStyle(document.getElementById("modal")), b = getComputedStyle(document.querySelector(".modal-box")); return { os: m.overscrollBehaviorY, bos: b.overscrollBehaviorY, grab: !!document.querySelector(".modal-box .modal-grab") }; });
    R.check(sh.os === "contain" && sh.bos === "contain", `${label}: rolar a janela não rola a tela de trás (${sh.os}/${sh.bos})`);
    R.check(sh.grab, `${label}: a janela mostra a alça de arrastar`);
    // Arrastar a alça para baixo fecha.
    await pg.evaluate(async () => {
      const el = document.querySelector(".modal-box .modal-grab") || document.querySelector(".modal-box"), r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + 6;
      const t = (cy) => new Touch({ identifier: 1, target: el, clientX: x, clientY: cy });
      el.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, cancelable: true, touches: [t(y)], targetTouches: [t(y)], changedTouches: [t(y)] }));
      for (let i = 1; i <= 8; i++) { await new Promise((r) => setTimeout(r, 16)); el.dispatchEvent(new TouchEvent("touchmove", { bubbles: true, cancelable: true, touches: [t(y + i * 25)], targetTouches: [t(y + i * 25)], changedTouches: [t(y + i * 25)] })); }
      el.dispatchEvent(new TouchEvent("touchend", { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [t(y + 200)] }));
    });
    await settle(pg, 900);
    R.check(!(await modalOpen(pg)) && (await hash(pg)) === "#/search", `${label}: arrastar a janela para baixo fecha (fica na busca)`);
    await back(pg);
    R.check((await hash(pg)) !== "#/search" || !(await modalOpen(pg)), `${label}: depois de arrastar, voltar não reabre nada`);

    // "Colar vaga": janela com campos; com o teclado aberto ela cabe acima dele.
    await pg.evaluate(() => { location.hash = "#/search"; }); await pg.waitForSelector("#addman"); await settle(pg, 500);
    await pg.click("#addman"); await pg.waitForSelector("#modal:not([hidden]) #mt"); await pg.focus("#mt"); await kb(320);
    const mk = await pg.evaluate(() => { const r = document.querySelector(".modal-box").getBoundingClientRect(), f = document.activeElement.getBoundingClientRect(); return { bottom: Math.round(r.bottom), top: Math.round(r.top), h: innerHeight, f: Math.round(f.bottom) }; });
    R.check(mk.bottom <= mk.h - 320 + 2 && mk.top >= -1 && mk.f <= mk.h - 320, `${label}: com teclado, a janela e o campo ficam acima dele (${mk.top}–${mk.bottom}, campo ${mk.f}, visível até ${mk.h - 320})`);
    const sub = await pg.evaluate(() => { const b = [...document.querySelectorAll("#modal-body .btn.primary, #modal-body button[type=submit]")].find((x) => x.offsetHeight); return b ? Math.round(b.getBoundingClientRect().bottom) : 9999; });
    R.check(sub <= mk.h - 320, `${label}: com teclado, o botão de salvar da janela fica à vista (${sub} de ${mk.h - 320})`);
    await kb(0); await back(pg);
    R.check(!(await modalOpen(pg)), `${label}: voltar fecha “Colar vaga”`);

    // Sem CV, uma pergunta por tela: o "Continuar" fica acima do teclado (pedido do papel inicio). Conta nova, perfil vazio.
    const B2 = await openBrowser({ device }), pg2 = await B2.page();
    try { await semCv(pg2, label); } finally { await B2.close(); }

    R.section(`${label}: candidatura aberta por link`);
    await pg.evaluate((id) => { location.hash = `#/pipeline/${id}`; }, appId); await pg.waitForSelector("#modal:not([hidden])", { timeout: 8000 });
    await pg.click(".modal-close"); await settle(pg, 1200);
    R.check(!(await modalOpen(pg)) && (await hash(pg)) === "#/pipeline", `${label}: fechar a candidatura não a reabre (${await hash(pg)})`);
    await pg.evaluate((id) => { location.hash = `#/pipeline/${id}`; }, appId); await pg.waitForSelector("#modal:not([hidden])", { timeout: 8000 });
    await back(pg); await settle(pg, 500);
    R.check(!(await modalOpen(pg)), `${label}: voltar fecha a candidatura aberta por link (${await hash(pg)})`);
    R.check(!B.errs.length, `${label}: sem erros no navegador${B.errs.length ? ": " + B.errs.slice(0, 3).join(" · ") : ""}`);
  } catch (e) {
    R.check(false, `${label}: erro: ${e.stack || e}`);
  } finally { await B.close(); }
}
site.close(); cleanup();
process.exit(R.done());
