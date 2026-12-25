// Celular: ver, ajustar e compartilhar o CV e a carta (papel cv, rodada 7).
// - Perfil no iPhone SE: formulário na 1ª tela, aba ativa à vista, experiências que abrem e fecham, Início e Fim
//   lado a lado, campos que crescem, teclado e preenchimento certos, remover com "Desfazer".
// - cv.html (Ver CV / Carta em PDF): legível no celular, barra com Voltar e PDF, aceite dos termos nunca marcado,
//   PDF de verdade (o mesmo do app) no modelo escolhido, Compartilhar com arquivo (Web Share) e trava do português.
// Uso: node test/e2e/m-cv.mjs   (FOTOS=<pasta> guarda as fotos)
import fs from "node:fs";
import path from "node:path";
import { reporter, cleanup, startStatic, openBrowser } from "./lib.mjs";

const R = reporter("Celular: CV e carta");
const FOTOS = process.env.FOTOS || "";
if (FOTOS) fs.mkdirSync(FOTOS, { recursive: true });
const shot = (pg, name, full = false) => (FOTOS ? pg.screenshot({ path: path.join(FOTOS, `${name}.png`), fullPage: full }) : null);
const site = await startStatic();

// Convidado com perfil de exemplo (3 experiências) e uma candidatura pronta.
async function setup(pg, { exp = null } = {}) {
  await pg.goto(site.url); await pg.waitForSelector(".hero");
  return pg.evaluate(async (exp) => {
    const L = await import("./local-api.js"); L.startGuest();
    const { SAMPLE_PROFILE } = await import("./sample-profile.js");
    const p = structuredClone(SAMPLE_PROFILE); if (exp) p.experience = exp;
    await L.localApi("/api/profile", { method: "PUT", body: p });
    localStorage.setItem("jp-started", "1");
    const j = await L.localApi("/api/jobs", { method: "POST", body: { title: "Barista", company: "Bean Co", description: "Barista role in Dublin. Coffee, customer service, cash handling, teamwork. Full-time and part-time shifts." } });
    const a = await L.localApi(`/api/jobs/${j.id}/prepare`, { method: "POST" });
    return { id: a.id, nExp: p.experience.length };
  }, exp);
}

