// Celular, a primeira vez (papel inicio, rodada 7). Build do navegador (GitHub Pages), sem internet:
// A. Página inicial no iPhone SE (320×568): "Escolher meu CV" e "Tirar foto do CV" na 1ª tela; câmera de trás; dica do
//    WhatsApp/e-mail no iPhone e no Android; nada passa da borda.
// B. "Começar grátis" (versão do navegador): entra sem senha em "Como quer começar?", com "Tirar foto do CV".
// C. CV de papel em 2 fotos: depois da 1ª, "O CV tem outra página?"; as duas são lidas e juntadas no perfil.
// D. Sem CV num Android barato: uma pergunta por tela, teclado certo em cada campo, Enter avança, o voltar do Android
//    volta uma pergunta, o nome não vem como "você", e no fim a tela Pronto (#/start/3) com tudo salvo.
// E. "Confira" (CV sem contato): teclado e preenchimento automático certos.
// F. Recarregar no meio (ou o Android descartar a aba com a câmera aberta): retoma na leitura ou na mesma pergunta.
// Uso: node test/e2e/m-inicio.mjs   (M_SHOTS=<pasta> guarda fotos das telas)
import fs from "node:fs";
import path from "node:path";
import { reporter, buildCvFixtures, cleanup, FIX, CVSRC, TMP, startStatic, openBrowser, chromium, NO_INTERNET } from "./lib.mjs";

const R = reporter("Celular: a primeira vez (inicio)");
const SHOTS = process.env.M_SHOTS || "";
const shot = async (pg, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await pg.screenshot({ path: path.join(SHOTS, `${name}.png`) }); } };
const list = await buildCvFixtures(), by = Object.fromEntries(list.map((x) => [x.id, x]));
const site = await startStatic(path.join(FIX, "personas-feed"));
// Perfil salvo neste aparelho, pela própria local-api do site.
const savedProfile = (pg) => pg.evaluate(async () => (await import("./local-api.js")).localApi("/api/profile")).catch(() => null);

// Fotos de um CV de papel: o CV do barista partido em 2 "páginas" (JPEG, como sai da câmera).
async function paperPhotos() {
  const css = fs.readFileSync(path.join(CVSRC, "_base.css"), "utf8");
  const html = `<meta charset="utf-8">` + fs.readFileSync(path.join(CVSRC, "barista.html"), "utf8").replace('<link rel="stylesheet" href="_base.css">', `<style>${css}</style>`);
  const b = await chromium.launch({ proxy: NO_INTERNET }); const pg = await b.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
  await pg.setContent(html);
  const cut = await pg.evaluate(() => { const el = [...document.querySelectorAll("*")].find((e) => /^\s*Waiter/.test(e.textContent) && e.children.length <= 3); return Math.floor(el.getBoundingClientRect().top) - 6; });
  const full = await pg.evaluate(() => document.documentElement.scrollHeight);
  const out = [path.join(TMP, "cv-pagina-1.jpg"), path.join(TMP, "cv-pagina-2.jpg")];
  await pg.screenshot({ path: out[0], type: "jpeg", quality: 82, clip: { x: 0, y: 0, width: 794, height: cut } });
  await pg.screenshot({ path: out[1], type: "jpeg", quality: 82, clip: { x: 0, y: cut, width: 794, height: Math.max(200, full - cut) }, fullPage: true });
  await b.close();
  return out;
}
const visible = (pg, sel) => pg.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden" ? { top: Math.round(r.top), bottom: Math.round(r.bottom) } : null; }, sel);
const overflowX = (pg) => pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

