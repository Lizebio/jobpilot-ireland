// JobPilot Ireland — SPA sem build. Rotas por hash.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const app = $("#app");
const state = { me: null, profile: null, sources: [], lastSearch: { job: [], freelance: [] }, selected: new Set() };

const STATUS = {
  draft: "Rascunho", ready: "Pronta p/ enviar", applied: "Aplicada", screening: "Triagem/contato",
  interview: "Entrevista", offer: "Oferta", rejected: "Recusada", ghosted: "Sem resposta", withdrawn: "Desisti",
};
const KANBAN = ["ready", "applied", "screening", "interview", "offer", "rejected", "ghosted", "withdrawn"];
const VISA = {
  "": "Selecione…", eu: "Cidadão UE/EEE (ex.: passaporte europeu)", stamp4: "Stamp 4", stamp1g: "Stamp 1G (graduado)",
  stamp1: "Stamp 1 (com employment permit)", stamp2: "Stamp 2 (estudante – 20h/sem)", stamp3: "Stamp 3 (dependente)",
  needs_sponsorship: "Preciso de sponsorship / permit",
};

// ---------- infra ----------
// Versão estática (GitHub Pages): o build injeta window.JOBPILOT_LOCAL e a "API" roda no navegador.
const LOCAL = Boolean(window.JOBPILOT_LOCAL);
const local = LOCAL ? await import("./local-api.js") : null;
const docUrl = (id, kind) => (LOCAL ? `cv.html?id=${id}&kind=${kind}` : `/${kind}/${id}`);