// ---------- perfil no iPhone SE ----------
{
  const b = await openBrowser({ device: "iPhone SE" }); const pg = await b.page();
  try {
    const { nExp } = await setup(pg);
    R.section("Perfil no iPhone SE (320 px)");
    await pg.goto(site.url + "#/profile/exp"); await pg.reload(); await pg.waitForSelector("#pform details.xp"); await pg.waitForTimeout(400);
    await shot(pg, "perfil-exp", true);
    const m = await pg.evaluate(() => ({
      sw: document.documentElement.scrollWidth, w: innerWidth, h: innerHeight,
      formY: Math.round(document.querySelector("#pform").getBoundingClientRect().top + scrollY),
      tab: (() => { const t = document.querySelector(".tabs"), o = t.querySelector(".on"), a = t.getBoundingClientRect(), r = o.getBoundingClientRect(); return r.left >= a.left - 1 && r.right <= a.right + 1; })(),
      cards: document.querySelectorAll("#pform details.xp").length, open: document.querySelectorAll("#pform details.xp[open]").length,
      sum: document.querySelector("#pform details.xp summary")?.textContent.replace(/\s+/g, " ").trim(),
    }));
    R.check(m.sw <= m.w, `sem rolagem para o lado (${m.sw} px em ${m.w})`, "cv");
    R.check(m.formY < m.h - 120, `o formulário começa na 1ª tela (y=${m.formY}, tela ${m.h}; antes: 570)`, "cv");
    R.check(m.tab, "a aba ativa aparece inteira na faixa de abas", "cv");
    R.check(m.cards === nExp && m.open === 0, `${nExp} experiências como cartões fechados (${m.cards}, abertos ${m.open}): “${(m.sum || "").slice(0, 70)}”`, "cv");
    await pg.click("#pform details.xp >> nth=0 >> summary"); await pg.waitForTimeout(200);
    const o = await pg.evaluate(() => {
      const d = document.querySelector("#pform details.xp[open]"); if (!d) return null;
      const s = d.querySelector('[data-bind$=".start"]').getBoundingClientRect(), e = d.querySelector('[data-bind$=".end"]').getBoundingClientRect();
      const ta = [...d.querySelectorAll("textarea")].map((t) => t.scrollHeight - t.clientHeight);
      return { row: Math.abs(s.top - e.top) < 2 && e.left > s.right, clip: Math.max(...ta) };
    });
    R.check(Boolean(o), "tocar no cartão abre a experiência", "cv");
    R.check(o?.row, "Início e Fim lado a lado", "cv");
    R.check(o && o.clip <= 2, `“O que está no CV” mostra tudo, sem cortar (sobra ${o?.clip} px)`, "cv");
    await shot(pg, "perfil-exp-aberta");
    // Digitar o cargo muda o título do cartão.
    await pg.fill("#pform details.xp[open] [data-bind$='.role']", "Head Barista");
    R.check(/Head Barista/.test(await pg.textContent("#pform details.xp[open] > summary")), "o cartão mostra o cargo enquanto a pessoa digita", "cv");
    // Remover sem caixa do navegador, com Desfazer.
    let dialog = false; pg.on("dialog", (d) => { dialog = true; d.dismiss(); });
    await pg.click("#pform details.xp[open] [data-del]"); await pg.waitForTimeout(500);
    const after = await pg.$$eval("#pform details.xp", (x) => x.length);
    R.check(!dialog && after === nExp - 1, `remover tira na hora, sem confirm() (${after} de ${nExp})`, "cv");
    await pg.click("#toast .toast-act"); await pg.waitForTimeout(1500); // espera o salvamento automático (0,7 s)
    const back = await pg.$$eval("#pform details.xp", (x) => x.length);
    const role = await pg.evaluate(async () => (await (await import("./local-api.js")).localApi("/api/profile")).experience[0]?.role);
    R.check(back === nExp && role === "Head Barista", `“Desfazer” devolve a experiência no mesmo lugar (${back}, 1ª: ${role})`, "cv");
    // Adicionar: o novo cartão já vem aberto e com o cursor no cargo.
    await pg.click("[data-add=experience]"); await pg.waitForTimeout(600);
    const add = await pg.evaluate(() => { const ds = [...document.querySelectorAll("#pform details.xp")], last = ds.at(-1); return { open: last?.open, focus: document.activeElement?.dataset?.bind || "" }; });
    R.check(add.open && /\.role$/.test(add.focus), `nova experiência aberta e com foco no cargo (${add.focus})`, "cv");
    // Dados: teclado e preenchimento do aparelho.
    await pg.goto(site.url + "#/profile/base"); await pg.waitForSelector("[data-bind='personal.email']");
    const at = await pg.evaluate(() => Object.fromEntries(["personal.name", "personal.email", "personal.phone", "personal.linkedin"].map((k) => { const e = document.querySelector(`[data-bind="${k}"]`); return [k, `${e.type}/${e.autocomplete}/${e.inputMode}`]; })));
    R.check(at["personal.name"].includes("/name/") && at["personal.email"].startsWith("email/email") && at["personal.phone"].startsWith("tel/tel") && at["personal.linkedin"].endsWith("/url"), `teclado e preenchimento certos: ${JSON.stringify(at)}`, "cv");
    const mini = await pg.textContent(".pmini").catch(() => "");
    R.check(/Nota do perfil/.test(mini) && !(await pg.$(".pscore")), "nota do perfil numa linha (cartão compacto)", "cv");
    await shot(pg, "perfil-base");
    await pg.goto(site.url + "#/profile/import"); await pg.waitForSelector("#cvfile", { state: "attached" });
    const imp = (await pg.textContent("#pform")).replace(/\s+/g, " ");
    R.check(!/arraste/i.test(imp) && /foto/i.test(imp) && /não sai dele/.test(imp), "Importar CV no celular fala de foto e Drive, não de arrastar", "cv");
  } catch (e) { R.check(false, `perfil: ${e.message.split("\n")[0]}`, "cv"); }
  R.check(!b.errs.length, `perfil sem erros no navegador${b.errs.length ? ": " + b.errs.slice(0, 3).join(" · ") : ""}`, "cv");
  await b.close();
}

