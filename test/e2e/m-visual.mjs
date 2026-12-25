// Acabamento visual no celular: de 195 px (letra grande = zoom de 200% num celular de 390 px) até o iPad,
// em pé e deitado, claro e escuro. Mede, não só olha:
// - nada sai para o lado em 9 telas e 11 tamanhos;
// - as abas de baixo não se encostam nem cortam o nome (e, só com ícone, o nome continua para o leitor de tela);
// - Início no iPhone SE: o botão do próximo passo aparece na 1ª tela; sem candidatura, nada de faixa "0 0 0";
// - deitado: as barras de cima e de baixo ficam baixas; iPad em pé: Início em duas colunas;
// - Meus dados: aparência numa linha só; "Apagar" só no fim, longe de "Criar senha";
// - com "reduzir movimento", nada se mexe sozinho.
// Uso: node test/e2e/m-visual.mjs   (FOTOS=pasta grava as fotos de cada tamanho)
import path from "node:path";
import fs from "node:fs";
import { FIX, CVS, cleanup, reporter, startStatic, chromium, NO_INTERNET } from "./lib.mjs";

const R = reporter("Visual no celular: tamanhos, letra grande, deitado, tablet, escuro");
const FOTOS = process.env.FOTOS || "";
if (FOTOS) fs.mkdirSync(FOTOS, { recursive: true });
const IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const SIZES = [
  ["zoom 200% (195 px)", 195, 422], ["zoom 150% (260 px)", 260, 562], ["dobrável fechado 280", 280, 653], ["iPhone SE 320", 320, 568],
  ["Android 360", 360, 740], ["iPhone 390", 390, 844], ["iPhone Max 430", 430, 932], ["deitado 667×375", 667, 375], ["deitado 844×390", 844, 390],
  ["iPad em pé 768", 768, 1024], ["iPad deitado 1024", 1024, 768],
];
const SCREENS = ["#/dashboard", "#/search", "#/jobs", "#/pipeline", "#/turbo", "#/profile", "#/account", "#/help"];

// No navegador: o que passa da borda da tela (fora de uma caixa que rola para o lado). Ícone conta como o botão dele.
const overflow = () => {
  const vw = innerWidth, out = new Set();
  const scroller = (el) => { for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) { const s = getComputedStyle(a); if (a.tagName !== "svg" && /(auto|scroll)/.test(s.overflowX)) return a; if (s.position === "fixed") return null; } return null; };
  for (let el of document.querySelectorAll("body *")) {
    if (el.closest("svg") && el.tagName !== "svg") continue;
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const s = getComputedStyle(el);
    if (s.visibility === "hidden" || el.closest(".sr-only,.skip,[hidden],#toast:not(.show),.lp-file,.qstore")) continue;
    if (r.right <= vw + 1 && r.left >= -1) continue;
    const sc = scroller(el); if (sc) { const a = sc.getBoundingClientRect(); if (a.right <= vw + 1 && a.left >= -1) continue; }
    if (el.tagName === "svg") el = el.parentElement;
    out.add(`${el.tagName.toLowerCase()}${typeof el.className === "string" && el.className ? "." + el.className.trim().split(/\s+/)[0] : ""} “${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 24)}” [${Math.round(r.left)}..${Math.round(r.right)}]`);
  }
  return [...out];
};
// Abas de baixo: rótulos visíveis não se encostam nem ficam cortados; sem rótulo visível, o nome continua no texto.
const tabs = () => {
  const bar = document.querySelector(".tabbar"); if (!bar || getComputedStyle(bar).display === "none") return { shown: false };
  const sp = [...bar.querySelectorAll("a > span, button > span")].filter((s) => !s.classList.contains("count"));
  const vis = sp.filter((s) => s.getBoundingClientRect().width > 2 && getComputedStyle(s).clipPath === "none");
  const rs = vis.map((s) => s.getBoundingClientRect());
  const touch = rs.some((r, i) => i && r.left < rs[i - 1].right + 2 && Math.abs(r.top - rs[i - 1].top) < 8);
  const cut = vis.filter((s) => s.scrollWidth > s.clientWidth + 1).map((s) => s.textContent);
  return { shown: true, labels: vis.length, names: sp.map((s) => s.textContent.trim()).filter(Boolean).length, touch, cut, h: bar.getBoundingClientRect().height };
};

const site = await startStatic(path.join(FIX, "feed"));
const browser = await chromium.launch({ proxy: NO_INTERNET });
const newCtx = (opts) => browser.newContext({ isMobile: true, hasTouch: true, userAgent: IOS, deviceScaleFactor: FOTOS ? 2 : 1, ...opts }).then(async (c) => {
  await c.route((u) => !["localhost", "127.0.0.1"].includes(u.hostname), (r) => r.abort()); return c; });
