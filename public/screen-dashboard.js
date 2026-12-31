// Tela do StampWise: Início (painel). Carregada sob demanda pelo app.js (screen("dash")).
// Saiu do app.js sem mudar comportamento; o que é comum a várias telas fica no app.js.
import {
  $, EXT, MOBILE, STATUS, STATUS_COLOR, ago, api, esc, firstName, hojeCtx, icon, layout, pl, profileEmpty, qWaiting, refreshBadge, ring, saveProfile, skelCards, sourceLabel, state, strength, toDate, toast, wstepKey,
} from "./app.js";

// ---------- piloto automático ----------
// Busca vagas todo dia sozinho e deixa CV + carta prontos para as de maior encaixe.
const since = (iso) => { if (!iso) return ""; const m = Math.round((Date.now() - toDate(iso)) / 60000); return m < 2 ? "agora há pouco" : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : ago(iso); };
function pilotSummary(s) {
  if (!s) return "";
  const bits = [`<b>${s.newJobs}</b> vaga${s.newJobs === 1 ? "" : "s"} nova${s.newJobs === 1 ? "" : "s"}`, `<b>${s.goodMatches}</b> com bom encaixe`];
  const sent = s.sent || [], waiting = s.prepared.filter((p) => !sent.some((x) => x.id === p.id));
  if (sent.length) bits.push(`<b>${sent.length}</b> enviada${sent.length > 1 ? "s" : ""} sozinho`);
  if (waiting.length) bits.push(`<b>${waiting.length}</b> pronta${waiting.length > 1 ? "s" : ""} para enviar`);
  const items = [...sent.map((x) => ({ ...x, sent: true })), ...waiting];
  return `<p class="pilot-last">Última busca ${since(s.at)}: ${bits.join(" · ")}.${s.needsPro ? ` <a href="#" data-upgrade>Com o Pro, ele prepara todas.</a>` : ""}${s.errors?.length ? ` <span class="muted">(${s.errors.length} site${s.errors.length > 1 ? "s" : ""} não respondeu)</span>` : ""}</p>
    ${items.length ? `<div class="pilot-list">${items.slice(0, 8).map((x) => `<a href="#/pipeline${x.appId ? "/" + x.appId : ""}" class="pilot-item">${ring(x.score, 34)}<span><b>${esc(x.title)}</b><small>${esc(x.company || "")}</small></span>${x.sent ? `<span class="tag ok" title="${esc(x.to)}">${icon("mail")} enviada</span>` : `<span class="tag gold">${icon("check")} pronta</span>`}</a>`).join("")}</div>` : ""}`;
}
function pilotCard(ap) {
  if (!ap) return "";
  if (!ap.enabled) return `<div class="card pilot off"><div class="pilot-ic">${icon("plane", "lg")}</div><div class="pilot-body"><span class="eyebrow">Piloto automático</span>
      <h3>Deixe o StampWise buscar vagas por você, todo dia.</h3>
      <p class="muted m-0">Ele procura ${ap.roles.length ? `<b>${ap.roles.map(esc).join(", ")}</b>` : "os cargos que você quer"} em ${esc(ap.location || "toda a Irlanda")}, guarda as novas e já deixa o CV e a carta prontos para as de maior encaixe${ap.canSend ? ". Quando a vaga pede o CV por e-mail, ele <b>envia sozinho</b>" : ". Para enviar, use o Modo Turbo"}.</p></div>
    <div class="pilot-act"><button class="btn" data-pilot="setup">${icon("plane")} Ligar piloto</button></div></div>`;
  const nextAt = ap.lastRun ? Math.max(0, ap.everyHours - (Date.now() - toDate(ap.lastRun)) / 36e5) : 0;
  return `<div class="card pilot on"><div class="pilot-ic live">${icon("plane", "lg")}</div><div class="pilot-body">
      <div class="row gap-8"><span class="eyebrow">Piloto automático</span><span class="live-dot">ligado</span></div>
      <h3>Buscando ${ap.roles.map(esc).join(", ")} em ${esc(ap.location)}</h3>
      <p class="muted small m-0">${ap.local ? "Roda quando você abre o app, uma vez por dia." : `Próxima busca ${nextAt < 1 ? "em breve" : `em ~${Math.round(nextAt)} h`}.`} ${ap.autoPrepare ? `Prepara CV + carta para vagas com ${ap.minScore}%+ de encaixe${ap.autoSend ? " e <b>envia sozinho</b> as que pedem CV por e-mail" : ""}.` : "Só busca (não prepara CVs)."}</p>
      ${pilotSummary(ap.lastSummary)}</div>
    <div class="pilot-act"><button class="btn primary" data-pilot="run">${icon("refresh")} Buscar agora</button><button class="btn ghost" data-pilot="setup">${icon("edit")} Ajustar</button></div></div>`;
}

