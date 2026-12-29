// iPhone (emulado no Chromium: viewport, UA do Safari, toque). O que o Chromium não mostra do Safari fica coberto por
// regra: campos com 16 px (o Safari dá zoom abaixo disso), folha de baixo dentro da tela, nada vazando de lado deitado.
// E o mais grave: o Safari apaga os dados do site em 7 dias sem uso. Aviso no Início, "Guardar cópia" pelo Compartilhar
// (Salvar em Arquivos), "Por quê?" (texto inteiro e como instalar), "Agora não", app instalado sem aviso, navegador do Instagram, e "Restaurar
// cópia" na página inicial (o app da Tela de Início abre vazio no iPhone). HEIC que o navegador não abre: mensagem certa.
// Uso: node test/e2e/m-ios.mjs
import fs from "node:fs";
import path from "node:path";
import { FIX, CVS, TMP, cleanup, reporter, openBrowser, startStatic, devices } from "./lib.mjs";

const R = reporter("iPhone: Safari, 7 dias, cópia, instalar, campos, folha, deitado");
const SE = devices["iPhone SE"], PRO = devices["iPhone 15 Pro Max"] || devices["iPhone 14 Pro Max"];
const INSTA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 312.0.0.32.112 (iPhone14,5; iOS 17_4; pt_BR)";
const shots = process.env.SHOTS; // pasta para fotos (opcional)

// Compartilhar do iPhone simulado: guarda o arquivo e devolve como se a pessoa tivesse tocado em "Salvar em Arquivos".
const fakeShare = () => {
  window.__shared = [];
  navigator.canShare = (d) => Boolean(d?.files?.length);
  navigator.share = async (d) => { window.__shared.push({ name: d.files[0].name, type: d.files[0].type, text: await d.files[0].text() }); };
};
// Campos visíveis com letra menor que 16 px (fora checkbox, radio, arquivo).
const smallFields = () => [...document.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]), select, textarea")]
  .filter((el) => { const r = el.getBoundingClientRect(); return r.width && r.height && !el.closest("[hidden]"); })
  .map((el) => [el.id || el.name || el.className || el.tagName, parseFloat(getComputedStyle(el).fontSize)]).filter(([, f]) => f < 16);
const overflowX = () => document.documentElement.scrollWidth - innerWidth;

async function withCv(B, site) {
  const pg = await B.page();
  await pg.goto(site.url); await pg.waitForSelector("#lp-pick");
  const [fc] = await Promise.all([pg.waitForEvent("filechooser"), pg.click("#lp-pick")]);
  await fc.setFiles(path.join(CVS, "ana-pt.txt"));
  await pg.waitForSelector(".fr", { timeout: 20000 });
  await pg.waitForFunction(() => { try { return Object.keys(localStorage).some((k) => /Ana|experience/.test(localStorage.getItem(k) || "")); } catch { return false; } }, null, { timeout: 20000 }).catch(() => {});
  await pg.waitForTimeout(1500);
  return pg;
}
const go = async (pg, h) => { await pg.evaluate((x) => { location.hash = x; }, h); await pg.waitForTimeout(1800); };

