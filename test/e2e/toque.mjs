// Alvos de toque no celular (QA-20): em 390×844, todo botão, link, campo e caixa das telas principais tem pelo menos
// 44×44 px de área (conta o rótulo em volta e o ::after invisível). E o "×" dos chips do perfil tem "Desfazer".
import path from "node:path";
import { FIX, CVS, cleanup, reporter, openBrowser, startStatic } from "./lib.mjs";

const R = reporter("Toque no celular: área mínima de 44×44 px");
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" };
// Mede no navegador: devolve os alvos visíveis menores que 44 px (largura ou altura).
const small = () => {
  const px = (v) => (v && v.endsWith("px") ? parseFloat(v) : 0);
  const out = [];
  for (const el of document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button]')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || el.disabled || el.matches(".skip") || el.closest("[hidden]") || getComputedStyle(el).visibility === "hidden") continue;
    // Link no meio do texto: a regra de alvo (WCAG 2.5.8) não vale para texto corrido.
    if (el.tagName === "A" && getComputedStyle(el).display === "inline" && /^(P|LI|SPAN|SMALL|TD|LABEL)$/.test(el.parentElement.tagName)
      && el.parentElement.textContent.trim().length > el.textContent.trim().length + 3) continue;
    let w = r.width, h = r.height;
    const lab = el.closest("label") || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`));
    if (lab && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) { const l = lab.getBoundingClientRect(); w = Math.max(w, l.width); h = Math.max(h, l.height); }
    const a = getComputedStyle(el, "::after");
    if (a.content !== "none" && a.position === "absolute") { w = Math.max(w, r.width - px(a.left) - px(a.right)); h = Math.max(h, r.height - px(a.top) - px(a.bottom)); }
    if (w < 43.5 || h < 43.5) out.push(`${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.split(" ")[0] : ""} ${Math.round(w)}×${Math.round(h)} “${(el.getAttribute("aria-label") || el.textContent || el.placeholder || el.type || "").trim().slice(0, 30)}”`);
  }
  return out;
};

const site = await startStatic(path.join(FIX, "feed"));
const B = await openBrowser({ device: PHONE });
try {
  const pg = await B.page();
  await pg.goto(site.url); await pg.waitForSelector("#lp-pick");
  const [fc] = await Promise.all([pg.waitForEvent("filechooser"), pg.click("#lp-pick")]);
  await fc.setFiles(path.join(CVS, "ana-pt.txt"));
  await pg.waitForSelector(".fr", { timeout: 15000 });
  R.section("Área de toque por tela");
  for (const h of ["#/novo", "#/dashboard", "#/search", "#/jobs", "#/pipeline", "#/turbo", "#/profile", "#/account", "#/help"]) {
    await pg.evaluate((x) => { location.hash = x; }, h);
    await pg.waitForTimeout(2500);
    const bad = await pg.evaluate(small);
    R.check(!bad.length, `${h}: todos os alvos com 44×44 px ou mais${bad.length ? ": " + bad.slice(0, 6).join(" · ") : ""}`, "design");
  }
  R.section("Chips do perfil: toque perto do × e Desfazer");
  await pg.evaluate(() => { location.hash = "#/profile"; }); await pg.waitForSelector("[data-chips] [data-rm]");
  const box = await pg.$("[data-chips] [data-rm]");
  const chips = await box.evaluate((b) => b.closest("[data-chips]").dataset.chips);
  const count = () => pg.$$eval(`[data-chips="${chips}"] [data-rm]`, (x) => x.length);
  const before = await count();
  await box.scrollIntoViewIfNeeded();
  const near = await box.evaluate((b) => { const r = b.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2 + 14)?.closest("[data-rm]") === b; });
  R.check(near, "um toque 14 px abaixo do centro do × ainda acerta o botão", "design");
  await box.tap();
  await pg.waitForSelector("#toast .toast-act", { timeout: 5000 });
  await pg.waitForFunction(([c, n]) => document.querySelectorAll(`[data-chips="${c}"] [data-rm]`).length === n, [chips, before - 1], { timeout: 5000 }).catch(() => {});
  R.check((await count()) === before - 1 && /Desfazer/.test(await pg.textContent("#toast")), "apagar um chip mostra “Removido · Desfazer”", "design");
  await pg.click("#toast .toast-act"); await pg.waitForTimeout(600);
  R.check((await count()) === before, "Desfazer põe o chip de volta", "design");
  R.check(!B.errs.length, `sem erros no navegador${B.errs.length ? ": " + B.errs.slice(0, 3).join(" · ") : ""}`);
} catch (e) {
  R.check(false, `erro: ${e.stack || e}`, "design");
} finally { await B.close(); site.close(); cleanup(); }
process.exit(R.done());