// ---------- início ----------
async function viewDashboard() {
  const guiaP = import("./guia.js").catch(() => null);
  // Quem sai da tela "Pronto" antes do 1º CV terminar chega aqui com o nome e o perfil ainda vazios (QA-17).
  if (!firstName() || profileEmpty(state.profile)) [state.me, state.profile] = await Promise.all([api("/api/me"), api("/api/profile")]);
  const [s, apps, pilot] = await Promise.all([api("/api/stats"), api("/api/applications"), api("/api/autopilot").catch(() => null)]);
  const due = apps.filter((a) => a.followup_due), ready = apps.filter((a) => a.status === "ready");
  const talk = apps.find((a) => a.status === "offer") || apps.find((a) => a.status === "interview");
  const st = strength(state.profile || {});
  const hour = new Date().getHours();
  const hello = hour >= 5 && hour < 12 ? "Bom dia" : hour >= 12 && hour < 18 ? "Boa tarde" : "Boa noite";

  // Um próximo passo por vez.
  let next;
  if (st.score < 40) next = { k: "Primeiro passo", t: "Monte seu perfil", d: "Envie seu CV atual ou responda algumas perguntas. É a base de todos os currículos sob medida.", a: `<a class="btn gold lg" href="${wizardHref()}">Montar meu perfil ${icon("arrow")}</a>` };
  else if (qWaiting().length) next = { k: "1 passo seu", t: `${qWaiting().length} candidatura${qWaiting().length > 1 ? "s precisam" : " precisa"} de você`, d: "O envio automático parou numa pergunta, num código do e-mail ou esperando você conferir. Resolva e a fila continua.", a: `<a class="btn gold lg" href="#/turbo/envios">Resolver ${icon("arrow")}</a>` };
  // Entrevista ou oferta: o próximo passo é se preparar (public/entrevista.js).
  else if (talk) { const of = talk.status === "offer", co = talk.company ? ` ${of ? "da" : "na"} ${esc(talk.company)}` : "";
    next = { k: of ? "Oferta" : "Entrevista", t: of ? `Confira a oferta${co} antes de aceitar` : `Prepare a entrevista${co}`, d: of ? "Valor contra o mínimo legal, horas do visto e contrato por escrito." : "Perguntas da área e da vaga, com rascunhos em inglês feitos com o seu perfil.", a: `<a class="btn gold lg" href="#/pipeline/${talk.id}">${of ? "Conferir" : "Preparar"} ${icon("arrow")}</a>` }; }
  else if (ready.length) next = { k: "Próximo passo", t: `Envie ${ready.length === 1 ? "a candidatura pronta" : `as ${ready.length} candidaturas prontas`}`, d: MOBILE ? "O CV e a carta já estão feitos. O StampWise salva o CV no celular, abre o site da vaga e deixa as respostas prontas para copiar." : ready.length > 1 ? "O CV e a carta já estão feitos. São vagas pelo site da empresa: no modo manual você abre uma atrás da outra, e a extensão preenche." : "O CV e a carta já estão feitos. Abra, baixe o PDF, envie e marque como enviada.", a: MOBILE ? `<a class="btn gold lg" href="#/turbo/celular${ready.length === 1 ? `/${ready[0].id}` : ""}">${icon("send")} Enviar pelo celular ${icon("arrow")}</a>` : ready.length > 1 ? `<a class="btn gold lg" href="#/turbo/fila">${icon("external")} Modo manual ${icon("arrow")}</a>` : `<a class="btn gold lg" href="#/pipeline/${ready[0].id}">Abrir ${icon("arrow")}</a>` };
  else if (due.length) next = { k: "Próximo passo", t: `Faça follow-up em ${due.length} vaga${due.length > 1 ? "s" : ""}`, d: `Enviadas há ${state.me.followupDays || 7}+ dias sem resposta. Um e-mail curto lembra o recrutador de você.`, a: `<a class="btn gold lg" href="#/pipeline/${due[0].id}">Escrever follow-up ${icon("arrow")}</a>` };
  else if (apps.some((a) => a.cv_blocked && a.status === "draft")) { const b = apps.find((a) => a.cv_blocked && a.status === "draft"); next = b.cv_block === "empty"
    // CV quase vazio (QA-29): o próximo passo é o perfil, não o CV.
    ? { k: "1 passo seu", t: "Seu CV ainda está quase vazio", d: "Acrescente no perfil um trabalho, curso ou voluntariado (pode ser em português). Depois abra a candidatura e gere o CV de novo.", a: `<a class="btn gold lg" href="#/profile/exp">Completar o perfil ${icon("arrow")}</a>` }
    : { k: "1 passo seu", t: "Seu CV precisa de um ajuste", d: "Há pontos em português no perfil, e o CV sai em inglês. Fizemos um rascunho em inglês: confira e aceite.", a: `<a class="btn gold lg" href="#/pipeline/${b.id}">Ajustar o CV ${icon("arrow")}</a>` }; }
  else if (!s.applied) next = MOBILE
    ? { k: "Próximo passo", t: "Prepare seu primeiro CV sob medida", d: "Escolha uma vaga e o StampWise monta o CV e a carta em inglês, feitos para ela.", a: `<a class="btn gold lg" href="#/search">${icon("search")} Ver vagas ${icon("arrow")}</a>` }
    : { k: "Próximo passo", t: "Envie as candidaturas que saem sozinhas", d: "Na maioria das vagas (formulários Greenhouse, Workable, SmartRecruiters e Ashby) o StampWise preenche todas as páginas e envia por você, com um CV feito para cada uma. A aba Vagas de 1 clique já traz essas vagas marcadas.", a: `<a class="btn gold lg" href="#/umclique">${icon("bolt")} Ver as vagas de 1 clique ${icon("arrow")}</a>` };
  else next = { k: "Mantenha o ritmo", t: s.appliedThisWeek ? `${s.appliedThisWeek} enviada${s.appliedThisWeek > 1 ? "s" : ""} esta semana.` : "Prepare candidaturas para as melhores vagas", d: "Saem vagas novas todo dia. As de 1 clique já vêm marcadas: um toque e o StampWise envia.", a: `<a class="btn gold lg" href="#/umclique">${icon("bolt")} Vagas de 1 clique ${icon("arrow")}</a>` };

  const weeks = [];
  for (let i = 7; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - i * 7);
    const key = d.toISOString().slice(0, 10);
    const hit = s.weekly.find((w) => Math.abs(new Date(w.start) - new Date(key)) < 4 * 864e5);
    weeks.push({ label: d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }), n: hit?.n || 0, now: i === 0 });
  }
  // Meta semanal: a pessoa escolhe (ou não). Conta só o que ela enviou nesta semana (segunda a domingo).
  const goal = weekGoal(), cur = weeks[weeks.length - 1].n;
  if (goal && next.k === "Mantenha o ritmo") next.d = cur >= goal ? `Meta da semana cumprida: ${cur} de ${goal}.` : `Sua meta: ${goal} por semana. Faltam ${goal - cur}.`;
  const G = await guiaP, tip = G?.guiaTip(state.profile?.ireland?.visaStatus || "");
  const maxW = Math.max(1, goal, ...weeks.map((w) => w.n));
  const funnel = [["Enviadas", s.applied], ["Responderam", s.responded], ["Entrevistas", s.interviews], ["Ofertas", s.offers]];
  const maxF = Math.max(1, s.applied);
  // Antes do primeiro envio, só o próximo passo: números zerados não ajudam ninguém.
  const metrics = s.applied > 0;
  // A faixa de números só aparece depois da 1ª candidatura preparada (antes seria "0 0 0").
  layout("dashboard", `
  <div class="pagehead"><div><span class="eyebrow">${new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}</span>
    <h1 class="mt-6">${hello}${firstName() ? `, ${firstName()}` : ""}.</h1>
    ${metrics ? `<p class="sub">Você enviou <b>${pl(s.applied, "candidatura")}</b> e ${s.responded === 1 ? "<b>1</b> empresa respondeu" : `<b>${s.responded}</b> empresas responderam`}.</p>` : ""}</div></div>
  <div class="dash-top${st.score >= 40 ? "" : " solo"}">
    ${st.score >= 40 && apps.length ? `<nav class="today-strip" aria-label="Resumo de hoje">
      <a class="ts" href="#/hoje" id="ts-new-a"><b id="ts-new">–</b><span id="ts-new-l">novas hoje</span></a>
      <a class="ts${ready.length ? "" : " zero"}" href="#/pipeline"><b>${ready.length}</b><span>${ready.length === 1 ? "pronta" : "prontas"}</span></a>
      <a class="ts${due.length ? "" : " zero"}" href="${due.length ? `#/pipeline/${due[0].id}` : "#/pipeline"}"><b>${due.length}</b><span>sem resposta</span></a></nav>` : ""}
    <div class="dash-main">
      <div class="card hero next"><div><span class="eyebrow">${next.k}</span><h2>${next.t}</h2><p class="sub">${next.d}</p></div><div>${next.a}</div></div>
      ${EXT.on || localStorage.getItem("sw-bm-ok") === "1" ? "" : `<a class="card flat guia-tip setup-tip" href="#/favorito">${icon("bolt")}<span><b>Favorito: preencha num toque</b><small>Grátis e sem instalar nada, no ${MOBILE ? "celular" : "computador"}. Leva 1 minuto para ativar.</small></span>${icon("arrow")}</a>`}
      ${tip ? `<a class="card flat guia-tip" href="#/guia">${icon("globe")}<span><b>${esc(tip.t)}</b><small>${esc(tip.d)}</small></span>${icon("arrow")}</a>` : ""}
      ${st.score >= 40 ? `<section class="hj" id="hoje" aria-labelledby="hj-h"><div class="hj-head"><h3 id="hj-h">Para você hoje</h3><a href="#/search">Buscar vagas</a></div>
        <div id="hoje-box" aria-busy="true">${skelCards(3)}</div></section>` : ""}
    </div>
    ${st.score >= 40 || pilot?.enabled ? `<aside class="dash-side">${st.score >= 40 ? `<div id="week-box"></div>` : ""}${pilot?.enabled ? pilotCard(pilot) : ""}</aside>` : ""}
  </div>
  ${metrics ? `<div class="grid g4 mb-16">
    <div class="kpi"><span class="eyebrow">Enviadas</span><div class="v">${s.applied}</div><div class="h">${s.appliedThisWeek} nos últimos 7 dias</div></div>
    <div class="kpi"><span class="eyebrow">Responderam</span><div class="v">${s.responseRate}<small>%</small></div><div class="h">${s.responded} de ${s.applied}${s.avgDaysToResponse ? ` · em ~${s.avgDaysToResponse} dias` : ""}</div></div>
    <div class="kpi"><span class="eyebrow">Entrevistas</span><div class="v">${s.interviews}</div><div class="h">${s.offers ? pl(s.offers, "oferta") : `${s.interviewRate}% das enviadas`}</div></div>
    <div class="kpi"><span class="eyebrow">Prontas para enviar</span><div class="v">${s.byStatus.ready}</div><div class="h"><a href="#/pipeline">Abrir candidaturas</a></div></div>
  </div>
  ${due.length > 1 ? `<div class="card"><h3>${icon("mail")} Hora do follow-up</h3><p class="small muted mt-n4">Enviadas há ${state.me.followupDays || 7}+ dias sem resposta.</p>
    ${due.slice(0, 5).map((a) => `<div class="row px-0 py-10 bt-line"><span><b>${esc(a.title)}</b> <span class="muted">· ${esc(a.company || "")} · enviada ${ago(a.applied_at)}</span></span><span class="spacer"></span><a class="btn sm" href="#/pipeline/${a.id}">Escrever follow-up</a></div>`).join("")}</div>` : ""}
  <div class="grid g2">
    <div class="card"><div class="row"><h3 class="m0">Candidaturas por semana</h3><span class="spacer"></span>${goalPicker(goal)}</div>
      <p class="tiny muted goal-line">${goal ? `<b>${cur}</b> de ${goal} nesta semana${cur >= goal ? " · meta cumprida" : ""}` : "Quer uma meta? Escolha quantas por semana. Só você vê."}</p>
      <div class="bars">${weeks.map((w) => `<div class="b ${w.now ? "now" : ""} ${w.n ? "" : "zero"} ${goal && w.n >= goal ? "hit" : ""}" title="Semana de ${w.label}: ${w.n}">${w.n ? `<span>${w.n}</span>` : ""}<i style="height:${(w.n / maxW) * 100}%"></i></div>`).join("")}</div>
      <div class="bars-x">${weeks.map((w) => `<div>${w.label}</div>`).join("")}</div></div>
    <div class="card funnel"><h3>Do envio à oferta</h3>
      ${funnel.map(([l, n]) => `<div class="fr" title="${l}: ${n}"><span>${l}</span><div class="t"><i style="width:${(n / maxF) * 100}%"></i></div><b>${n}</b></div>`).join("")}
      <p class="tiny muted mb-0">Sem resposta em ${state.me.ghostDays} dias, a candidatura passa para “Sem resposta” sozinha (${s.byStatus.ghosted} até agora).</p></div>
  </div>
  <details class="card more"><summary><h3 class="m-0">${icon("chart")} Análises detalhadas</h3></summary>
    <div class="grid g2 mt-14">
      <div><h3>Por site de vagas</h3>${s.bySource.length ? `<table><tr><th>Fonte</th><th>Enviadas</th><th>Respostas</th></tr>
        ${s.bySource.map((r) => `<tr><td>${esc(sourceLabel(r.source))}</td><td>${r.applied}</td><td>${Math.round((r.responded / r.applied) * 100)}%</td></tr>`).join("")}</table>` : `<p class="muted">Aparece depois das primeiras candidaturas enviadas.</p>`}</div>
      <div><h3>Encaixe com a vaga × resposta</h3>${s.scoreBands.length ? `<table><tr><th>Encaixe</th><th>Enviadas</th><th>Respostas</th></tr>
        ${s.scoreBands.map((r) => `<tr><td>${esc(r.band)}</td><td>${r.applied}</td><td>${Math.round((r.responded / r.applied) * 100)}%</td></tr>`).join("")}</table>
        <p class="tiny muted">Vale mais enviar para menos vagas com encaixe alto?</p>` : `<p class="muted">Aparece depois das primeiras candidaturas enviadas.</p>`}</div></div>
    <div class="row mt-10">${Object.entries(s.byStatus).filter(([k]) => k !== "draft").map(([k, n]) => `<span class="tag"><span class="sdot" style="background:${STATUS_COLOR[k]}"></span>${STATUS[k]}: <b>${n}</b></span>`).join("")}</div></details>`
  : `${pilot && !pilot.enabled && st.score >= 40 ? `<p class="small muted dash-foot">${icon("plane")} Quer que o StampWise busque vagas todo dia? <button class="linkbtn" data-pilot="setup">Ligar o piloto automático</button></p>` : ""}`}`);
  refreshBadge(apps);
  if (st.score >= 40) fillHoje(apps);
  if ($("#goalsel")) $("#goalsel").onchange = async (e) => {
    state.profile.prefs = { ...state.profile.prefs, weeklyGoal: Number(e.target.value) || 0 };
    await saveProfile().catch(() => toast("Não salvou a meta. Tente de novo.", true));
    viewDashboard();
  };
}
// Meta semanal escolhida pela pessoa (fica no perfil). 0 = sem meta: nada de cobrança por padrão.
const GOALS = [5, 10, 15, 20];
function weekGoal() { const n = Number(state.profile?.prefs?.weeklyGoal); return GOALS.includes(n) ? n : 0; }
function goalPicker(goal) {
  return `<label class="goalpick tiny muted">Meta <select id="goalsel" aria-label="Meta de candidaturas por semana"><option value="0">sem meta</option>${GOALS.map((n) => `<option value="${n}" ${n === goal ? "selected" : ""}>${n} por semana</option>`).join("")}</select></label>`;
}
let hojeSeq = 0;
async function fillHoje(apps = []) {
  const box = $("#hoje-box"); if (!box) return;
  const my = ++hojeSeq, alive = () => my === hojeSeq && document.body.contains(box);
  const done = (html) => { if (!alive()) return; box.innerHTML = html; box.removeAttribute("aria-busy"); };
  const setNew = (n) => { const b = $("#ts-new"); if (b) b.textContent = n; const l = $("#ts-new-l"); if (l) l.textContent = n === 1 ? "nova hoje" : "novas hoje";
    // Dourado só quando há vaga nova: zero não chama atenção.
    $("#ts-new-a")?.classList.toggle("hot", n > 0); $("#ts-new-a")?.classList.toggle("zero", !n); window.__swAttention?.({ newMatches: n }); };
  try {
    const mod = await import("./hoje.js").catch(() => null);
    if (mod?.createHoje) {
      const wb = $("#week-box"); if (wb && mod.weekCard) wb.outerHTML = mod.weekCard(apps);
      const H = mod.createHoje(hojeCtx());
      const d = await H.load(); if (!alive()) return;
      setNew(d.fresh?.length || 0);
      await H.render(box); box.removeAttribute("aria-busy");
      return;
    }
    throw new Error("hoje.js");
  } catch (e) {
    done(`<div class="hj-err">${icon("bulb")}<p>Não deu para carregar as vagas de hoje.</p><button type="button" class="btn sm" id="hj-retry">Tentar de novo</button></div>`);
    $("#hj-retry")?.addEventListener("click", () => { box.innerHTML = skelCards(3); box.setAttribute("aria-busy", "true"); fillHoje(apps); });
  }
}
const wizardHref = () => { const n = localStorage.getItem(wstepKey()); return n && n !== "1" ? `#/start/${n}` : "#/start"; };

export { viewDashboard };
