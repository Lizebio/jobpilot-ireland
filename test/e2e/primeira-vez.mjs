// Primeira vez: "solta o CV e pronto". Critérios de aceite do papel critico, como checagens.
//  A. Leitura de 10 CVs reais (PDF do LinkedIn, Canva, Word, Europass, português, escaneado, .docx, sem contato, barista, engenheiro):
//     cada campo bate com o gabarito (test/e2e/fixtures/cvs/*.json) e nada é inventado.
//  B. firstRun (src/firstrun.js) sobre um feed congelado: o que tem pouca certeza vai para "Confira", números coerentes.
//  C. No navegador (build Pages): soltar na página inicial, sem cadastro antes do valor, toques, números iguais em todas as telas,
//     "Confira", rede (só GET da mesma origem até enviar), sem internet depois da 1ª visita, 1º envio com a extensão.
// Cada checagem diz o papel dono entre colchetes. Tempo com CPU 4x é aviso (⚠), não falha.
// Uso: node test/e2e/primeira-vez.mjs   (PV_UI=0 pula a parte C; PV_ONLY=linkedin,canva limita os CVs)
import fs from "node:fs";
import path from "node:path";
import { reporter, buildCvFixtures, norm, cleanup, ROOT, FIX, startStatic, openBrowser, meter, netLog, extWorker } from "./lib.mjs";

const R = reporter("Primeira vez: solta o CV e pronto");
const exists = (f) => fs.existsSync(path.join(ROOT, f));
const only = (process.env.PV_ONLY || "").split(",").filter(Boolean);
const warn = (ok, msg) => console.log(`${ok ? "✓" : "⚠"} ${msg}${ok ? "" : "  (aviso, não falha)"}`);

// ---------- leitura: o mesmo leitor do app (src/cvread.js), ou o antigo se o novo ainda não existe ----------
const H = await import(path.join(ROOT, "src/heuristic.js"));
const reader = exists("src/cvread.js") ? await import(path.join(ROOT, "src/cvread.js")) : null;
const unpdf = await import("unpdf");
async function readText(file) {
  const bytes = fs.readFileSync(file);
  if (reader) return reader.readCv(new Uint8Array(bytes), { name: path.basename(file), pdfjs: unpdf });
  const { cvFileToText } = await import(path.join(ROOT, "src/cvfile.js"));
  const text = await cvFileToText(bytes, path.basename(file));
  if (text.replace(/\s/g, "").length < 50) throw Object.assign(new Error("Este PDF parece ser uma imagem escaneada, sem texto. Cole o texto do CV."), { code: "?" });
  return { text, kind: path.extname(file).slice(1), confirm: [] };
}
const digits = (s) => String(s || "").replace(/\D/g, "").replace(/^0/, "353");

let list = await buildCvFixtures();
if (only.length) list = list.filter((x) => only.includes(x.id));
const profiles = {};