const errs = [];
try {
  // Pessoa nova: CV pelo seletor, como no celular.
  const c0 = await newCtx({ viewport: { width: 390, height: 844 } });
  const p0 = await c0.newPage(); p0.on("pageerror", (e) => errs.push(e.message));
  await p0.goto(site.url); await p0.waitForSelector("#lp-pick");
  const [fc] = await Promise.all([p0.waitForEvent("filechooser"), p0.click("#lp-pick")]);
  await fc.setFiles(path.join(CVS, "ana-pt.txt"));
  await p0.waitForSelector(".fr", { timeout: 15000 }); await p0.waitForTimeout(1200);
  const state = await c0.storageState(); await c0.close();

  const settle = (pg) => pg.waitForFunction(() => document.querySelector("#main h1, .lp h1") && !document.querySelector("#main .sk-page"), null, { timeout: 15000 }).catch(() => {}).then(() => pg.waitForTimeout(500));
  const go = async (pg, h) => { await pg.evaluate((x) => { location.hash = x; }, h); await settle(pg); await pg.evaluate(() => scrollTo(0, 0)); };

  R.section("Nada sai para o lado (9 telas × 11 tamanhos)");
  const ctx = await newCtx({ viewport: { width: 390, height: 844 }, storageState: state, reducedMotion: "reduce" });
  const pg = await ctx.newPage(); pg.on("pageerror", (e) => errs.push(e.message));
  const land = await (await newCtx({ viewport: { width: 390, height: 844 } })).newPage();
  await land.goto(site.url); await land.waitForSelector("#lp-pick");
  await pg.goto(site.url + "#/dashboard"); await settle(pg);
  const tabIssues = [];
  for (const [name, w, h] of SIZES) {
    await pg.setViewportSize({ width: w, height: h }); await land.setViewportSize({ width: w, height: h }); await land.waitForTimeout(200);
    const bad = [];
    const lo = await land.evaluate(overflow); if (lo.length) bad.push(`página inicial: ${lo.slice(0, 3).join(" · ")}`);
    for (const s of SCREENS) {
      await go(pg, s);
      const o = await pg.evaluate(overflow); if (o.length) bad.push(`${s}: ${o.slice(0, 3).join(" · ")}`);
      if (FOTOS && ["#/dashboard", "#/account"].includes(s)) await pg.screenshot({ path: path.join(FOTOS, `depois-${w}x${h}-${s.slice(2)}.png`) });
    }
    R.check(!bad.length, `${name}: nada passa da borda${bad.length ? ": " + bad.slice(0, 4).join(" | ") : ""}`, "visual");
    const t = await pg.evaluate(tabs);
    if (t.shown && (t.touch || t.cut.length || t.names < 5)) tabIssues.push(`${name}: ${t.touch ? "rótulos se encostam " : ""}${t.cut.length ? `cortado: ${t.cut.join(", ")} ` : ""}${t.names < 5 ? "aba sem nome" : ""}`);
    if (w === 195) R.check(t.shown && t.labels === 0 && t.names === 5, `zoom 200%: abas só com ícone, e as 5 continuam com nome para o leitor de tela (${t.labels} rótulos visíveis, ${t.names} nomes)`, "visual");
  }
  R.check(!tabIssues.length, `abas de baixo: nenhum rótulo encosta no outro nem sai cortado de 270 a 820 px (abaixo disso, só o ícone)${tabIssues.length ? ": " + tabIssues.join(" | ") : ""}`, "visual");

  R.section("Início no iPhone SE (320×568), primeira visita");
  await pg.setViewportSize({ width: 320, height: 568 }); await go(pg, "#/dashboard");
  await pg.waitForSelector(".card.hero .btn", { timeout: 10000 });
  const fold = await pg.evaluate(() => {
    // O aviso de cópia (papel ios, persist.js) é medido à parte: sai da conta tirando o próprio aviso.
    const note = document.querySelector(".pv-note"); const noteH = note ? note.getBoundingClientRect().height : 0; note?.remove();
    const b = document.querySelector(".card.hero .btn").getBoundingClientRect();
    const tab = document.querySelector(".tabbar").getBoundingClientRect().top;
    return { bottom: Math.round(b.bottom), tab: Math.round(tab), note: Math.round(noteH), strip: !!document.querySelector(".today-strip"), hot: !!document.querySelector(".ts.hot"),
      sub: document.querySelector(".card.hero .sub")?.textContent || "" };
  });
  R.check(fold.bottom <= fold.tab, `o botão do próximo passo aparece na 1ª tela, acima da barra de baixo (fundo do botão em y=${fold.bottom}, barra em y=${fold.tab}${fold.note ? `; sem o aviso de cópia, de ${fold.note} px` : ""})`, "visual");
  R.check(!fold.strip && !fold.hot, "sem nenhuma candidatura ainda, nada de faixa “0 novas · 0 prontas · 0 sem resposta”", "visual");
  R.check(!/computador|extensão/i.test(fold.sub), `no celular, o 1º passo não fala de computador nem extensão (“${fold.sub.trim()}”)`, "visual");

  R.section("Deitado e tablet");
  await pg.setViewportSize({ width: 667, height: 375 }); await go(pg, "#/dashboard");
  const bars = await pg.evaluate(() => Math.round(document.querySelector(".topbar").getBoundingClientRect().height + document.querySelector(".tabbar").getBoundingClientRect().height));
  R.check(bars <= 100, `deitado (667×375): barras de cima e de baixo somam ${bars} px (eram 116; meta ≤ 100)`, "visual");
  await pg.setViewportSize({ width: 768, height: 1024 }); await go(pg, "#/dashboard");
  const two = await pg.evaluate(() => { const a = document.querySelector(".dash-main")?.getBoundingClientRect(), b = document.querySelector(".dash-side")?.getBoundingClientRect(); return a && b && b.left >= a.right && Math.abs(a.top - b.top) < 40; });
  R.check(two, "iPad em pé (768): o Início fica em duas colunas (próximo passo e vagas | semana)", "visual");
  const tabw = await pg.evaluate(() => { const l = [...document.querySelectorAll(".tabbar > *")].map((e) => e.getBoundingClientRect()); return Math.round(l.at(-1).right - l[0].left); });
  R.check(tabw <= 580, `iPad em pé: as abas ficam juntas no meio (${tabw} px de largura, não a tela toda)`, "visual");

  R.section("Meus dados");
  await pg.setViewportSize({ width: 320, height: 568 }); await go(pg, "#/account");
  const acc = await pg.evaluate(() => {
    const sp = [...document.querySelectorAll('input[name="theme"] + span')];
    const tops = sp.map((s) => Math.round(s.getBoundingClientRect().top));
    const cut = sp.filter((s) => s.scrollWidth > s.clientWidth + 1).map((s) => s.textContent);
    const save = document.querySelector("#gsave"), wipe = document.querySelector("#gwipe, #wipe");
    const cards = [...document.querySelectorAll("#main .card")];
    return { tops, cut, sameCard: !!(save && wipe && save.closest(".card") === wipe.closest(".card")), last: wipe && cards.at(-1) === wipe.closest(".card"), name: document.querySelector('input[name="theme"][value="auto"]')?.getAttribute("aria-label") || "" };
  });
  R.check(acc.tops.length === 3 && new Set(acc.tops).size === 1 && !acc.cut.length, `aparência: as 3 opções numa linha só em 320 px, sem nome cortado (topos ${acc.tops.join(", ")}${acc.cut.length ? `; cortado: ${acc.cut.join(", ")}` : ""})`, "visual");
  await pg.setViewportSize({ width: 280, height: 653 }); await go(pg, "#/account");
  const cut280 = await pg.evaluate(() => [...document.querySelectorAll('input[name="theme"] + span')].filter((s) => s.scrollWidth > s.clientWidth + 1).map((s) => s.textContent));
  R.check(!cut280.length, `aparência em 280 px: nenhum nome cortado${cut280.length ? `: ${cut280.join(", ")}` : ""}`, "visual");
  await pg.setViewportSize({ width: 320, height: 568 }); await go(pg, "#/account");
  R.check(/Automático/.test(acc.name) && /aparelho/.test(acc.name), `“Automático” diz ao leitor de tela que segue o aparelho (“${acc.name}”)`, "visual");
  R.check(!acc.sameCard && acc.last, "“Apagar” fica sozinho no último cartão, longe de “Criar senha”", "visual");
  await pg.click('input[name="theme"][value="dark"] + span');
  const dark = await pg.evaluate(() => ({ t: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor, meta: document.querySelector('meta[name="theme-color"]')?.content }));
  R.check(dark.t === "dark" && dark.bg === "rgb(15, 21, 18)" && dark.meta === "#0b1f15", `escuro: fundo quase preto (bom para tela OLED, sem borrão ao rolar) e barra do sistema na mesma cor (${dark.bg}, ${dark.meta})`, "visual");
  await pg.click('input[name="theme"][value="auto"] + span');

  R.section("Reduzir movimento");
  await go(pg, "#/dashboard"); await pg.waitForTimeout(300);
  const anim = await pg.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").map((a) => a.animationName || a.constructor.name));
  R.check(!anim.length, `com “reduzir movimento”, nada se mexe sozinho no Início${anim.length ? ": " + anim.join(", ") : ""}`, "visual");
  const ctxM = await newCtx({ viewport: { width: 390, height: 844 }, storageState: state, reducedMotion: "no-preference" });
  const pm = await ctxM.newPage(); await pm.goto(site.url + "#/dashboard"); await settle(pm);
  await pm.evaluate(() => { location.hash = "#/turbo"; }); await settle(pm);
  const pop = await pm.evaluate(() => document.querySelector(".tabbar .on svg") && getComputedStyle(document.querySelector(".tabbar .on svg")).animationName);
  R.check(pop === "tabpop", `sem a preferência, a aba que acabou de abrir dá um pulo curto (${pop})`, "visual");
  await ctxM.close();
  R.check(!errs.length, `sem erros no navegador${errs.length ? ": " + errs.slice(0, 3).join(" · ") : ""}`);
} catch (e) {
  R.check(false, `o teste quebrou: ${e.message}`);
} finally {
  await browser.close(); site.close(); cleanup();
}
process.exit(R.done());
