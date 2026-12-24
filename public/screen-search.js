// Tela do StampWise: busca de vagas. Carregada sob demanda pelo app.js (screen("search")).
// Saiu do app.js sem mudar comportamento; o que é comum a várias telas fica no app.js.
import {
  $, $$, LOCAL, MOBILE, addByLink, ago, api, batchBar, bindBatch, bindJobList, busy, empty, esc, fitClass, homePlaces, icon, isFree, jobList, layout, local, markSeen, oneClick, openApplication, openJob, openModal, pl, profileEmpty, rankReady, state, toast, turbo, updateBatchBar,
} from "./app.js";

async function loadFeedAuto() {
  if (turbo.auto) return;
  const info = await (LOCAL ? local.feedInfo() : api("/api/feed-info")).catch(() => null);
  turbo.auto = info?.auto || { greenhouse: true }; turbo.feedV ||= info?.updated_at || "";
}
async function loadSaved() {
  if (!LOCAL) return;
  try { const [a, b] = await Promise.all([api("/api/jobs?kind=job"), api("/api/jobs?kind=freelance")]); state.savedIds = new Set([...a, ...b].map((j) => j.id)); } catch {}
}
async function viewSearch(kind = "job") {
  if (kind === "job") markSeen();
  [state.sources] = await Promise.all([api("/api/sources"), loadSaved(), loadFeedAuto(), rankReady()]);
  const srcs = state.sources.filter((s) => s.kind === kind);
  const isF = kind === "freelance";
  const last = state.lastSearch[kind];
  const roles = (state.profile?.targetRoles || []).slice(0, 6);
  const q = state.autoSearch || state.lastQuery?.[kind] || roles[0] || "";
  layout(isF ? "freelance" : "search", `<div class="pagehead${isF ? "" : " ph-search"}"><div><span class="eyebrow">${isF ? "Freelance" : "Buscar vagas"}</span>
      <h1 class="mt-6">${isF ? "Projetos freelance remotos." : "Ache vagas que combinam com você."}</h1>
      <p class="sub">${isF ? "Encontre projetos e gere uma proposta a partir do seu perfil." : "Procuramos em vários sites de uma vez e mostramos primeiro as de melhor encaixe."}</p></div>
    ${isF ? "" : `<div class="row">${LOCAL ? "" : `<button type="button" class="btn" id="addlink">${icon("link")} Colar link</button>`}<button type="button" class="btn" id="addman">${icon("paste")} Colar vaga</button></div>`}</div>
  <form id="sf"><div class="searchbox"><div class="f">${icon("search")}<input name="keywords" required value="${esc(q)}" placeholder="${isF ? "Ex.: wordpress, logo, tradução" : "Cargo ou palavra-chave, ex.: barista"}" aria-label="O que você procura"></div>
    ${isF ? "" : `<div class="f">${icon("globe")}<input name="location" placeholder="Cidade ou Ireland" value="${esc(state.lastLoc ?? homePlaces(state.profile || {})[0] ?? "")}" aria-label="Onde"></div>`}
    <button class="btn primary lg">Buscar</button></div>
    ${!isF ? `<div class="chiprow">${roles.length ? `<span class="tiny muted">Suas vagas:</span>${roles.map((r) => `<button type="button" class="chipbtn" data-q="${esc(r)}">${esc(r)}</button>`).join("")}<span class="spacer"></span>` : ""}<button type="button" class="chipbtn ${state.ocOnly ? "on" : ""}" id="ocf" aria-pressed="${!!state.ocOnly}">${icon("bolt")} Só envio em 1 clique</button><button type="button" class="chipbtn ${state.wt?.part ? "on" : ""}" data-wt="part" aria-pressed="${!!state.wt?.part}">Meio período</button><button type="button" class="chipbtn ${state.wt?.entry ? "on" : ""}" data-wt="entry" aria-pressed="${!!state.wt?.entry}">Sem experiência</button></div>
    <div id="live" aria-live="polite"></div>` : ""}
    <details class="more"><summary>${icon("filter")} Sites pesquisados (${srcs.filter((s) => s.enabled).length})</summary>
      <div class="row mt-10">${srcs.map((s) => `<label class="check"><input type="checkbox" name="src" value="${s.id}" ${s.enabled ? "checked" : "disabled"}> ${esc(s.label)}${s.enabled ? "" : " <span class='muted tiny'>(não configurado)</span>"}</label>`).join("")}</div></details></form>
  ${isF ? `<div class="callout mt-16">${icon("bulb")}<div>SideShift, Upwork e Fiverr não deixam buscar de fora. Copie o anúncio e use <b>Colar vaga</b> em <a href="#/jobs">Vagas salvas</a>, marcando “é freelance”.</div></div>` : ""}
  <div id="errs" class="mt-14"></div>${batchBar()}
  <div id="results">${last.length ? `<div class="jobs">${jobList(last, { kind })}</div>` : empty("search", "Faça uma busca", isF ? "Digite o tipo de projeto que você faz." : "Digite o cargo que você procura. Dica: em inglês (ex.: customer service, barista, retail).")}</div>`);

  const rerender = () => { const l = state.lastSearch[kind].filter((j) => isF || ((!state.ocOnly || oneClick(j)) && wtOk(j))); $("#results").innerHTML = l.length ? `${!isF ? `<p class="small muted mx-0 mt-0 mb-10">Marque várias vagas para preparar todas de uma vez${isFree() ? " (no plano grátis, até o limite de candidaturas completas)" : ""}.</p>` : ""}<div class="jobs">${jobList(l, { kind, q: state.lastQuery?.[kind] })}</div>` : empty("search", "Nada encontrado", "Tente outra palavra (em inglês funciona melhor) ou outra cidade."); };
  bindJobList($("#results"), async () => { state.lastSearch[kind] = await refreshList(state.lastSearch[kind], kind); rerender(); });
  bindBatch(async () => { state.lastSearch[kind] = await refreshList(state.lastSearch[kind], kind); rerender(); updateBatchBar(); });
  let runSeq = 0; // a busca automática do celular não pode sobrescrever uma busca que a pessoa fez depois
  const run = (btn, quiet = false) => {
    const fd = new FormData($("#sf")), my = ++runSeq;
    state.lastQuery = { ...(state.lastQuery || {}), [kind]: fd.get("keywords") }; state.lastLoc = fd.get("location") || "";
    if ($("#live")) $("#live").innerHTML = "";
    return busy(btn, async () => {
      const r = await api("/api/search", { method: "POST", body: { keywords: fd.get("keywords"), location: fd.get("location") || "", kind, sources: fd.getAll("src") } });
      if (my !== runSeq || !$("#sf")) return;
      state.lastSearch[kind] = r.jobs;
      $("#errs").innerHTML = r.errors.map((x) => `<div class="callout warn">${icon("bulb")}<div>${esc(x)}</div></div>`).join("");
      rerender(); if (!quiet || !r.jobs.length) toast(r.jobs.length ? `${pl(r.jobs.length, "vaga encontrada", "vagas encontradas")}.` : "Nenhuma vaga com essa busca.");
    });
  };
  $("#sf").onsubmit = (e) => { e.preventDefault(); run(e.submitter || $("#sf .btn.primary")); };
  $$("[data-q]").forEach((b) => (b.onclick = () => { $("[name=keywords]").value = b.dataset.q; run($("#sf .btn.primary")); }));
  if (!isF) { if ($("#addlink")) $("#addlink").onclick = addByLink; $("#addman").onclick = () => addManual("job"); }
  if (!isF) $$("[data-wt]").forEach((b) => (b.onclick = () => { const k = b.dataset.wt; state.wt = { ...state.wt, [k]: !state.wt?.[k] }; b.classList.toggle("on", state.wt[k]); b.setAttribute("aria-pressed", state.wt[k]); wtReady().then(() => { rerender(); liveSearch(); }); }));
  if (!isF) $("#ocf").onclick = (e) => { state.ocOnly = !state.ocOnly; e.currentTarget.classList.toggle("on", state.ocOnly); e.currentTarget.setAttribute("aria-pressed", state.ocOnly); rerender(); liveSearch(); };
  // Busca enquanto digita (modo navegador, sem internet também): prévia das vagas do feed; Enter ou Buscar traz a lista completa.
  let S = null;
  const liveSearch = async () => {
    if (isF || !S) return;
    const q = $("[name=keywords]").value.trim(), box = $("#live");
    if (q.length < 2) { box.innerHTML = ""; return; }
    try {
      const r = await S.searchJobs(q, { location: $("[name=location]").value.trim(), oneclick: state.ocOnly || undefined, part: state.wt?.part || undefined, entry: state.wt?.entry || undefined, limit: 6, profile: state.profile });
      if (!$("#live")) return;
      box.innerHTML = `<div class="live"><div class="live-h"><span><b>${r.total}</b> ${r.total === 1 ? "vaga" : "vagas"}${r.corrected ? ` para “${esc(r.corrected)}”` : ""}${r.wide ? ", na Irlanda toda (poucas na cidade)" : ""}${r.facets?.oneclick && !state.ocOnly ? ` · ${r.facets.oneclick} com envio em 1 clique` : ""}</span>${r.offline ? `<span class="tag">${icon("offline")} sem internet</span>` : ""}</div>
        ${r.jobs.map((j) => `<button type="button" class="live-i" data-fid="${esc(j.fid)}"><span class="tt"><b>${esc(j.title)}</b><small>${esc(j.company || "")}${j.location ? " · " + esc(j.location) : ""}${j.posted_at ? " · " + ago(j.posted_at) : ""}</small></span>${j.oneclick ? `<span class="tag oc">${icon("bolt")} 1 clique</span>` : ""}${j.score != null ? `<span class="fit ${fitClass(j.score)}">${j.score}%</span>` : ""}</button>`).join("")}
        ${r.total > r.jobs.length ? `<p class="tiny muted mx-4 mt-8 mb-0">Aperte Enter para ver todas.</p>` : ""}</div>`;
    } catch (e) { if (!e.aborted && $("#live")) $("#live").innerHTML = ""; }
  };
  if (!isF && LOCAL) import("./search.js").then((m) => {
    if (!m.searchAvailable?.()) return;
    S = m;
    $("[name=keywords]").addEventListener("input", liveSearch);
    $("[name=location]").addEventListener("input", liveSearch);
    $("#live").addEventListener("pointerover", (e) => { const b = e.target.closest("[data-fid]"); if (b && !b.dataset.pf) { b.dataset.pf = 1; m.prefetchJob(b.dataset.fid); } });
    $("#live").addEventListener("click", (e) => { const b = e.target.closest("[data-fid]"); if (b) busy(b, async () => { const j = await api("/api/feed/job", { method: "POST", body: { fid: b.dataset.fid } }); await openJob(j.id); }); });
  }).catch(() => {});
  // No celular, com o perfil pronto, a lista já vem pronta: ninguém precisa achar o botão Buscar.
  // Com o perfil pronto, a lista já abre com o cargo do perfil (no servidor, só no celular: a busca lá usa a rede).
  const autoProfile = (LOCAL || MOBILE) && !isF && !last?.length && q && !profileEmpty(state.profile || {}), autoMobile = MOBILE && autoProfile;
  if (state.autoSearch || autoProfile) {
    const asked = !!state.autoSearch; state.autoSearch = null;
    // No celular, depois da busca automática, a tela desce até a 1ª vaga (o formulário continua logo acima).
    run(asked ? $("#sf .btn.primary") : null, !asked).then(() => { if (autoMobile && $("#results .job")) $("#results").scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); });
  }
}
async function refreshList(list, kind) {
  const all = await api(`/api/jobs?kind=${kind}`);
  const byId = new Map(all.map((j) => [j.id, j]));
  return list.map((j) => byId.get(j.id) || j);
}
function addManual(kind, { track = false } = {}) {
  openModal(`<span class="eyebrow">${track ? "Registrar candidatura" : "Adicionar vaga"}</span><h2 class="mx-0 mt-6 mb-4">${track ? "Uma candidatura que você já enviou" : kind === "freelance" ? "Colar projeto freelance" : "Colar uma vaga"}</h2>
    <p class="sub">${track ? "Para acompanhar no quadro e no painel as candidaturas feitas por fora. Grátis e sem limite." : "Copie o anúncio do site e cole aqui. A descrição completa ajuda a fazer o CV certo."}</p>
    <div class="grid g2"><div><label>Cargo</label><input id="mt" placeholder="Ex.: Barista"></div><div><label>Empresa</label><input id="mc"></div>
    <div><label>Local</label><input id="ml" placeholder="Dublin / Remote"></div><div><label>Link <span class="opt">(opcional)</span></label><input id="mu"></div></div>
    ${track ? "" : `<label class="check mt-14"><input type="checkbox" id="mf" ${kind === "freelance" ? "checked" : ""}> É freelance (SideShift, Upwork, Fiverr…)</label>`}
    <label>Descrição ${track ? `<span class="opt">(opcional)</span>` : ""}</label><textarea id="md" rows="${track ? 4 : 9}" placeholder="Cole o texto do anúncio"></textarea>
    <div class="row mt-14"><span class="spacer"></span><button class="btn primary" id="mgo">${track ? "Registrar como enviada" : "Salvar vaga"}</button></div>`);
  // Colou o anúncio inteiro? As primeiras linhas curtas viram Cargo, Empresa e Local, só nos campos vazios (a pessoa confere).
  $("#md").addEventListener("input", () => {
    const ls = $("#md").value.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 3);
    if (!ls.length || ls[0].length > 70 || /[.!?]$/.test(ls[0])) return;
    const PLACE = /\b(ireland|dublin|cork|galway|limerick|waterford|kilkenny|remote|hybrid|county|co\.)/i;
    // "Zendesk Ireland" é empresa; "Dublin", "Dublin 2, Ireland" e "Hybrid - Cork" são local: vale mais a linha que começa pelo lugar.
    const locs = ls.filter((l, i) => i && l.length <= 60 && PLACE.test(l));
    const loc = locs.find((l) => PLACE.test(l.split(/[\s,·|-]+/)[0] + " ")) || locs[0];
    const co = ls.slice(1).find((l) => l !== loc && l.length <= 50 && !/[.!?:]$/.test(l));
    [["#mt", ls[0]], ["#mc", co], ["#ml", loc]].forEach(([id, v]) => { if (v && !$(id).value.trim()) { $(id).value = v; $(id).classList.add("autofill"); } });
  });
  $("#mgo").onclick = (e) => busy(e.target, async () => {
    if (!$("#mt").value.trim()) { $("#mt").focus(); throw new Error("Informe o cargo"); }
    const j = await api("/api/jobs", { method: "POST", body: { title: $("#mt").value, company: $("#mc").value, location: $("#ml").value, url: $("#mu").value, description: $("#md").value || (track ? `${$("#mt").value} at ${$("#mc").value}` : ""), kind: $("#mf")?.checked ? "freelance" : "job" } });
    if (track) { const a = await api(`/api/jobs/${j.id}/track`, { method: "POST" }); toast("Candidatura registrada."); openApplication(a.id); }
    else { toast("Vaga salva."); openJob(j.id); }
  });
}

// Filtros "Meio período" e "Sem experiência" (src/worktype.js): só o que o texto da vaga diz.
// O detector só carrega quando a pessoa liga um dos filtros (fora da 1ª tela).
let workType = null;
const wtReady = () => (workType ? Promise.resolve() : import("./worktype.js").then((m) => { workType = m.workType; }));
const wtOk = (j) => { if (!workType || (!state.wt?.part && !state.wt?.entry)) return true; const w = workType({ title: j.title, description: j.description || j.snippet || "", hours: j.hours }); return (!state.wt.part || w.part) && (!state.wt.entry || w.entry); };

export { addManual, viewSearch };