R.section("A. Leitura dos CVs (papel arquivos)");
R.check(Boolean(reader), "o leitor novo (src/cvread.js) existe e é o mesmo do navegador", "arquivos");
for (const { id, gab, file } of list) {
  const tag = `[${id}]`;
  let r;
  try { r = await readText(file); }
  catch (e) {
    if (gab.noTextError) {
      R.check(e.code === gab.noTextError, `${tag} sem OCR, o PDF escaneado dá o erro “${gab.noTextError}” (deu “${e.code || e.message}”)`, "arquivos");
      R.check(/PDF original|Word/.test(e.pt || e.message) && !/Cole o texto/.test(e.pt || e.message), `${tag} a mensagem oferece 2 saídas que funcionam no celular (“${e.pt || e.message}”)`, "arquivos");
    } else R.check(false, `${tag} o arquivo é lido (erro: ${e.pt || e.message})`, "arquivos");
    continue;
  }
  if (gab.noTextError) { R.check(false, `${tag} PDF sem texto não pode virar perfil vazio sem aviso (o leitor devolveu ${r.text.length} caracteres)`, "arquivos"); continue; }
  const raw = r.text, NR = norm(raw);
  const p = H.heuristicImport(raw);
  profiles[id] = { p, raw, gab, file };
  const P = p.personal || {}, exp = p.experience || [];

  // Contato
  R.check(gab.name ? norm(P.name) === norm(gab.name) : !P.name || !/curriculum|vitae|resume|^cv$/i.test(P.name), `${tag} nome: “${P.name || ""}” (esperado “${gab.name || "(vazio)"}”)`, "arquivos");
  R.check(norm(P.email) === norm(gab.email), `${tag} e-mail: “${P.email || ""}”`, "arquivos");
  R.check(digits(P.phone) === digits(gab.phone), `${tag} telefone: “${P.phone || ""}”`, "arquivos");

  // Empregos: quantidade, cargo e empresa certos, bullets no emprego certo
  R.check(exp.length === gab.experience.length, `${tag} ${gab.experience.length} empregos (leu ${exp.length}: ${exp.map((e) => `“${e.role}” @ “${e.company}”`).join(", ")})`, "arquivos");
  const allBullets = gab.experience.flatMap((g) => g.bullets);
  for (const g of gab.experience) {
    const e = exp.find((x) => norm(x.role).includes(norm(g.role)) && norm(x.company).includes(norm(g.company)));
    R.check(Boolean(e), `${tag} “${g.role}” @ “${g.company}” lido com cargo e empresa`, "arquivos");
    if (!e) continue;
    const got = (e.bullets || []).map(norm);
    const miss = g.bullets.filter((b) => !got.some((x) => x.includes(norm(b)) || norm(b).includes(x) && x.length > 20));
    R.check(!miss.length, `${tag} os bullets de ${g.company} ficam em ${g.company}${miss.length ? ` (faltam: ${miss.map((b) => `“${b.slice(0, 40)}”`).join(", ")})` : ""}`, "arquivos");
  }
  // Nada inventado: todo cargo, empresa e bullet existe no texto lido; nenhum bullet vira cargo ou empresa.
  const invented = exp.flatMap((e) => [e.role, e.company, ...(e.bullets || [])]).filter((s) => s && !NR.includes(norm(s)));
  R.check(!invented.length, `${tag} nada inventado: cargo, empresa e bullets estão no CV${invented.length ? ` (não achei: ${invented.slice(0, 3).map((s) => `“${s.slice(0, 50)}”`).join(", ")})` : ""}`, "arquivos");
  const swapped = exp.filter((e) => allBullets.some((b) => [e.role, e.company].some((f) => f && norm(f).includes(norm(b).slice(0, 25)))));
  R.check(!swapped.length, `${tag} nenhum bullet virou cargo ou empresa${swapped.length ? ` (${swapped.map((e) => `“${e.role}” @ “${e.company}”`).join(", ")})` : ""}`, "arquivos");
  // Habilidades separadas (tabela, lista com vírgula ou barra lateral)
  const sk = (p.skills || []).map((s) => norm(s.name || s));
  const skMiss = (gab.skills || []).filter((s) => !sk.includes(norm(s)));
  R.check(!skMiss.length, `${tag} habilidades separadas${skMiss.length ? ` (faltam: ${skMiss.join(", ")}; leu: ${(p.skills || []).slice(0, 8).map((s) => s.name || s).join(", ")})` : ""}`, "arquivos");
  // Data de nascimento, nacionalidade, rodapé e o que mais não pode entrar
  const { _rawText, ...rest } = p;
  const dump = JSON.stringify(rest);
  const leak = (gab.mustNot || []).filter((s) => dump.toLowerCase().includes(s.toLowerCase()));
  R.check(!leak.length, `${tag} não entra no perfil: ${(gab.mustNot || []).join(", ") || "(nada a conferir)"}${leak.length ? ` (entrou: ${leak.join(", ")})` : ""}`, "arquivos");
  R.check(!(p.targetRoles || []).some((t) => /date of birth|nationality|nascimento|curriculum|page \d/i.test(t)), `${tag} cargos-alvo limpos (${(p.targetRoles || []).join(" · ")})`, "arquivos");
  for (const s of gab.once || []) R.check(raw.split(s).length - 1 === 1, `${tag} “${s}” aparece 1 vez no texto (caixa de texto do Word não duplica)`, "arquivos");
  // Visto: só pista, com a prova; gravado direto só com rótulo explícito
  const hint = p.hints?.visa?.value || null;
  R.check(hint === gab.visaHint, `${tag} pista de visto: ${hint || "nenhuma"} (esperado ${gab.visaHint || "nenhuma"})${p.hints?.visa?.evidence ? `, prova “${p.hints.visa.evidence}”` : ""}`, "arquivos");
  R.check(Boolean(p.ireland?.visaStatus) === Boolean(gab.visaExplicit), `${tag} visto gravado só com rótulo explícito (visaStatus: “${p.ireland?.visaStatus || ""}”)`, "arquivos");
  if (r.confirm) R.check(Array.isArray(r.confirm) && !r.ocr === !r.confirm.length, `${tag} leitura sem OCR não pede conferência extra (confirm: ${JSON.stringify(r.confirm)})`, "arquivos");
}