const site = await startStatic(path.join(FIX, "feed"));
let backupText = "";
try {
  // ---------- iPhone SE no Safari, sem instalar ----------
  {
    const B = await openBrowser({ device: SE });
    await B.ctx.addInitScript(fakeShare);
    const pg = await withCv(B, site);
    R.section("Campos: 16 px ou mais (sem zoom do Safari)");
    for (const h of ["#/dashboard", "#/search", "#/jobs", "#/pipeline", "#/turbo", "#/profile", "#/account", "#/help", "#/start/2"]) {
      await go(pg, h);
      const bad = await pg.evaluate(smallFields);
      R.check(!bad.length, `${h}: todo campo com 16 px ou mais${bad.length ? ": " + bad.slice(0, 5).map((x) => x.join(" ")).join(" · ") : ""}`, "ios");
    }
    R.section("Aviso dos 7 dias no Início");
    await go(pg, "#/dashboard");
    await pg.waitForSelector(".pv-note", { timeout: 8000 }).catch(() => {});
    const note = await pg.textContent(".pv-note").catch(() => "");
    R.check(/dados podem sumir/.test(note) && /Guardar cópia/.test(note) && /Agora não/.test(note), "iPhone com perfil: aviso curto (1 linha + Guardar cópia + Agora não)", "ios");
    R.check(!/—/.test(note), "sem travessão longo no aviso", "ios");
    const place = await pg.evaluate(() => { const n = document.querySelector(".pv-note"), h = document.querySelector(".card.hero"), b = h?.querySelector(".btn")?.getBoundingClientRect();
      return { h: Math.round(n.getBoundingClientRect().height), after: n.previousElementSibling === h, btn: Math.round(b?.bottom || 0), tab: Math.round(document.querySelector(".tabbar").getBoundingClientRect().top) }; });
    R.check(place.h <= 96, `aviso com até 96 px no iPhone SE (${place.h} px)`, "ios");
    R.check(place.after, "aviso logo depois do cartão do próximo passo", "ios");
    R.check(place.btn && place.btn <= place.tab, `o botão do próximo passo continua na 1ª tela (fundo em y=${place.btn}, barra em y=${place.tab})`, "ios");
    if (shots) await pg.screenshot({ path: path.join(shots, "se-aviso.png") });
    await pg.setViewportSize({ width: 667, height: 375 }); await pg.waitForTimeout(300);
    const land = await pg.$eval(".pv-note", (n) => Math.round(n.getBoundingClientRect().height));
    R.check(land <= 96, `deitado (667×375): aviso com até 96 px (${land} px)`, "ios");
    if (shots) await pg.screenshot({ path: path.join(shots, "se-aviso-deitado.png") });
    await pg.setViewportSize({ width: 375, height: 667 }); await pg.waitForTimeout(300);
    await pg.click("[data-pv=why]");
    await pg.waitForSelector("#modal:not([hidden]) .pv-steps", { timeout: 5000 }).catch(() => {});
    await pg.waitForTimeout(500); // a folha sobe com animação
    const steps = await pg.textContent("#modal-body").catch(() => "");
    R.check(/7 dias/.test(steps) && /Tela de Início/.test(steps), "Por quê?: o texto inteiro (7 dias, Tela de Início)", "ios");
    R.check(/Adicionar à Tela de Início/.test(steps) && /Restaurar cópia/.test(steps) && /cópia antes/i.test(steps), "Como instalar: cópia antes, Compartilhar › Adicionar à Tela de Início, restaurar depois", "ios");
    const box = await pg.$eval(".modal-box", (b) => { const r = b.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, vh: innerHeight }; });
    R.check(box.top >= 0 && box.bottom <= box.vh + 1, `folha de baixo inteira na tela (topo ${Math.round(box.top)}, fim ${Math.round(box.bottom)} de ${box.vh})`, "ios");
    if (shots) await pg.screenshot({ path: path.join(shots, "se-instalar.png") });
    await pg.click("[data-pv-modal=backup]");
    await pg.waitForFunction(() => window.__shared.length === 1, null, { timeout: 5000 }).catch(() => {});
    const sh = await pg.evaluate(() => window.__shared[0] || null);
    R.check(sh && /^stampwise-backup-\d{4}-\d\d-\d\d\.json$/.test(sh.name), `Guardar cópia abre o Compartilhar com o arquivo (${sh?.name})`, "ios");
    let bk = null; try { bk = JSON.parse(sh?.text || ""); } catch { /* inválido */ }
    R.check(bk?.profile && Array.isArray(bk.jobs) && /Ana/i.test(JSON.stringify(bk.profile)), "a cópia tem o perfil e as vagas", "ios");
    backupText = sh?.text || "";
    R.check(await pg.evaluate(() => Number(localStorage.getItem("sw-backup-at")) > 0), "a data da última cópia fica guardada", "ios");
    await pg.evaluate(() => { document.querySelector(".modal-close")?.click(); });
    await go(pg, "#/account"); await go(pg, "#/dashboard");
    R.check(!(await pg.$(".pv-note")), "depois da cópia, o aviso some (volta em 7 dias)", "ios");
    await go(pg, "#/account");
    R.check(/Última cópia: \d\d\/\d\d\/\d{4}\./.test(await pg.textContent("#bklast").catch(() => "")) && /7 dias/.test(await pg.textContent("#bklast").catch(() => "")), "Meus dados mostra a última cópia e o porquê", "ios");
    // Cópia antiga: o lembrete volta. "Agora não" cala por 3 dias, mesmo recarregando.
    await pg.evaluate(() => localStorage.setItem("sw-backup-at", String(Date.now() - 9 * 864e5)));
    await go(pg, "#/dashboard");
    await pg.waitForSelector(".pv-note", { timeout: 8000 }).catch(() => {});
    R.check(/Última cópia: \d\d\/\d\d\. Guarde outra/.test(await pg.textContent(".pv-note").catch(() => "")), "cópia de 9 dias atrás: lembrete com a data", "ios");
    await pg.click("[data-pv=later]");
    await pg.reload(); await pg.waitForTimeout(2500); await go(pg, "#/dashboard");
    R.check(!(await pg.$(".pv-note")), "Agora não: o aviso não volta ao recarregar", "ios");
    R.section("Folha de baixo e deitado");
    await pg.setViewportSize({ width: 667, height: 375 });
    for (const h of ["#/dashboard", "#/search", "#/profile"]) { await go(pg, h); const o = await pg.evaluate(overflowX); R.check(o <= 1, `${h} deitado (667×375): nada vaza de lado (${o} px)`, "ios"); }
    R.check(!B.errs.length, `sem erros no navegador${B.errs.length ? ": " + B.errs.slice(0, 3).join(" · ") : ""}`);
    await B.close();
  }

  // ---------- app instalado (Tela de Início): abre vazio, restaura a cópia, sem aviso ----------
  {
    const B = await openBrowser({ device: PRO });
    await B.ctx.addInitScript(() => { Object.defineProperty(navigator, "standalone", { value: true, configurable: true }); });
    const pg = await B.page();
    await pg.goto(site.url); await pg.waitForSelector("#lp-pick");
    R.section("App da Tela de Início: Restaurar cópia");
    const acc = await pg.getAttribute("#lp-restore", "accept").catch(() => "");
    R.check(/\.json/.test(acc || ""), `a página inicial aceita a cópia (.json) no seletor do iPhone (${acc})`, "ios");
    const f = path.join(TMP, "stampwise-backup.json"); fs.writeFileSync(f, backupText || "{}");
    pg.on("dialog", (d) => d.accept()); // "Abrir o backup …? Só continue se foi você que escolheu este arquivo."
    const [fc] = await Promise.all([pg.waitForEvent("filechooser"), pg.click("label[for=lp-restore]")]);
    await fc.setFiles(f);
    await pg.waitForFunction(() => location.hash.startsWith("#/dashboard") && document.querySelector("#main"), null, { timeout: 15000 }).catch(() => {});
    await pg.waitForTimeout(1500);
    const prof = await pg.evaluate(() => JSON.stringify(Object.values(localStorage)).includes("Ana"));
    R.check(prof, "Restaurar cópia traz o perfil de volta", "ios");
    R.check(!/7 dias/.test(await pg.textContent("#main").catch(() => "")), "instalado: sem aviso dos 7 dias", "ios");
    R.check(!(await pg.$(".pv-note")), "acabou de restaurar a cópia: nenhum lembrete de cópia", "ios");
    if (shots) await pg.screenshot({ path: path.join(shots, "pro-restaurado.png") });
    R.check(!B.errs.length, `sem erros no navegador${B.errs.length ? ": " + B.errs.slice(0, 3).join(" · ") : ""}`);
    await B.close();
  }

  // ---------- navegador do Instagram ----------
  {
    const B = await openBrowser({ device: { ...SE, userAgent: INSTA } });
    const pg = await B.page();
    await pg.goto(site.url); await pg.waitForSelector("#lp-pick");
    await pg.waitForSelector(".pv-inapp", { timeout: 5000 }).catch(() => {});
    R.section("Navegador do Instagram");
    R.check(/Instagram/.test(await pg.textContent(".pv-inapp").catch(() => "")) && /Abrir no Safari/.test(await pg.textContent(".pv-inapp").catch(() => "")), "página inicial: manda abrir no Safari antes de montar o perfil", "ios");
    if (shots) await pg.screenshot({ path: path.join(shots, "insta-landing.png") });
    R.section("Foto HEIC que o navegador não abre");
    const heic = path.join(TMP, "IMG_0001.HEIC");
    fs.writeFileSync(heic, Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic"), Buffer.alloc(64)]));
    const [fc] = await Promise.all([pg.waitForEvent("filechooser"), pg.click("#lp-pick")]);
    await fc.setFiles(heic);
    await pg.waitForFunction(() => /Fototeca/.test(document.body.innerText) || window.__toasts.some((t) => /Fototeca/.test(t.text)), null, { timeout: 15000 }).catch(() => {});
    const said = await pg.evaluate(() => document.body.innerText + " " + window.__toasts.map((t) => t.text).join(" "));
    R.check(/Fototeca/.test(said) && !/TypeError|undefined/.test(said), "HEIC que o Chromium não abre: explica o caminho pela Fototeca", "ios");
    // Safari 17+ abre HEIC: simula um navegador que decodifica (createImageBitmap) e confere que vira JPEG e segue para o leitor de fotos.
    const conv = await pg.evaluate(async () => {
      const orig = window.createImageBitmap;
      window.createImageBitmap = (src, o) => { const c = document.createElement("canvas"); c.width = 40; c.height = 20; return orig(src.type === "image/heic" ? c : src, o); };
      const m = await import(new URL("cv-file.js", location.href).href);
      const f = new File([new Uint8Array([0, 0, 0, 24, ...new TextEncoder().encode("ftypheic"), 0, 0, 0, 0])], "IMG_0002.HEIC", { type: "image/heic" });
      try { await m.readCvFile(f, { ocr: false }); return "lido"; } catch (e) { return e.code; } finally { window.createImageBitmap = orig; }
    });
    R.check(conv === "ocr_unavailable", `HEIC num navegador que abre HEIC: vira JPEG e vai para o leitor de fotos (${conv})`, "ios");
    await B.close();
  }
} catch (e) {
  R.check(false, `erro inesperado: ${e.stack || e}`);
} finally {
  site.close(); cleanup();
}
process.exit(R.done());