// ---------- perfil num celular barato (CPU 6x mais lenta): abrir não trava a tela ----------
{
  const b = await openBrowser({ device: "iPhone SE" }); const pg = await b.page();
  try {
    await setup(pg);
    R.section("Perfil com CPU 6x mais lenta");
    await pg.goto(site.url + "#/dashboard"); await pg.reload(); await pg.waitForSelector("main"); await pg.waitForTimeout(2500);
    const cdp = await pg.context().newCDPSession(pg); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
    await pg.evaluate(() => { window.__lt = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push(Math.round(e.duration)))).observe({ type: "longtask" }); });
    const open = async (h) => { await pg.evaluate(() => (window.__lt.length = 0)); await pg.evaluate((h) => { location.hash = h; }, h); await pg.waitForSelector("#pform"); await pg.waitForTimeout(2500); return Math.max(0, ...(await pg.evaluate(() => window.__lt))); };
    const cold = await open("#/profile/base");
    // 1ª vez inclui carregar o módulo da tela; a margem cobre máquina de CI mais lenta.
    R.check(cold <= 100, `1ª abertura do Perfil: maior tarefa ${cold} ms (meta ≤ 100; antes: 485 ms)`, "cv");
    const n = await pg.textContent("#pscore-n");
    const ref = await pg.evaluate(async () => { const [r, L] = await Promise.all([import("./review.js"), import("./local-api.js")]); const p = await L.localApi("/api/profile"); return Math.round(r.reviewCV({ profile: p }).score); });
    R.check(/^\d+$/.test(n.trim()) && Math.abs(+n - ref) <= 0, `a nota chega do cálculo em paralelo e bate com a avaliação (${n.trim()} = ${ref})`, "cv");
    await pg.evaluate(() => { location.hash = "#/dashboard"; }); await pg.waitForTimeout(2000);
    const exp = await open("#/profile/exp");
    R.check(exp <= 100, `abrir Experiências de novo: maior tarefa ${exp} ms (antes: 329 ms)`, "cv");
    const rv = await open("#/profile/review");
    R.check(rv <= 100 && await pg.$(".revbars"), `aba Nota do perfil: maior tarefa ${rv} ms, com a avaliação completa na tela`, "cv");
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  } catch (e) { R.check(false, `celular barato: ${e.message.split("\n")[0]}`, "cv"); }
  R.check(!b.errs.length, `celular barato sem erros${b.errs.length ? ": " + b.errs.slice(0, 3).join(" · ") : ""}`, "cv");
  await b.close();
}