// ---------- B. firstRun: uma fonte só para os números e para o "Confira" ----------
R.section("B. firstRun sobre o feed congelado (papel inferencia)");
const FR = exists("src/firstrun.js") ? await import(path.join(ROOT, "src/firstrun.js")) : null;
R.check(Boolean(FR?.firstRun), "src/firstrun.js existe e exporta firstRun", "inferencia");
const feed = JSON.parse(fs.readFileSync(path.join(FIX, "feed/index.json"), "utf8"));
const NOW = Date.parse(feed.updated_at) || Date.now();
if (FR?.firstRun) for (const [id, { p, raw, gab }] of Object.entries(profiles)) {
  const tag = `[${id}]`;
  let plan;
  try { plan = FR.firstRun(structuredClone(p), feed, { rawText: raw, hints: p.hints, now: NOW, ext: true }); }
  catch (e) { R.check(false, `${tag} firstRun roda (${e.message})`, "inferencia"); continue; }
  const F = plan.fields || {}, Q = plan.questions || [], S0 = plan.stats || {}, batch = plan.batch || plan.firstBatch || [];
  if (id === Object.keys(profiles)[0]) R.check(["found", "oneclick", "ready", "needs", "readyAfterVisa", "readyAfterQuestions", "readyAfterAll", "byQuestion"].every((k) => k in S0) && Array.isArray(plan.firstBatch), `a saída segue o contrato: stats.found/oneclick/ready/needs/readyAfter*/byQuestion e firstBatch (veio stats: ${Object.keys(S0).join(", ")})`, "inferencia");
  const S = { ...S0, matched: S0.matched ?? S0.found, forms: S0.forms ?? S0.oneclick, readyNow: S0.readyNow ?? S0.ready };
  R.check(F.visa?.confirm === true, `${tag} visto sempre para confirmar (conf ${F.visa?.conf}, “${F.visa?.why || ""}”)`, "inferencia");
  if (gab.visaHint) R.check(F.visa?.value === gab.visaHint && Q[0]?.key === "visa" && Q[0]?.prefill === gab.visaHint, `${tag} 1ª pergunta: visto, já com “${gab.visaHint}” escolhido (veio ${Q[0]?.key}/${Q[0]?.prefill})`, "inferencia");
  if (gab.name === "") R.check(!F.name?.value && F.name?.confirm === true, `${tag} sem nome no CV: o nome fica vazio e vai para “Confira” (veio “${F.name?.value}”)`, "inferencia");
  for (const k of (gab.confirm || []).filter((k) => !(k === "name" && gab.name === ""))) {
    const f = F[k];
    R.check(Boolean(f) && (f.confirm === true || (k !== "visa" && f.value && f.conf >= 0.7)), `${tag} ${k}: ${f ? `“${f.value ?? ""}” conf ${f.conf}${f.confirm ? " → Confira" : ""}` : "sem campo"}`, "inferencia");
  }
  for (const k of ["name", "email", "phone"]) if (F[k] && !F[k].value) R.check(F[k].confirm === true, `${tag} ${k} vazio vai para “Confira”, não some`, "inferencia");
  R.check(!Q.some((q) => q.kind === "consent" && q.prefill != null), `${tag} nenhuma autorização vem pré-marcada`, "inferencia");
  const idle = Q.filter((q) => !q.appearsIn && q.kind !== "consent" && q.key !== "visa" && q.key !== "near" && q.key !== "roles");
  R.check(!idle.length, `${tag} nenhuma pergunta que não aparece em vaga nenhuma${idle.length ? ` (${idle.map((q) => q.key).join(", ")})` : ""}`, "inferencia");
  const steps = [S.readyNow, S.readyAfterVisa, S.readyAfterQuestions, S.readyAfterAll];
  R.check(steps.every((n, i) => Number.isFinite(n) && (i === 0 || n >= steps[i - 1])) && S.readyAfterAll <= S.forms && S.forms <= S.matched, `${tag} números coerentes: ${S.matched} vagas, ${S.forms} com formulário, prontas ${steps.join("→")}`, "inferencia");
  R.check(batch.filter((b) => b.lane === "ready").length <= S.readyAfterAll, `${tag} o lote não promete mais prontas do que o total`, "inferencia");
  if (gab.county) R.check(F.county?.value === gab.county, `${tag} condado: ${F.county?.value} (esperado ${gab.county})`, "inferencia");
  const terms = (plan.terms || []).join(" · ");
  R.check(plan.terms?.length && !/date of birth|nationality|curriculum|page \d/i.test(terms), `${tag} termos de busca: ${terms}`, "inferencia");
}

