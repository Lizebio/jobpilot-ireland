// Tela do StampWise: Modo Turbo (escolher, preparar e enviar em lote; fila da extensão). Carregada sob demanda pelo app.js (screen("turbo")).
// Saiu do app.js sem mudar comportamento; o que é comum a várias telas fica no app.js.
import {
  needTerms, answerKit, assistSends, qTrust, ANDROID, SITE, autoHere, fixAllPt, $, $$, ANS, EXT, LOCAL, MOBILE, NEED_FIELDS, OC, PLACES, PREFS, ROLE_SUGGESTIONS, YN, ansForm, answersOf, api, applicationFiles, bindShareApp, busy, closeModal, companyKey, confetti, countUp, cvEngine, cvPrinted, docUrl, empty, esc, extProfile, extQ, fail, hasPortuguese, homePlaces, icon, isFree, laneJob, layout, local, normTitle, offField, openModal, pl, prefOwner, qAppId, qAuto, qCap, qid, qItems, qWaiting, rankReady, readAns, refreshMe, refusedText, ring, safeUrl, saveProfile, shareAppBtn, showUpgrade, state, termsGate, toDate, toast, turbo,
} from "./app.js";

// Necessidades que não são resposta: levam a pessoa ao lugar certo do perfil.
const NEED_PLACE = { profile_education: ["#/profile/edu", "Adicionar formação"] };
const TSTEPS = ["Achar vagas", "Escolher", "Gerar CVs", "Enviar"];
function turboSteps(n) {
  return `<ol class="tsteps">${TSTEPS.map((t, i) => `<li class="${i + 1 < n ? "done" : i + 1 === n ? "on" : ""}"><span>${i + 1 < n ? icon("check") : i + 1}</span>${t}</li>`).join("")}</ol>`;
}
// "Continuar no computador" (public/celular-envio.js), de qualquer botão data-topc do Turbo.
document.addEventListener("click", (e) => { if (e.target.closest?.("[data-topc]")) import("./celular-envio.js").then((m) => m.handoff()).catch(fail); });
async function viewTurbo(arg) {
  if (!state.profile) state.profile = await api("/api/profile");
  // Celular (sem extensão): candidatar com as respostas prontas para copiar (public/celular-envio.js).
  if (arg === "fila" && !autoHere()) { history.replaceState(null, "", "#/turbo/celular"); arg = "celular"; }
  if (arg === "celular") return (await import("./celular-envio.js")).viewCelular(location.hash.split("/")[3]);
  await rankReady();
  layout("turbo", `<div class="pagehead"><div><span class="eyebrow">${icon("bolt")} Modo Turbo</span><h1 class="mt-6">${MOBILE ? "Prepare várias de uma vez." : "Enviar várias de uma vez."}</h1>
      <p class="sub">${MOBILE ? "No celular você gera um CV e uma carta para cada vaga e envia pelo site da empresa, com as respostas prontas para copiar. O envio automático roda no computador, no Chrome com a extensão." : "Só entram as vagas que o StampWise envia por você: o formulário é preenchido com o seu perfil e as suas respostas prontas, com um CV e uma carta para cada vaga, sem abrir site nem criar conta."}</p></div>
      <div class="row"><a class="btn" href="#/turbo/envios">${icon("clock")} Envios${qWaiting().length ? ` <span class="tag gold">${qWaiting().length}</span>` : ""}</a></div></div>
    <div class="turbo card" id="turbo"></div>`);
  if (arg === "fila") return turboQueue(null);
  if (arg === "envios") return turboLive();
  turboAnalyze();
}
// Busca os cargos e separa as vagas por caminho de envio. Usado pelo Turbo e pelo fim do assistente (números reais).
async function turboScan(roles, location) {
  await rankReady();
  // Cargos do plano da 1ª vez: as vagas são exatamente as que a tela "Pronto" contou (QA-01). Outros cargos: a busca.
  const plan = LOCAL && PREFS?.planCovers(state.profile, roles) ? PREFS.planIds(state.profile) : null;
  const [res, apps, info] = await Promise.all([
    plan ? [] : Promise.allSettled(roles.map((keywords) => api("/api/search", { method: "POST", body: { keywords, location } }))),
    api("/api/applications").catch(() => []),
    (LOCAL ? local.feedInfo() : api("/api/feed-info")).catch(() => null),
  ]);
  const byId = new Map(), warn = new Set();
  res.forEach((r) => (r.status === "fulfilled" ? (r.value.jobs || []).forEach((j) => byId.set(j.id, j)) : warn.add(r.reason?.message || "Uma das buscas falhou.")));
  res.forEach((r) => r.status === "fulfilled" && (r.value.errors || []).filter((e) => !/^Nenhuma vaga/.test(e)).forEach((e) => warn.add(e)));
  if (plan) (await Promise.all(plan.map((fid) => api("/api/feed/job", { method: "POST", body: { fid } }).catch(() => null)))).forEach((j) => j?.id && byId.set(j.id, j));
  else {
    // Nível (QA-22): sem chefia nem "Senior" para quem nunca teve, a não ser que a pessoa tenha pedido esse cargo.
    const fits = (await import("./firstrun.js")).levelGate(state.profile || {});
    if (roles.every(fits)) for (const [id, j] of byId) if (!j.application && !fits(j.title)) byId.delete(id);
  }
  turbo.warn = [...warn];
  turbo.autoOn = info?.auto?.greenhouse !== false;
  turbo.auto = info?.auto || { greenhouse: true };
  turbo.feedV = info?.updated_at || "";
  // Proteção do seu nome: nunca a mesma vaga, nem o mesmo cargo na mesma empresa em 90 dias; no máximo 2 por empresa em 30 dias.
  const sent = apps.filter((a) => a.applied_at || !["draft", "ready"].includes(a.status));
  const since = (a, d) => a.applied_at && Date.now() - toDate(a.applied_at) < d * 864e5;
  turbo.recentTitle = new Set(sent.filter((a) => since(a, 90)).map((a) => companyKey(a.company) + "|" + normTitle(a.title)));
  turbo.perCompany = {};
  for (const a of sent.filter((x) => since(x, 30))) turbo.perCompany[companyKey(a.company)] = (turbo.perCompany[companyKey(a.company)] || 0) + 1;
  await rankReady(); // mesma ordem da lista de vagas; a nota e o portão não mudam
  const jobs = PREFS ? PREFS.visibleRanked([...byId.values()], prefOwner(), state.profile) : [...byId.values()].sort((a, b) => (b.match_score || 0) - (a.match_score || 0));
  return { jobs, lanes: jobs.map(laneJob) };
}
function turboAnalyze() {
  const auto = state.turboAuto; state.turboAuto = null;
  const roles = (auto?.roles || PREFS?.planRoles(state.profile || {}) || state.profile?.targetRoles || []).slice(0, 5);
  const home = auto ? auto.location : (homePlaces(state.profile || {})[0] ?? "Dublin");
  const places = [...new Set([home, ...PLACES].filter(Boolean))];
  $("#turbo").innerHTML = `${turboSteps(1)}
    <form id="tf" class="tform">
      <div><label>Cargos <span class="opt">(até 5, separados por vírgula)</span></label><input name="roles" value="${esc(roles.join(", "))}" placeholder="Ex.: Customer Service, Data Analyst, Barista" required>
        <div class="chips mt-8">${ROLE_SUGGESTIONS.slice(0, 7).map((r) => `<button type="button" class="chip-add" data-r="${esc(r)}">+ ${esc(r)}</button>`).join("")}</div></div>
      <div class="row tf-row"><div class="flex-1 minw-160"><label>Onde</label><select name="location">${places.map((p) => `<option ${p === home ? "selected" : ""}>${esc(p)}</option>`).join("")}<option value="" ${home ? "" : "selected"}>Toda a Irlanda</option></select></div>
        <div class="flex-2 minw-220"><label>Encaixe mínimo com a vaga: <b id="tmv">${turbo.min}%</b></label><input type="range" name="min" min="0" max="90" step="5" value="${turbo.min}"></div></div>
      <button class="btn primary lg" id="tgo">${icon("search")} Achar vagas que o StampWise envia</button>
      <p class="tiny muted mx-0 mt-10 mb-0">A maioria das vagas do feed sai sozinha (formulários Greenhouse, Workable, SmartRecruiters e Ashby, pela extensão${LOCAL ? "" : ", ou CV por e-mail"}). As outras aparecem separadas, com o motivo. Para só enviar, sem escolher nada, use a aba <a href="#/umclique">Vagas de 1 clique</a>.</p>
    </form>`;
  const f = $("#tf");
  f.min.oninput = () => ($("#tmv").textContent = f.min.value + "%");
  f.onclick = (e) => { const b = e.target.closest("[data-r]"); if (!b) return; const cur = f.roles.value.split(",").map((x) => x.trim()).filter(Boolean); if (!cur.includes(b.dataset.r)) f.roles.value = [...cur, b.dataset.r].slice(0, 5).join(", "); };
  f.onsubmit = (e) => {
    e.preventDefault();
    const roles = f.roles.value.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 5), min = +f.min.value, location = f.location.value;
    if (!roles.length) return toast("Diga pelo menos um cargo", true);
    busy($("#tgo"), async () => {
      $("#turbo").insertAdjacentHTML("beforeend", `<div class="tscan"><div class="radar"><i></i><i></i><i></i></div><p>Procurando <b>${roles.map(esc).join(", ")}</b> e lendo o formulário de cada vaga…</p></div>`);
      turbo.jobs = (await turboScan(roles, location)).jobs;
      turbo.min = min;
      turboSelectDefault();
      turboPick();
    });
  };
  if (auto && roles.length) f.requestSubmit();
}
function turboSelectDefault() {
  const per = { ...(turbo.perCompany || {}) };
  turbo.sel = new Set();
  for (const j of turbo.jobs) {
    const ln = laneJob(j);
    if (!(ln.lane === "ready" || (ln.lane === "assist" && !ln.noExt && autoHere())) || (j.match_score || 0) < turbo.min || offField(j)) continue;
    const c = companyKey(j.company);
    if ((per[c] || 0) >= 2) continue;
    per[c] = (per[c] || 0) + 1; turbo.sel.add(j.id);
  }
}
function turboPick() {
  const J = turbo.jobs.map((j) => ({ j, l: laneJob(j) }));
  const ready = J.filter((x) => x.l.lane === "ready"), needs = J.filter((x) => x.l.lane === "needs"), ext = J.filter((x) => x.l.lane === "ext"), out = J.filter((x) => ["out", "done"].includes(x.l.lane));
  const assist = J.filter((x) => x.l.lane === "assist"), assistOff = !autoHere() || assist.some((x) => x.l.noExt);
  const byNeed = {};
  needs.forEach((x) => x.l.needs.forEach((k) => (byNeed[k] = (byNeed[k] || 0) + 1)));
  const ansNeeds = Object.keys(byNeed).filter((k) => !NEED_PLACE[k]);
  const perSel = (j) => [...turbo.sel].map((id) => turbo.jobs.find((x) => x.id === id)).filter((x) => companyKey(x?.company) === companyKey(j.company)).length + (turbo.perCompany?.[companyKey(j.company)] || 0);
  const row = ({ j, l }) => {
    const on = turbo.sel.has(j.id), capped = !on && perSel(j) >= 2, noExt = l.lane === "assist" && (l.noExt || !autoHere());
    return `<label class="trow ${capped || noExt ? "dim" : ""}"><input type="checkbox" data-j="${j.id}" ${on ? "checked" : ""} ${capped || noExt ? "disabled" : ""}>${ring(j.match_score, 40)}
      <span class="tt"><b>${esc(j.title)}</b><small>${esc(j.company || "")}${j.location ? " · " + esc(j.location) : ""}</small></span>
      ${capped ? `<span class="tag">2 por empresa/mês</span>` : offField(j) ? `<span class="tag warn" title="Vaga de outra área. Só vai se você marcar.">outra área: marque para enviar mesmo assim</span>` : l.via === "email" ? `<span class="tag ok">${icon("mail")} por e-mail</span>` : l.lane === "assist" ? `<span class="tag">${icon("eye")} você clica Enviar</span>` : `<span class="tag ok">${icon("bolt")} formulário</span>`}</label>`;
  };
  $("#turbo").innerHTML = `${turboSteps(2)}${(turbo.warn || []).map((x) => `<div class="callout warn mb-12">${icon("bulb")}<div>${esc(x)}</div></div>`).join("")}
    <div class="tstat"><div><b>${J.length}</b><span>${J.length === 1 ? "vaga encontrada" : "vagas encontradas"}</span></div><div class="hl"><b>${ready.length + ext.length}</b><span>${ready.length + ext.length === 1 ? "sai" : "saem"} em 1 clique${ext.length && !ready.length ? (MOBILE ? " pelo computador" : " com a extensão") : ""}</span></div><div><b>${needs.length}</b><span>${needs.length === 1 ? "espera uma resposta sua" : "esperam respostas suas"}</span></div>${assist.length ? `<div><b>${assist.length}</b><span>${assist.length === 1 ? "preenchida para você" : "preenchidas para você"}${MOBILE ? " no computador" : ""}</span></div>` : ""}</div>
    ${ext.length ? (MOBILE
      ? `<div class="callout mx-0 my-12">${icon("laptop")}<div><b>${pl(ext.length, "vaga sai", "vagas saem")} sozinha${ext.length > 1 ? "s" : ""} pelo computador.</b> O envio automático roda no Chrome do computador, com a extensão do StampWise. Abra o StampWise lá${LOCAL ? "" : " com esta mesma conta"}. No celular, prepare o CV pela lista de vagas e envie pelo site da empresa.
        <div class="row gap-6 mt-8"><button type="button" class="btn sm" data-topc>${icon("laptop")} Continuar no computador</button></div></div></div>`
      : `<div class="callout gold mx-0 my-12">${icon("bolt")}<div><b>${pl(ext.length, "vaga sai", "vagas saem")} em 1 clique com a extensão.</b> ${EXT.on ? "Atualize a extensão do StampWise para a versão nova (envio automático)." : "Instale a extensão do StampWise no Chrome (2 minutos) e volte aqui."} <a href="#/help">Como instalar</a></div></div>`) + `<details class="tout"><summary>Ver ${pl(ext.length, "vaga", "vagas")}</summary><div class="tlist">${ext.map(({ j }) => `<div class="trow dim">${ring(j.match_score, 34)}<span class="tt"><b>${esc(j.title)}</b><small>${esc(j.company || "")}</small></span></div>`).join("")}</div></details>` : ""}
    ${Object.keys(byNeed).length ? `<div class="tneeds"><h3 class="mx-0 mt-14 mb-6">Responda uma vez e libere mais vagas</h3>
      ${Object.entries(byNeed).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<div class="row tneed"><span class="flex-1"><b>${esc(OC.NEED_LABEL[k] || k)}</b> <span class="muted small">libera ${pl(n, "vaga")}</span></span>${NEED_PLACE[k] ? `<a class="btn sm" href="${NEED_PLACE[k][0]}">${NEED_PLACE[k][1]}</a>` : `<button class="btn sm" data-ans-need="${k}">Responder</button>`}</div>`).join("")}
      ${ansNeeds.length ? `<div class="row mt-6"><button class="btn sm primary" data-ans-need="${ansNeeds.join(",")}">${ansNeeds.length > 1 ? `Responder ${ansNeeds.length} perguntas e liberar ${pl(needs.length, "vaga")}` : `Responder e liberar ${pl(needs.length, "vaga")}`}</button></div>` : ""}</div>` : ""}
    <h3 class="mx-0 mt-18 mb-6">Prontas para enviar</h3>
    <div class="row tbar"><button class="btn sm" id="tall">Marcar as de ${turbo.min}%+</button><button class="btn sm ghost" id="tnone">Desmarcar todas</button><span class="spacer"></span><span class="muted small"><b id="tn">${turbo.sel.size}</b> selecionadas</span></div>
    <div class="tlist">${ready.map(row).join("") || `<p class="muted small px-2 py-10">${needs.length ? "Responda as perguntas acima para liberar vagas." : ext.length ? (MOBILE ? "Estas vagas saem pelo computador, com a extensão." : "Instale a extensão para liberar as vagas de formulário.") : "Nenhuma vaga de envio em 1 clique nesta busca. Tente outros cargos ou toda a Irlanda."}</p>`}</div>
    ${assist.length ? `<h3 class="mx-0 mt-18 mb-6">Preenchidas para você</h3>
    <p class="small muted mx-0 mt-0 mb-6">O StampWise abre o formulário da empresa, preenche com o seu perfil e anexa o CV feito para a vaga. Você confere e clica em Enviar no site da empresa. O StampWise não envia estas por você.${assistOff ? (MOBILE ? " Funciona no computador, com a extensão do Chrome." : ` Precisa da extensão do StampWise 1.3 ou mais nova. <a href="#/help">Como instalar</a>`) : ""}</p>
    <div class="tlist">${assist.map(row).join("")}</div>` : ""}
    ${out.length ? `<details class="tout"><summary>${out.length} fora do Turbo (precisam de você no site da empresa)</summary><div class="tlist">${out.map(({ j, l }) => `<div class="trow dim">${ring(j.match_score, 34)}<span class="tt"><b>${esc(j.title)}</b><small>${esc(j.company || "")} · ${esc(l.why)}</small></span></div>`).join("")}</div>
      <p class="tiny muted">Para estas, gere o CV pela lista de vagas e use “Abrir e preencher” da extensão: ela preenche o que der e você envia.</p></details>` : ""}
    <div class="row tsettings"><label class="row small gap-6 m-0">Até <select id="tcap">${[5, 10, 15, 20, 30].map((n) => `<option ${n === qCap() ? "selected" : ""}>${n}</option>`).join("")}</select> envios por dia</label>
      <label class="row small gap-6 m-0"><input type="checkbox" id="tauto" ${qAuto() ? "checked" : ""}> Depois das 3 primeiras conferidas, enviar sem eu conferir</label></div>
    <div class="row tfoot"><button class="btn ghost" id="tback">${icon("back")} Mudar busca</button><span class="spacer"></span><button class="btn primary lg" id="tgen">${icon("send")} ${MOBILE ? "Gerar CVs" : "Gerar CVs e enviar"} <span id="tn2">${turbo.sel.size}</span></button></div>`;
  countUp($("#turbo"));
  const sync = () => { $("#tn").textContent = $("#tn2").textContent = turbo.sel.size; $("#tgen").disabled = !turbo.sel.size; };
  $("#turbo").onchange = (e) => {
    const c = e.target.closest("[data-j]");
    if (c) { c.checked ? turbo.sel.add(+c.dataset.j) : turbo.sel.delete(+c.dataset.j); return turboPick(); }
    if (e.target.id === "tcap") localStorage.setItem("sw-cap", e.target.value);
    if (e.target.id === "tauto") localStorage.setItem("sw-auto", e.target.checked ? "1" : "0");
  };
  $("#turbo").onclick = (e) => { const b = e.target.closest("[data-ans-need]"); if (b) answerModal(b.dataset.ansNeed); };
  $("#tall").onclick = () => { turboSelectDefault(); turboPick(); };
  $("#tnone").onclick = () => { turbo.sel.clear(); turboPick(); };
  $("#tback").onclick = () => turboAnalyze();
  $("#tgen").onclick = (e) => termsGate(e.currentTarget) && turboGenerate();
  sync();
}
// Perguntas que faltam, uma por tela. Sim/Não e escolhas são um toque e já passam para a próxima.
// Cada pergunta guarda o valor num <select data-ans> (o mesmo formato do perfil); os botões só escolhem.
function answerModal(keys) {
  const list = String(keys).split(",").filter(Boolean);
  const want = new Set(list.flatMap((k) => NEED_FIELDS[k] || [k]));
  const A = answersOf();
  const qs = ANS.flatMap(([, f]) => f).filter(([k]) => want.has(k));
  if (!qs.length) return;
  const card = ([k, kind, label, hint], i) => {
    const v = A[k] == null ? "" : String(A[k]);
    const ctl = Array.isArray(kind)
      ? `<div class="qopts ${kind === YN ? "yn" : ""}" role="group" aria-label="${esc(label)}">${kind.map(([val, l]) => `<button type="button" class="qopt ${v === val ? "on" : ""}" data-v="${val}" aria-pressed="${v === val}">${l}</button>`).join("")}</div>
        <select data-ans="${k}" class="qstore" tabindex="-1" aria-hidden="true"><option value=""></option>${kind.map(([val, l]) => `<option value="${val}" ${v === val ? "selected" : ""}>${l}</option>`).join("")}</select>`
      : `<input data-ans="${k}" type="${kind === "num" ? "number" : "text"}" ${kind === "num" ? 'min="0" step="any" inputmode="decimal"' : ""} value="${esc(v)}"><button type="button" class="btn qnext mt-12">Próxima ${icon("arrow")}</button>`;
    return `<fieldset class="qcard" data-i="${i}" ${i ? "inert" : ""}><legend>${label}</legend>${hint ? `<p class="small muted">${hint}</p>` : ""}${i ? ctl : ctl.replace(/<(button type="button" class="qopt[^"]*"|input data-ans)/, "<$1 autofocus")}</fieldset>`;
  };
  openModal(`<form id="ansf" class="qflow" novalidate><div class="qhead"><span class="eyebrow">Respostas prontas · <span id="qn">1</span> de ${qs.length}</span><div class="meter"><i id="qbar" style="width:${100 / qs.length}%"></i></div></div>
    <div class="qviewport"><div class="qtrack">${qs.map(card).join("")}</div></div>
    <p class="tiny muted mx-0 mt-14 mb-0">Você responde uma vez e o StampWise usa em todos os formulários que perguntarem isso. Autorizações nunca vêm marcadas. Dá para mudar em Meu perfil › Respostas prontas.</p>
    <div class="row qfoot"><button type="button" class="btn ghost" id="qprev" disabled>${icon("back")} Voltar</button><span class="spacer"></span><button class="btn primary">Salvar e liberar vagas</button></div></form>`, { narrow: true, refresh: false });
  let at = 0;
  const cards = $$("#ansf .qcard");
  const go = (i) => {
    at = Math.max(0, Math.min(qs.length - 1, i));
    $("#ansf .qtrack").style.transform = `translateX(${-100 * at}%)`;
    cards.forEach((c, n) => (c.inert = n !== at));
    $("#qn").textContent = at + 1; $("#qbar").style.width = `${((at + 1) / qs.length) * 100}%`;
    $("#qprev").disabled = at === 0;
    cards[at].querySelector(".qopt.on, .qopt, input")?.focus({ preventScroll: true });
  };
  const next = () => { const open = cards.findIndex((c, n) => n > at && !c.querySelector("[data-ans]").value); go(open > -1 ? open : at < qs.length - 1 ? at + 1 : at); };
  const mark = (c) => { const v = c.querySelector("[data-ans]").value; c.querySelectorAll(".qopt").forEach((b) => { b.classList.toggle("on", b.dataset.v === v); b.setAttribute("aria-pressed", b.dataset.v === v); }); };
  $("#ansf").addEventListener("click", (e) => {
    const b = e.target.closest(".qopt");
    if (b) { const c = b.closest(".qcard"), sel = c.querySelector("select"); sel.value = b.dataset.v; mark(c); return setTimeout(next, 160); }
    if (e.target.closest(".qnext")) next();
    if (e.target.closest("#qprev")) go(at - 1);
  });
  $("#ansf").addEventListener("change", (e) => { if (e.target.matches("select.qstore")) mark(e.target.closest(".qcard")); });
  $("#ansf").addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input[data-ans]")) { e.preventDefault(); next(); } });
  $("#ansf").onsubmit = async (e) => {
    e.preventDefault();
    readAns($("#ansf"));
    await busy(e.submitter, async () => { await saveProfile(); closeModal(); toast("Respostas salvas."); if (location.hash.startsWith("#/umclique")) return viewUmClique(); turboSelectDefault(); if ($("#turbo")) turboPick(); });
  };
}
async function turboGenerate() {
  const list = turbo.jobs.filter((j) => turbo.sel.has(j.id));
  turbo.offOk = new Set(list.filter(offField).map((j) => j.id)); // marcadas pela pessoa mesmo sendo de outra área
  turbo.apps = [];
  $("#turbo").innerHTML = `${turboSteps(3)}
    <div class="tprog"><div class="row"><b>Gerando currículos sob medida</b><span class="spacer"></span><span class="muted small"><b id="tdone">0</b> de ${list.length}</span></div><div class="meter big"><i id="tbar" class="w-0"></i></div></div>
    <div class="tgrid">${list.map((j) => `<div class="tcard wait" data-c="${j.id}"><div class="tc-top">${ring(j.match_score, 38)}<span class="tc-st">na fila</span></div><b>${esc(j.title)}</b><small>${esc(j.company || "")}</small><div class="tc-doc"><i></i><i></i><i></i><i></i></div></div>`).join("")}</div>
    <div class="row tfoot" id="tafter" hidden></div>`;
  const queue = [...list];
  let done = 0, stop = false;
  const workers = isFree() ? 1 : 4;
  const card = (id) => $(`[data-c="${id}"]`);
  await Promise.all(Array.from({ length: workers }, async () => {
    while (queue.length && !stop) {
      const j = queue.shift(); const c = card(j.id);
      c.className = "tcard gen"; c.querySelector(".tc-st").textContent = "escrevendo…";
      try {
        const [a] = await Promise.all([api(`/api/jobs/${j.id}/prepare`, { method: "POST" }), new Promise((r) => setTimeout(r, 300))]);
        turbo.apps.push(a);
        const kw = a.cv_data?.keywords_matched?.length || 0;
        c.className = "tcard ok"; c.querySelector(".tc-top").innerHTML = `${ring(a.job?.match_score ?? j.match_score, 38)}<span class="tc-st">${icon("check")} CV pronto</span>`;
        c.querySelector(".tc-doc").innerHTML = `<span class="tiny">${kw === 1 ? "1 palavra-chave" : `${kw} palavras-chave`} da vaga no CV</span>`;
      } catch (e) {
        if (e.upgrade) { stop = true; c.className = "tcard wait"; c.querySelector(".tc-st").textContent = "precisa do Pro"; queue.forEach((q) => (card(q.id).querySelector(".tc-st").textContent = "precisa do Pro")); }
        else { c.className = "tcard err"; c.querySelector(".tc-st").textContent = "não deu"; }
      }
      done++; $("#tdone").textContent = done; $("#tbar").style.width = (done / list.length) * 100 + "%";
    }
  }));
  await refreshMe().catch(() => {});
  if (stop && turbo.apps.length) toast("As candidaturas grátis acabaram: enviando as que ficaram prontas.");
  if (stop && !turbo.apps.length) return showUpgrade("As candidaturas grátis acabaram. Com o Pro o Turbo gera e envia todas.");
  if (turbo.apps.length) turboSend(turbo.apps);
}
// Prepara o envio de uma candidatura: lê o formulário ao vivo e monta as respostas.
// Workable: o formulário não aceita leitura pelo navegador; o robô do feed guarda a especificação em feed/f-<n>.json.
async function workableSpec(id) {
  const { shardOf } = await import("./feed.js");
  const r = await fetch(new URL(`./feed/f-${shardOf(id)}.json?v=${encodeURIComponent(turbo.feedV || "")}`, import.meta.url)).catch(() => null);
  return r?.ok ? (await r.json().catch(() => ({})))[id] || null : null;
}
// Português no CV ou na carta: corrige sozinho (fixAllPt) e tenta de novo uma vez com o CV e a carta já em inglês.
const ptTried = new Set();
const ptIn = async (a, E) => E.qualityGate({ profile: state.profile || {}, job: a.job, cv: a.cv_data, letter: a.cover_letter?.body ? a.cover_letter : null }).blockers.some((x) => x.code === "pt_text") || hasPortuguese(a.cover_letter?.body);
async function ptRetry(a, allowOff) {
  if (ptTried.has(a.id)) return { error: "Não deu para tirar todo o português sozinho. Veja o CV desta vaga.", fix: true };
  ptTried.add(a.id);
  await fixAllPt(a.id).catch(() => {});
  return formItem(await api(`/api/applications/${a.id}`), { allowOff });
}
// SmartRecruiters (preenchida para você): sem a lista de perguntas. A extensão preenche pelo perfil, anexa o CV
// e a pessoa confere e clica em Enviar no site. A mesma checagem de qualidade do envio automático.
async function assistItem(a, { allowOff = false } = {}) {
  const url = (OC.assistUrl || OC.srApplyUrl)?.(String(a.job?.url || "")), key = OC.queueKey?.({ url: a.job?.url || "" });
  if (!url || !key) return { error: "Não achamos o formulário desta vaga." };
  const L = a.cover_letter || {}, E = await cvEngine();
  if (await ptIn(a, E)) return ptRetry(a, allowOff);
  const gate = E.qualityGate({ profile: state.profile, job: a.job, cv: a.cv_data, letter: L, answers: [] });
  const stop = gate.blockers.filter((b) => b.code !== "location" && !(allowOff && b.code === "off_field"));
  if (stop.length) return { error: stop.map((b) => b.pt).join(" "), fix: true, offOnly: stop.every((b) => b.code === "off_field") };
  const files = await applicationFiles(a, a.cv_data, L);
  // Extensão 1.8+: vai na fila como envio (a extensão responde na página com o kit e percorre as páginas).
  const send = assistSends().includes(/^sr-/.test(String(a.job?.external_id || "")) ? "smartrecruiters" : "ashby");
  const item = { id: qid(a.id), key, url, title: a.job?.title || "", company: a.job?.company || "", fills: [], files, assist: !send, kit: answerKit(a.job), score: a.job?.match_score, posted: a.job?.posted_at || null };
  return send ? { item } : { assist: true, item };
}
async function formItem(a, { allowOff = false } = {}) {
  const ext = String(a.job?.external_id || "");
  const m = ext.match(/^gh-(.+)-(\d+)$/), w = ext.match(/^wk-(.+)-([A-Z0-9]+)$/i);
  if (/^(sr|ab)-/.test(ext)) return assistItem(a, { allowOff }); // SmartRecruiters e Ashby: preenchida, a pessoa envia
  if (!m && !w) return { error: "Não achamos o formulário desta vaga." };
  let spec, key;
  if (w) {
    spec = await workableSpec(ext);
    if (!spec) return { error: "Não achamos o formulário desta vaga." };
    key = OC.queueKey?.({ url: spec.url }) || `wk:${w[1].toLowerCase()}:${w[2].toUpperCase()}`;
  } else {
    const [, board, jid] = m;
    const r = await fetch(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board)}/jobs/${jid}?questions=true`).catch(() => null);
    if (!r?.ok) return { error: r?.status === 404 ? "A vaga saiu do ar." : "Não conseguimos ler o formulário agora." };
    spec = OC.ghSpec(await r.json(), { board, id: jid });
    key = `gh:${board}:${jid}`;
  }
  const A = answersOf();
  const L = a.cover_letter || {};
  // O mesmo contato que a extensão usa (e-mail de exemplo → e-mail da conta).
  const ep = extProfile(), profile = { ...state.profile, personal: { ...state.profile.personal, email: ep.email, phone: ep.phone } };
  const E = await cvEngine();
  // Perguntas da empresa com opções (anos de experiência, ferramenta, idioma): só o que o perfil prova.
  // Texto livre nunca vai sem você aprovar: vira rascunho em "falta resposta".
  const answerQuestion = (q, P, job, letter) => (q.options?.length ? E.answerQuestion(q, P, job, letter) : null);
  const res = OC.resolveSpec(spec, { profile, answers: A, job: a.job, letter: L.body || "", texts: A.texts || {}, answerQuestion });
  if (res.missing.length) return { missing: res.missing.map((m) => ({ ...m, draft: m.need === "texts" ? E.answerQuestion({ label: m.l, type: "textarea", options: [] }, profile, a.job, L.body || "")?.answer || "" : "" })) };
  if (await ptIn(a, E)) return ptRetry(a, allowOff);
  const gate = E.qualityGate({ profile, job: a.job, cv: a.cv_data, letter: L, answers: res.fills.filter((f) => f.src === "cv" || f.src === "saved").map((f) => ({ label: f.l, required: true, answer: String(f.v) })) });
  // Local diferente do que você procura vira aviso: foi você que escolheu a vaga.
  // Vaga de outra área bloqueia, a não ser que a pessoa marque "Enviar mesmo assim" para esta vaga.
  const stop = gate.blockers.filter((b) => b.code !== "location" && !(allowOff && b.code === "off_field"));
  if (stop.length) return { error: stop.map((b) => b.pt).join(" "), fix: true, offOnly: stop.every((b) => b.code === "off_field") };
  const files = await applicationFiles(a, a.cv_data, L);
  const warns = gate.warnings.filter((w) => ["seniority", "english_level", "letter_short", "years"].includes(w.code)).map((w) => w.pt);
  return { warns, item: { id: qid(a.id), key, url: spec.url, title: a.job?.title || "", company: a.job?.company || "", fills: res.fills, files, score: a.job?.match_score, posted: a.job?.posted_at || null } };
}
async function turboSend(apps) {
  turbo.batch = apps.map((a) => String(a.id));
  $("#turbo").innerHTML = `${turboSteps(4)}<div class="tprog"><div class="row"><b>Lendo os formulários e montando as respostas</b><span class="spacer"></span><span class="spin"></span></div></div>
    <div class="tgrid">${apps.map((a) => `<div class="tcard ok" data-a="${a.id}"><div class="tc-top">${ring(a.job?.match_score, 38)}<span class="tc-st">${icon("clock")} preparando…</span></div><b>${esc(a.job?.title || "")}</b><small>${esc(a.job?.company || "")}</small><div class="tc-doc"></div></div>`).join("")}</div>`;
  const items = [], held = {};
  let capHit = false;
  for (const a of apps) {
    const c = $(`[data-a="${a.id}"]`), set = (cls, st, doc) => { c.className = "tcard " + cls; c.querySelector(".tc-st").innerHTML = st; c.querySelector(".tc-doc").innerHTML = doc || ""; };
    try {
      if (!LOCAL && a.job?.apply_email && !/^gh-/.test(a.job?.external_id || "") && !["manual", "import", "extension"].includes(a.job?.source)) {
        const d = await api(`/api/applications/${a.id}`);
        if (d.send?.ok && !capHit) { await api(`/api/applications/${a.id}/send`, { method: "POST" }); set("sent", `${icon("mail")} enviada`, `<span class="tiny">CV em PDF + carta, por e-mail</span>`); continue; }
        if (d.send?.code === "cap") capHit = true;
        held[a.id] = d.send?.reason || "Não deu para enviar por e-mail.";
        set("q", `${icon("bulb")} 1 passo seu`, `<span class="tiny">${esc(held[a.id])}</span>`); continue;
      }
      const r = await formItem(a, { allowOff: turbo.offOk?.has(a.job_id ?? a.job?.id) });
      const warnHtml = (w) => (w?.length ? `<span class="tiny">${icon("bulb")} ${esc(w.join(" "))}</span>` : "");
      if (r.item && r.assist) { items.push(r.item); set("ok", `${icon("eye")} preenchida para você`, `<span class="tiny">Você confere e clica em Enviar no site.</span>`); }
      else if (r.item) { items.push(r.item); set("ok", `${icon("check")} respostas prontas`, warnHtml(r.warns)); }
      else if (r.missing) { held[a.id] = r.missing; set("q", `${icon("bulb")} falta resposta`, `<button class="btn sm" data-texts="${a.id}">Responder ${r.missing.length}</button>`); }
      else if (r.offOnly) set("q", `${icon("bulb")} outra área`, `<span class="tiny">${esc(r.error)}</span><label class="check tiny mt-6"><input type="checkbox" data-offok="${a.id}"> Enviar mesmo assim</label>`);
      else set("err", "precisa de revisão", `<span class="tiny">${esc(r.error)}</span>${r.fix ? ` <a class="btn sm" href="#/pipeline/${a.id}">Revisar</a>` : ""}`);
    } catch (e) { set("err", "não deu", `<span class="tiny">${esc(e.message || "")}</span>`); }
  }
  turbo.held = held;
  $("#turbo").onclick = (e) => { const b = e.target.closest("[data-texts]"); if (b) textsModal(+b.dataset.texts); };
  // "Enviar mesmo assim": só com a pessoa marcando, vaga por vaga.
  $("#turbo").onchange = async (e) => {
    const box = e.target.closest("[data-offok]"); if (!box?.checked) return;
    const a = apps.find((x) => String(x.id) === box.dataset.offok), c = box.closest(".tcard");
    box.disabled = true;
    try {
      const r = await formItem(a, { allowOff: true });
      if (!r.item) throw new Error(r.error || "Ainda falta resposta neste formulário.");
      const q = await extQ("q-add", { items: [r.item], cap: qCap(), auto: qAuto(), trust: qTrust() });
      if (q?.refused?.length) throw new Error(refusedText(q.refused[0].why));
      c.className = "tcard ok"; c.querySelector(".tc-st").innerHTML = `${icon("check")} na fila`; c.querySelector(".tc-doc").innerHTML = "";
      toast("Na fila de envio.", false, { action: "Acompanhar", onAction: () => { history.replaceState(null, "", "#/turbo/envios"); turboLive(); } });
    } catch (err) { box.checked = false; box.disabled = false; fail(err); }
  };
  if (items.length) {
    try {
      const r = await extQ("q-add", { items, cap: qCap(), auto: qAuto(), trust: qTrust() });
      for (const x of r?.refused || []) { const c = $(`[data-a="${qAppId(x)}"]`); if (c) { c.className = "tcard err"; c.querySelector(".tc-st").textContent = x.why === "already_sent" ? "já enviada antes" : x.why === "company_limit" ? "já tem 2 nesta empresa no mês" : "já está na fila"; } }
    } catch (e) { return fail(e); }
    toast(`${pl(items.length, "candidatura", "candidaturas")} na fila de envio.`);
    setTimeout(() => { if (location.hash.startsWith("#/turbo")) { history.replaceState(null, "", "#/turbo/envios"); turboLive(); } }, 900);
  } else if ($(".tprog")) $(".tprog").innerHTML = `<b>Nada para enviar agora.</b> <span class="muted small">Veja o motivo em cada cartão.</span>`;
}
// Pergunta escrita da empresa (ex.: "Por que quer trabalhar aqui?"): a pessoa responde; fica guardada para a próxima vez.
function textsModal(appId) {
  const miss = turbo.held?.[appId];
  if (!Array.isArray(miss)) return;
  const a = turbo.apps.find((x) => x.id === appId);
  const texts = miss.filter((m) => m.need === "texts"), keys = [...new Set(miss.filter((m) => m.need !== "texts").map((m) => m.need))];
  openModal(`<h2>${esc(a?.job?.title || "Candidatura")}</h2><p class="muted small">${esc(a?.job?.company || "")}: o formulário pede o que está abaixo. Responda em inglês; o StampWise guarda e usa de novo quando outra vaga perguntar o mesmo.</p>
    <form id="txf">${texts.map((m, i) => `<div class="mb-12"><label>${esc(m.l)}</label><textarea rows="3" data-tx="${i}" required>${esc(m.draft || "")}</textarea>${m.draft ? `<span class="tiny muted">Rascunho feito com o seu perfil. Confira e ajuste.</span>` : ""}</div>`).join("")}${keys.length ? ansForm(keys) : ""}${keys.filter((k) => NEED_PLACE[k]).map((k) => `<p class="callout warn">${icon("bulb")}<span>${esc(OC.NEED_LABEL[k] || k)}. <a href="${NEED_PLACE[k][0]}">${NEED_PLACE[k][1]}</a></span></p>`).join("")}
    <div class="row end"><button class="btn primary">${icon("send")} Salvar e enviar</button></div></form>`, { refresh: false });
  $("#txf").onsubmit = async (e) => {
    e.preventDefault();
    const p = state.profile; p.answers ??= {}; p.answers.texts ??= {};
    texts.forEach((m, i) => { const v = $(`[data-tx="${i}"]`).value.trim(); if (v) p.answers.texts[OC.norm(m.l)] = v; });
    readAns($("#txf"));
    await busy(e.submitter, async () => {
      await saveProfile();
      const r = await formItem(a);
      if (!r.item) throw new Error(r.error || "Ainda falta: " + (r.missing || []).map((m) => m.l).join("; "));
      await extQ("q-add", { items: [r.item], cap: qCap(), auto: qAuto(), trust: qTrust() });
      closeModal(); toast("Na fila de envio.");
      history.replaceState(null, "", "#/turbo/envios"); turboLive();
    });
  };
}

// ---------- acompanhamento ao vivo (a fila mora na extensão) ----------
const Q_ST = { queued: ["na fila", "clock", "wait"], opening: ["abrindo o formulário…", "clock", "gen"], filling: ["preenchendo…", "sparkle", "gen"], review: ["confira e clique em Submit", "eye", "q"],
  armed: ["enviando…", "send", "gen"], submitting: ["enviando…", "send", "gen"], sent: ["enviada", "check", "sent"], needs_you: ["1 passo seu", "bulb", "q"], needs_code: ["código do e-mail", "mail", "q"],
  unconfirmed: ["não confirmada", "bulb", "q"], skipped: ["pulada", "x", "wait"], failed: ["não deu", "x", "err"] };
const Q_WHY = { form_changed: "O formulário tem pergunta que não conhecemos", captcha: "O site pediu uma verificação. Abra e resolva.", no_form: "Não achamos o formulário (a vaga pode ter fechado)", closed: "A aba foi fechada",
  timeout: "O formulário demorou demais", review_timeout: "Esperando você conferir e enviar", validation: "O site recusou alguma resposta", no_proof: "Clicamos em Enviar, mas não vimos a página de confirmação",
  interrupted: "O navegador fechou no meio do envio", security_code: "O site mandou um código para o seu e-mail", code_timeout: "O código não chegou a tempo", open: "Não deu para abrir a vaga", script: "Erro ao preencher", no_submit: "Sem envio" };
function turboLive() {
  const box = $("#turbo"); if (!box) return;
  // Redesenho ao vivo sem apagar o código que a pessoa está digitando.
  const typed = Object.fromEntries([...box.querySelectorAll("[data-code]")].map((f) => [f.dataset.code, f.c.value]));
  const focusId = document.activeElement?.closest?.("[data-code]")?.dataset.code;
  if (!EXT.on) { box.innerHTML = MOBILE ? empty("laptop", "Os envios rodam no computador", `A fila de envio fica no Chrome do computador, com a extensão do StampWise. Abra o StampWise lá${LOCAL ? "" : " com esta mesma conta"} para acompanhar. Sem computador? Envie pelo celular, uma vaga por vez, com as respostas prontas para copiar.`, `<div class="row jc-center gap-6"><a class="btn primary" href="#/turbo/celular">${icon("send")} Enviar pelo celular</a><button type="button" class="btn" data-topc>${icon("laptop")} Continuar no computador</button></div>`)
    : empty("bolt", "A fila de envio fica na extensão", "Instale a extensão do StampWise no Chrome para enviar as vagas que aceitam envio automático e acompanhar aqui.", `<a class="btn primary" href="#/help">Instalar a extensão</a>`); return; }
  const q = EXT.q || { items: [] };
  const items = qItems().sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 60);
  const n = (st) => items.filter((x) => st.includes(x.st)).length;
  const card = (x) => {
    const [t, ic, cls] = x.st === "review" && (x.rel || x.assist) ? ["aberta, esperando você clicar em Enviar", "eye", "q"] : Q_ST[x.st] || [x.st, "clock", "wait"];
    const why = x.why ? `<span class="tiny">${esc(Q_WHY[x.why] || x.why)}${x.missing?.length ? `: ${esc(x.missing.slice(0, 2).join("; "))}` : x.detail ? `: ${esc(x.detail.slice(0, 120))}` : ""}</span>` : "";
    const acts = x.st === "sent" ? (safeUrl(x.proof?.url) ? `<a class="tiny" href="${esc(safeUrl(x.proof.url))}" target="_blank" rel="noopener" title="${esc(x.proof.text || "")}">${icon("check")} ver confirmação</a>` : x.byUser ? `<span class="tiny">marcada por você</span>` : "")
      : x.st === "needs_code" ? `<form class="row qcode gap-6" data-code="${esc(x.id)}"><input name="c" placeholder="Código do e-mail" autocomplete="one-time-code" class="maxw-150" required><button class="btn sm primary">Enviar</button></form>`
      : ["needs_you", "unconfirmed", "review"].includes(x.st) ? `<div class="row gap-6 wrap"><button class="btn sm" data-qshow="${esc(x.id)}">${icon("external")} Mostrar</button><button class="btn sm ghost" data-qdone="${esc(x.id)}">Já enviei</button>${!x.submittedAt && x.st === "needs_you" ? `<button class="btn sm ghost" data-qretry="${esc(x.id)}">Tentar de novo</button>` : ""}<button class="btn sm ghost" data-qskip="${esc(x.id)}">Pular</button></div>` : "";
    return `<div class="tcard ${cls}"><div class="tc-top"><span class="tc-st">${icon(ic)} ${t}</span></div><b>${esc(x.title)}</b><small>${esc(x.company)}</small><div class="tc-doc">${why}${acts}</div></div>`;
  };
  box.innerHTML = `${turboSteps(4)}
    <div class="tstat"><div class="hl"><b>${n(["sent"])}</b><span>enviadas</span></div><div><b>${n(["queued", "opening", "filling", "armed", "submitting"])}</b><span>na fila</span></div><div><b>${qWaiting().length}</b><span>esperando você</span></div></div>
    <div class="row tbar"><span class="muted small">Hoje: ${q.sentToday || 0} de ${q.cap || qCap()} envios · ${liveMode(q, items)}</span><span class="spacer"></span>
      ${q.paused ? `<button class="btn sm primary" id="qpause" data-p="0">${icon("send")} Continuar</button>` : `<button class="btn sm" id="qpause" data-p="1">Pausar</button>`}</div>
    ${items.length ? `<div class="tgrid">${items.map(card).join("")}</div>` : empty("bolt", "Nada na fila", "Escolha vagas no Modo Turbo e toque em Gerar CVs e enviar.", `<a class="btn primary" href="#/turbo">${icon("bolt")} Começar</a>`)}
    <p class="tiny muted">Os envios abrem numa janela separada do navegador; pode continuar usando o computador. Fechar essa janela pausa a fila. “Enviada” só aparece com a página de confirmação da empresa.</p>`;
  for (const [id, v] of Object.entries(typed)) { const f = box.querySelector(`[data-code="${CSS.escape(id)}"]`); if (f) { f.c.value = v; if (id === focusId) f.c.focus(); } }
  box.onclick = async (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.id === "qpause") return extQ("q-pause", { paused: b.dataset.p === "1" }).catch(fail);
    const id = b.dataset.qshow || b.dataset.qdone || b.dataset.qskip || b.dataset.qretry;
    if (!id) return;
    if (b.dataset.qshow) return extQ("q-show", { id }).catch(fail);
    if (b.dataset.qdone && !confirm("Você enviou esta candidatura no site da empresa?")) return;
    extQ("q-resolve", { id, how: b.dataset.qdone ? "sent" : b.dataset.qskip ? "skip" : "retry" }).catch(fail);
  };
  box.onsubmit = (e) => {
    const f = e.target.closest("[data-code]"); if (!f) return;
    e.preventDefault();
    busy(f.querySelector("button"), async () => { const r = await extQ("q-code", { id: f.dataset.code, code: f.c.value.trim() }); if (!r?.ok) throw new Error(r?.error || "Não achamos os campos do código na página. Use Mostrar e cole lá."); toast("Código enviado."); });
  };
}

// Modo manual (vagas fora do Turbo): uma vaga por tela; abre o site, copia a carta, baixa o CV, marca e vai para a próxima.
async function turboQueue(ids) {
  if (!ids) ids = (await api("/api/applications")).filter((a) => ["ready", "draft"].includes(a.status) && a.kind !== "freelance").map((a) => a.id);
  let i = 0, did = 0;
  const show = async () => {
    if (i >= ids.length) {
      $("#turbo").innerHTML = `<div class="tdone">${icon("check", "lg")}<h2>Fila concluída!</h2><p class="muted">${did} candidatura${did === 1 ? "" : "s"} enviada${did === 1 ? "" : "s"} agora. Agora é acompanhar: a gente avisa a hora do follow-up.</p><a class="btn primary lg" href="#/pipeline">Ver candidaturas ${icon("arrow")}</a>${shareAppBtn()}</div>`;
      bindShareApp();
      return confetti();
    }
    const a = await api(`/api/applications/${ids[i]}`), j = a.job, L = a.cover_letter || {};
    $("#turbo").innerHTML = `<div class="tq-head"><span class="eyebrow">${i + 1} de ${ids.length}</span><div class="meter"><i style="width:${(i / ids.length) * 100}%"></i></div></div>
      <div class="tq">${ring(j.match_score, 64)}<div class="flex-1 minw-0"><h2>${esc(j.title)}</h2><p class="muted mx-0 mt-2 mb-0">${esc(j.company || "")}${j.location ? " · " + esc(j.location) : ""}</p></div></div>
      <div class="tq-steps">
        <button class="btn primary lg" id="qopen">${icon("external")} ${j.url ? "Abrir a vaga e copiar a carta" : j.apply_email ? "Abrir e-mail com a carta" : "Copiar a carta"}</button>
        <a class="btn lg" href="${LOCAL ? docUrl(a.id, "cv") : `/cv/${a.id}.pdf?dl=1`}" ${LOCAL ? 'target="_blank"' : "download"}>${icon("download")} Baixar CV</a>
      </div>
      <p class="tiny muted center">Dica: no site da vaga, anexe o CV e cole a carta (já está copiada). Leva menos de 1 minuto.</p>
      <div class="row tfoot"><button class="btn ghost" id="qskip">Pular</button><span class="spacer"></span><button class="btn gold lg" id="qok">${icon("check")} Enviei, próxima</button></div>`;
    $("#qopen").onclick = async () => {
      try { await navigator.clipboard.writeText(L.body || ""); toast("Carta copiada. Cole no site da vaga."); } catch { /* sem permissão de cópia */ }
      if (safeUrl(j.url)) window.open(safeUrl(j.url), "_blank", "noopener");
      else if (j.apply_email) location.href = `mailto:${j.apply_email}?subject=${encodeURIComponent(L.subject || "")}&body=${encodeURIComponent(L.body || "")}`;
    };
    $("#qskip").onclick = () => { i++; show(); };
    $("#qok").onclick = (e) => busy(e.target, async () => { await api(`/api/applications/${a.id}`, { method: "PATCH", body: { status: "applied" } }); did++; i++; show(); });
  };
  if (!ids.length) { $("#turbo").innerHTML = `${empty("bolt", "Nenhuma candidatura pronta", "Gere CVs na lista de vagas e as que precisam do site da empresa aparecem aqui.", `<a class="btn primary" href="#/turbo">${icon("bolt")} Começar o Turbo</a>`)}`; return; }
  show();
}

// Linha de status da fila, por site: cada um (Greenhouse, Workable, SmartRecruiters, Ashby) tem as suas 3 conferidas.
const SITE_NAME = { greenhouse: "Greenhouse", workable: "Workable", smartrecruiters: "SmartRecruiters", ashby: "Ashby" };
function liveMode(q, items = []) {
  if (!q.auto) return "você confere cada envio";
  if (q.trust || qTrust()) return "envio automático ligado desde a primeira";
  const ats = [...new Set(items.filter((x) => !["sent", "skipped", "removed"].includes(x.st)).map((x) => x.ats || "greenhouse"))];
  const left = ats.map((a) => [a, 3 - (a === "greenhouse" ? q.reviewed || 0 : q.rev?.[a] || 0)]).filter(([, n]) => n > 0);
  return left.length ? `antes do automático: ${left.map(([a, n]) => `${SITE_NAME[a] || a} ${pl(n, "conferida", "conferidas")}`).join(", ")}` : "envio automático ligado";
}
// ---------- Aba "1 clique": só as vagas que o StampWise envia sozinho ----------
// Sem passos: busca pelos cargos do perfil, já marca as que cabem (encaixe mínimo, outra área fora, no máximo 2 por empresa
// no mês) e um botão só envia todas. Quem quiser escolher cargo, cidade e encaixe usa o Modo Turbo.
// Fora do 1 clique (e por quê): vagas com captcha ou de sites que proíbem robôs (LinkedIn, Indeed), as que pedem uma
// resposta que só a pessoa tem e as de formulário que o StampWise ainda não conhece.
const ONE = (l) => l.lane === "ready" || l.lane === "ext";
async function viewUmClique() {
  if (!state.profile) state.profile = await api("/api/profile");
  const roles = (PREFS?.planRoles(state.profile || {}) || state.profile?.targetRoles || []).slice(0, 5);
  const home = homePlaces(state.profile || {})[0] ?? "";
  layout("umclique", `<div class="pagehead"><div><span class="eyebrow">${icon("bolt")} 1 clique</span><h1 class="mt-6">Vagas que saem em 1 clique</h1>
      <p class="sub">O StampWise gera o CV e a carta de cada vaga, preenche o formulário da empresa e envia. Só conta como enviada quando a empresa confirma.</p></div>
      <div class="row"><a class="btn" href="#/turbo/envios">${icon("clock")} Envios${qWaiting().length ? ` <span class="tag gold">${qWaiting().length}</span>` : ""}</a></div></div>
    <div class="turbo card" id="turbo"><div class="tscan"><div class="radar"><i></i><i></i><i></i></div><p>Procurando ${roles.length ? `<b>${roles.map(esc).join(", ")}</b>` : "vagas"} que saem em 1 clique…</p></div></div>`);
  if (!roles.length) {
    $("#turbo").innerHTML = `<p class="mx-0">Diga quais cargos você procura e o StampWise traz aqui as vagas que ele envia sozinho.</p><a class="btn primary" href="#/profile/base">${icon("user")} Escolher cargos no Meu perfil</a>`;
    return;
  }
  const { jobs, lanes } = await turboScan(roles, home);
  if (location.hash.split("/")[1] !== "umclique") return;
  turbo.jobs = jobs.filter((j, i) => ONE(lanes[i]) && !j.application);
  turbo.umNeeds = jobs.filter((j, i) => lanes[i].lane === "needs" && !j.application);
  const outN = jobs.filter((j, i) => !ONE(lanes[i]) && lanes[i].lane !== "needs" && !j.application).length;
  turbo.min = Math.min(turbo.min, 60);
  turboSelectDefault();
  umList(outN);
}
function umList(outN) {
  const J = turbo.jobs.map((j) => ({ j, l: laneJob(j) }));
  const ext = J.filter((x) => x.l.lane === "ext").length;
  const per = (j) => [...turbo.sel].map((id) => turbo.jobs.find((x) => x.id === id)).filter((x) => companyKey(x?.company) === companyKey(j.company)).length + (turbo.perCompany?.[companyKey(j.company)] || 0);
  const row = ({ j }) => {
    const on = turbo.sel.has(j.id), capped = !on && per(j) >= 2;
    return `<label class="trow ${capped ? "dim" : ""}"><input type="checkbox" data-j="${j.id}" ${on ? "checked" : ""} ${capped ? "disabled" : ""}>${ring(j.match_score, 40)}
      <span class="tt"><b>${esc(j.title)}</b><small>${esc(j.company || "")}${j.location ? " · " + esc(j.location) : ""}</small></span>
      ${capped ? `<span class="tag">2 por empresa/mês</span>` : offField(j) ? `<span class="tag warn">Outra área: só vai se você marcar</span>` : `<span class="tag ok">${icon("bolt")} 1 clique</span>`}</label>`;
  };
  const ff = ANDROID && SITE.firefoxAddonUrl;
  const howExt = MOBILE && !EXT.on
    ? (ff ? `<div class="callout gold mx-0 my-12">${icon("phone")}<div><b>No Android, o envio sozinho roda no Firefox.</b> Instale o Firefox e a extensão do StampWise nele (grátis), abra o StampWise lá e toque em Enviar todas.<div class="row gap-6 mt-8"><a class="btn sm primary" href="${esc(SITE.firefoxAddonUrl)}" target="_blank" rel="noopener">${icon("download")} Instalar no Firefox</a></div></div></div>`
      : `<div class="callout mx-0 my-12">${icon("laptop")}<div><b>${ANDROID ? "No Android, o envio sozinho roda no Firefox com a extensão; neste navegador, só no computador." : "No iPhone, o envio sozinho roda no computador."}</b> Toque em Enviar todas aqui para gerar os CVs; eles são enviados quando você abrir o StampWise no Chrome do computador${LOCAL ? " (Meus dados › Levar para outro aparelho)" : " com esta conta"}.<div class="row gap-6 mt-8"><button type="button" class="btn sm" data-topc>${icon("laptop")} Continuar no computador</button></div></div></div>`)
    : ext ? `<div class="callout gold mx-0 my-12">${icon("bolt")}<div><b>Falta só a extensão do StampWise.</b> ${EXT.on ? "Atualize para a versão nova: ela envia também SmartRecruiters e Ashby." : "Instale no Chrome ou no Edge (2 minutos, grátis): esta tela continua sozinha quando ela ligar."} <a href="#/help#extensao">Como instalar</a></div></div>` : "";
  $("#turbo").innerHTML = `${(turbo.warn || []).map((x) => `<div class="callout warn mb-12">${icon("bulb")}<div>${esc(x)}</div></div>`).join("")}
    <div class="tstat"><div class="hl"><b>${J.length}</b><span>${J.length === 1 ? "vaga sai" : "vagas saem"} em 1 clique</span></div><div><b id="tn">${turbo.sel.size}</b><span>marcadas para enviar</span></div></div>
    ${howExt}
    ${needHtml()}
    ${J.length ? `<div class="row tbar"><button class="btn sm ghost" id="tnone">Desmarcar todas</button><button class="btn sm ghost" id="tall">Marcar as que combinam</button><span class="spacer"></span><span class="muted small">Já marcamos as que combinam com você (${turbo.min}%+), no máximo 2 por empresa no mês.</span></div>
    <div class="tlist">${J.map(row).join("")}</div>${turbo.sel.size ? "" : `<p class="callout mx-0 my-12">${icon("info")}<span>${J.every(({ j }) => per(j) >= 2) ? "Você já chegou ao limite de 2 candidaturas por empresa neste mês nestas vagas (para proteger o seu nome). Volte no mês que vem ou" : "Nenhuma destas é da sua área. Marque uma acima se quiser enviar, ou"} <a href="#/turbo">procure outros cargos</a>.</span></p>`}` : `<p class="muted">Nenhuma vaga de 1 clique nova para ${esc((PREFS?.planRoles(state.profile || {}) || state.profile?.targetRoles || []).join(", "))} agora. Saem vagas novas todo dia; volte amanhã ou mude os cargos no Meu perfil.</p>`}
    ${outN ? `<p class="small muted mx-0 mt-14">${pl(outN, "outra vaga ficou", "outras vagas ficaram")} fora daqui porque precisam de você no site da empresa (captcha, LinkedIn ou Indeed, pergunta que só você responde ou formulário que o StampWise ainda não conhece). Elas estão em <a href="#/search">Vagas</a>, cada uma com o motivo.</p>` : ""}
    <div class="row tsettings"><label class="row small gap-6 m-0">Até <select id="tcap">${[5, 10, 15, 20, 30].map((n) => `<option ${n === qCap() ? "selected" : ""}>${n}</option>`).join("")}</select> envios por dia</label>
      <label class="check small m-0"><input type="checkbox" id="tauto" ${qAuto() ? "checked" : ""}> <span>Enviar sem eu conferir</span></label>
      <label class="check small m-0"><input type="checkbox" id="ttrust" ${qTrust() ? "checked" : ""} ${qAuto() ? "" : "disabled"}> <span>Pode enviar desde a primeira de cada site (sem as 3 conferidas antes; eu vejo as provas em Envios)</span></label></div>
    <div class="row tfoot"><a class="btn ghost" href="#/turbo">${icon("filter")} Outros cargos ou cidade</a><span class="spacer"></span><button class="btn primary lg" id="tgen" data-terms="inline">${icon("send")} Enviar todas (${turbo.sel.size})</button></div>${needTerms() ? `<p class="tiny muted mx-0 mt-6" id="um-terms">Ao tocar em Enviar todas, você aceita os <a href="terms.html" target="_blank">termos de uso</a> e a <a href="privacy.html" target="_blank">privacidade</a>.</p>` : ""}`;
  countUp($("#turbo"));
  $("#tgen").disabled = !turbo.sel.size;
  $("#turbo").onchange = (e) => {
    const c = e.target.closest("[data-j]");
    if (c) { c.checked ? turbo.sel.add(+c.dataset.j) : turbo.sel.delete(+c.dataset.j); return umList(outN); }
    if (e.target.id === "tcap") localStorage.setItem("sw-cap", e.target.value);
    if (e.target.id === "tauto") localStorage.setItem("sw-auto", e.target.checked ? "1" : "0");
    if (e.target.id === "ttrust") localStorage.setItem("sw-trust", e.target.checked ? "1" : "0");
    // A fila que já está na extensão passa a seguir a escolha na hora.
    if (["tauto", "ttrust", "tcap"].includes(e.target.id)) { extQ("q-auto", { auto: qAuto(), trust: qTrust(), cap: qCap() }).catch(() => {}); if (e.target.id === "tauto") umList(outN); }
  };
  $("#tall") && ($("#tall").onclick = () => { turboSelectDefault(); umList(outN); });
  $("#tnone") && ($("#tnone").onclick = () => { turbo.sel.clear(); umList(outN); });
  // Autorizações ainda sem resposta: o mesmo toque em Enviar todas abre as perguntas e, salvas, o envio segue sozinho.
  $("#tgen").onclick = (e) => {
    const A = answersOf(), auth = ["consent_privacy", "declarations", "consent_demographic"].filter((k) => typeof A[k] !== "boolean");
    if (auth.length) { turbo.umGo = true; return answerModal(auth.join(",")); }
    if (termsGate(e.currentTarget)) turboGenerate();
  };
  $("#turbo").onclick = (e) => { const b = e.target.closest("[data-ans-need]"); if (b) answerModal(b.dataset.ansNeed); };
  if (turbo.umGo) { turbo.umGo = false; if (turbo.sel.size) setTimeout(() => $("#tgen")?.click(), 50); }
  // Extensão instalada com a tela aberta: a tela se atualiza sozinha.
  if (!EXT.on && !MOBILE && ext) { clearInterval(turbo.extPoll); turbo.extPoll = setInterval(() => { if (!location.hash.startsWith("#/umclique")) return clearInterval(turbo.extPoll); if (EXT.on) { clearInterval(turbo.extPoll); toast("Extensão ligada. Suas vagas de 1 clique:"); viewUmClique(); } }, 1500); }
}
// Vagas que entram no 1 clique depois de uma resposta da pessoa (salário, aviso prévio…): respondida uma vez, vale para todas.
function needHtml() {
  const by = {};
  (turbo.umNeeds || []).forEach((j) => laneJob(j).needs.forEach((k) => (by[k] = (by[k] || 0) + 1)));
  // Autorizações que quase todo formulário exige (privacidade, declarações, diversidade). Nunca vêm marcadas: a pessoa
  // autoriza uma vez aqui e o StampWise passa por elas em todas as vagas (marketing e newsletter, nunca).
  const A = answersOf(), auth = ["consent_privacy", "declarations", "consent_demographic"].filter((k) => typeof A[k] !== "boolean");
  const authHtml = auth.length ? `<div class="callout mx-0 my-12">${icon("shield")}<div><b>Autorize uma vez e as caixas obrigatórias passam sozinhas.</b> Quase todo formulário exige aceitar o aviso de privacidade e confirmar que as informações são verdadeiras. Sem a sua autorização, essas vagas param na caixa. Caixas de marketing e newsletter nunca são marcadas.
    <div class="row gap-6 mt-8"><button type="button" class="btn sm primary" data-ans-need="${auth.join(",")}">Autorizar (${auth.length} ${auth.length > 1 ? "perguntas" : "pergunta"})</button></div></div></div>` : "";
  const keys = Object.keys(by).filter((k) => !NEED_PLACE[k] && !auth.includes(k)), place = Object.keys(by).filter((k) => NEED_PLACE[k]);
  if (!keys.length && !place.length) return authHtml;
  const n = turbo.umNeeds.length;
  return `<div class="callout gold mx-0 my-12">${icon("bolt")}<div><b>Mais ${pl(n, "vaga entra", "vagas entram")} no 1 clique com ${pl(keys.length + place.length, "resposta sua", "respostas suas")}.</b> ${[...keys, ...place].map((k) => esc(OC.NEED_LABEL[k] || k)).join(", ")}. Você responde uma vez e vale para todas as vagas.
    <div class="row gap-6 mt-8">${keys.length ? `<button type="button" class="btn sm primary" data-ans-need="${keys.join(",")}">Responder agora</button>` : ""}${place.map((k) => `<a class="btn sm" href="${NEED_PLACE[k][0]}">${NEED_PLACE[k][1]}</a>`).join("")}</div></div></div>` + authHtml;
}

export { formItem, textsModal, turboLive, turboScan, turboSend, viewTurbo, viewUmClique };