// ---------- cv.html no celular ----------
async function docChecks(device, label, { share = false } = {}) {
  const b = await openBrowser({ device }); const pg = await b.page();
  if (share) await b.ctx.addInitScript(() => {
    window.__shared = [];
    navigator.canShare = (d) => Boolean(d?.files?.length);
    navigator.share = async (d) => { window.__shared.push({ n: d.files.length, name: d.files[0]?.name, type: d.files[0]?.type, head: await d.files[0].slice(0, 5).text() }); };
  });
  try {
    const { id } = await setup(pg);
    R.section(`cv.html no ${label}`);
    for (const kind of ["cv", "letter"]) {
      await pg.goto(site.url + `cv.html?id=${id}&kind=${kind}`); await pg.waitForSelector(".swbar .row");
      const m = await pg.evaluate(() => ({ vp: document.querySelector("meta[name=viewport]")?.content || "", sw: document.documentElement.scrollWidth, w: innerWidth, fs: parseFloat(getComputedStyle(document.querySelector("p, li") || document.body).fontSize), bar: getComputedStyle(document.querySelector(".swbar")).position, terms: document.querySelector("#sw-terms")?.checked }));
      R.check(/width=device-width/.test(m.vp) && m.sw <= m.w, `${kind}: cabe na tela (${m.sw} px em ${m.w}; antes: 980)`, "cv");
      R.check(m.fs >= 15, `${kind}: texto legível (${m.fs} px; antes: ~6 px na tela)`, "cv");
      R.check(m.bar === "fixed", `${kind}: barra fixa embaixo`, "cv");
      R.check(m.terms === false, `${kind}: aceite dos termos aparece e nunca vem marcado`, "cv");
      await shot(pg, `${label}-${kind}`);
      const btn = share ? "#sw-share" : "#sw-dl";
      // Sem aceite: não sai nada.
      let dl = null; const onDl = (d) => (dl = d); pg.on("download", onDl);
      await pg.click(btn); await pg.waitForTimeout(400);
      R.check(!dl && !(await pg.evaluate(() => window.__shared?.length)) && /termos/.test(await pg.textContent("#sw-msg")), `${kind}: sem o aceite, o PDF não sai e a barra diz por quê`, "cv");
      await pg.check("#sw-terms");
      if (share) {
        await pg.click(btn); await pg.waitForTimeout(400);
        const s = await pg.evaluate(() => window.__shared.at(-1));
        R.check(s?.n === 1 && s.type === "application/pdf" && s.head === "%PDF-" && s.name.endsWith(kind === "cv" ? "_CV.pdf" : "_Cover_Letter.pdf"), `${kind}: Compartilhar PDF manda o arquivo (${JSON.stringify(s)})`, "cv");
        await pg.evaluate(() => (window.__shared.length = 0));
      } else {
        const [d] = await Promise.all([pg.waitForEvent("download", { timeout: 5000 }).catch(() => null), pg.click(btn)]);
        const head = d ? fs.readFileSync(await d.path()).subarray(0, 5).toString() : "";
        R.check(head === "%PDF-" && d.suggestedFilename().endsWith(kind === "cv" ? "_CV.pdf" : "_Cover_Letter.pdf"), `${kind}: Baixar PDF entrega o PDF de verdade (${d?.suggestedFilename() || "nada"})`, "cv");
      }
      pg.off("download", onDl);
      await pg.evaluate(() => localStorage.removeItem("jp-terms:guest"));
    }
    // Modelo escolhido: marcado na barra e usado no PDF.
    await pg.goto(site.url + `cv.html?id=${id}&kind=cv&template=clean`); await pg.waitForSelector(".swbar .row");
    R.check((await pg.getAttribute(".toolbar [data-tpl=clean]", "aria-pressed")) === "true", "modelo escolhido aparece marcado", "cv");
    R.check(!(await pg.isVisible(".toolbar button:not([data-tpl])")), "no celular, o “Salvar PDF” da impressão some (fica o PDF de verdade)", "cv");
    // Trava: CV com português não sai em PDF, nem pela barra.
    await pg.evaluate(async (id) => {
      const L = await import("./local-api.js"); const a = await L.localApi(`/api/applications/${id}`);
      a.cv_data.experience[0].bullets = ["Atendimento ao cliente e vendas na empresa, com trabalho em equipe"];
      await L.localApi(`/api/applications/${id}`, { method: "PATCH", body: { cv_data: a.cv_data } });
    }, id);
    await pg.goto(site.url + `cv.html?id=${id}&kind=cv`); await pg.waitForSelector(".swbar .msg");
    const blk = await pg.evaluate(() => ({ msg: document.querySelector(".swbar .msg").textContent, pdf: Boolean(document.querySelector("#sw-dl, #sw-share")), back: document.querySelector(".swbar a.back")?.getAttribute("href") }));
    R.check(/português/.test(blk.msg) && !blk.pdf && /#\/pipeline\/\d+/.test(blk.back), `CV com português: sem botão de PDF, com aviso e caminho de volta (“${blk.msg.slice(0, 70)}”)`, "cv");
    await shot(pg, `${label}-bloqueado`);
  } catch (e) { R.check(false, `${label}: ${e.message.split("\n")[0]}`, "cv"); }
  R.check(!b.errs.length, `${label} sem erros no navegador${b.errs.length ? ": " + b.errs.slice(0, 3).join(" · ") : ""}`, "cv");
  await b.close();
}
await docChecks("iPhone SE", "iPhone SE");
await docChecks("Pixel 7", "Pixel 7", { share: true });

// ---------- computador: a barra de modelos baixa o PDF de verdade ----------
{
  const b = await openBrowser(); const pg = await b.page();
  try {
    const { id } = await setup(pg);
    R.section("cv.html no computador");
    await pg.evaluate(() => localStorage.setItem("jp-terms:guest", new Date().toISOString()));
    await pg.goto(site.url + `cv.html?id=${id}&kind=cv&template=classic`); await pg.waitForSelector(".swbar", { state: "attached" }); await pg.waitForTimeout(500);
    await pg.evaluate(() => { window.__printed = 0; window.print = () => window.__printed++; });
    R.check(!(await pg.isVisible(".swbar")), "no computador, sem barra extra quando já há a barra de modelos", "cv");
    const label = (await pg.textContent(".toolbar button:not([data-tpl])")).trim();
    const [d] = await Promise.all([pg.waitForEvent("download", { timeout: 5000 }).catch(() => null), pg.click(".toolbar button:not([data-tpl])")]);
    R.check(label === "Baixar PDF" && d && !(await pg.evaluate(() => window.__printed)), `“${label}” baixa o PDF (${d?.suggestedFilename() || "nada"}) em vez de imprimir`, "cv");
    R.check(/PDF baixado/.test(await pg.textContent(".swbar").catch(() => "")) && await pg.isVisible(".swbar"), "depois de baixar, a confirmação aparece", "cv");
  } catch (e) { R.check(false, `computador: ${e.message.split("\n")[0]}`, "cv"); }
  R.check(!b.errs.length, `computador sem erros${b.errs.length ? ": " + b.errs.slice(0, 3).join(" · ") : ""}`, "cv");
  await b.close();
}
site.close(); cleanup();
process.exit(R.done());