// ---------- C. No navegador ----------
if (process.env.PV_UI !== "0") await ui();

// ---------- C. No navegador (build Pages), pelos seletores de agents3/ux-selectors.md ----------
async function ui() {
  const site = await startStatic(path.join(FIX, "feed"));
  const byId = Object.fromEntries(list.map((x) => [x.id, x]));
  const has = (id) => byId[id] && (!only.length || only.includes(id));
  const UX = "ux";
  const auth = (pg) => /^#\/(criar-conta|entrar)/.test(new URL(pg.url()).hash);

  // Soltar o CV na página inicial e responder só o que o app perguntar. Devolve o medidor e o que foi visto, ou null.
  async function toMagic(b, pg, it, { pick = false, fill = {} } = {}) {
    const m = meter(pg), seen = { confira: [], questions: [], err: null };
    await pg.goto(site.url); await pg.waitForSelector(".hero");
    m.reset();
    const t0 = await pg.evaluate(() => performance.now());
    if (pick) {
      if (!R.check(Boolean(await pg.$("#lp-pick")), `[${it.id}] a página inicial tem “Escolher meu CV” (#lp-pick)`, UX)) return null;
      const [fc] = await Promise.all([pg.waitForEvent("filechooser", { timeout: 5000 }), m.tap("#lp-pick", "Escolher meu CV")]);
      m.taps++; await fc.setFiles(it.file);
    }
    else R.check(await m.drop("body", it.file), `[${it.id}] soltar o CV na página inicial: o app pega o arquivo (o PDF não abre na aba)`, UX);
    if (!(await pg.waitForSelector(".fr", { timeout: 15000 }).catch(() => null))) {
      R.check(false, `[${it.id}] o fluxo novo (.fr) abre depois do arquivo${auth(pg) ? " (foi para o cadastro)" : ""}`, UX); return null;
    }
    R.check(!auth(pg), `[${it.id}] sem cadastro antes do valor`, UX);
    for (let i = 0; i < 25; i++) {
      if (await pg.$("#fr-magic")) break;
      const step = await pg.getAttribute(".fr", "data-step").catch(() => null);
      const sig = `${step}|${await pg.getAttribute(".frq", "data-q").catch(() => "")}`;
      if (await pg.$("#fr-steps li.err")) { seen.err = (await pg.textContent("#fr-steps li.err")).trim(); break; }
      if (step === "confira") {
        seen.confira = await pg.$$eval("#fr-confira [data-f]", (els) => els.map((e) => e.dataset.f));
        for (const [f, v] of Object.entries(fill)) if (await pg.$(`#fr-confira input[data-f="${f}"]`) && !(await pg.inputValue(`#fr-confira input[data-f="${f}"]`))) await m.fill(`#fr-confira input[data-f="${f}"]`, v, `Confira: ${f}`);
        await m.tap("#fr-ok", "Confira: ok");
      } else if (step === "q") {
        const q = await pg.getAttribute(".frq", "data-q"); seen.questions.push(q);
        const pre = await pg.$(".frq button.fro.pre");
        if (/^consent|declarations/.test(q)) R.check(!pre, `[${it.id}] a autorização “${q}” não vem pré-marcada`, UX);
        if (pre) await m.tapEl(pre, `pergunta ${q}: confirma o que o CV diz`);
        else if (/^consent|declarations/.test(q)) await m.tap('.frq button.fro[data-v="true"]', `pergunta ${q}: Sim`);
        else if (await pg.$("#fr-skip")) await m.tap("#fr-skip", `pergunta ${q}: pular`);
        else { await m.tap(".frq button.fro", `pergunta ${q}: 1ª opção`); if (await pg.$("#fr-multi:not([disabled])")) await m.tap("#fr-multi", `pergunta ${q}: Continuar`); }
      } else if (step === "diff") await m.tap("#fr-merge", "juntar com o perfil");
      await pg.waitForFunction((sig) => document.querySelector("#fr-magic") || document.querySelector("#fr-steps li.err") || `${document.querySelector(".fr")?.dataset.step}|${document.querySelector(".frq")?.dataset.q || ""}` !== sig, sig, { timeout: 90000 }).catch(() => {});
    }
    const marks = await pg.evaluate((t0) => Object.fromEntries(performance.getEntriesByType("mark").filter((x) => /^sw:/.test(x.name)).map((x) => [x.name, Math.round(x.startTime - t0)])), t0);
    return { m, seen, magic: Boolean(await pg.$("#fr-magic")), marks };
  }
  const profileNow = (pg) => pg.evaluate(async () => (await import("./local-api.js")).localApi("/api/profile"));
  const num1 = async (pg, sel) => +(((await pg.textContent(sel).catch(() => "")) || "").replace(/\D/g, "") || NaN);
  // A tela anima a contagem: lê quando o número para de mudar.
  const num = async (pg, sel) => { let a = await num1(pg, sel); for (let i = 0; i < 12; i++) { await pg.waitForTimeout(250); const b = await num1(pg, sel); if (b === a && i > 1) break; a = b; } return a; };

  // C1. Desktop 1440x900 com a extensão: Mariana (LinkedIn), do drop ao 1º envio.
  if (has("linkedin")) {
    R.section("C1. Desktop com a extensão: soltar o PDF do LinkedIn e enviar a 1ª");
    const it = byId.linkedin, b = await openBrowser({ extension: true, device: { viewport: { width: 1440, height: 900 } } });
    const net = netLog(b.ctx, site.url), submits = [];
    await b.ctx.route("https://job-boards.greenhouse.io/**", (r) => { const u = new URL(r.request().url()); if (u.pathname === "/__submit") { submits.push(u.search); return r.fulfill({ status: 200, body: "ok" }); } return r.fulfill({ contentType: "text/html; charset=utf-8", body: fs.readFileSync(path.join(FIX, "gh-form.html"), "utf8").replace(/^\s*\["question_4", "How did you hear[^\n]*\n/m, "") }); });
    // A fixture de perguntas é a mesma para toda vaga; no feed real, cada vaga lista o que o formulário dela pede
    // (need). A vaga real escolhida não pede "Como soube da vaga"; o formulário simulado também não pede.
    await b.ctx.route("https://boards-api.greenhouse.io/**", (r) => {
      const base = JSON.parse(fs.readFileSync(path.join(FIX, "gh-questions.json"), "utf8"));
      base.questions = base.questions.filter((q) => !/how did you hear/i.test(q.label || ""));
      return r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(base) });
    });
    const sw = await extWorker(b.ctx); await sw.evaluate(() => chrome.storage.local.set({ q: { gapMs: 0, reviewed: 0 } }));
    const pg = await b.page();
    try {
      const from = Date.now(), r = await toMagic(b, pg, it);
      if (r) {
        R.check(r.magic, `[linkedin] chega ao momento mágico${r.seen.err ? ` (parou: ${r.seen.err})` : ""}`, UX);
        R.check(r.m.taps <= it.gab.ui.tapsToReady, `[linkedin] do drop a “M vagas prontas”: ${r.m.taps} toques, sem digitar (meta ≤ ${it.gab.ui.tapsToReady}). ${r.m.log.join(" · ")}`, UX);
        R.check(r.seen.questions[0] === "visa", `[linkedin] 1ª pergunta é o visto, já com o que o CV diz (perguntas: ${r.seen.questions.join(", ") || "nenhuma"})`, UX);
        // Números: a tela mostra o que o firstRun calcula com o mesmo perfil e o mesmo feed.
        const shown = { matched: await num(pg, "[data-n=matched]"), ready: await num(pg, "[data-n=ready]") };
        const plan = await pg.evaluate(async () => { const { firstRun } = await import("./firstrun.js"); const { localApi } = await import("./local-api.js"); const p = await localApi("/api/profile"); const feed = await (await fetch("feed/index.json")).json(); return firstRun(p, feed, { rawText: p._rawText, ext: true }).stats; }).catch((e) => ({ err: e.message }));
        const matched = plan.matched ?? plan.found, readies = [plan.readyNow ?? plan.ready, plan.readyAfterVisa, plan.readyAfterQuestions, plan.readyAfterAll];
        R.check(shown.matched === matched, `[linkedin] “${shown.matched} vagas” na tela = firstRun (${matched})${plan.err ? ` (${plan.err})` : ""}`, UX);
        R.check(readies.includes(shown.ready) && shown.ready <= shown.matched, `[linkedin] “${shown.ready} prontas” vem do mesmo plano (${readies.join("/")})`, UX);
        warn(r.marks["sw:ready"] <= 4000, `[linkedin] do drop aos números: ${r.marks["sw:ready"] ?? "?"} ms (meta ≤ 4.000)`);
        R.check(Boolean(await pg.$("#fr-cv")), "[linkedin] o 1º CV já está preparado no momento mágico", UX);
        if (await pg.$("#fr-terms")) R.check(/Ao continuar, você aceita/.test(await pg.textContent("#fr-terms")) && !(await pg.$("#fr-terms input")), "[linkedin] termos: aviso colado no botão, sem caixinha que trava", UX);
        R.check(!(await pg.$("#fr-wipe")), "[linkedin] “Apagar tudo” não fica na tela de sucesso (está em Conta)", UX);
        if (!(await pg.$("#fr-send"))) R.check(false, "[linkedin] desktop com a extensão: botão de enviar (#fr-send)", UX);
        else {
          const clicked = Date.now();
          await r.m.tap("#fr-send", "Enviar");
          // Se o formulário pedir algo que o plano não perguntou, a pessoa responde aqui (cada campo conta como toque).
          const ask = await pg.waitForSelector("#modal:not([hidden]) select, #modal:not([hidden]) textarea", { timeout: 4000 }).catch(() => null);
          if (ask) {
            const asked = await pg.$$eval("#modal:not([hidden]) label", (ls) => ls.map((l) => l.textContent.trim()).filter(Boolean).slice(0, 4));
            const pe = (await profileNow(pg).catch(() => ({}))).personal?.email || "";
            R.check(false, `[linkedin] a vaga contada como pronta ainda pediu resposta no envio (${asked.join(" · ")}; e-mail no perfil: “${pe}”). O plano deve perguntar antes ou não contar como pronta`, "inferencia + ux");
            for (const sel of await pg.$$("#modal:not([hidden]) select")) { r.m.taps++; await sel.selectOption({ index: 1 }); }
            for (const ta of await pg.$$("#modal:not([hidden]) textarea, #modal:not([hidden]) input[type=text], #modal:not([hidden]) input[type=email]")) { if (await ta.inputValue()) continue; r.m.taps++; await ta.fill((await ta.getAttribute("type")) === "email" ? it.gab.email : "Yes"); }
            await r.m.tap("#modal:not([hidden]) .btn.primary", "Salvar e enviar");
          }
          let gh = null; for (let i = 0; i < 100 && !gh; i++) { gh = b.ctx.pages().find((x) => /greenhouse/.test(x.url())); if (!gh) await pg.waitForTimeout(200); }
          const why = gh ? "" : await pg.evaluate(() => [(window.__toasts || []).map((t) => t.text).slice(-2).join(" / "), document.querySelector("#modal:not([hidden])")?.textContent.replace(/\s+/g, " ").slice(0, 160)].filter(Boolean).join(" | "));
          R.check(Boolean(gh), `[linkedin] a extensão abre o formulário da vaga${why ? ` (tela: ${why})` : ""}`, "ux + extensão");
          if (gh) {
            await gh.waitForTimeout(3000);
            R.check(submits.length === 0, "[linkedin] nada é enviado antes do Submit da pessoa (as 3 primeiras são conferidas)", "extensão");
            const before = Date.now();
            // Até o clique em “Enviar”: só a própria origem. Depois dele a extensão abre o formulário da empresa (é o envio
            // que a pessoa pediu), mas nada do CV vai em endereço nenhum antes do Submit conferido.
            const secrets = [it.gab.email, it.gab.phone.replace("+", ""), "83 456 7890"];
            R.check(!net.offenders({ from, until: clicked }).length, `[linkedin] até a pessoa tocar em Enviar: só GET da mesma origem${net.offenders({ from, until: clicked }).length ? `: ${net.offenders({ from, until: clicked }).slice(0, 3).join(" · ")}` : ""}`, "ux + plataforma");
            const leaks = net.offenders({ from, until: before, secrets }).filter((x) => secrets.some((v) => x.includes(encodeURIComponent(v)) || x.includes(v)));
            R.check(!leaks.length, `[linkedin] antes do Submit, nenhum dado do CV em endereço nenhum${leaks.length ? `: ${leaks.slice(0, 3).join(" · ")}` : ""}`, "ux + plataforma");
            r.m.taps++; await gh.click("button[type=submit]");
            const sent = await pg.waitForFunction(async () => (await (await import("./local-api.js")).localApi("/api/applications")).some((a) => a.status === "applied"), null, { timeout: 45000, polling: 500 }).then(() => true, () => false);
            R.check(sent, "[linkedin] a 1ª candidatura fica como enviada, com a confirmação da empresa", "ux + extensão");
            R.check(r.m.taps <= it.gab.ui.tapsToFirstSend, `[linkedin] do drop ao 1º envio: ${r.m.taps} toques, contando o Submit conferido (meta ≤ ${it.gab.ui.tapsToFirstSend})`, UX);
          }
        }
      }
    } catch (e) { R.check(false, `[linkedin] fluxo no desktop: ${e.message.split("\n")[0]}`, UX); }
    R.check(!b.errs.length, `[linkedin] sem erros no navegador${b.errs.length ? ": " + b.errs.slice(0, 3).join(" · ") : ""}`, "?");
    await b.close();
  }

  // C2. Confira e dados que não podem aparecer: sem contato, Europass, escaneado (desktop, sem extensão).
  for (const id of ["semcontato", "europass", "escaneado"].filter(has)) {
    R.section(`C2. ${byId[id].gab.persona}`);
    const it = byId[id], b = await openBrowser({ device: { viewport: { width: 1440, height: 900 } } }), net = netLog(b.ctx, site.url), pg = await b.page();
    try {
      const from = Date.now();
      const fill = { "personal.name": "Joana Lima", "personal.email": "joana.lima@example.com", "personal.phone": "+353 85 000 1111" };
      const r = await toMagic(b, pg, it, { fill: id === "escaneado" ? {} : fill });
      if (r && id === "semcontato") for (const f of it.gab.ui.confira) R.check(r.seen.confira.includes(f), `[${id}] “Confira” pede ${f} (pediu: ${r.seen.confira.join(", ") || "nada"})`, UX);
      if (r && id === "europass") {
        const txt = (await pg.textContent("body")) + (await pg.goto(site.url + "#/profile").then(() => pg.waitForTimeout(1500)).then(() => pg.textContent("body")));
        const leak = it.gab.ui.noText.filter((s) => txt.includes(s));
        R.check(!leak.length, `[${id}] data de nascimento e nacionalidade não aparecem em tela nenhuma${leak.length ? ` (apareceu: ${leak.join(", ")})` : ""}`, "arquivos + ux");
      }
      if (r && id === "escaneado") {
        const ocr = r.seen.confira.length > 0;
        R.check(ocr || (r.seen.err && await pg.$("#fr-retry") && await pg.$("#fr-paste")), `[${id}] foto do CV: lê por OCR e pede “Confira”, ou mostra 2 saídas (${ocr ? "OCR" : r.seen.err || "nada"})`, "arquivos + ux");
        for (const f of it.gab.ocr.confirm.filter((f) => f.startsWith("personal."))) R.check(r.seen.confira.includes(f), `[${id}] com OCR, “Confira” mostra ${f}`, "arquivos + ux");
        const p = await profileNow(pg).catch(() => ({}));
        R.check(norm(p.personal?.name) === norm(it.gab.ocr.name), `[${id}] OCR acha o nome (“${p.personal?.name || ""}”)`, "arquivos");
      }
      const bad = net.offenders({ from, secrets: [it.gab.email, it.gab.name && it.gab.name.split(" ")[0]] });
      R.check(!bad.length, `[${id}] rede: só GET da mesma origem (OCR incluído)${bad.length ? `: ${bad.slice(0, 3).join(" · ")}` : ""}`, "ux + arquivos");
    } catch (e) { R.check(false, `[${id}] ${e.message.split("\n")[0]}`, UX); }
    await b.close();
  }

  // C3. iPhone 15 com CPU 4x: Ana escolhe o PDF em português pelo botão.
  if (has("portugues")) {
    R.section("C3. iPhone 15 (CPU 4x): Ana escolhe o CV em português");
    // Feed das personas: vagas reais, com uma de barista em Cork.
    const site2 = await startStatic(path.join(FIX, "personas-feed")), url0 = site.url; site.url = site2.url;
    const it = byId.portugues, b = await openBrowser({ device: "iPhone 15" }), pg = await b.page();
    try {
      const cdp = await b.ctx.newCDPSession(pg); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      const r = await toMagic(b, pg, it, { pick: true });
      if (r) {
        R.check(r.magic, `[portugues] chega ao momento mágico${r.seen.err ? ` (parou: ${r.seen.err})` : ""}`, UX);
        R.check(r.m.taps <= it.gab.ui.tapsToReady, `[portugues] do botão a “M vagas prontas”: ${r.m.taps} toques (meta ≤ ${it.gab.ui.tapsToReady}). ${r.m.log.join(" · ")}`, UX);
        warn(r.marks["sw:profile"] <= 1500, `[portugues] CPU 4x: do arquivo ao perfil em ${r.marks["sw:profile"] ?? "?"} ms (meta ≤ 1.500)`);
        warn(r.marks["sw:ready"] <= 4000, `[portugues] CPU 4x: do arquivo aos números em ${r.marks["sw:ready"] ?? "?"} ms (meta ≤ 4.000)`);
        R.check(!(await pg.$("#fr-send")), "[portugues] no celular não promete envio automático", UX);
        const cv = await pg.waitForSelector("#fr-cv .fr-cvcard", { timeout: 30000 }).catch(() => null);
        R.check(Boolean(cv), `[portugues] o 1º CV já vem pronto (barista em Cork no feed)${cv ? "" : `: ${(await pg.textContent("#fr-cv").catch(() => "")).trim().slice(0, 100)}`}`, "ux + inferencia");
        // CV com pontos em português (QA-12): antes de compartilhar, o rascunho em inglês para aceitar; nunca um "Compartilhar" que só dá erro.
        const fix = cv && await pg.$("#fr-fixpt");
        if (cv) R.check(fix ? !(await pg.$("#fr-apply")) && Boolean(await pg.$("#fr-open")) : Boolean(await pg.$("#fr-apply")) && Boolean(await pg.$("#fr-open")),
          fix ? "[portugues] no celular: CV com português pede o rascunho em inglês antes, e mostra o CV" : "[portugues] no celular: “Candidatar agora” e ver o CV", UX);
      }
    } catch (e) { R.check(false, `[portugues] ${e.message.split("\n")[0]}`, UX); }
    await b.close(); site2.close(); site.url = url0;
  }

  // C4. Sem internet depois da 1ª visita: abrir, soltar o CV e ver as vagas guardadas.
  if (has("barista")) {
    R.section("C4. Sem internet depois da 1ª visita");
    const it = byId.barista, b = await openBrowser({ device: { viewport: { width: 1440, height: 900 } } }), pg = await b.page();
    try {
      await pg.goto(site.url); await pg.waitForSelector(".hero");
      await pg.evaluate(() => navigator.serviceWorker?.ready);
      if (!(await pg.evaluate(() => Boolean(navigator.serviceWorker?.controller)))) await pg.reload();
      await pg.waitForTimeout(2500); // o SW guarda o feed e o leitor de PDF depois de abrir
      await b.ctx.setOffline(true);
      const r = await toMagic(b, pg, it);
      R.check(Boolean(r?.magic) && (await num(pg, "[data-n=matched]")) > 0, `[barista] sem internet: soltar o CV mostra perfil e vagas do cache${r?.seen.err ? ` (parou: ${r.seen.err})` : ""}`, "plataforma + ux");
      if (r?.magic) R.check(Boolean(await pg.$("#fr-cv")), "[barista] sem internet: o 1º CV sai igual", "plataforma + ux");
    } catch (e) { R.check(false, `[barista] sem internet: ${e.message.split("\n")[0]}`, "plataforma"); }
    await b.close();
  }
  site.close();
}

cleanup();
process.exit(R.done());