async function api(path, opts = {}) {
  if (LOCAL) return local.localApi(path, opts);
  const res = await fetch(path, { ...opts, headers: { "Content-Type": "application/json" }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.startsWith("/api/auth") && !path.startsWith("/api/account")) { state.me = null; renderAuth(); throw new Error("Sessão expirada"); }
  if (res.status === 402 && state.me) { state.me.hasAccess = false; renderPaywall(); throw new Error("Assinatura inativa"); }
  if (!res.ok) throw new Error(data.error || `Erro ${res.status}`);
  return data;
}
let toastT;
function toast(msg, err = false) {
  const t = $("#toast"); t.textContent = msg; t.className = "show" + (err ? " err" : "");
  clearTimeout(toastT); toastT = setTimeout(() => (t.className = ""), 3500);
}
async function busy(btn, fn) {
  const old = btn?.innerHTML; if (btn) { btn.disabled = true; btn.innerHTML = "⏳ " + old; }
  try { return await fn(); } catch (e) { toast(e.message, true); } finally { if (btn) { btn.disabled = false; btn.innerHTML = old; } }
}
function openModal(html) { $("#modal-body").innerHTML = html; $("#modal").hidden = false; }
function closeModal() { $("#modal").hidden = true; route(); }
$("#modal").addEventListener("click", (e) => { if (e.target.id === "modal" || e.target.classList.contains("modal-close")) closeModal(); });
document.addEventListener("keydown", (e) => e.key === "Escape" && !$("#modal").hidden && closeModal());

const scoreBadge = (s) => `<div class="score ${s >= 70 ? "hi" : s >= 40 ? "mid" : "lo"}" title="Compatibilidade com seu perfil">${s ?? "–"}</div>`;
const visaTag = (v) => v === 1 ? `<span class="tag ok">✓ oferece sponsorship</span>` : v === 0 ? `<span class="tag no">✗ exige permissão de trabalho</span>` : "";
const toDate = (d) => new Date(d.replace(" ", "T") + (d.includes("Z") || d.includes("+") ? "" : "Z"));
const fmtDate = (d) => (d ? toDate(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
function download(name, text, type = "application/json") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const ago = (d) => { if (!d) return ""; const days = Math.floor((Date.now() - new Date(d.replace(" ", "T") + (d.includes("Z") || d.includes("+") ? "" : "Z"))) / 864e5); return days <= 0 ? "hoje" : days === 1 ? "ontem" : `há ${days} dias`; };

// ---------- auth ----------
function renderAuth(mode = "login") {
  app.innerHTML = `<div class="auth">
  <div class="pitch">
    <h1>Seu currículo certo para cada vaga na Irlanda.</h1>
    <p class="sub">Cadastre tudo o que você sabe uma única vez. O JobPilot monta um CV sob medida para cada vaga, escreve a carta e acompanha cada candidatura até a resposta.</p>
    <ul>
      <li>🧠 <b>Perfil mestre + banco de conhecimento</b> — inclusive o que nunca coube no seu CV</li>
      <li>🎯 <b>CV adaptado por vaga</b> no padrão irlandês (2 páginas, ATS-friendly), sem inventar nada</li>
      <li>🔎 <b>Busca agregada</b>: Jooble IE, Careerjet IE, remoto Europa + importe qualquer link (LinkedIn, IrishJobs, Indeed…)</li>
      <li>🛂 <b>Filtro de visto</b>: Stamp 2, Stamp 4, Critical Skills — saiba quem patrocina</li>
      <li>📊 <b>Funil completo</b>: aplicadas, respostas, entrevistas, ofertas, “ghosting” automático</li>
      <li>💼 <b>Freelance</b>: encontre projetos e gere propostas</li>
    </ul>
  </div>
  <div><form class="card" id="authf">
    <h3>${mode === "login" ? "Entrar" : "Criar conta"}</h3>
    ${mode === "register" && cfg().paymentLink ? `<p class="small muted" style="margin:0">Crie a conta e depois ative a assinatura${cfg().priceLabel ? ` (${esc(cfg().priceLabel)})` : ""}. Use o mesmo e-mail no pagamento.</p>` : ""}
    ${mode === "register" ? `<label>Nome</label><input name="name" required autocomplete="name">` : ""}
    ${mode === "register" && cfg().inviteRequired ? `<label>Código de acesso</label><input name="invite" required placeholder="Recebido após a assinatura">` : ""}
    <label>E-mail</label><input name="email" type="email" required autocomplete="email">
    <label>Senha</label><input name="password" type="password" required minlength="8" autocomplete="${mode === "login" ? "current-password" : "new-password"}">
    <div class="row" style="margin-top:16px"><button class="btn primary">${mode === "login" ? "Entrar" : "Criar conta"}</button><span class="spacer"></span>
    <a href="#" id="swap">${mode === "login" ? "Criar conta" : "Já tenho conta"}</a></div>
    ${mode === "login" ? `<p class="small muted" style="margin:12px 0 0">Esqueceu a senha? ${cfg().contactEmail ? `Escreva para <a href="mailto:${esc(cfg().contactEmail)}">${esc(cfg().contactEmail)}</a>` : "Fale com o suporte"} que redefinimos para você.</p>` : ""}
  </form>
  ${cfg().paymentLink ? `<div class="card" style="text-align:center"><b>Ainda não é assinante?</b><p class="small muted" style="margin:6px 0 10px">${cfg().priceLabel ? esc(cfg().priceLabel) + " · " : ""}cancele quando quiser</p><a class="btn primary" href="${esc(cfg().paymentLink)}" target="_blank" rel="noopener">Assinar o JobPilot</a></div>` : ""}
  <p class="small muted" style="text-align:center"><a href="privacy.html" target="_blank">Privacidade e termos</a></p></div></div>`;
  $("#swap").onclick = (e) => { e.preventDefault(); renderAuth(mode === "login" ? "register" : "login"); };
  $("#authf").onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    await busy(e.submitter, async () => { await api(`/api/auth/${mode}`, { method: "POST", body }); await boot(); });
  };
}

const cfg = () => state.config || {};

function renderPaywall() {
  const link = state.me.paymentLink ? `${state.me.paymentLink}${state.me.paymentLink.includes("?") ? "&" : "?"}prefilled_email=${encodeURIComponent(state.me.email)}` : "";
  app.innerHTML = `<div class="auth" style="grid-template-columns:1fr;max-width:560px"><div class="card" style="text-align:center;padding:28px">
    <div style="font-size:40px">☘</div><h1>Ative sua assinatura</h1>
    <p class="sub">Olá, ${esc(state.me.name)}! Sua conta (${esc(state.me.email)}) está criada${state.me.plan?.status === "canceled" ? ", mas a assinatura foi cancelada" : ""}. Para usar o JobPilot, ative o acesso${cfg().priceLabel ? ` — ${esc(cfg().priceLabel)}` : ""}.</p>
    ${link ? `<a class="btn primary" href="${esc(link)}" target="_blank" rel="noopener" style="font-size:16px;padding:10px 20px">Assinar agora</a>
      <p class="small muted">Use o mesmo e-mail no pagamento. Depois de pagar, clique abaixo.</p>` : `<p class="muted">Fale com o suporte${cfg().contactEmail ? ` (${esc(cfg().contactEmail)})` : ""} para liberar seu acesso.</p>`}
    <div class="row" style="justify-content:center;margin-top:10px"><button class="btn" id="pwcheck">🔄 Já paguei — verificar</button><button class="btn" id="pwout">Sair</button></div>
    <p class="small muted" style="margin-top:16px"><a href="#" id="pwexport">Baixar meus dados</a> · <a href="privacy.html" target="_blank">Privacidade</a></p></div></div>`;
  $("#pwcheck").onclick = (e) => busy(e.target, async () => { await boot(); if (!state.me?.hasAccess) toast("Pagamento ainda não confirmado. Aguarde 1 minuto e tente de novo.", true); });
  $("#pwout").onclick = async () => { await api("/api/auth/logout", { method: "POST" }); state.me = null; renderAuth(); };
  $("#pwexport").onclick = (e) => { e.preventDefault(); location.href = "/api/account/export"; };
}

// ---------- layout ----------
const NAV = [["dashboard", "📊 Painel"], ["profile", "🧠 Perfil mestre"], ["search", "🔎 Buscar vagas"], ["jobs", "📌 Vagas salvas"], ["pipeline", "🗂️ Candidaturas"], ["freelance", "💼 Freelance"], ["help", "⚙️ Fontes & ajuda"]];
function layout(view, html) {
  const nav = [...NAV, ["account", LOCAL ? "💾 Meus dados" : "👤 Conta"], ...(state.me.isAdmin ? [["admin", "🛡️ Admin"]] : [])];
  app.innerHTML = `<div class="shell"><nav class="side"><div class="logo">☘ JobPilot<small>Ireland</small></div>
  ${nav.map(([k, l]) => `<a href="#/${k}" class="${k === view ? "active" : ""}">${l}</a>`).join("")}
  <div class="foot">${esc(state.me.name)}<br>IA: ${state.me.aiEnabled ? "Claude ✓" : "modo heurístico"}${LOCAL ? "" : `<br><a href="#" id="logout" style="color:#8fb7b1">Sair</a>`}</div></nav>
  <main>${html}</main></div>`;
  if (!LOCAL) $("#logout").onclick = async (e) => { e.preventDefault(); await api("/api/auth/logout", { method: "POST" }); state.me = null; renderAuth(); };
}

// ---------- painel ----------
async function viewDashboard() {
  const [s, apps] = await Promise.all([api("/api/stats"), api("/api/applications")]);
  const due = apps.filter((a) => a.followup_due);
  const profileOk = state.profile?.experience?.length && state.profile?.skills?.length;
  const weeks = [];
  for (let i = 7; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - i * 7);
    const key = d.toISOString().slice(0, 10);
    const hit = s.weekly.find((w) => Math.abs(new Date(w.start) - new Date(key)) < 4 * 864e5);
    weeks.push({ label: d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }), n: hit?.n || 0 });
  }
  const maxW = Math.max(1, ...weeks.map((w) => w.n));
  const funnel = [["Aplicadas", s.applied], ["Com resposta", s.responded], ["Entrevistas", s.interviews], ["Ofertas", s.offers]];
  const maxF = Math.max(1, s.applied);
  layout("dashboard", `
  <h1>Olá, ${esc(state.me.name.split(" ")[0])} 👋</h1><p class="sub">Seu funil de candidaturas.</p>
  ${!profileOk ? `<div class="hint">Comece pelo <a href="#/profile">Perfil mestre</a>: quanto mais você registrar (inclusive o que não está no seu CV atual), melhores os CVs adaptados. Você também pode <a href="#/profile/import">importar seu CV em PDF</a> ou <a href="#" id="trysample">testar com um perfil de exemplo</a>.</div>` : ""}
  ${due.length ? `<div class="card" style="border-color:#f59e0b"><h3>✉️ Hora do follow-up (${due.length})</h3><p class="small muted" style="margin-top:-6px">Enviadas há ${state.me.followupDays || 7}+ dias sem resposta. Um e-mail curto aumenta a chance de retorno.</p>
    ${due.slice(0, 5).map((a) => `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)"><span><b>${esc(a.title)}</b> · ${esc(a.company || "")} <span class="muted small">enviada ${ago(a.applied_at)}</span></span><span class="spacer"></span><a class="btn sm" href="#/pipeline/${a.id}">Preparar follow-up</a></div>`).join("")}</div>` : ""}
  <div class="grid g4" style="margin-bottom:16px">
    <div class="kpi"><div class="v">${s.applied}</div><div class="l">Candidaturas enviadas</div><div class="h">${s.appliedThisWeek} nos últimos 7 dias</div></div>
    <div class="kpi"><div class="v">${s.responseRate}%</div><div class="l">Taxa de resposta</div><div class="h">${s.responded} responderam${s.avgDaysToResponse ? ` · ~${s.avgDaysToResponse} dias` : ""}</div></div>
    <div class="kpi"><div class="v">${s.interviews}</div><div class="l">Entrevistas</div><div class="h">${s.interviewRate}% das aplicadas</div></div>
    <div class="kpi"><div class="v">${s.byStatus.ready}</div><div class="l">Prontas para enviar</div><div class="h"><a href="#/pipeline">abrir fila →</a></div></div>
  </div>
  <div class="grid g2">
    <div class="card"><h3>Candidaturas por semana</h3>
      <div class="bars">${weeks.map((w) => `<div class="b" title="${w.label}: ${w.n} candidatura(s)">${w.n ? `<span>${w.n}</span>` : ""}<i style="height:${(w.n / maxW) * 100}%"></i></div>`).join("")}</div>
      <div class="bars-x">${weeks.map((w) => `<div>${w.label}</div>`).join("")}</div>
    </div>
    <div class="card"><h3>Funil</h3>
      ${funnel.map(([l, n]) => `<div class="hbar" title="${l}: ${n}"><span>${l}</span><div class="t"><i style="width:${(n / maxF) * 100}%"></i></div><b>${n}</b></div>`).join("")}
      <p class="small muted">Sem resposta após ${state.me.ghostDays} dias, a candidatura vira “Sem resposta” automaticamente (${s.byStatus.ghosted} até agora).</p>
    </div>
  </div>
  <div class="grid g2">
    <div class="card"><h3>Por fonte</h3>${s.bySource.length ? `<table><tr><th>Fonte</th><th>Aplicadas</th><th>Responderam</th><th>Taxa</th></tr>
      ${s.bySource.map((r) => `<tr><td>${esc(r.source)}</td><td>${r.applied}</td><td>${r.responded}</td><td>${Math.round((r.responded / r.applied) * 100)}%</td></tr>`).join("")}</table>` : `<p class="muted">Nenhuma candidatura enviada ainda.</p>`}</div>
    <div class="card"><h3>Compatibilidade × resposta</h3>${s.scoreBands.length ? `<table><tr><th>Match</th><th>Aplicadas</th><th>Taxa de resposta</th></tr>
      ${s.scoreBands.map((r) => `<tr><td>${esc(r.band)}</td><td>${r.applied}</td><td>${Math.round((r.responded / r.applied) * 100)}%</td></tr>`).join("")}</table>
      <p class="small muted">Use isto para decidir: vale mais aplicar em menos vagas com match alto?</p>` : `<p class="muted">Aparece depois das primeiras candidaturas.</p>`}</div>
  </div>
  <div class="card"><h3>Status atual</h3><div class="row">${Object.entries(s.byStatus).map(([k, n]) => `<span class="tag">${STATUS[k]}: <b>${n}</b></span>`).join("")}</div></div>`);
  if ($("#trysample")) $("#trysample").onclick = (e) => { e.preventDefault(); loadSample(); };
}

async function loadSample() {
  const has = state.profile?.experience?.length || state.profile?.skills?.length;
  if (has && !confirm("Isto substitui o perfil atual pelo perfil de exemplo. Continuar?")) return;
  const { SAMPLE_PROFILE } = await import("./sample-profile.js");
  state.profile = structuredClone(SAMPLE_PROFILE);
  await saveProfile();
  if (LOCAL) state.me = await api("/api/me");
  toast("Perfil de exemplo carregado ✓ — agora busque vagas e prepare candidaturas");
  goProfile();
}
// Vai para a aba principal do perfil (mesmo se o endereço já for #/profile).
function goProfile() { if (location.hash === "#/profile") viewProfile("base", true); else location.hash = "#/profile"; }

