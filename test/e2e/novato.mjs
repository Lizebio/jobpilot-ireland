// Novato: a primeira hora de uma pessoa real, do zero, no build do navegador (GitHub Pages).
// Cronometra e conta toques até: CV lido → 1ª vaga pronta → 1ª candidatura marcada como enviada → instalar a extensão
// → resumo diário ligado. E checa o que faz a pessoa travar: botão que não responde antes do app carregar, 1º CV fora
// do cargo, termos sem explicação, e acessibilidade real (teclado, leitor de tela, zoom e fonte grande, toque).
// Tempo é aviso (⚠), não falha. Uso: node test/e2e/novato.mjs
import path from "node:path";
import { reporter, buildCvFixtures, cleanup, FIX, startStatic, openBrowser, meter, extWorker } from "./lib.mjs";

const R = reporter("Novato: a primeira hora");
const warn = (ok, msg) => console.log(`${ok ? "✓" : "⚠"} ${msg}${ok ? "" : "  (aviso, não falha)"}`);
const list = await buildCvFixtures(), by = Object.fromEntries(list.map((x) => [x.id, x]));
const site = await startStatic(path.join(FIX, "personas-feed"));
const sec = (t0) => ((Date.now() - t0) / 1000).toFixed(1);

// Escolhe o CV pelo botão e responde só o que o app pergunta (a sugestão do CV ou "Sim"). Registra foco e título de cada passo.
async function onboard(pg, file, m, steps = []) {
  const [fc] = await Promise.all([pg.waitForEvent("filechooser", { timeout: 8000 }), m.tap("#lp-pick", "Escolher meu CV")]);
  m.taps++; await fc.setFiles(file); // o seletor do celular conta 2
  await pg.waitForSelector(".fr", { timeout: 15000 });
  for (let i = 0; i < 20; i++) {
    await pg.waitForFunction(() => document.querySelector("#fr-magic") || ["q", "confira", "diff"].includes(document.querySelector(".fr")?.dataset.step), null, { timeout: 30000 }).catch(() => {});
    if (await pg.$("#fr-magic")) break;
    const step = await pg.getAttribute(".fr", "data-step");
    await pg.waitForTimeout(150);
    steps.push(await pg.evaluate((step) => ({ step, title: document.title, focus: document.activeElement?.tagName, inStep: document.querySelector(".fr")?.contains(document.activeElement) }), step));
    const sig = await pg.evaluate(() => `${document.querySelector(".fr")?.dataset.step}|${document.querySelector(".frq")?.dataset.q || ""}`);
    if (step === "confira") await m.tap("#fr-ok", "Confira: ok");
    else if (step === "q") {
      const q = await pg.getAttribute(".frq", "data-q"), pre = await pg.$(".frq button.fro.pre");
      if (pre) await m.tapEl(pre, `${q}: o que o CV diz`);
      else if (/^consent|declarations/.test(q)) await m.tap('.frq button.fro[data-v="true"]', `${q}: Sim`);
      else if (await pg.$("#fr-skip")) await m.tap("#fr-skip", `${q}: depois`);
      else await m.tap(".frq button.fro", `${q}: 1ª opção`);
    } else if (step === "diff") await m.tap("#fr-merge", "juntar");
    await pg.waitForFunction((sig) => document.querySelector("#fr-magic") || `${document.querySelector(".fr")?.dataset.step}|${document.querySelector(".frq")?.dataset.q || ""}` !== sig, sig, { timeout: 30000 }).catch(() => {});
  }
}
// Botões, links e campos sem nome para o leitor de tela, na tela que está aberta.
const unnamed = (pg) => pg.evaluate(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden" && !e.closest("[aria-hidden=true]"); };
  const name = (e) => (e.getAttribute("aria-label") || (e.getAttribute("aria-labelledby") && document.getElementById(e.getAttribute("aria-labelledby"))?.textContent) || e.textContent || e.title || "").trim();
  const out = [];
  for (const e of document.querySelectorAll("button, a[href], [role=button]")) if (vis(e) && !name(e)) out.push(e.outerHTML.slice(0, 90));
  for (const e of document.querySelectorAll("input:not([type=hidden]):not([type=file]), select, textarea")) if (vis(e) && !(e.getAttribute("aria-label") || e.labels?.length || e.getAttribute("aria-labelledby") || e.title)) out.push(e.outerHTML.slice(0, 90));
  return out;
});
// Elementos que passam da borda direita (texto cortado ou rolagem para o lado). Faixas com rolagem própria não contam.
const overflow = (pg) => pg.evaluate(() => {
  const W = document.documentElement.clientWidth;
  const scrolls = (e) => { for (let p = e.parentElement; p; p = p.parentElement) if (/(auto|scroll|hidden)/.test(getComputedStyle(p).overflowX)) return true; return false; };
  return { page: document.documentElement.scrollWidth - W, cut: [...document.querySelectorAll("button, a.btn, label.btn")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > W + 2 && !scrolls(e); }).map((e) => `“${e.textContent.trim().slice(0, 40)}” até ${Math.round(e.getBoundingClientRect().right)} px`) };
});
const SCREENS = ["#/dashboard", "#/search", "#/pipeline", "#/turbo", "#/profile", "#/jobs", "#/guia", "#/help", "#/account"];