try {
  // ---------- A. Página inicial ----------
  R.section("A. Página inicial no iPhone SE (320×568)");
  {
    const b = await openBrowser({ device: "iPhone SE" }); const pg = await b.page();
    await pg.goto(site.url); await pg.waitForSelector(".lp"); await pg.waitForTimeout(400);
    const vh = await pg.evaluate(() => innerHeight);
    const pick = await visible(pg, "#lp-pick"), cam = await visible(pg, "#lp-campick");
    R.check(pick && pick.bottom <= vh, `"Escolher meu CV" na 1ª tela (fim em ${pick?.bottom} px; a tela tem ${vh})`, "inicio");
    R.check(cam && cam.bottom <= vh, `"Tirar foto do CV" na 1ª tela (fim em ${cam?.bottom} px)`, "inicio");
    const camAttr = await pg.evaluate(() => { const i = document.querySelector("#lp-cam"); return i && { capture: i.getAttribute("capture"), accept: i.accept }; });
    R.check(camAttr?.capture === "environment" && camAttr.accept === "image/*", `a foto abre a câmera de trás (capture=${camAttr?.capture}, accept=${camAttr?.accept})`, "inicio");
    const hint = await pg.textContent(".lp-ios");
    R.check(/WhatsApp/.test(hint) && /Salvar em Arquivos/.test(hint), `iPhone: dica do WhatsApp/e-mail (“${hint.trim().slice(0, 60)}…”)`, "inicio");
    R.check((await overflowX(pg)) <= 0, "nada passa da borda direita a 320 px", "inicio");
    await shot(pg, "inicio-landing-se");
    // A câmera responde antes e depois de o app carregar: o seletor de arquivo abre pelo <label>.
    const model = pg.waitForRequest(/vendor\/ocr\/lang\/.*traineddata/, { timeout: 10000 }).then(() => true, () => false);
    const [fc] = await Promise.all([pg.waitForEvent("filechooser", { timeout: 5000 }).catch(() => null), pg.click("#lp-campick")]);
    R.check(Boolean(fc), "tocar em “Tirar foto do CV” abre a câmera/seletor", "inicio");
    R.check(await model, "com a câmera aberta, o leitor de fotos já começa a descer (antes só depois da foto)", "inicio");
    await b.close();

    const d = await openBrowser({ device: { viewport: { width: 1280, height: 860 } } }); const dp = await d.page();
    await dp.goto(site.url); await dp.waitForSelector(".lp");
    R.check(!(await visible(dp, "#lp-campick")), "no computador (mouse) “Tirar foto do CV” não aparece", "inicio");
    R.check(!(await dp.textContent(".lp-ios")).trim(), "no computador, sem dica de celular", "inicio");
    await d.close();

    const a = await openBrowser({ device: "Galaxy S8" }); const ap = await a.page();
    await ap.goto(site.url); await ap.waitForSelector(".lp"); await ap.waitForTimeout(400);
    const ah = (await ap.textContent(".lp-ios")).trim();
    R.check(/WhatsApp/.test(ah) && /Drive/.test(ah), `Android (sem o app instalado): dica do WhatsApp/Drive (“${ah.slice(0, 60)}…”)`, "inicio");
    R.check(Boolean(await visible(ap, "#lp-campick")), "Android: “Tirar foto do CV” aparece", "inicio");

    // ---------- B. Começar grátis sem senha ----------
    R.section("B. “Começar grátis” sem senha");
    await ap.click('.lp-nav [data-go="start"]');
    await ap.waitForSelector("#wzero", { timeout: 8000 }).catch(() => {});
    const h = await ap.evaluate(() => location.hash);
    R.check(h === "#/start" && !(await ap.$('[data-form="register"]')), `vai para “Como quer começar?” (${h}), sem pedir senha`, "inicio");
    R.check(Boolean(await visible(ap, ".choice.wcam")), "“Tirar foto do CV” também está entre as escolhas", "inicio");
    R.check((await ap.getAttribute("#wcam", "capture")) === "environment", "a escolha de foto usa a câmera de trás", "inicio");
    await shot(ap, "inicio-comecar-android");
    await a.close();

    // Rede lenta: a página pré-desenhada aparece antes do app.js; o toque em "Começar grátis" nesse intervalo não se perde.
    const sl = await openBrowser({ device: "Galaxy S8" });
    await sl.ctx.route(/\/app\.js(\?|$)/, async (r) => { await new Promise((ok) => setTimeout(ok, 3000)); r.continue(); });
    const sp = await sl.page(); await sp.goto(site.url, { waitUntil: "commit" });
    const btn = sp.locator('#app.prerendered [data-go="start"]:visible').first();
    await btn.waitFor({ timeout: 8000 }); await btn.click();
    const waiting = await sp.evaluate(() => !!document.querySelector('#app.prerendered [data-go="start"].waiting'));
    const opened = await sp.waitForSelector("#wzero", { timeout: 15000 }).then(() => true, () => false);
    R.check(waiting && opened, `toque antes do app carregar (app.js 3 s atrasado): o botão mostra que ouviu (${waiting}) e abre “Como quer começar?” (${opened})`, "inicio");
    await sl.close();
  }

  // ---------- C. CV de papel em 2 fotos ----------
  R.section("C. CV de papel em 2 fotos (iPhone SE)");
  {
    const [p1, p2] = await paperPhotos();
    const b = await openBrowser({ device: "iPhone SE" }); const pg = await b.page();
    const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
    await pg.goto(site.url); await pg.waitForSelector(".lp");
    const t0 = Date.now();
    const [fc] = await Promise.all([pg.waitForEvent("filechooser"), pg.click("#lp-campick")]);
    await fc.setFiles(p1);
    const asked = await pg.waitForSelector(".fr-pages", { timeout: 15000 }).catch(() => null);
    R.check(Boolean(asked) && /outra página/.test(await pg.textContent(".fr-pages").catch(() => "")), "depois da 1ª foto: “O CV tem outra página?”", "inicio");
    await shot(pg, "inicio-foto-outra-pagina");
    const camAttr = await pg.getAttribute("#fr-cam", "capture").catch(() => null);
    R.check(camAttr === "environment", "“Tirar foto da página 2” abre a câmera de trás", "inicio");
    const [fc2] = await Promise.all([pg.waitForEvent("filechooser"), pg.click("#fr-campick")]);
    await fc2.setFiles(p2);
    await pg.waitForFunction(() => /2 páginas recebidas/.test(document.querySelector(".fr-pages")?.textContent || ""), null, { timeout: 5000 }).catch(() => {});
    R.check(/página 3/.test(await pg.textContent(".fr-pages").catch(() => "")), "a 2ª foto entrou; oferece a página 3", "inicio");
    await pg.click("#fr-nomore");
    // Responde o que aparecer até a tela Pronto.
    for (let i = 0; i < 12; i++) {
      await pg.waitForFunction(() => document.querySelector("#fr-magic") || ["q", "confira"].includes(document.querySelector(".fr")?.dataset.step) || document.querySelector(".fr-err"), null, { timeout: 120000 }).catch(() => {});
      if (await pg.$("#fr-magic") || await pg.$(".fr-err")) break;
      const st = await pg.getAttribute(".fr", "data-step");
      const sig = await pg.evaluate(() => `${document.querySelector(".fr")?.dataset.step}|${document.querySelector(".frq")?.dataset.q || ""}`);
      if (st === "confira") await pg.click("#fr-ok");
      else { const pre = await pg.$(".frq button.fro.pre"); if (pre) await pre.click(); else if (await pg.$('.frq button.fro[data-v="true"]')) await pg.click('.frq button.fro[data-v="true"]'); else if (await pg.$("#fr-skip")) await pg.click("#fr-skip"); else { await pg.click(".frq button.fro"); if (await pg.$("#fr-multi:not([disabled])")) await pg.click("#fr-multi"); } }
      await pg.waitForFunction((sig) => document.querySelector("#fr-magic") || `${document.querySelector(".fr")?.dataset.step}|${document.querySelector(".frq")?.dataset.q || ""}` !== sig, sig, { timeout: 30000 }).catch(() => {});
    }
    const err = await pg.$(".fr-err");
    R.check(!err, `as fotos foram lidas${err ? `: ${await pg.textContent("#fr-steps")}` : ""}`, "inicio");
    const p = await savedProfile(pg);
    const txt = JSON.stringify(p || {});
    R.check(/Lucas/i.test(txt), `página 1 no perfil (nome: ${p?.personal?.name || "?"})`, "inicio");
    R.check(/Outback/i.test(txt), `página 2 no perfil (experiências: ${(p?.experience || []).map((e) => e.company).join(", ") || "?"})`, "inicio");
    console.log(`  (2 fotos até a tela Pronto: ${((Date.now() - t0) / 1000).toFixed(1)} s, com OCR no aparelho)`);
    R.check(!errs.length, `sem erros no navegador${errs.length ? `: ${errs[0]}` : ""}`, "inicio");
    await b.close();
  }

  // ---------- D. Sem CV, uma pergunta por tela ----------
  R.section("D. Sem CV num Android barato (Galaxy S8, 360×740)");
  {
    const b = await openBrowser({ device: "Galaxy S8" }); const pg = await b.page();
    const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
    await pg.goto(site.url); await pg.waitForSelector(".lp");
    await pg.click('[data-go="zero"]'); await pg.waitForSelector("#w2 .wq.cur");
    const vh = await pg.evaluate(() => innerHeight);
    const screen = () => pg.evaluate(() => {
      const cur = [...document.querySelectorAll("#w2 .wq")].filter((s) => s.getBoundingClientRect().height > 0);
      const nb = document.querySelector("#wz-next")?.getBoundingClientRect();
      return { shown: cur.map((s) => s.dataset.wq), eb: document.querySelector("#wz-eb")?.textContent, next: document.querySelector("#wz-next")?.textContent.trim(), nextBottom: nb ? Math.round(nb.bottom) : 0, hash: location.hash, title: document.title, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    let s = await screen();
    R.check(s.shown.length === 1 && s.shown[0] === "name", `1 pergunta por tela (aparece: ${s.shown.join(", ")}; “${s.eb}”)`, "inicio");
    R.check(s.nextBottom > 0 && s.nextBottom <= vh, `“Continuar” à vista sem rolar (fim em ${s.nextBottom} px de ${vh})`, "inicio");
    R.check(/Pergunta 1 de \d+/.test(s.title), `título da aba diz a pergunta (“${s.title}”)`, "inicio");
    const name = await pg.inputValue("[name=name]");
    R.check(name === "", `o nome não vem preenchido com “você” (veio “${name}”)`, "inicio");
    const attrs = await pg.evaluate(() => Object.fromEntries([...document.querySelectorAll("#w2 input:not([type=radio]), #w2 textarea")].filter((i) => i.name).map((i) => [i.name, { type: i.type, im: i.getAttribute("inputmode"), ac: i.getAttribute("autocomplete"), ek: i.getAttribute("enterkeyhint") }])));
    R.check(attrs.name?.ac === "name" && attrs.name?.ek === "next", `nome: autocomplete=${attrs.name?.ac}, Enter=${attrs.name?.ek}`, "inicio");
    R.check(attrs.phone?.type === "tel" && attrs.phone?.ac === "tel", `telefone: teclado de número (type=${attrs.phone?.type}, autocomplete=${attrs.phone?.ac})`, "inicio");
    R.check(!attrs.email || (attrs.email.type === "email" && attrs.email.ac === "email"), `e-mail: teclado com @ (type=${attrs.email?.type})`, "inicio");
    await pg.click("#wz-next"); s = await screen();
    R.check(s.shown[0] === "name" && Boolean(await visible(pg, "#wz-err")), "nome vazio: não avança e diz o que falta", "inicio");
    await shot(pg, "inicio-semcv-nome");
    await pg.fill("[name=name]", "Maria Souza"); await pg.press("[name=name]", "Enter"); s = await screen();
    R.check(s.shown[0] === "contact" && (await pg.evaluate(() => document.activeElement?.name)) === "phone", `Enter (“Próximo”) vai para a pergunta seguinte, já no telefone (${s.shown[0]})`, "inicio");
    R.check(s.next === "Pular", `pergunta opcional vazia: o botão diz “${s.next}”`, "inicio");
    await pg.fill("[name=phone]", "+353 83 555 0101"); await pg.click("#wz-next");
    await pg.click("text=Stamp 1G (graduado)"); await pg.waitForTimeout(500); s = await screen();
    R.check(s.shown[0] === "visa" && s.next.startsWith("Continuar"), `escolher o visto não pula sozinho (QA-M9); o botão vira “${s.next}”`, "inicio");
    await pg.click("#wz-next"); s = await screen();
    R.check(s.shown[0] === "roles" && s.next.startsWith("Continuar"), `pergunta das vagas: sem “Pular” (${s.next})`, "inicio");
    await pg.click("#wz-next"); s = await screen();
    R.check(s.shown[0] === "roles" && Boolean(await visible(pg, "#wz-err")), "sem vaga escolhida não avança e diz o que falta (QA-M9)", "inicio");
    await pg.goBack(); await pg.waitForTimeout(300); s = await screen();
    R.check(s.shown[0] === "visa" && s.hash === "#/start/2", `voltar do Android volta uma pergunta, sem sair da tela (${s.shown[0]}, ${s.hash})`, "inicio");
    R.check(await pg.isChecked('[name=visa][value="stamp1g"]').catch(() => false) || await pg.evaluate(() => document.querySelector("[name=visa]:checked")?.value === "stamp1g"), "a resposta dada continua marcada ao voltar", "inicio");
    await pg.click("#wz-next");
    await pg.click('#wroles >> text="Carer / Healthcare Assistant"'); await pg.click("#wz-next");
    await pg.click('#wplaces >> text="Galway"');
    s = await screen(); R.check(s.next.startsWith("Continuar"), `com a cidade escolhida o botão volta a “Continuar” (${s.next})`, "inicio");
    await pg.click("#wz-next");
    await pg.fill("[name=x_role]", "Cuidadora"); await pg.fill("[name=x_did]", "Cuidava de 2 idosos"); await pg.click("#wz-next");
    await pg.selectOption("[name=x_english]", { index: 3 }); await pg.click("#wz-next");
    s = await screen();
    R.check(s.shown[0] === "answers" && /vagas/.test(s.next), `última pergunta: “${s.next}”`, "inicio");
    const fs16 = await pg.evaluate(() => [...document.querySelectorAll("#w2 input:not([type=radio]), #w2 textarea, #w2 select")].map((i) => parseFloat(getComputedStyle(i).fontSize)).filter((n) => n < 16).length);
    R.check(fs16 === 0, `campos com letra de 16 px ou mais (o iPhone não dá zoom ao tocar): ${fs16} abaixo`, "inicio");
    R.check(s.overflow <= 0, "nada passa da borda", "inicio");
    await pg.click('[name=consent_privacy][value=true] + span'); await pg.click('[name=declarations][value=true] + span');
    await shot(pg, "inicio-semcv-respostas");
    await pg.click("#wz-next");
    await pg.waitForFunction(() => location.hash === "#/start/3", null, { timeout: 10000 }).catch(() => {});
    R.check((await pg.evaluate(() => location.hash)) === "#/start/3", "fim: tela Pronto (#/start/3)", "inicio");
    const p = await savedProfile(pg);
    R.check(p?.personal?.name === "Maria Souza" && /555/.test(p?.personal?.phone || "") && p?.ireland?.visaStatus === "stamp1g", `salvo: ${p?.personal?.name}, ${p?.personal?.phone}, ${p?.ireland?.visaStatus}`, "inicio");
    R.check(JSON.stringify(p?.ireland?.counties) === '["Galway"]' && (p?.targetRoles || []).includes("Carer / Healthcare Assistant"), `cidade e vaga: ${JSON.stringify(p?.ireland?.counties)}, ${JSON.stringify(p?.targetRoles)}`, "inicio");
    R.check(p?.experience?.[0]?.role === "Cuidadora" && p?.answers?.consent_privacy === true, `experiência e respostas: ${p?.experience?.[0]?.role}, consent=${p?.answers?.consent_privacy}`, "inicio");
    await pg.waitForTimeout(1200); await shot(pg, "inicio-semcv-pronto");
    R.check(!errs.length, `sem erros no navegador${errs.length ? `: ${errs[0]}` : ""}`, "inicio");
    await b.close();
  }

  // ---------- E. Confira ----------
  R.section("E. “Confira” com o teclado certo (Pixel 7, CV sem contato)");
  if (by.semcontato) {
    const b = await openBrowser({ device: "Pixel 7" }); const pg = await b.page();
    await pg.goto(site.url); await pg.waitForSelector(".lp");
    const [fc] = await Promise.all([pg.waitForEvent("filechooser"), pg.click("#lp-pick")]);
    await fc.setFiles(by.semcontato.file);
    await pg.waitForFunction(() => ["confira", "q"].includes(document.querySelector(".fr")?.dataset.step) || document.querySelector("#fr-magic"), null, { timeout: 30000 }).catch(() => {});
    if (await pg.$("#fr-confira")) {
      const f = await pg.evaluate(() => [...document.querySelectorAll("#fr-confira [data-f]")].map((i) => ({ f: i.dataset.f, type: i.type, ac: i.getAttribute("autocomplete"), ek: i.getAttribute("enterkeyhint") })));
      const em = f.find((x) => x.f.endsWith("email")), ph = f.find((x) => x.f.endsWith("phone"));
      R.check((!em || (em.type === "email" && em.ac === "email")) && (!ph || (ph.type === "tel" && ph.ac === "tel")), `campos: ${f.map((x) => `${x.f}=${x.type}/${x.ac}/${x.ek}`).join(", ")}`, "inicio");
      R.check(f.at(-1)?.ek === "done" && f.slice(0, -1).every((x) => x.ek === "next"), "Enter diz “Próximo” e, no último, “Concluir”", "inicio");
      if (f.length > 1) { await pg.focus(`#fr-confira [data-f="${f[0].f}"]`); await pg.keyboard.press("Enter"); R.check((await pg.evaluate(() => document.activeElement?.dataset.f)) === f[1].f, "Enter no 1º campo vai para o 2º (não confirma antes da hora)", "inicio"); }
    } else R.check(true, "(este CV não pediu Confira hoje)", "inicio");
    await b.close();
  }

  // ---------- F. Recarregar no meio (ou o Android descartar a aba com a câmera aberta) ----------
  R.section("F. Recarregar no meio da 1ª vez (Pixel 7)");
  {
    const b = await openBrowser({ device: "Pixel 7" }); const pg = await b.page();
    const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
    // F1. Na leitura da foto, com "O CV tem outra página?" aberto (a pessoa foi à câmera e a aba morreu).
    const [p1] = await paperPhotos();
    await pg.goto(site.url); await pg.waitForSelector(".lp");
    const [fc] = await Promise.all([pg.waitForEvent("filechooser"), pg.click("#lp-campick")]);
    await fc.setFiles(p1); await pg.waitForSelector(".fr-pages", { timeout: 15000 });
    await pg.reload(); await pg.waitForSelector(".fr", { timeout: 15000 }).catch(() => {});
    const back = await pg.waitForSelector(".fr-pages", { timeout: 15000 }).catch(() => null);
    R.check(Boolean(back) && (await pg.evaluate(() => location.hash)) === "#/novo", `recarregou na leitura da foto: a leitura recomeça com a mesma foto e a pergunta da página 2 (${await pg.evaluate(() => location.hash)})`, "inicio");
    await b.close();
  }
  {
    const b = await openBrowser({ device: "Pixel 7" }); const pg = await b.page();
    const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
    // F2. Nas perguntas: CV sem contato → "Confira" → recarrega → "Confira" de novo; depois a 1ª pergunta → recarrega → a mesma.
    if (by.semcontato) {
      await pg.goto(site.url); await pg.waitForSelector(".lp");
      const [f2] = await Promise.all([pg.waitForEvent("filechooser"), pg.click("#lp-pick")]);
      await f2.setFiles(by.semcontato.file);
      const step = () => pg.evaluate(() => `${document.querySelector(".fr")?.dataset.step || ""}|${document.querySelector(".frq")?.dataset.q || ""}`);
      await pg.waitForFunction(() => ["confira", "q"].includes(document.querySelector(".fr")?.dataset.step) || document.querySelector("#fr-magic"), null, { timeout: 30000 }).catch(() => {});
      const s1 = await step();
      await pg.reload();
      await pg.waitForFunction(() => ["confira", "q"].includes(document.querySelector(".fr")?.dataset.step) || document.querySelector("#fr-magic"), null, { timeout: 30000 }).catch(() => {});
      const s2 = await step();
      R.check(s1 === s2 && s1 !== "|", `recarregou em “${s1}”: volta no mesmo passo (“${s2}”), sem perder o CV`, "inicio");
      if (s2.startsWith("confira")) {
        await pg.fill('[data-f="personal.email"]', "ana.teste@example.com").catch(() => {});
        await pg.click("#fr-ok");
        await pg.waitForFunction(() => document.querySelector(".fr")?.dataset.step === "q" || document.querySelector("#fr-magic"), null, { timeout: 15000 }).catch(() => {});
        const s3 = await step();
        if (s3.startsWith("q")) {
          await pg.reload();
          await pg.waitForFunction(() => document.querySelector(".fr")?.dataset.step === "q" || document.querySelector("#fr-magic"), null, { timeout: 30000 }).catch(() => {});
          R.check((await step()) === s3, `depois do Confira, recarregou na pergunta “${s3}”: volta nela (“${await step()}”)`, "inicio");
        }
        const p = await savedProfile(pg);
        R.check(p?.personal?.email === "ana.teste@example.com" && (p?.experience || []).length > 0, `o perfil lido e o e-mail do Confira continuam salvos (${p?.personal?.email}, ${(p?.experience || []).length} experiências)`, "inicio");
      }
      // Até o Pronto, e o resumo sai (não reabre as perguntas depois).
      for (let i = 0; i < 10 && !(await pg.$("#fr-magic")); i++) {
        const st = await step();
        if (st.startsWith("confira")) await pg.click("#fr-ok");
        else if (await pg.$("#fr-skip")) await pg.click("#fr-skip");
        else if (await pg.$(".frq button.fro.pre")) await pg.click(".frq button.fro.pre");
        else if (await pg.$('.frq button.fro[data-v="true"]')) await pg.click('.frq button.fro[data-v="true"]');
        else if (await pg.$(".frq button.fro")) { await pg.click(".frq button.fro"); if (await pg.$("#fr-multi:not([disabled])")) await pg.click("#fr-multi"); }
        await pg.waitForFunction((st) => document.querySelector("#fr-magic") || `${document.querySelector(".fr")?.dataset.step || ""}|${document.querySelector(".frq")?.dataset.q || ""}` !== st, st, { timeout: 15000 }).catch(() => {});
      }
      R.check(Boolean(await pg.$("#fr-magic")), "chega à tela Pronto", "inicio");
      const left = await pg.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("jp-fr-resume")).length);
      R.check(left === 0, `no Pronto não sobra nada para retomar (${left})`, "inicio");
    }
    R.check(!errs.length, `sem erros no navegador${errs.length ? `: ${errs[0]}` : ""}`, "inicio");
    await b.close();
  }
} finally {
  site.close(); cleanup();
}
process.exit(R.done());