// ---------- perfil ----------
const getPath = (o, p) => p.split(".").reduce((a, k) => a?.[k], o);
function setPath(o, p, v) { const ks = p.split("."); const last = ks.pop(); ks.reduce((a, k) => (a[k] ??= /^\d+$/.test(k) ? [] : {}), o)[last] = v; }
const field = (label, path, type = "text", ph = "") => `<div><label>${label}</label>${type === "textarea"
  ? `<textarea data-bind="${path}" placeholder="${esc(ph)}">${esc(getPath(state.profile, path) || "")}</textarea>`
  : `<input type="${type}" data-bind="${path}" value="${esc(getPath(state.profile, path) || "")}" placeholder="${esc(ph)}">`}</div>`;
const lines = (label, path, ph = "", hint = "") => `<div><label>${label}${hint ? ` <span class="muted" style="font-weight:400">— ${hint}</span>` : ""}</label><textarea data-lines="${path}" rows="4" placeholder="${esc(ph)}">${esc((getPath(state.profile, path) || []).join("\n"))}</textarea></div>`;
const chips = (label, path, ph, objKey = null) => `<div><label>${label}</label><div class="chips" data-chips="${path}" data-key="${objKey || ""}">
  ${(getPath(state.profile, path) || []).map((v, i) => `<span>${esc(objKey ? v[objKey] : v)}<button type="button" data-rm="${i}">×</button></span>`).join("")}
  <input placeholder="${esc(ph)} (Enter)"></div></div>`;