try {
  // ---------- A. Celular ----------
  R.section("A. iPhone 15 (CPU 4x): Lucas, barista, do zero");
  {
    const b = await openBrowser({ device: "iPhone 15" }), pg = await b.page(), m = meter(pg);
    const cdp = await b.ctx.newCDPSession(pg); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await pg.goto(site.url); await pg.waitForSelector(".hero"); await pg.waitForFunction(() => !document.getElementById("app").classList.contains("prerendered"));
    m.reset(); const t0 = Date.now();
    await onboard(pg, by.barista.file, m);
    const tProfile = await pg.evaluate(() => performance.getEntriesByName("sw:profile")[0]?.startTime - (performance.getEntriesByName("sw:read")[0]?.startTime || 0));
    const card = await pg.waitForSelector("#fr-cv .fr-cvcard", { timeout: 40000 }).catch(() => null);
    const tReady = sec(t0), tapsReady = m.taps;
    R.check(Boolean(card), `1ª vaga pronta, com CV feito para ela, em ${tReady} s e ${tapsReady} toques (${m.log.join(" · ")})`, "novato");
    warn(+tReady <= 12, `celular CPU 4x: do toque em “Escolher meu CV” à 1ª vaga pronta em ${tReady} s (meta ≤ 12 s; perfil montado ${Math.round(tProfile || 0)} ms depois de ler)`);
    const first = card ? (await card.textContent()).replace(/\s+/g, " ") : "";
    R.check(/barista|catering|caf[eé]|front of house|waiter|coffee/i.test(first), `o 1º CV é do cargo do CV (barista), não de uma área vizinha: “${first.slice(0, 80)}”`, "novato");
    R.check(Boolean(await pg.$("#fr-cv .ring-mini .sr-only")), "o número de encaixe do 1º CV tem texto para o leitor de tela (“Encaixe 58 de 100”)", "novato");
    // 1ª candidatura: abrir, baixar o PDF, abrir a vaga e marcar como enviada.
    if (card) {
      await m.tap("#fr-open", "Ver o CV"); await pg.waitForSelector("#modal:not([hidden]) #markap", { timeout: 15000 });
      // 1º download: o aceite dos termos aparece ao lado (nunca vem marcado); marcar já continua o download.
      let dl = await Promise.all([pg.waitForEvent("download", { timeout: 4000 }).catch(() => null), m.tap("#cvpdf", "Baixar PDF")]).then(([d]) => d);
      if (!dl && await pg.$("#modal .terms-ck")) {
        R.check(!(await pg.isChecked("#modal .terms-ck")), "o aceite dos termos não vem marcado", "novato");
        dl = await Promise.all([pg.waitForEvent("download", { timeout: 8000 }).catch(() => null), m.check("#modal .terms-ck", "aceito os termos")]).then(([d]) => d);
      }
      const pop = await Promise.all([b.ctx.waitForEvent("page", { timeout: 2000 }).catch(() => null), m.tap("#modal a:has-text('Abrir vaga'), #modal button:has-text('Abrir vaga')", "Abrir vaga")]).then(([p]) => p);
      await pop?.close().catch(() => {});
      await m.tap("#markap", "Marquei como enviada");
      const sent = await pg.waitForFunction(async () => (await (await import("./local-api.js")).localApi("/api/applications")).some((a) => a.status === "applied"), null, { timeout: 10000, polling: 300 }).then(() => true, () => false);
      R.check(Boolean(dl) && sent, `1ª candidatura enviada pelo site da empresa e marcada: ${m.taps} toques no total, ${sec(t0)} s (PDF ${dl ? "baixado" : "não baixou"})`, "novato");
      R.check(m.taps <= 10, `do zero à 1ª enviada no celular: ${m.taps} toques (meta ≤ 10). ${m.log.slice(tapsReady ? 0 : 0).join(" · ")}`, "novato");
      await pg.keyboard.press("Escape").catch(() => {});
    }
    // Toque: a opção sob o dedo não fica parecendo marcada (o :hover gruda no celular).
    const hov = await pg.evaluate(() => matchMedia("(hover: none)").matches);
    if (hov) {
      await pg.goto(site.url + "#/dashboard"); await pg.waitForTimeout(800);
      const sticky = await pg.evaluate(() => [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch { return []; } })
        .some((r) => r instanceof CSSStyleRule && /\.fro:hover/.test(r.selectorText) && !(r.parentRule instanceof CSSMediaRule && /hover:\s*hover/.test(r.parentRule.conditionText))));
      R.check(!sticky, "no celular, a opção tocada não fica com a borda verde de “sugerida” na pergunta seguinte (:hover só com mouse)", "novato");
    }
    // Termos em inglês: o Início explica; a Ajuda junta o que quer dizer cada um.
    await pg.goto(site.url + "#/dashboard"); await pg.waitForSelector(".today-strip, .card.hero", { timeout: 15000 }).catch(() => {});
    const strip = await pg.textContent(".today-strip").catch(() => "");
    R.check(!/follow-up/i.test(strip), `o resumo do Início não usa “follow-up” sem explicação (“${strip.replace(/\s+/g, " ").trim()}”)`, "novato");
    R.check(!/\b1\s*novas\b/.test(strip), "“1 nova hoje” no singular", "novato");
    await pg.goto(site.url + "#/help"); await pg.waitForSelector(".faq");
    const faq = await pg.textContent(".faq");
    R.check(/1 clique/.test(faq) && /preenchida para você/.test(faq) && /Modo Turbo/.test(faq) && /follow-up/.test(faq) && /encaixe/.test(faq), "a Ajuda explica “1 clique”, “preenchida para você”, “Modo Turbo”, “follow-up” e “encaixe”", "novato");
    // Fonte grande do celular (200%): nada sai da tela.
    const big = [];
    for (const r of SCREENS.slice(0, 5)) {
      await pg.goto(site.url + r); await pg.waitForTimeout(1200);
      await pg.addStyleTag({ content: "html{font-size:200% !important}" }); await pg.waitForTimeout(200);
      const o = await overflow(pg); if (o.page > 2 || o.cut.length) big.push(`${r}: ${o.page > 2 ? `rola ${o.page} px para o lado ` : ""}${o.cut.join(", ")}`);
    }
    R.check(!big.length, `fonte do celular em 200%: nada cortado nem rolando para o lado em ${SCREENS.slice(0, 5).length} telas${big.length ? ` (${big.join(" · ")})` : ""}`, "novato");
    R.check(!b.errs.length, `sem erros no navegador${b.errs.length ? ": " + b.errs.slice(0, 3).join(" · ") : ""}`, "?");
    await b.close();
  }

  // ---------- B. Botão antes do app carregar ----------
  R.section("B. Internet lenta: tocar em “Escolher meu CV” antes do app carregar");
  {
    const b = await openBrowser({ device: "iPhone 15" }), pg = await b.page();
    let release; const gate = new Promise((r) => (release = r));
    await pg.route(/\/app\.js$/, async (r) => { await gate; r.continue(); });
    await pg.goto(site.url, { waitUntil: "commit" }); await pg.waitForSelector("#lp-pick");
    const pre = await pg.evaluate(() => document.getElementById("app").classList.contains("prerendered"));
    const fc = await Promise.all([pg.waitForEvent("filechooser", { timeout: 4000 }).catch(() => null), pg.click("#lp-pick")]).then(([f]) => f);
    R.check(pre && Boolean(fc), `com o app ainda carregando (${pre ? "cópia pré-renderizada" : "app já aberto"}), o toque já abre o seletor de arquivos`, "novato");
    if (fc) await fc.setFiles(by.barista.file);
    release();
    const went = await pg.waitForSelector(".fr", { timeout: 20000 }).then(() => true, () => false);
    R.check(went, "o CV escolhido antes do app carregar não se perde: a leitura começa sozinha quando o app abre", "novato");
    await b.close();
  }

  // ---------- C. Teclado e leitor de tela ----------
  R.section("C. Computador só com teclado e leitor de tela (Ana, CV do LinkedIn)");
  {
    const b = await openBrowser({ device: { viewport: { width: 1280, height: 800 } } }), pg = await b.page();
    pg.on("filechooser", () => {}); // liga a captura do seletor já (sem isso, o 1º Enter pode chegar antes dela)
    await pg.goto(site.url); await pg.waitForSelector(".hero"); await pg.waitForFunction(() => !document.getElementById("app").classList.contains("prerendered"));
    await pg.waitForFunction(() => Boolean(document.getElementById("app").onchange)); // a página inicial do app já assumiu
    let tabs = 0, onPick = false;
    for (; tabs < 15 && !onPick; tabs++) { await pg.keyboard.press("Tab"); onPick = await pg.evaluate(() => ["lp-pick", "lp-file"].includes(document.activeElement?.id)); }
    R.check(onPick && tabs <= 10, `“Escolher meu CV” com ${tabs} Tab${tabs === 1 ? "" : "s"} (meta ≤ 10)`, "novato");
    const ring = await pg.evaluate(() => { const a = document.activeElement, e = a.id === "lp-file" ? document.getElementById("lp-pick") : a, cs = getComputedStyle(e); return cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0 || cs.boxShadow !== "none"; });
    R.check(ring, "o foco no botão aparece (contorno visível)", "novato");
    const fc = await Promise.all([pg.waitForEvent("filechooser", { timeout: 4000 }).catch(() => null), pg.keyboard.press("Enter")]).then(([f]) => f);
    R.check(Boolean(fc), "Enter no botão abre o seletor de arquivos", "novato");
    if (fc) {
      await fc.setFiles(by.linkedin.file);
      await pg.waitForSelector(".fr");
      // Responde as perguntas só com o teclado: Tab até a opção e Enter.
      const steps = [];
      for (let i = 0; i < 12; i++) {
        await pg.waitForFunction(() => document.querySelector("#fr-magic") || ["q", "confira", "diff"].includes(document.querySelector(".fr")?.dataset.step), null, { timeout: 30000 }).catch(() => {});
        if (await pg.$("#fr-magic")) break;
        await pg.waitForTimeout(200);
        const st = await pg.evaluate(() => ({ step: document.querySelector(".fr").dataset.step, q: document.querySelector(".frq")?.dataset.q || "", title: document.title, focus: document.activeElement?.tagName, inStep: document.querySelector(".fr").contains(document.activeElement) }));
        steps.push(st);
        const sig = `${st.step}|${st.q}`;
        const target = st.step === "confira" ? "#fr-ok" : st.step === "diff" ? "#fr-merge" : (await pg.$(".frq button.fro.pre")) ? ".frq button.fro.pre" : /^consent|declarations/.test(st.q) ? '.frq button.fro[data-v="true"]' : (await pg.$("#fr-skip")) ? "#fr-skip" : ".frq button.fro";
        let n = 0; for (; n < 30; n++) { if (await pg.evaluate((s) => document.activeElement === document.querySelector(s), target)) break; await pg.keyboard.press("Tab"); }
        await pg.keyboard.press("Enter");
        st.tabs = n;
        await pg.waitForFunction((sig) => document.querySelector("#fr-magic") || `${document.querySelector(".fr")?.dataset.step}|${document.querySelector(".frq")?.dataset.q || ""}` !== sig, sig, { timeout: 30000 }).catch(() => {});
      }
      const lost = steps.filter((s) => !s.inStep);
      R.check(steps.length > 0 && !lost.length, `cada pergunta recebe o foco (o leitor de tela lê a pergunta nova): ${steps.map((s) => `${s.q || s.step}→${s.focus}`).join(", ")}`, "novato");
      R.check(steps.every((s) => /Pergunta \d+ de \d+|Confira/.test(s.title)), `o título da aba diz o passo (${[...new Set(steps.map((s) => s.title))].join(" | ")})`, "novato");
      R.check(steps.every((s) => s.tabs <= 3), `a resposta sugerida fica a até 3 Tabs (${steps.map((s) => s.tabs).join(", ")})`, "novato");
      await pg.waitForSelector("#fr-magic h1", { timeout: 30000 });
      await pg.waitForSelector("#fr-cv .fr-cvcard", { timeout: 40000 }).catch(() => {});
      R.check(await pg.evaluate(() => document.querySelector("#fr-magic")?.contains(document.activeElement)), "na tela Pronto o foco está no resultado (“N vagas combinam com você”)", "novato");
      R.check(/^Pronto · StampWise$/.test(await pg.title()), `título da aba na tela Pronto: “${await pg.title()}”`, "novato");
      // Instalar a extensão: do botão da tela Pronto aos passos, com o endereço para copiar.
      const ext = await pg.$("#fr-ext");
      R.check(Boolean(ext), "sem a extensão, a tela Pronto oferece “Instalar a extensão e enviar”", "novato");
      if (ext) {
        await ext.click(); await pg.waitForSelector("#extensao");
        R.check(Boolean(await pg.$("#extaddr")) && Boolean(await pg.$("#extreload")) && Boolean(await pg.$("#extensao a[download]")), "a Ajuda mostra os passos da extensão com “Baixar”, “Copiar o endereço” e “Já instalei”", "novato");
        R.check(/Ajuda · StampWise/.test(await pg.title()) && await pg.evaluate(() => document.activeElement?.tagName === "H1"), "trocar de tela leva o foco ao título novo e muda o título da aba (Ajuda)", "novato");
      }
      // Navegação: tela atual marcada para o leitor de tela; foco no título a cada troca.
      const nav = [];
      for (const k of ["search", "pipeline", "profile", "dashboard"]) {
        await pg.click(`.side a[data-nav="${k}"]`); await pg.waitForFunction((k) => document.querySelector(`.side a[data-nav="${k}"]`)?.getAttribute("aria-current") === "page", k, { timeout: 10000 }).catch(() => {});
        await pg.waitForTimeout(500);
        nav.push(await pg.evaluate((k) => ({ k, cur: document.querySelector(`.side a[data-nav="${k}"]`)?.getAttribute("aria-current"), focus: document.activeElement?.tagName === "H1" || document.querySelector("#main")?.contains(document.activeElement), title: document.title }), k));
      }
      const bad = nav.filter((n) => n.cur !== "page" || !n.focus || !/ · StampWise$/.test(n.title));
      R.check(!bad.length, `menu: aria-current, foco no título e título da aba em cada tela (${nav.map((n) => `${n.k}: “${n.title}”`).join(", ")})`, "novato");
      const ringA = await pg.evaluate(() => [...document.querySelectorAll(".ring")].every((r) => r.getAttribute("role") === "img" && /Encaixe/.test(r.getAttribute("aria-label") || "")));
      R.check(ringA, "o anel de encaixe tem papel de imagem e nome (“Encaixe com esta vaga: 72%”)", "novato");
      const noname = [];
      for (const r of SCREENS) { await pg.goto(site.url + r); await pg.waitForTimeout(900); for (const x of await unnamed(pg)) noname.push(`${r} ${x}`); }
      R.check(!noname.length, `nenhum botão, link ou campo sem nome em ${SCREENS.length} telas${noname.length ? `: ${noname.slice(0, 4).join(" · ")}` : ""}`, "novato");
      R.check(await pg.evaluate(() => document.getElementById("toast")?.getAttribute("role") === "status"), "os avisos (toast) são anunciados (role=status)", "novato");
    }
    await b.close();
  }

  // ---------- D. Zoom 400% (320 px) ----------
  R.section("D. Zoom: tela de 320 px (computador com zoom de 400%)");
  {
    const b = await openBrowser({ device: { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true } }), pg = await b.page();
    await pg.goto(site.url); await pg.waitForSelector(".hero"); await pg.waitForFunction(() => !document.getElementById("app").classList.contains("prerendered"));
    const land = await overflow(pg);
    await pg.click("[data-go=zero]"); await pg.waitForTimeout(1500);
    const cut = land.page > 2 || land.cut.length ? [`landing: ${land.cut.join(", ")}`] : [];
    for (const r of SCREENS) { await pg.goto(site.url + r); await pg.waitForTimeout(1200); const o = await overflow(pg); if (o.page > 2 || o.cut.length) cut.push(`${r}: ${o.page > 2 ? `rola ${o.page} px ` : ""}${o.cut.join(", ")}`); }
    R.check(!cut.length, `em 320 px nenhum botão cortado e nada rola para o lado (${SCREENS.length + 1} telas)${cut.length ? `: ${cut.join(" · ")}` : ""}`, "novato");
    await b.close();
  }

  // ---------- E. Computador com a extensão: resumo diário ----------
  R.section("E. Computador com a extensão: resumo diário");
  {
    const b = await openBrowser({ extension: true, device: { viewport: { width: 1440, height: 900 } } }), pg = await b.page(), m = meter(pg);
    const sw = await extWorker(b.ctx);
    await pg.goto(site.url); await pg.waitForSelector(".hero"); await pg.waitForFunction(() => !document.getElementById("app").classList.contains("prerendered"));
    await onboard(pg, by.barista.file, m);
    await pg.waitForSelector("#fr-cv .fr-cvcard", { timeout: 40000 }).catch(() => {});
    await pg.goto(site.url + "#/dashboard");
    const daily = await pg.waitForSelector("[data-hj=daily]", { timeout: 15000 }).catch(() => null);
    const on = daily && await daily.isChecked();
    const cfg = await (async () => { for (let i = 0; i < 30; i++) { const d = (await sw.evaluate(() => chrome.storage.local.get("daily"))).daily; if (d?.on) return d; await pg.waitForTimeout(300); } return null; })();
    R.check(Boolean(on) && Boolean(cfg?.on), `resumo diário das 7h ligado sem toque extra (${m.taps} toques desde o CV; só avisa, nunca envia)${cfg ? `, com o cargo “${(cfg.roles || []).join(", ")}”` : ""}`, "novato");
    await b.close();
  }
} catch (e) { R.check(false, `erro: ${e.message.split("\n")[0]}`, "novato"); }

site.close(); cleanup();
process.exit(R.done());