async function viewProfile(tab = "base", reload = false) {
  if (reload || !state.profile) state.profile = await api("/api/profile");
  const p = state.profile;
  p.languages_txt ??= (p.languages || []).map((l) => (typeof l === "string" ? l : [l.name, l.level].filter(Boolean).join(" – ")));
  const tabs = [["base", "Dados & Irlanda"], ["exp", `Experiência (${p.experience.length})`], ["edu", "Formação & projetos"], ["bank", `Banco de conhecimento (${p.knowledgeBank.length})`], ["import", "Importar CV"]];
  let body = "";
  if (tab === "base") body = `
    <div class="grid g3">${field("Nome completo", "personal.name")}${field("Título profissional", "personal.headline", "text", "Ex.: Full-Stack Developer")}${field("Cidade", "personal.location", "text", "Dublin, Ireland")}
    ${field("E-mail", "personal.email", "email")}${field("Telefone (+353)", "personal.phone", "tel", "+353 8x xxx xxxx")}${field("LinkedIn", "personal.linkedin")}
    ${field("GitHub", "personal.github")}${field("Site/portfólio", "personal.website")}
    <div><label>Situação de visto</label><select data-bind="ireland.visaStatus">${Object.entries(VISA).map(([k, l]) => `<option value="${k}" ${p.ireland.visaStatus === k ? "selected" : ""}>${l}</option>`).join("")}</select></div></div>
    ${p.ireland.visaStatus === "stamp2" ? `<div class="warnbox">Stamp 2: até 20h/semana no período letivo e 40h nas férias (jun–set, 15 dez–15 jan). O JobPilot destaca vagas part-time compatíveis.</div>` : ""}
    ${p.ireland.visaStatus === "needs_sponsorship" ? `<div class="warnbox">Vagas que dizem “must have right to work” recebem match baixo automaticamente. Procure funções da Critical Skills Occupations List (TI, engenharia, saúde, finanças).</div>` : ""}
    <div class="grid g2">${chips("Cargos que você busca", "targetRoles", "Ex.: Customer Support")}${chips("Condados de interesse", "ireland.counties", "Dublin, Cork…")}</div>
    ${field("Resumo profissional (base)", "summary", "textarea", "3–4 linhas sobre você. A IA adapta para cada vaga.")}
    ${chips("Competências (hard & soft skills)", "skills", "Ex.: React, Zendesk, HACCP", "name")}
    <div class="grid g2">${lines("Idiomas", "languages_txt", "English – C1\nPortuguese – Native", "um por linha")}${lines("Certificações", "certifications", "Manual Handling (2024)\nAWS Cloud Practitioner", "uma por linha")}</div>`;
  if (tab === "exp") body = `<div class="hint">Em cada experiência há dois campos: <b>o que está no seu CV</b> e <b>o que você também fez mas nunca colocou</b>. A IA escolhe o que é relevante para cada vaga — sem inventar nada.</div>
    ${p.experience.map((e, i) => `<div class="repeat"><div class="grid g3">${field("Cargo", `experience.${i}.role`)}${field("Empresa", `experience.${i}.company`)}${field("Local", `experience.${i}.location`)}
      ${field("Início", `experience.${i}.start`, "text", "Mar 2022")}${field("Fim", `experience.${i}.end`, "text", "Present")}<div>${chips("Tecnologias/ferramentas", `experience.${i}.tech`, "Ex.: SQL")}</div></div>
      <div class="grid g2">${lines("Bullets do CV", `experience.${i}.bullets`, "Reduced ticket backlog by 40%…", "um por linha")}${lines("O que mais você fez (fora do CV)", `experience.${i}.hidden`, "Treinei 3 novos colegas\nCriei planilha que automatizou o relatório semanal", "um por linha")}</div>
      <div class="row end"><button class="btn sm danger" data-del="experience.${i}">Remover</button></div></div>`).join("")}
    <button class="btn" data-add="experience">+ Adicionar experiência</button>`;
  if (tab === "edu") body = `<h3>Formação</h3>${p.education.map((e, i) => `<div class="repeat"><div class="grid g4">${field("Curso/grau", `education.${i}.degree`, "text", "BSc Computer Science / QQI Level 6")}${field("Instituição", `education.${i}.school`)}${field("Início", `education.${i}.start`)}${field("Fim", `education.${i}.end`)}</div>
      <div class="row end"><button class="btn sm danger" data-del="education.${i}">Remover</button></div></div>`).join("")}
    <button class="btn" data-add="education">+ Formação</button>
    <h3 style="margin-top:22px">Projetos</h3>${p.projects.map((e, i) => `<div class="repeat"><div class="grid g2">${field("Nome", `projects.${i}.name`)}${field("Link", `projects.${i}.link`)}</div>
      ${field("Descrição", `projects.${i}.description`, "textarea")}${chips("Tecnologias", `projects.${i}.tech`, "Ex.: Python")}
      <div class="row end"><button class="btn sm danger" data-del="projects.${i}">Remover</button></div></div>`).join("")}
    <button class="btn" data-add="projects">+ Projeto</button>`;
  if (tab === "bank") body = `<div class="hint">Anote aqui <b>tudo</b> que você sabe ou já fez e que normalmente não entra no CV: cursos online, trabalho voluntário, freelas, ferramentas que domina, conquistas, idiomas, hobbies relevantes. Use tags para facilitar o match.</div>
    ${p.knowledgeBank.map((k, i) => `<div class="repeat">${field("O que você sabe/fez", `knowledgeBank.${i}.text`, "textarea", "Ex.: Organizei a logística de um evento com 300 pessoas na igreja da comunidade")}
      ${chips("Tags", `knowledgeBank.${i}.tags`, "Ex.: logistics, event management")}<div class="row end"><button class="btn sm danger" data-del="knowledgeBank.${i}">Remover</button></div></div>`).join("")}
    <button class="btn" data-add="knowledgeBank">+ Adicionar item</button>`;
  if (tab === "import") body = `<p>${state.me.aiEnabled ? "A IA lê seu CV e preenche o perfil inteiro (experiências, formação, skills)." : "<b>Sem IA configurada</b>: extraímos o resumo e as competências; complete as experiências nas outras abas."} Você revisa antes de salvar.</p>
    <div class="row" style="margin-bottom:12px"><label class="btn primary" style="margin:0;color:#fff">📄 Enviar arquivo do CV (${LOCAL ? "TXT" : "PDF ou TXT"})<input type="file" id="cvfile" accept="${LOCAL ? ".txt,text/plain" : ".pdf,.txt,application/pdf,text/plain"}" hidden></label>
      <span class="muted small">ou cole o texto abaixo</span><span class="spacer"></span><button class="btn" id="sample">✨ Usar perfil de exemplo</button></div>
    <textarea id="cvtext" rows="12" placeholder="Cole o texto do CV aqui…"></textarea><div class="row" style="margin-top:10px"><button class="btn primary" id="doimport">Importar texto para o perfil</button></div>`;

  layout("profile", `<div class="row"><div><h1>Perfil mestre</h1><p class="sub">A base de onde saem todos os seus CVs.</p></div><span class="spacer"></span><button class="btn primary" id="saveprof">💾 Salvar perfil</button></div>
  <div class="tabs">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? "on" : ""}">${l}</button>`).join("")}</div><div class="card" id="pform">${body}</div>`);

  const form = $("#pform");
  form.addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset.bind) setPath(p, t.dataset.bind, t.value);
    if (t.dataset.lines) setPath(p, t.dataset.lines, t.value.split("\n").map((x) => x.trim()).filter(Boolean));
  });
  form.addEventListener("change", (e) => { if (e.target.dataset.bind === "ireland.visaStatus") { setPath(p, "ireland.visaStatus", e.target.value); viewProfile(tab); } });
  form.addEventListener("keydown", (e) => {
    const box = e.target.closest("[data-chips]");
    if (!box || e.key !== "Enter") return;
    e.preventDefault();
    const val = e.target.value.trim(); if (!val) return;
    const arr = getPath(p, box.dataset.chips) || []; setPath(p, box.dataset.chips, arr);
    val.split(",").map((v) => v.trim()).filter(Boolean).forEach((v) => arr.push(box.dataset.key ? { [box.dataset.key]: v } : v));
    viewProfile(tab).then(() => $(`[data-chips="${box.dataset.chips}"] input`)?.focus());
  });
  form.addEventListener("click", (e) => {
    const rm = e.target.dataset.rm, del = e.target.dataset.del, add = e.target.dataset.add;
    if (rm !== undefined) { getPath(p, e.target.closest("[data-chips]").dataset.chips).splice(+rm, 1); viewProfile(tab); }
    if (del) { const ks = del.split("."); const i = +ks.pop(); getPath(p, ks.join(".")).splice(i, 1); viewProfile(tab); }
    if (add) {
      const blank = { experience: { role: "", company: "", location: "", start: "", end: "", bullets: [], hidden: [], tech: [] }, education: { degree: "", school: "", start: "", end: "" }, projects: { name: "", link: "", description: "", tech: [] }, knowledgeBank: { text: "", tags: [] } }[add];
      p[add].push(blank); viewProfile(tab);
    }
  });
  $$("[data-tab]").forEach((b) => (b.onclick = () => viewProfile(b.dataset.tab)));
  $("#saveprof").onclick = (e) => busy(e.target, async () => { await saveProfile(); toast("Perfil salvo ✓"); });
  const imported = async (r) => { state.profile = r.profile; await saveProfile(); toast(`CV importado (${r.mode === "ai" ? "IA" : "básico"}) — revise as abas`); goProfile(); };
  const imp = $("#doimport");
  if (imp) imp.onclick = () => busy(imp, async () => imported(await api("/api/profile/import", { method: "POST", body: { text: $("#cvtext").value } })));
  if ($("#sample")) $("#sample").onclick = () => loadSample();
  const file = $("#cvfile");
  if (file) file.onchange = () => busy(file.parentElement, async () => {
    const f = file.files[0]; if (!f) return;
    if (f.size > 8 * 1024 * 1024) throw new Error("Arquivo maior que 8 MB");
    if (LOCAL || /\.txt$/i.test(f.name)) return imported(await api("/api/profile/import", { method: "POST", body: { text: await f.text() } }));
    const data = await new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = fail; r.readAsDataURL(f); });
    imported(await api("/api/profile/import-file", { method: "POST", body: { filename: f.name, data } }));
  });
}
async function saveProfile() {
  const p = state.profile;
  if (p.languages_txt) p.languages = p.languages_txt.map((l) => { const [name, level = ""] = l.split(/\s+[–-]\s+/); return { name, level }; });
  const { languages_txt, ...clean } = p;
  state.profile = clean;
  await api("/api/profile", { method: "PUT", body: clean });
}
// ---------- vagas: lista reutilizável ----------
function jobList(jobs, { selectable = true, kind = "job" } = {}) {
  if (!jobs.length) return `<p class="muted">Nenhuma vaga aqui ainda.</p>`;
  return jobs.map((j) => {
    const m = j.match_data || {};
    return `<div class="job" data-id="${j.id}">
      ${selectable && !j.application ? `<input type="checkbox" data-sel="${j.id}" ${state.selected.has(j.id) ? "checked" : ""} aria-label="Selecionar">` : "<span></span>"}
      ${scoreBadge(j.match_score)}
      <div><div class="t">${esc(j.title)}</div><div class="c">${esc(j.company || "")} · ${esc(j.location || "")}${j.salary ? ` · 💶 ${esc(j.salary)}` : ""} · <span class="muted">${esc(j.source)}${j.posted_at ? " · " + ago(j.posted_at) : ""}</span></div>
        <div>${visaTag(j.visa_sponsorship)}${j.remote ? `<span class="tag brand">remoto/híbrido</span>` : ""}
        ${(m.keywords_matched || []).slice(0, 6).map((k) => `<span class="tag ok">${esc(k)}</span>`).join("")}${(m.keywords_missing || []).slice(0, 4).map((k) => `<span class="tag miss" title="Pedido na vaga, não encontrado no seu perfil">${esc(k)}?</span>`).join("")}</div></div>
      <div class="row actions">
        <button class="btn sm" data-open="${j.id}">Ver</button>
        ${j.application ? `<a class="btn sm" href="#/pipeline/${j.application.id}">${STATUS[j.application.status]}</a>` : `<button class="btn sm primary" data-prep="${j.id}">${kind === "freelance" ? "✍️ Proposta" : "✨ Preparar CV"}</button>`}
      </div></div>`;
  }).join("");
}
function bindJobList(root, refresh) {
  root.addEventListener("change", (e) => { const id = +e.target.dataset.sel; if (id) { e.target.checked ? state.selected.add(id) : state.selected.delete(id); updateBatchBar(); } });
  root.addEventListener("click", async (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.open) openJob(+b.dataset.open);
    if (b.dataset.prep) await busy(b, async () => { const a = await api(`/api/jobs/${b.dataset.prep}/prepare`, { method: "POST" }); toast("Candidatura preparada ✓"); openApplication(a.id); refresh?.(); });
  });
}
function updateBatchBar() {
  const bar = $("#batchbar"); if (!bar) return;
  bar.hidden = !state.selected.size;
  $("#batchn").textContent = state.selected.size;
}
const batchBar = () => `<div class="card row" id="batchbar" hidden style="position:sticky;top:8px;z-index:5;border-color:var(--brand)">
  <b><span id="batchn">0</span> selecionada(s)</b><span class="spacer"></span><button class="btn" id="batchclear">Limpar</button><button class="btn primary" id="batchgo">✨ Preparar CV + carta para todas</button></div>`;
function bindBatch(after) {
  $("#batchclear").onclick = () => { state.selected.clear(); $$("[data-sel]").forEach((c) => (c.checked = false)); updateBatchBar(); };
  $("#batchgo").onclick = (e) => busy(e.target, async () => {
    const r = await api("/api/jobs/prepare-batch", { method: "POST", body: { ids: [...state.selected] } });
    const ok = r.filter((x) => x.ok).length;
    toast(`${ok} candidatura(s) prontas${r.length - ok ? `, ${r.length - ok} com erro` : ""}. Veja em Candidaturas → “Pronta p/ enviar”.`, r.length !== ok);
    state.selected.clear(); after?.();
  });
  updateBatchBar();
}

async function openJob(id) {
  const j = await api(`/api/jobs/${id}`);
  const m = j.match_data || {};
  openModal(`<div class="row" style="align-items:flex-start">${scoreBadge(j.match_score)}<div><h1>${esc(j.title)}</h1><p class="sub" style="margin:0">${esc(j.company || "")} · ${esc(j.location || "")}${j.salary ? " · " + esc(j.salary) : ""}</p>
    <div>${visaTag(j.visa_sponsorship)}</div></div></div>
    ${m.summary ? `<div class="hint">${esc(m.summary)} <span class="muted">(${m.mode === "ai" ? "análise IA" : "análise rápida"})</span></div>` : ""}
    <div class="grid g2"><div><label>Você tem</label>${(m.keywords_matched || []).map((k) => `<span class="tag ok">${esc(k)}</span>`).join("") || "<span class='muted'>—</span>"}</div>
    <div><label>A vaga pede e não achamos no seu perfil</label>${(m.keywords_missing || []).map((k) => `<span class="tag miss">${esc(k)}</span>`).join("") || "<span class='muted'>—</span>"}</div></div>
    <label>Descrição</label><pre class="desc">${esc(j.description)}</pre>
    <div class="row" style="margin-top:14px">${j.url ? `<a class="btn" href="${esc(j.url)}" target="_blank" rel="noopener">Abrir anúncio ↗</a>` : ""}
      <button class="btn" id="ana">🔬 Análise detalhada${state.me.aiEnabled ? " (IA)" : ""}</button><button class="btn danger" id="deljob">Excluir</button><span class="spacer"></span>
      ${j.application ? `<button class="btn primary" id="goapp">Ver candidatura</button>` : `<button class="btn primary" id="prep">✨ Preparar ${j.kind === "freelance" ? "proposta" : "CV + carta"}</button>`}</div>`);
  $("#ana").onclick = (e) => busy(e.target, async () => { await api(`/api/jobs/${id}/analyze`, { method: "POST" }); openJob(id); });
  $("#deljob").onclick = async () => { if (confirm("Excluir esta vaga?")) { await api(`/api/jobs/${id}`, { method: "DELETE" }); closeModal(); } };
  if ($("#goapp")) $("#goapp").onclick = () => openApplication(j.application.id);
  if ($("#prep")) $("#prep").onclick = (e) => busy(e.target, async () => { const a = await api(`/api/jobs/${id}/prepare`, { method: "POST" }); openApplication(a.id); });
}

// ---------- buscar ----------
async function viewSearch(kind = "job") {
  state.sources = await api("/api/sources");
  const srcs = state.sources.filter((s) => s.kind === kind);
  const isF = kind === "freelance";
  const last = state.lastSearch[kind];
  layout(isF ? "freelance" : "search", `<h1>${isF ? "Freelance" : "Buscar vagas"}</h1>
  <p class="sub">${isF ? "Projetos freelance remotos. Gere uma proposta com base no seu perfil." : "Busque em várias fontes de uma vez. Tudo é ordenado pela compatibilidade com o seu perfil."}</p>
  <form class="card" id="sf"><div class="grid ${isF ? "g2" : "g3"}"><div><label>Palavras-chave</label><input name="keywords" required value="${esc(state.lastQuery?.[kind] || (state.profile?.targetRoles?.[0] || ""))}" placeholder="${isF ? "Ex.: wordpress, logo design, data entry" : "Ex.: customer service portuguese"}"></div>
    ${isF ? "" : `<div><label>Local</label><input name="location" placeholder="Dublin, Cork, Ireland…" value="${esc(state.profile?.ireland?.counties?.[0] || "")}"></div>`}
    <div><label>Fontes</label><div class="row">${srcs.map((s) => `<label style="font-weight:400;margin:0;display:flex;gap:4px;align-items:center"><input type="checkbox" name="src" value="${s.id}" ${s.enabled ? "checked" : "disabled"} style="width:auto">${esc(s.label)}${s.enabled ? "" : " <span class='muted'>(sem chave)</span>"}</label>`).join("")}</div></div></div>
    <div class="row" style="margin-top:12px"><button class="btn primary">🔎 Buscar</button>${isF ? "" : `<span class="spacer"></span>${LOCAL ? "" : `<button type="button" class="btn" id="addlink">🔗 Adicionar por link</button>`}<button type="button" class="btn" id="addman">✍️ Colar vaga</button>`}</div></form>
  ${isF ? `<div class="hint">Plataformas como SideShift, Upwork e Fiverr não oferecem API pública de busca: use “Colar vaga” em <a href="#/jobs">Vagas salvas</a> com o tipo freelance, ou importe pelo link. Para turnos flexíveis na Irlanda, o app da SideShift continua sendo o canal direto.</div>` : ""}
  <div id="errs"></div>${batchBar()}<div class="card" style="padding:0" id="results">${last.length ? jobList(last, { kind }) : `<p class="muted" style="padding:16px">Faça uma busca para ver resultados.</p>`}</div>`);

  const rerender = () => { $("#results").innerHTML = jobList(state.lastSearch[kind], { kind }); };
  bindJobList($("#results"), async () => { state.lastSearch[kind] = await refreshList(state.lastSearch[kind], kind); rerender(); });
  bindBatch(async () => { state.lastSearch[kind] = await refreshList(state.lastSearch[kind], kind); rerender(); updateBatchBar(); });
  $("#sf").onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    state.lastQuery = { ...(state.lastQuery || {}), [kind]: fd.get("keywords") };
    busy(e.submitter, async () => {
      const r = await api("/api/search", { method: "POST", body: { keywords: fd.get("keywords"), location: fd.get("location") || "", kind, sources: fd.getAll("src") } });
      state.lastSearch[kind] = r.jobs;
      $("#errs").innerHTML = r.errors.map((x) => `<div class="warnbox">${esc(x)}</div>`).join("");
      rerender(); toast(`${r.jobs.length} resultado(s)`);
    });
  };
  if (!isF) { if ($("#addlink")) $("#addlink").onclick = addByLink; $("#addman").onclick = () => addManual("job"); }
}
async function refreshList(list, kind) {
  const all = await api(`/api/jobs?kind=${kind}`);
  const byId = new Map(all.map((j) => [j.id, j]));
  return list.map((j) => byId.get(j.id) || j);
}
function addByLink() {
  openModal(`<h1>Adicionar vaga por link</h1><p class="sub">Funciona com a maioria dos sites (IrishJobs, Jobs.ie, Indeed, LinkedIn público, Greenhouse, Lever, Workday, Publicjobs…) via dados estruturados da página. Se o site bloquear, use “Colar vaga”.</p>
    <input id="lurl" placeholder="https://…"><div class="row" style="margin-top:12px"><button class="btn primary" id="lgo">Importar</button></div>`);
  $("#lgo").onclick = (e) => busy(e.target, async () => { const j = await api("/api/jobs", { method: "POST", body: { url: $("#lurl").value.trim() } }); toast("Vaga importada ✓"); openJob(j.id); });
}
function addManual(kind) {
  openModal(`<h1>Colar ${kind === "freelance" ? "projeto freelance" : "vaga"}</h1><div class="grid g2"><div><label>Título</label><input id="mt"></div><div><label>Empresa/cliente</label><input id="mc"></div>
    <div><label>Local</label><input id="ml" placeholder="Dublin / Remote"></div><div><label>Link (opcional)</label><input id="mu"></div></div>
    <div class="row"><label style="font-weight:400;display:flex;gap:6px;align-items:center"><input type="checkbox" id="mf" ${kind === "freelance" ? "checked" : ""} style="width:auto"> É freelance (SideShift, Upwork, Fiverr…)</label></div>
    <label>Descrição completa</label><textarea id="md" rows="10"></textarea><div class="row" style="margin-top:12px"><button class="btn primary" id="mgo">Salvar</button></div>`);
  $("#mgo").onclick = (e) => busy(e.target, async () => {
    const j = await api("/api/jobs", { method: "POST", body: { title: $("#mt").value, company: $("#mc").value, location: $("#ml").value, url: $("#mu").value, description: $("#md").value, kind: $("#mf").checked ? "freelance" : "job" } });
    toast("Salvo ✓"); openJob(j.id);
  });
}

// ---------- vagas salvas ----------
async function viewJobs(kind = "job") {
  const jobs = await api(`/api/jobs?kind=${kind}`);
  const f = state.jobFilter ||= { min: 0, onlyNew: true, visa: false, q: "" };
  const shown = jobs.filter((j) => (j.match_score || 0) >= f.min && (!f.onlyNew || !j.application) && (!f.visa || j.visa_sponsorship !== 0)
    && (!f.q || `${j.title} ${j.company}`.toLowerCase().includes(f.q.toLowerCase())));
  layout("jobs", `<div class="row"><div><h1>Vagas salvas</h1><p class="sub">${jobs.length} vagas no total · ${shown.length} com os filtros</p></div><span class="spacer"></span>
    ${LOCAL ? "" : `<button class="btn" id="addlink">🔗 Por link</button>`}<button class="btn" id="addman">✍️ Colar vaga</button></div>
  <div class="card row" id="filters"><div style="flex:2;min-width:180px"><input id="fq" placeholder="Filtrar por título/empresa" value="${esc(f.q)}"></div>
    <label style="margin:0;font-weight:400">Match mínimo <select id="fmin" style="width:auto">${[0, 40, 60, 70, 80].map((v) => `<option ${f.min == v ? "selected" : ""}>${v}</option>`).join("")}</select></label>
    <label style="margin:0;font-weight:400;display:flex;gap:5px;align-items:center"><input type="checkbox" id="fnew" ${f.onlyNew ? "checked" : ""} style="width:auto"> Só sem candidatura</label>
    <label style="margin:0;font-weight:400;display:flex;gap:5px;align-items:center"><input type="checkbox" id="fvisa" ${f.visa ? "checked" : ""} style="width:auto"> Esconder “exige permissão de trabalho”</label></div>
  ${batchBar()}<div class="card" style="padding:0" id="results">${jobList(shown)}</div>`);
  $("#fq").oninput = (e) => { f.q = e.target.value; clearTimeout(state.fqT); state.fqT = setTimeout(() => viewJobs().then(() => { const i = $("#fq"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }), 300); };
  $("#fmin").onchange = (e) => { f.min = +e.target.value; viewJobs(); };
  $("#fnew").onchange = (e) => { f.onlyNew = e.target.checked; viewJobs(); };
  $("#fvisa").onchange = (e) => { f.visa = e.target.checked; viewJobs(); };
  if ($("#addlink")) $("#addlink").onclick = addByLink; $("#addman").onclick = () => addManual("job");
  bindJobList($("#results"), () => viewJobs());
  bindBatch(() => viewJobs());
}

// ---------- pipeline ----------
async function viewPipeline(openId) {
  const apps = await api("/api/applications");
  layout("pipeline", `<div class="row"><div><h1>Candidaturas</h1><p class="sub">Arraste os cartões para atualizar o status. Clique para ver CV, carta e histórico.</p></div><span class="spacer"></span>
    <span class="tag">${apps.filter((a) => a.applied_at).length} enviadas</span></div>
  ${apps.some((a) => a.status === "ready") ? `<div class="hint">Você tem <b>${apps.filter((a) => a.status === "ready").length}</b> candidatura(s) prontas. Abra cada uma: baixe o CV em PDF, abra o anúncio, envie e clique em “Marquei como enviada”.</div>` : ""}
  <div class="kanban">${KANBAN.map((s) => `<div class="col" data-col="${s}"><h4>${STATUS[s]}<span>${apps.filter((a) => a.status === s || (s === "ready" && a.status === "draft")).length}</span></h4>
    ${apps.filter((a) => a.status === s || (s === "ready" && a.status === "draft")).map((a) => `<div class="kcard" draggable="true" data-app="${a.id}">
      <div class="t">${esc(a.title)}</div><div class="c">${esc(a.company || "")}</div>
      <div class="c">${a.kind === "freelance" ? "💼 " : ""}${a.match_score != null ? `match ${a.match_score} · ` : ""}${a.applied_at ? "enviada " + ago(a.applied_at) : "atualizada " + ago(a.updated_at)}</div>
      ${a.followup_due ? `<span class="tag miss">✉️ follow-up</span>` : ""}</div>`).join("")}</div>`).join("")}</div>`);
  let drag;
  $$(".kcard").forEach((c) => { c.ondragstart = () => (drag = c.dataset.app); c.onclick = () => openApplication(+c.dataset.app); });
  $$(".col").forEach((col) => {
    col.ondragover = (e) => { e.preventDefault(); col.classList.add("over"); };
    col.ondragleave = () => col.classList.remove("over");
    col.ondrop = async (e) => { e.preventDefault(); col.classList.remove("over"); if (!drag) return;
      try { await api(`/api/applications/${drag}`, { method: "PATCH", body: { status: col.dataset.col } }); viewPipeline(); } catch (err) { toast(err.message, true); } };
  });
  if (openId) openApplication(+openId);
}

async function openApplication(id) {
  const a = await api(`/api/applications/${id}`);
  const j = a.job, cv = a.cv_data, L = a.cover_letter || { subject: "", body: "" };
  const isF = j.kind === "freelance";
  const mailto = j.apply_email ? `mailto:${j.apply_email}?subject=${encodeURIComponent(L.subject)}&body=${encodeURIComponent(L.body)}` : "";
  openModal(`<div class="row" style="align-items:flex-start">${scoreBadge(j.match_score)}<div style="flex:1"><h1>${esc(j.title)}</h1><p class="sub" style="margin:0">${esc(j.company || "")} · ${esc(j.location || "")}</p></div>
    <select id="st" style="width:auto">${Object.entries(STATUS).map(([k, l]) => `<option value="${k}" ${a.status === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
  ${a.ai_mode === "heuristic" ? `<div class="warnbox">Gerado no modo heurístico (sem IA): bullets reordenados, sem reescrita. Configure a Claude API para CVs reescritos para cada vaga.</div>` : ""}
  <div class="card" style="margin-top:12px;background:#fafbfc"><b>Passo a passo para enviar</b>
    <div class="row" style="margin-top:8px">
      ${cv ? `<a class="btn" href="${docUrl(a.id, "cv")}" target="_blank">📄 1. Abrir CV (salvar PDF)</a><a class="btn" href="${docUrl(a.id, "letter")}" target="_blank">✉️ Carta (PDF)</a>` : ""}
      <button class="btn" id="copyl">📋 ${isF ? "1. Copiar proposta" : "Copiar carta"}</button>
      ${j.url ? `<a class="btn" href="${esc(j.url)}" target="_blank" rel="noopener">↗ 2. Abrir anúncio</a>` : ""}
      ${mailto ? `<a class="btn" href="${mailto}">📧 Enviar por e-mail (${esc(j.apply_email)})</a>` : ""}
      ${a.applied_at ? `<span class="tag ok">Enviada ${ago(a.applied_at)}</span>` : `<button class="btn primary" id="markap">✅ 3. Marquei como enviada</button>`}
      ${a.applied_at && !isF ? `<button class="btn ${a.followup_due ? "primary" : ""}" id="fu">✉️ Follow-up${a.followup_due ? " (recomendado)" : ""}</button>` : ""}
    </div><div id="fubox"></div></div>
  ${cv ? `<div class="tabs"><button class="on" data-t="cv">CV adaptado</button><button data-t="letter">Carta</button><button data-t="prep">🎤 Entrevista</button><button data-t="hist">Histórico & notas</button></div>` : `<div class="tabs"><button class="on" data-t="letter">Proposta</button><button data-t="hist">Histórico & notas</button></div>`}
  <div id="tabbody"></div>
  <div class="row" style="margin-top:14px"><button class="btn danger" id="delapp">Excluir candidatura</button><span class="spacer"></span><button class="btn" id="regen">🔄 Regerar CV e carta</button><button class="btn primary" id="saveapp">💾 Salvar edições</button></div>`);

  const draft = { cv: cv ? structuredClone(cv) : null, letter: { ...L }, notes: a.notes || "" };
  const tabs = {
    cv: () => `${cv.advice?.length ? `<div class="hint">${cv.advice.map(esc).join("<br>")}</div>` : ""}
      <div class="grid g2"><div><label>Palavras da vaga que estão no CV</label>${cv.keywords_matched.map((k) => `<span class="tag ok">${esc(k)}</span>`).join("") || "—"}</div>
      <div><label>Faltando (não inventamos — se você tem, adicione ao perfil)</label>${cv.keywords_missing.map((k) => `<span class="tag miss">${esc(k)}</span>`).join("") || "—"}</div></div>
      <label>Título</label><input data-cv="headline" value="${esc(draft.cv.headline)}">
      <label>Resumo</label><textarea data-cv="summary" rows="4">${esc(draft.cv.summary)}</textarea>
      <label>Skills (separadas por vírgula)</label><input data-cv="skills" value="${esc(draft.cv.skills.join(", "))}">
      ${draft.cv.experience.map((e, i) => `<label>${esc(e.role)} — ${esc(e.company)} (um bullet por linha)</label><textarea data-exp="${i}" rows="5">${esc(e.bullets.join("\n"))}</textarea>`).join("")}`,
    prep: () => a.prep ? prepHtml(a.prep) : `<div class="hint">Gere as perguntas mais prováveis para esta vaga e como responder com <b>exemplos reais do seu perfil</b> (método STAR)${state.me.aiEnabled ? "" : " — no modo sem IA, a partir das palavras-chave da vaga"}.</div><button class="btn primary" id="genprep">🎤 Preparar para a entrevista</button>`,
    letter: () => `<label>Assunto</label><input data-l="subject" value="${esc(draft.letter.subject)}"><label>Texto</label><textarea data-l="body" rows="16">${esc(draft.letter.body)}</textarea>`,
    hist: () => `<label>Notas (contato do recrutador, salário pedido, perguntas da entrevista…)</label><textarea id="notes" rows="5">${esc(draft.notes)}</textarea>
      <label>Linha do tempo</label><div class="timeline">${a.events.map((ev) => `<div>${esc(fmtDate(ev.created_at))} — ${esc(ev.detail || ev.type)}</div>`).join("")}</div>
      <label>Descrição da vaga</label><pre class="desc">${esc(j.description)}</pre>`,
  };
  const show = (t) => {
    $$(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.t === t)); $("#tabbody").innerHTML = tabs[t]();
    const gen = $("#genprep");
    if (gen) gen.onclick = () => busy(gen, async () => { a.prep = await api(`/api/applications/${id}/interview-prep`, { method: "POST" }); show("prep"); });
  };
  show(cv ? "cv" : "letter");
  $$(".tabs button").forEach((b) => (b.onclick = () => show(b.dataset.t)));
  $("#tabbody").addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset.cv) draft.cv[t.dataset.cv] = t.dataset.cv === "skills" ? t.value.split(",").map((s) => s.trim()).filter(Boolean) : t.value;
    if (t.dataset.exp) draft.cv.experience[+t.dataset.exp].bullets = t.value.split("\n").map((s) => s.trim()).filter(Boolean);
    if (t.dataset.l) draft.letter[t.dataset.l] = t.value;
    if (t.id === "notes") draft.notes = t.value;
  });
  const save = (extra = {}) => api(`/api/applications/${id}`, { method: "PATCH", body: { notes: draft.notes, cover_letter: draft.letter, ...(draft.cv ? { cv_data: draft.cv } : {}), ...extra } });
  $("#saveapp").onclick = (e) => busy(e.target, async () => { await save(); toast("Salvo ✓"); });
  $("#st").onchange = async (e) => { await save({ status: e.target.value }); toast(`Status: ${STATUS[e.target.value]}`); openApplication(id); };
  if ($("#markap")) $("#markap").onclick = async () => { await save({ status: "applied" }); toast("Marcada como enviada ✓ — acompanhe em Candidaturas"); openApplication(id); };
  $("#copyl").onclick = async () => { await navigator.clipboard.writeText(`${draft.letter.body}`); toast("Copiado ✓"); };
  $("#regen").onclick = (e) => busy(e.target, async () => { if (!confirm("Regerar substitui as edições. Continuar?")) return; await api(`/api/jobs/${j.id}/prepare`, { method: "POST" }); openApplication(id); });
  $("#delapp").onclick = async () => { if (confirm("Excluir candidatura (a vaga continua salva)?")) { await api(`/api/applications/${id}`, { method: "DELETE" }); closeModal(); } };
  if ($("#fu")) $("#fu").onclick = (e) => busy(e.target, async () => {
    const f = await api(`/api/applications/${id}/followup`, { method: "POST" });
    const to = j.apply_email ? `mailto:${j.apply_email}?subject=${encodeURIComponent(f.subject)}&body=${encodeURIComponent(f.body)}` : "";
    $("#fubox").innerHTML = `<label>Assunto</label><input id="fus" value="${esc(f.subject)}"><label>E-mail de follow-up (envie ao recrutador ou responda o e-mail da candidatura)</label><textarea id="fub" rows="10">${esc(f.body)}</textarea>
      <div class="row" style="margin-top:8px"><button class="btn" id="fucopy">📋 Copiar</button>${to ? `<a class="btn" href="${to}">📧 Abrir no e-mail</a>` : ""}<button class="btn primary" id="fusent">✅ Marquei que enviei</button></div>`;
    $("#fucopy").onclick = async () => { await navigator.clipboard.writeText(`${$("#fus").value}\n\n${$("#fub").value}`); toast("Copiado ✓"); };
    $("#fusent").onclick = async () => { await api(`/api/applications/${id}/followup`, { method: "POST", body: { sent: true } }); toast("Follow-up registrado ✓"); openApplication(id); };
  });
}

function prepHtml(p) {
  return `<div class="row"><span class="muted small">${p.mode === "ai" ? "Gerado pela IA a partir do seu perfil" : "Gerado sem IA a partir das palavras-chave"}</span><span class="spacer"></span><button class="btn sm" id="genprep">🔄 Gerar de novo</button></div>
    ${p.questions.map((q, i) => `<div class="repeat"><b>${i + 1}. ${esc(q.question)}</b><div class="small muted" style="margin:4px 0">${esc(q.why)}</div><div>${esc(q.answer_tips)}</div></div>`).join("")}
    <label>Perguntas para você fazer no fim</label><ul>${p.questions_to_ask.map((q) => `<li>${esc(q)}</li>`).join("")}</ul>
    ${p.tips?.length ? `<div class="hint">${p.tips.map(esc).join("<br>")}</div>` : ""}`;
}

// ---------- conta / meus dados ----------
async function viewAccount() {
  if (LOCAL) {
    layout("account", `<h1>Meus dados</h1><p class="sub">Nesta versão tudo fica guardado só neste navegador.</p>
      <div class="card"><h3>Backup</h3><p>Baixe um backup de vez em quando — e use-o para levar tudo para outro computador ou navegador.</p>
        <div class="row"><button class="btn primary" id="bexp">⬇️ Baixar backup</button><label class="btn" style="margin:0;font-weight:400">⬆️ Restaurar backup<input type="file" id="bimp" accept=".json,application/json" hidden></label></div></div>
      <div class="card"><h3>Apagar tudo</h3><p class="muted">Remove perfil, vagas e candidaturas deste navegador. Não dá para desfazer (a não ser com um backup).</p><button class="btn danger" id="wipe">Apagar todos os dados</button></div>`);
    $("#bexp").onclick = () => download(`jobpilot-backup-${new Date().toISOString().slice(0, 10)}.json`, local.exportData());
    $("#bimp").onchange = async (e) => {
      try { local.importData(await e.target.files[0].text()); state.profile = await api("/api/profile"); state.me = await api("/api/me"); toast("Backup restaurado ✓"); location.hash = "#/dashboard"; }
      catch (x) { toast(x.message, true); }
    };
    $("#wipe").onclick = async () => { if (confirm("Apagar TODOS os dados deste navegador?")) { local.wipe(); state.profile = await api("/api/profile"); state.me = await api("/api/me"); toast("Dados apagados"); location.hash = "#/profile"; } };
    return;
  }
  const me = state.me = await api("/api/me");
  const plan = !me.plan ? "Acesso livre" : me.plan.status === "active" ? `Ativa (${{ stripe: "assinatura", invite: "código de acesso", manual: "liberada pelo suporte", legacy: "conta antiga" }[me.plan.source] || me.plan.source})` : "Cancelada";
  layout("account", `<h1>Conta</h1><p class="sub">${esc(me.name)} · ${esc(me.email)}</p>
    <div class="card"><h3>Assinatura</h3><p>${me.isAdmin ? "Administrador (acesso total)" : esc(plan)}</p>${me.paymentLink && !me.isAdmin ? `<p class="small muted">Para cancelar ou trocar o cartão, use o link do recibo de pagamento enviado por e-mail${cfg().contactEmail ? ` ou escreva para ${esc(cfg().contactEmail)}` : ""}.</p>` : ""}</div>
    <form class="card" id="pwf"><h3>Trocar senha</h3><div class="grid g2"><div><label>Senha atual</label><input type="password" name="current" required autocomplete="current-password"></div>
      <div><label>Nova senha (8+ caracteres)</label><input type="password" name="password" required minlength="8" autocomplete="new-password"></div></div>
      <div class="row" style="margin-top:12px"><button class="btn primary">Salvar nova senha</button></div></form>
    <div class="card"><h3>Seus dados (GDPR)</h3><p>Baixe uma cópia completa de tudo o que guardamos sobre você: perfil, vagas, candidaturas e histórico.</p><a class="btn" href="/api/account/export">⬇️ Baixar meus dados (JSON)</a>
      <p class="small muted"><a href="privacy.html" target="_blank">Política de privacidade e termos</a></p></div>
    <div class="card" style="border-color:#fecaca"><h3>Excluir conta</h3><p class="muted">Apaga sua conta e todos os dados, na hora e para sempre. ${me.plan?.source === "stripe" ? "Isso não cancela a cobrança: cancele a assinatura pelo link do recibo." : ""}</p><button class="btn danger" id="delacc">Excluir minha conta</button></div>`);
  $("#pwf").onsubmit = (e) => { e.preventDefault(); const body = Object.fromEntries(new FormData(e.target));
    busy(e.submitter, async () => { await api("/api/account/password", { method: "POST", body }); e.target.reset(); toast("Senha alterada ✓"); }); };
  $("#delacc").onclick = () => {
    openModal(`<h1>Excluir conta</h1><p>Digite sua senha para confirmar. <b>Não há como desfazer.</b></p><input type="password" id="delpw" autocomplete="current-password"><div class="row" style="margin-top:12px"><button class="btn danger" id="delgo">Excluir definitivamente</button></div>`);
    $("#delgo").onclick = (e) => busy(e.target, async () => { await api("/api/account", { method: "DELETE", body: { password: $("#delpw").value } }); state.me = null; $("#modal").hidden = true; location.hash = ""; renderAuth(); toast("Conta excluída"); });
  };
}

// ---------- administração ----------
async function viewAdmin() {
  const d = await api("/api/admin/users");
  layout("admin", `<h1>Administração</h1><p class="sub">${d.totals.users} usuários · ${d.totals.active} com acesso · ${d.totals.applied} candidaturas enviadas no total${d.accessControl ? "" : " · <b>cobrança desligada</b> (defina PAYMENT_LINK_URL / STRIPE_WEBHOOK_SECRET ou INVITE_CODES)"}</p>
    <form class="card row" id="grantf"><div style="flex:1;min-width:220px"><input name="email" type="email" required placeholder="email@cliente.com"></div><button class="btn primary">Liberar acesso</button><span class="small muted">Funciona antes ou depois de a pessoa criar a conta.</span></form>
    <div class="card" style="overflow-x:auto"><table><tr><th>Nome</th><th>E-mail</th><th>Desde</th><th>Acesso</th><th>Origem</th><th>Preparadas</th><th>Enviadas</th><th></th></tr>
      ${d.users.map((u) => `<tr><td>${esc(u.name)}${u.isAdmin ? ' <span class="tag brand">admin</span>' : ""}</td><td>${esc(u.email)}</td><td>${esc((u.created_at || "").slice(0, 10))}</td>
        <td>${u.access ? '<span class="tag ok">ativo</span>' : '<span class="tag no">bloqueado</span>'}</td><td>${esc(u.entitlement?.source || "—")}</td><td>${u.prepared}</td><td>${u.applied}</td>
        <td class="row" style="flex-wrap:nowrap">${u.isAdmin ? "" : u.access ? `<button class="btn sm" data-revoke="${esc(u.email)}">Bloquear</button>` : `<button class="btn sm" data-grant="${esc(u.email)}">Liberar</button>`}<button class="btn sm" data-reset="${esc(u.email)}">Nova senha</button></td></tr>`).join("")}</table></div>
    ${d.pendingEntitlements.length ? `<div class="card"><h3>Pagaram/liberados, mas ainda sem conta</h3>${d.pendingEntitlements.map((e) => `<div>${esc(e.email)} — ${esc(e.status)} (${esc(e.source)})</div>`).join("")}</div>` : ""}`);
  $("#grantf").onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => { await api("/api/admin/grant", { method: "POST", body: { email: new FormData(e.target).get("email") } }); toast("Acesso liberado ✓"); viewAdmin(); }); };
  $("main").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.grant) busy(b, async () => { await api("/api/admin/grant", { method: "POST", body: { email: b.dataset.grant } }); viewAdmin(); });
    if (b.dataset.revoke && confirm(`Bloquear ${b.dataset.revoke}?`)) busy(b, async () => { await api("/api/admin/revoke", { method: "POST", body: { email: b.dataset.revoke } }); viewAdmin(); });
    if (b.dataset.reset && confirm(`Gerar nova senha para ${b.dataset.reset}?`)) busy(b, async () => {
      const r = await api("/api/admin/reset-password", { method: "POST", body: { email: b.dataset.reset } });
      openModal(`<h1>Nova senha</h1><p>Envie para <b>${esc(b.dataset.reset)}</b> e peça para trocar em Conta → Trocar senha:</p><pre class="desc" style="font-size:18px">${esc(r.tempPassword)}</pre>`);
    });
  });
}

// ---------- ajuda ----------
async function viewHelp() {
  state.sources = await api("/api/sources");
  layout("help", `<h1>Fontes & ajuda</h1><p class="sub">Como o JobPilot encontra vagas e por que não “aplica sozinho” no LinkedIn.</p>
  ${LOCAL ? `<div class="warnbox"><b>Versão de demonstração (GitHub Pages).</b> Tudo roda no seu navegador e os dados ficam só nele: use “Meus dados” no menu para salvar ou levar para outro computador. Sem IA, busca real de vagas nem importação por link — esses recursos estão na versão com servidor.</div>` : ""}
  <div class="card"><h3>Fontes conectadas</h3><table><tr><th>Fonte</th><th>Tipo</th><th>Status</th></tr>
    ${state.sources.map((s) => `<tr><td>${esc(s.label)}</td><td>${s.kind === "job" ? "Emprego" : "Freelance"}</td><td>${s.enabled ? `<span class="tag ok">✓ ativa</span>` : `<span class="tag">sem chave</span>`}</td></tr>`).join("")}
    <tr><td>Qualquer site via link (LinkedIn, IrishJobs, Jobs.ie, Indeed, Publicjobs, Greenhouse, Lever, Workday)</td><td>Emprego</td><td><span class="tag ok">✓ ativa</span></td></tr></table>
    <p class="small muted">Chaves configuradas no servidor: JOOBLE_API_KEY, CAREERJET_AFFID, ANTHROPIC_API_KEY.</p></div>
  <div class="card"><h3>Por que o envio final é com um clique seu?</h3>
    <p>LinkedIn, Indeed e a maioria dos sites proíbem robôs que se candidatam sozinhos — contas são suspensas por isso, e recrutadores descartam candidaturas em massa genéricas. O JobPilot automatiza <b>tudo o que dá trabalho</b> (achar vagas, avaliar o encaixe, escrever CV e carta sob medida, organizar o acompanhamento) e deixa o último clique com você. Resultado: mais candidaturas por hora, e de qualidade.</p></div>
  <div class="card"><h3>Dicas para o mercado irlandês</h3><ul>
    <li>CV de no máximo 2 páginas, sem foto, data de nascimento ou estado civil.</li>
    <li>Deixe claro seu direito de trabalho (Stamp 4, Stamp 1G, EU) — o CV gerado já inclui essa linha.</li>
    <li>Telefone irlandês (+353) e endereço na Irlanda aumentam a taxa de resposta.</li>
    <li>Use inglês irlandês/britânico: “organise”, “CV”, “references available on request”.</li>
    <li>Sem resposta em ~3 semanas costuma ser “não”. Siga em frente — o painel marca isso automaticamente.</li></ul></div>`);
}

// ---------- roteador ----------
async function route() {
  if (!state.me) return;
  const [, view = "dashboard", arg] = location.hash.split("/");
  try {
    if (view === "dashboard") await viewDashboard();
    else if (view === "profile") await viewProfile(arg || "base", true);
    else if (view === "search") await viewSearch("job");
    else if (view === "freelance") await viewSearch("freelance");
    else if (view === "jobs") await viewJobs();
    else if (view === "pipeline") await viewPipeline(arg);
    else if (view === "help") await viewHelp();
    else if (view === "account") await viewAccount();
    else if (view === "admin" && state.me.isAdmin) await viewAdmin();
    else location.hash = "#/dashboard";
  } catch (e) { if (state.me) toast(e.message, true); }
}
window.addEventListener("hashchange", () => { $("#modal").hidden = true; route(); });

async function boot() {
  if (LOCAL) {
    state.me = await api("/api/me"); state.profile = await api("/api/profile");
    if (!state.profile.personal.name && !location.hash) location.hash = "#/profile";
    else if (!location.hash) location.hash = "#/dashboard"; else route();
    return;
  }
  state.config ??= await fetch("/api/config").then((r) => r.json()).catch(() => ({}));
  try { state.me = await api("/api/me"); } catch { return renderAuth(); }
  if (!state.me.hasAccess) return renderPaywall();
  state.profile = await api("/api/profile");
  if (!location.hash) location.hash = "#/dashboard"; else route();
}
boot();
