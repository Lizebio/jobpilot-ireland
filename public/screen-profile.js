// Tela do StampWise: editor do perfil. Carregada sob demanda pelo app.js (screen("profile")).
// Saiu do app.js sem mudar comportamento; o que é comum a várias telas fica no app.js.
import {
  $, $$, ACCEPT, ANS, LOCAL, MOBILE, OC, VISA, ansForm, answersOf, api, busy, cancelSave, cvEngine, empty, esc, flushSave, getPath, icon, layout, loadSample, markSaved, pickFiles, pl, queueSave, readAns, saveProfile, setPath, state, strength, toast,
} from "./app.js";

// Teclado certo no celular e preenchimento automático do aparelho (só nos dados de contato).
const ATTRS = {
  "personal.name": 'autocomplete="name" autocapitalize="words" enterkeyhint="next"',
  "personal.headline": 'autocomplete="organization-title" lang="en" enterkeyhint="next"',
  "personal.location": 'autocomplete="address-level2" enterkeyhint="next"',
  "personal.email": 'autocomplete="email" autocapitalize="off" spellcheck="false" enterkeyhint="next"',
  "personal.phone": 'autocomplete="tel" enterkeyhint="next"',
  "personal.linkedin": 'inputmode="url" autocomplete="url" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next"',
  "personal.website": 'inputmode="url" autocomplete="url" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done"',
  summary: 'lang="en"',
};
const attrs = (path) => ATTRS[path] || (/\.(start|end)$/.test(path) ? 'autocomplete="off" enterkeyhint="next"' : /\.(role|company|location|degree|school|name|link)$/.test(path) ? 'enterkeyhint="next"' : "");
const field = (label, path, type = "text", ph = "", hint = "") => `<div><label>${label}${hint ? ` <span class="opt">${hint}</span>` : ""}</label>${type === "textarea"
  ? `<textarea data-bind="${path}" ${attrs(path)} placeholder="${esc(ph)}">${esc(getPath(state.profile, path) || "")}</textarea>`
  : `<input type="${type}" data-bind="${path}" ${attrs(path)} value="${esc(getPath(state.profile, path) || "")}" placeholder="${esc(ph)}">`}</div>`;
const lines = (label, path, ph = "", hint = "", lang = "") => `<div><label>${label}${hint ? ` <span class="opt">${hint}</span>` : ""}</label><textarea data-lines="${path}" rows="4" ${lang ? `lang="${lang}"` : ""} placeholder="${esc(ph)}">${esc((getPath(state.profile, path) || []).join("\n"))}</textarea></div>`;
// Tela pequena: cabeçalho curto, nota numa linha e experiências que abrem e fecham (perfil cabe na 1ª tela).
const small = () => typeof matchMedia === "function" && matchMedia("(max-width: 640px)").matches;
const xpOpen = new Set(); // experiências abertas no celular (sobrevive ao redesenho da tela)
const half = (html) => html.replace("<div>", '<div class="half">');
const grow = (t) => { if (!t.offsetParent || t.id === "cvtext") return; t.style.height = "auto"; t.style.height = `${t.scrollHeight + 3}px`; };
// Várias caixas de uma vez: escreve tudo, lê tudo, escreve tudo (1 cálculo de layout, não 1 por caixa: celular barato).
const growAll = (list) => {
  const ts = [...list].filter((t) => t.offsetParent && t.id !== "cvtext");
  ts.forEach((t) => (t.style.height = "auto"));
  const hs = ts.map((t) => t.scrollHeight);
  ts.forEach((t, i) => (t.style.height = `${hs[i] + 3}px`));
};
const chips = (label, path, ph, objKey = null, hint = "") => `<div><label>${label}${hint ? ` <span class="opt">${hint}</span>` : ""}</label><div class="chips" data-chips="${path}" data-key="${objKey || ""}">
  ${(getPath(state.profile, path) || []).map((v, i) => `<span>${esc(objKey ? v[objKey] : v)}<button type="button" data-rm="${i}" aria-label="Remover ${esc(objKey ? v[objKey] : v)}">×</button></span>`).join("")}
  <input placeholder="${esc(ph)}" enterkeyhint="done"></div></div>`;

// Competências comuns nas vagas da Irlanda, por área (em inglês, como saem no CV). Só sugestão: entra quem a pessoa tocar.
const SKILL_BASE = ["Microsoft Office", "Excel", "Customer Service", "Communication", "Teamwork", "Time Management", "Problem Solving"];
const SKILL_AREA = [
  [/software|developer|engineer|devops|frontend|backend|full.?stack|data|analyst|\bqa\b|tester|it support|sistemas|programa/i, ["SQL", "Git", "JavaScript", "Python", "Agile", "Jira", "Power BI", "Troubleshooting"]],
  [/customer|support|service|success|call cent|atendimento|helpdesk/i, ["CRM", "Zendesk", "Salesforce", "Complaint Handling", "Data Entry", "Live Chat"]],
  [/barista|waiter|waitress|bar|hospitality|restaurant|hotel|front desk|reception|kitchen|chef|cook|garçom|cozinh/i, ["Food Safety (HACCP)", "Cash Handling", "Coffee Preparation", "POS Systems", "Food Preparation", "Allergen Awareness"]],
  [/retail|sales|shop|store|cashier|vendas|loja|caixa/i, ["Cash Handling", "Stock Control", "Visual Merchandising", "POS Systems", "Upselling"]],
  [/care|carer|healthcare|nurse|childcare|cuidador|creche/i, ["Manual Handling", "First Aid", "Personal Care", "Infection Control", "Garda Vetting"]],
  [/warehouse|logistics|driver|picker|packer|forklift|operative|armazém|entreg/i, ["Picking and Packing", "Forklift", "Inventory Management", "Manual Handling", "Health and Safety"]],
  [/clean|housekeep|limpeza|camareira/i, ["Cleaning Procedures", "Health and Safety", "Housekeeping", "COSHH"]],
  [/admin|office|assistant|secretar|recepcion|hr|recruit|finance|account/i, ["Data Entry", "Scheduling", "Bookkeeping", "Microsoft Office", "Record Keeping"]],
  [/construction|builder|labourer|electric|plumb|carpent|obra/i, ["Safe Pass", "Manual Handling", "Power Tools", "Health and Safety"]],
];
function skillSuggest(p) {
  const want = [...(p.targetRoles || []), p.personal?.headline || "", ...(p.experience || []).map((e) => e.role || "")].join(" · ");
  const have = new Set((p.skills || []).map((x) => String(x?.name ?? x).trim().toLowerCase()));
  const list = [...new Set([...SKILL_AREA.filter(([re]) => re.test(want)).flatMap(([, l]) => l), ...SKILL_BASE])].filter((x) => !have.has(x.toLowerCase())).slice(0, 14);
  if (!list.length) return "";
  return `<div class="sksug"><p class="tiny muted mx-0 mt-6 mb-6">${icon("bulb")} Comuns nas vagas que você procura. Toque no que você sabe de verdade:</p><div class="chiprow">${list.map((x) => `<button type="button" class="chipbtn" data-sksug="${esc(x)}">${icon("plus")} ${esc(x)}</button>`).join("")}</div></div>`;
}

// Nota do perfil e pontos em português calculados num worker (public/profile-worker.js): a avaliação do CV leva
// ~250 ms num celular barato e travava a abertura do Perfil. Guarda o último resultado por versão do perfil.
const evalCache = new Map(), evalDone = new Map(); let evalWorker = null, evalSeq = 0; const evalWait = new Map();
function sigOf(p, full) { const { languages_txt, ...x } = p; const s = JSON.stringify(x) + (state.market ? "|m" : "") + (full ? "|f" : ""); let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return `${s.length}:${h >>> 0}`; }
const combine = (p, r) => { const st = strength(p).score, n = Math.round(r) || 0; return st < 40 ? Math.min(n, st) : n; };
async function evalMain(p, full) { // sem worker: no fio principal, depois de a tela aparecer
  await new Promise((r) => setTimeout(r, 50));
  const E = await cvEngine(), rev = E.reviewCV({ profile: p, market: state.market || undefined });
  return { score: rev.score, pt: E.draftEnglishBullets?.(p)?.length || 0, rev: full ? rev : undefined };
}
function evalProfile(p, { full = false } = {}) {
  const sig = sigOf(p, full);
  if (evalCache.has(sig)) return evalCache.get(sig);
  const job = (async () => {
    let r = null;
    try {
      evalWorker ||= Object.assign(new Worker(new URL("./profile-worker.js", import.meta.url), { type: "module" }), {
        onmessage: ({ data }) => { evalWait.get(data.id)?.(data); evalWait.delete(data.id); },
        onerror: () => { for (const f of evalWait.values()) f({ error: "worker" }); evalWait.clear(); evalWorker = null; },
      });
      const id = ++evalSeq, { languages_txt, ...profile } = p;
      r = await new Promise((res) => { evalWait.set(id, res); evalWorker.postMessage({ id, profile, market: state.market || null, full }); });
      if (r.error) r = null;
    } catch { r = null; }
    r ||= await evalMain(p, full);
    const out = { score: combine(p, r.score), pt: r.pt, rev: r.rev };
    evalDone.set(sig, out); if (evalDone.size > 12) evalDone.delete(evalDone.keys().next().value);
    return out;
  })();
  evalCache.set(sig, job); if (evalCache.size > 12) evalCache.delete(evalCache.keys().next().value);
  job.catch(() => evalCache.delete(sig));
  return job;
}

let warm = false, shownTab = "";
async function viewProfile(tab = "base", reload = false) {
  if (reload || !state.profile) state.profile = await api("/api/profile");
  // 1ª abertura: carregar este módulo e montar a tela em tarefas separadas (nenhuma passa de 100 ms no celular barato).
  if (!warm) { warm = true; await new Promise((r) => setTimeout(r, 0)); }
  const p = state.profile;
  p.languages_txt ??= (p.languages || []).map((l) => (typeof l === "string" ? l : [l.name, l.level].filter(Boolean).join(" – ")));
  const st = strength(p), sm = small();
  // Uma nota só para o perfil: a da avaliação do CV (review.js). O que falta preencher vira lista de dicas.
  // Já calculada para esta versão do perfil: mostra na hora. Senão a tela abre e a nota chega do worker.
  const known = evalDone.get(sigOf(p, false)), score = known?.score;
  const tabs = [["base", "Dados e Irlanda"], ["exp", `Experiências (${p.experience.length})`], ["bank", `Fora do CV (${p.knowledgeBank.length})`], ["edu", "Formação"], ["review", "Nota do perfil"], ["answers", `Respostas (${ANS_KEYS.filter((k) => answersOf(p)[k] !== undefined && answersOf(p)[k] !== "").length}/${ANS_KEYS.length})`], ["import", "Importar CV"]];
  let body = "";
  if (tab === "base") body = `
    <div class="grid g3">${field("Nome completo", "personal.name")}${field("Título profissional", "personal.headline", "text", "Ex.: Customer Service Representative", "(como você se apresenta)")}${field("Cidade", "personal.location", "text", "Dublin, Ireland")}
    ${field("E-mail", "personal.email", "email")}${field("Telefone", "personal.phone", "tel", "+353 8x xxx xxxx")}${field("LinkedIn", "personal.linkedin", "text", "linkedin.com/in/…", "(opcional)")}</div>
    <!--depois--><div class="grid g2"><div><label>Situação de visto</label><select data-bind="ireland.visaStatus"><option value="">Escolha…</option>${VISA.map(([k, l]) => `<option value="${k}" ${p.ireland.visaStatus === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      ${field("Site ou portfólio", "personal.website", "text", "", "(opcional)")}</div>
    ${p.ireland.visaStatus === "stamp2" ? `<div class="callout">${icon("bulb")}<div>Stamp 2: até 20h/semana nas aulas e 40h nas férias (junho a setembro e 15/dez a 15/jan). Vagas part-time sobem no encaixe e as de tempo integral descem, com um aviso para você confirmar as horas.</div></div>` : ""}
    ${p.ireland.visaStatus === "stamp3" ? `<div class="callout warn">${icon("bulb")}<div><b>Stamp 3 não permite trabalhar na Irlanda.</b> Se o seu parceiro ou parceira tem Critical Skills Employment Permit, você pode pedir o Stamp 1G, que libera o trabalho sem permit. Confira no site do ISD (irishimmigration.ie) antes de se candidatar. Sem uma permissão, o CV não leva linha de visto e as vagas que exigem permissão ficam com encaixe baixo.</div></div>` : ""}
    ${p.ireland.visaStatus === "needs_sponsorship" ? `<div class="callout warn">${icon("bulb")}<div>Vagas que pedem “right to work” ficam com encaixe baixo. Foque em profissões da Critical Skills Occupations List (TI, engenharia, saúde, finanças).</div></div>` : ""}
    <div class="grid g2">${chips("Vagas que você procura", "targetRoles", "Ex.: Customer Service e Enter")}${chips("Onde", "ireland.counties", "Dublin, Cork, Remote… e Enter")}</div>
    ${field("Resumo profissional", "summary", "textarea", "3 ou 4 linhas: quem você é, sua experiência principal e o que busca. Em inglês.", "(o StampWise adapta para cada vaga)")}
    ${chips("Competências", "skills", "Ex.: Zendesk, Excel, HACCP, atendimento… e Enter", "name", "(ferramentas e habilidades)")}
    ${skillSuggest(p)}
    <div class="grid g2">${lines("Idiomas", "languages_txt", "English – C1\nPortuguese – Native", "(um por linha)")}${lines("Certificados e cursos", "certifications", "Manual Handling (2024)\nSafe Pass", "(um por linha)")}</div>`;
  if (tab === "exp") body = `<div class="callout">${icon("bulb")}<div>Cada experiência tem dois campos: <b>o que está no seu CV</b> e <b>o que você também fez e nunca colocou</b>. Para cada vaga, o StampWise escolhe o que é relevante. Nada é inventado.</div></div>
    ${p.experience.map((e, i) => {
      const inner = `<div class="grid g3 xpg">${field("Cargo", `experience.${i}.role`, "text", "Ex.: Barista")}${field("Empresa", `experience.${i}.company`)}${field("Cidade", `experience.${i}.location`)}
      ${half(field("Início", `experience.${i}.start`, "text", "Mar 2022"))}${half(field("Fim", `experience.${i}.end`, "text", "Present (se ainda trabalha)"))}${chips("Ferramentas usadas", `experience.${i}.tech`, "Ex.: Excel e Enter")}</div>
      <div class="grid g2">${lines("O que está no CV", `experience.${i}.bullets`, "Served 200+ customers a day…\nTrained 3 new staff…", "(um por linha, com números se puder)", "en")}${lines("O que mais você fez (fora do CV)", `experience.${i}.hidden`, "Fiz o inventário semanal\nResolvia reclamações de clientes", "(pode escrever em português)", "pt-BR")}</div>`;
      const del = `<button class="btn ghost sm danger" data-del="experience.${i}">${icon("trash")} Remover</button>`;
      if (!sm) return `<div class="repeat"><div class="rh"><span class="eyebrow">Experiência ${i + 1}</span><span class="spacer"></span>${del}</div>${inner}</div>`;
      const when = [e.start, e.start || e.end ? e.end || "Present" : ""].filter(Boolean).join(" – "), nb = (e.bullets || []).length;
      return `<details class="repeat xp" data-xp="${i}" ${xpOpen.has(i) || p.experience.length === 1 ? "open" : ""}><summary><span class="flex-1 minw-0"><b>${esc(e.role || "Experiência sem cargo")}</b><span class="tiny muted">${esc([e.company, when].filter(Boolean).join(" · ") || "Toque para preencher")}${nb ? ` · ${pl(nb, "ponto")} no CV` : ""}</span></span><span class="xp-chev" aria-hidden="true"></span></summary>
        ${inner}<div class="row end mt-12">${del}</div></details>`;
    }).join("")}
    ${p.experience.length ? "" : empty("briefcase", "Nenhuma experiência ainda", "Inclua trabalhos no Brasil também: atendimento, vendas, estágio, freela. Tudo conta.")}
    <button class="btn" data-add="experience">${icon("plus")} Adicionar experiência</button>`;
  if (tab === "edu") body = `<h3>Formação</h3>${p.education.map((e, i) => `<div class="repeat"><div class="grid g4">${field("Curso", `education.${i}.degree`, "text", "BSc Business / QQI Level 5")}${field("Instituição", `education.${i}.school`)}${field("Início", `education.${i}.start`)}${field("Fim", `education.${i}.end`)}</div>
      <div class="row end"><button class="btn ghost sm danger" data-del="education.${i}">${icon("trash")} Remover</button></div></div>`).join("")}
    <button class="btn" data-add="education">${icon("plus")} Adicionar formação</button>
    <h3 class="mt-26">Projetos <span class="opt muted fw-400">(opcional)</span></h3>${p.projects.map((e, i) => `<div class="repeat"><div class="grid g2">${field("Nome", `projects.${i}.name`)}${field("Link", `projects.${i}.link`)}</div>
      ${field("Descrição", `projects.${i}.description`, "textarea")}${chips("Ferramentas", `projects.${i}.tech`, "Ex.: Canva e Enter")}
      <div class="row end"><button class="btn ghost sm danger" data-del="projects.${i}">${icon("trash")} Remover</button></div></div>`).join("")}
    <button class="btn" data-add="projects">${icon("plus")} Adicionar projeto</button>`;
  if (tab === "bank") body = `<div class="callout">${icon("brain")}<div>Anote <b>tudo</b> que você sabe ou já fez e que normalmente não entra no CV: cursos online, voluntariado, freelas, ferramentas, conquistas, hobbies úteis. O StampWise usa o que combina com cada vaga.</div></div>
    ${p.knowledgeBank.map((k, i) => `<div class="repeat">${field("O que você sabe ou fez", `knowledgeBank.${i}.text`, "textarea", "Ex.: Organizei a logística de um evento com 300 pessoas na comunidade")}
      ${chips("Palavras-chave", `knowledgeBank.${i}.tags`, "Ex.: logistics, events e Enter", null, "(ajudam a combinar com as vagas)")}<div class="row end"><button class="btn ghost sm danger" data-del="knowledgeBank.${i}">${icon("trash")} Remover</button></div></div>`).join("")}
    ${p.knowledgeBank.length ? "" : empty("brain", "Seu diferencial mora aqui", "Aquele curso, o trabalho voluntário, a planilha que você criou… Recrutador adora isso quando combina com a vaga.")}
    <button class="btn" data-add="knowledgeBank">${icon("plus")} Adicionar item</button>`;
  let rev = null;
  if (tab === "review") {
    if (LOCAL && state.market === undefined) state.market = await fetch("feed/market.json").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    rev = (await evalProfile(p, { full: true })).rev;
    state.review = { E: null, rev };
    body = reviewHtml(rev);
  }
  if (tab === "answers") body = `<div class="callout">${icon("bolt")}<div>Responda uma vez. O StampWise usa estas respostas para <b>enviar sozinho</b> as candidaturas de formulário no Modo Turbo. Nada é inventado: se uma vaga perguntar algo que não está aqui, ela espera você.</div></div>
    <p class="small mx-0 mt-14 mb-0">Visto: <b>${esc(VISA.find(([k]) => k === p.ireland?.visaStatus)?.[1] || "não informado")}</b> · <a href="#/profile/base">mudar</a></p>
    ${suggestCard()}
    ${ansForm()}
    <p class="tiny muted mt-18">Sempre automáticos: perguntas de diversidade (gênero, etnia, deficiência…) = “prefiro não informar”; receber novidades ou marketing da empresa = “não”.</p>`;
  if (tab === "import") body = `<p class="mt-0">Lemos seu CV e preenchemos contato, resumo, experiências, formação e idiomas. Depois é só revisar. O que você já preencheu não é apagado.</p>
    <div class="row mb-14"><label class="btn primary m-0">${icon("upload")} Escolher o arquivo do CV<input type="file" id="cvfile" accept="${esc(ACCEPT)}" hidden></label>
      <span class="muted small">${MOBILE ? "PDF, Word ou foto do CV, de Arquivos, Drive ou WhatsApp. Ou cole o texto abaixo." : "PDF, Word ou foto. Ou arraste o arquivo para esta página, ou cole o texto abaixo."}${LOCAL ? " O arquivo é lido aqui no aparelho e não sai dele." : ""}</span><span class="spacer"></span><button class="btn" id="sample">${icon("eye")} Usar perfil de exemplo</button></div>
    <textarea id="cvtext" rows="12" placeholder="Cole aqui o texto do CV…"></textarea><div class="row mt-12"><button class="btn primary" id="doimport">Ler texto e preencher perfil</button></div>`;

  // Ao abrir a aba: a parte de cima primeiro, o resto na tarefa seguinte (o celular barato desenha sem travar).
  // Redesenho da mesma aba (etiqueta nova, remover) vai inteiro, para a rolagem não pular.
  const cut = shownTab === tab && $("#pform") ? -1 : body.indexOf("<!--depois-->"), first = cut < 0 ? body : body.slice(0, cut), rest = cut < 0 ? "" : body.slice(cut);
  shownTab = tab;
  const meter = `<div class="meter"><i id="pscore-m" style="width:${score ?? 0}%"></i></div>`, shown = score ?? "–";
  layout("profile", `<div class="pagehead${sm ? " phead-sm" : ""}"><div>${sm ? `<h1 class="m-0">Meu perfil</h1>` : `<span class="eyebrow">Meu perfil</span><h1 class="mt-6">Tudo o que você sabe, num lugar só.</h1>
      <p class="sub">A base de todos os seus currículos. Salva sozinho enquanto você escreve.</p>`}</div>
    <div class="row"><span id="saved" class="saved on">${icon("check")} Salvo</span><button class="btn sm" id="saveprof" hidden>Salvar agora</button></div></div>
  ${tab === "review" ? "" : sm ? `<div class="card pmini"><a class="pmini-top" href="#/profile/review" aria-label="Nota do perfil: ${shown} de 100. Ver detalhes"><b class="pmini-n" id="pscore-n">${shown}</b><span class="flex-1 minw-0"><b class="small">Nota do perfil</b>${meter}</span><span class="small">Detalhes ›</span></a>
    ${st.tips.length ? `<a class="pmini-tip small" href="#/profile/${st.tips[0].tab}">${icon("plus")} ${st.tips[0].text}${st.tips.length > 1 ? ` <span class="muted">(+${st.tips.length - 1})</span>` : ""}</a>` : ""}</div>`
    : `<div class="card pscore"><div class="strength"><div class="big" id="pscore-n">${shown}</div><div><div class="row"><b>Nota do perfil</b><span class="tiny muted">de 100</span><span class="spacer"></span><a class="small" href="#/profile/review">Ver detalhes</a></div>
    ${meter}
    ${st.tips.length ? `<ul class="tips">${st.tips.slice(0, 3).map((t) => `<li>${icon("plus")}<a href="#/profile/${t.tab}">${t.text}</a></li>`).join("")}</ul>` : `<p class="small muted m-0">Perfil completo. O encaixe com cada vaga aparece na lista de vagas.</p>`}</div></div></div>`}
  <div class="tabs">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? "on" : ""}">${l}</button>`).join("")}</div><div class="card" id="pform">${first}</div>`);
  // Pontos em português no perfil: aviso com o rascunho em inglês (o CV sai todo em inglês).
  // O cálculo começa depois de a tela estar montada (o worker e a cópia do perfil também custam no celular barato).
  (known ? Promise.resolve(known) : new Promise((r) => setTimeout(r, 0)).then(() => evalProfile(p))).then(({ score: sc, pt: n }) => {
    if (state.profile !== p || !$("#pform")) return;
    const big = $("#pscore-n"), m = $("#pscore-m");
    if (big && score == null) { big.textContent = sc; m && (m.style.width = `${sc}%`); big.closest("a")?.setAttribute("aria-label", `Nota do perfil: ${sc} de 100. Ver detalhes`); }
    if (!n || $("#ptwarn")) return;
    $(".tabs").insertAdjacentHTML("beforebegin", `<div class="callout warn" id="ptwarn">${icon("alert")}<div><b>${pl(n, "ponto do perfil está", "pontos do perfil estão")} em português.</b> O CV sai em inglês: aceite a versão em inglês de cada um ou deixe de fora.
      <div class="mt-8"><button type="button" class="btn sm primary" data-ptdraft>${icon("edit")} Ver rascunho em inglês</button></div></div></div>`);
  }).catch(() => {});

  const form = $("#pform");
  const restIn = rest ? new Promise((r) => setTimeout(() => { if (form.isConnected) form.insertAdjacentHTML("beforeend", rest); r(); }, 0)) : null;
  form.addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset.bind) { setPath(p, t.dataset.bind, t.value); queueSave(); }
    if (t.dataset.lines) { setPath(p, t.dataset.lines, t.value.split("\n").map((x) => x.trim()).filter(Boolean)); queueSave(); }
    if (t.tagName === "TEXTAREA") grow(t);
    // Cartão fechado da experiência (celular) mostra o cargo novo sem redesenhar a tela.
    const xp = /^experience\.(\d+)\.role$/.exec(t.dataset.bind || "");
    if (xp) { const b = $(`[data-xp="${xp[1]}"] > summary b`, form); if (b) b.textContent = t.value || "Experiência sem cargo"; }
  });
  form.addEventListener("toggle", (e) => { const d = e.target; if (d.dataset?.xp == null) return; if (d.open) { xpOpen.add(+d.dataset.xp); growAll(d.querySelectorAll("textarea")); } else xpOpen.delete(+d.dataset.xp); }, true);
  // Medir as caixas e a faixa de abas força um cálculo de layout da página inteira: fica para depois do 1º desenho.
  requestAnimationFrame(() => setTimeout(() => {
    if (!form.isConnected) return;
    growAll(form.querySelectorAll("textarea"));
    const tabsEl = $(".tabs"), on = $(".tabs .on");
    if (tabsEl && on && tabsEl.scrollWidth > tabsEl.clientWidth) tabsEl.scrollLeft = on.offsetLeft - (tabsEl.clientWidth - on.offsetWidth) / 2;
  }, 0));

  form.addEventListener("change", (e) => {
    if (e.target.dataset.bind === "ireland.visaStatus") {
      // Visto novo: as respostas de trabalho voltam a seguir o visto.
      setPath(p, "ireland.visaStatus", e.target.value);
      if (p.answers) for (const k of ["work_auth", "sponsor_now", "sponsor_future"]) delete p.answers[k];
      queueSave(); viewProfile(tab);
    }
    if (e.target.dataset.ans) { readAns(form); queueSave(); }
  });
  if (tab === "answers") bindSuggest(() => viewProfile("answers"));
  const addChip = (box, input) => {
    const val = input.value.trim(); if (!val) return;
    input.value = ""; // evita adicionar de novo no "sair do campo" causado pelo redesenho
    const arr = getPath(p, box.dataset.chips) || []; setPath(p, box.dataset.chips, arr);
    val.split(",").map((v) => v.trim()).filter(Boolean).forEach((v) => arr.push(box.dataset.key ? { [box.dataset.key]: v } : v));
    queueSave(); viewProfile(tab).then(() => $(`[data-chips="${box.dataset.chips}"] input`)?.focus());
  };
  form.addEventListener("keydown", (e) => { const box = e.target.closest("[data-chips]"); if (box && e.key === "Enter") { e.preventDefault(); addChip(box, e.target); } });
  // No celular nem sempre há "Enter": a vírgula ou sair do campo também adicionam.
  form.addEventListener("focusout", (e) => { const box = e.target.closest("[data-chips]"); if (box && e.target.tagName === "INPUT" && e.target.value.trim()) addChip(box, e.target); });
  form.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.sksug) {
      const k = b.dataset.sksug; (p.skills ||= []).push({ name: k }); queueSave(); viewProfile(tab);
      toast(`${k} está nas suas competências.`, false, { action: "Desfazer", onAction: () => { p.skills = p.skills.filter((x) => String(x?.name ?? x) !== k); queueSave(); viewProfile(tab); } });
      return;
    }
    const rm = b.dataset.rm, del = b.dataset.del, add = b.dataset.add;
    if (rm !== undefined) {
      const arr = getPath(p, b.closest("[data-chips]").dataset.chips), [gone] = arr.splice(+rm, 1); queueSave(); viewProfile(tab);
      toast(`Removido: ${typeof gone === "string" ? gone : Object.values(gone || {})[0] || ""}`, false, { action: "Desfazer", onAction: () => { arr.splice(+rm, 0, gone); queueSave(); viewProfile(tab); } });
    }
    // Remover sem caixa do navegador: some na hora e o aviso tem "Desfazer" (igual às etiquetas).
    if (del) {
      const ks = del.split("."), i = +ks.pop(), arr = getPath(p, ks.join(".")), [gone] = arr.splice(i, 1);
      xpOpen.clear(); queueSave(); viewProfile(tab);
      const what = gone?.role || gone?.degree || gone?.name || gone?.text?.slice(0, 40) || "item";
      toast(`Removido: ${what}`, false, { action: "Desfazer", onAction: () => { arr.splice(i, 0, gone); if (ks[0] === "experience") xpOpen.add(i); queueSave(); viewProfile(tab); } });
    }
    if (add) {
      const blank = { experience: { role: "", company: "", location: "", start: "", end: "", bullets: [], hidden: [], tech: [] }, education: { degree: "", school: "", start: "", end: "" }, projects: { name: "", link: "", description: "", tech: [] }, knowledgeBank: { text: "", tags: [] } }[add];
      p[add].push(blank); if (add === "experience") xpOpen.add(p.experience.length - 1); queueSave(); viewProfile(tab).then(() => { const reps = $$("#pform .repeat"); reps[reps.length - 1]?.scrollIntoView({ behavior: "smooth", block: "center" }); reps[reps.length - 1]?.querySelector("input, textarea")?.focus(); });
    }
  });
  $$("[data-tab]").forEach((b) => (b.onclick = async () => { await flushSave(); history.replaceState(null, "", `#/profile/${b.dataset.tab}`); viewProfile(b.dataset.tab); }));
  if (rev) form.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-fix], [data-fixall], [data-choice], [data-prompt], [data-sugg]"); if (!b) return;
    const E = (state.review.E ||= await cvEngine());
    if (b.dataset.fixall !== undefined) state.profile = E.applyFixes(p, rev.autofixes);
    else if (b.dataset.fix) state.profile = E.applyFixes(p, [rev.autofixes.find((f) => f.id === b.dataset.fix)]);
    else if (b.dataset.choice) { const f = rev.findings[+b.dataset.f]; setPath(p, f.path, b.dataset.choice); }
    else if (b.dataset.sugg) { const f = rev.findings[+b.dataset.sugg]; if (f?.suggestion && f.path) setPath(p, f.path, f.suggestion); }
    else if (b.dataset.prompt) {
      const pr = rev.prompts[+b.dataset.prompt];
      if (b.dataset.yes === "1") { if (pr.add.to === "certifications") (p.certifications ||= []).push(pr.add.text_en); else (p.knowledgeBank ||= []).push({ text: pr.add.text_en, tags: pr.add.tags || [] }); }
      else (p.declined ||= []).push(pr.term);
    }
    await saveProfile(); toast("Perfil atualizado."); viewProfile("review");
  });
  $("#saveprof").onclick = (e) => busy(e.target, async () => { cancelSave(); await saveProfile(); markSaved("ok"); toast("Perfil salvo."); });
  const imported = async (r) => { state.profile = r.profile; await saveProfile(); toast("CV lido. Revise e complete as abas."); history.replaceState(null, "", "#/profile"); viewProfile("base"); };
  if ($("#doimport")) $("#doimport").onclick = (e) => busy(e.target, async () => imported(await api("/api/profile/import", { method: "POST", body: { text: $("#cvtext").value } })));
  if ($("#sample")) $("#sample").onclick = async () => { if (await loadSample()) { history.replaceState(null, "", "#/profile"); viewProfile("base"); } };
  const file = $("#cvfile");
  if (file) {
    file.onchange = () => pickFiles(file.files);
  }
  if (restIn) await restIn;
}
// Avaliação do CV (src/review.js): nota, pontos fortes, o que ajustar (com correção em 1 clique) e o que o mercado pede.
const SEV = [["blocker", "Impede o envio", "danger"], ["high", "Importante", "warn"], ["medium", "Vale ajustar", ""], ["low", "Detalhe", ""], ["info", "Dica", ""]];
function reviewHtml(r) {
  const tone = r.score >= 85 ? "ok" : r.score >= 70 ? "gold" : r.score >= 50 ? "" : "no";
  return `<div class="strength"><div class="big">${Math.round(r.score)}</div><div class="flex-1"><div class="row"><b>Nota do perfil</b><span class="tag ${tone}">${esc(r.grade_pt)}</span><span class="spacer"></span><span class="tiny muted">É a mesma nota em todo o app. O encaixe com cada vaga é outra coisa.</span></div>
      <div class="revbars">${r.categories.map((c) => `<div class="rb"><span>${esc(c.label_pt)}</span><div class="meter"><i style="width:${(c.score / c.max) * 100}%"></i></div><b>${Math.round(c.score)}/${c.max}</b></div>`).join("")}</div></div></div>
    ${r.strengths.length ? `<h3 class="mx-0 mt-22 mb-6">Pontos fortes</h3><ul class="tips">${r.strengths.map((x) => `<li>${icon("check")}<span>${esc(x)}</span></li>`).join("")}</ul>` : ""}
    ${r.autofixes.length ? `<div class="callout mt-18">${icon("sparkle")}<div class="flex-1"><b>${r.autofixes.length} ajuste${r.autofixes.length > 1 ? "s" : ""} automático${r.autofixes.length > 1 ? "s" : ""}</b> (inglês, verbos, datas, formato). Confira abaixo ou aplique todos.</div><button class="btn sm primary" data-fixall>${icon("check")} Corrigir tudo</button></div>` : ""}
    ${SEV.map(([sev, label, cls]) => { const fs = r.findings.map((f, i) => ({ f, i })).filter(({ f }) => f.severity === sev); if (!fs.length) return "";
      return `<h3 class="mx-0 mt-22 mb-6">${label} <span class="muted small">(${fs.length})</span></h3>${fs.map(({ f, i }) => `<div class="repeat ${cls}"><b>${esc(f.title_pt)}</b>${f.detail_pt ? `<p class="small muted mx-0 my-4">${esc(f.detail_pt)}</p>` : ""}<p class="small mx-0 my-4">${esc(f.fix_pt)}</p>
        ${f.excerpt ? `<p class="small mx-0 my-6">${f.suggestion ? `<s class="muted">${esc(f.excerpt)}</s> → <b>${esc(f.suggestion)}</b>` : `<span class="muted">“${esc(f.excerpt)}”</span>`}</p>` : ""}
        ${f.suggestion && !f.excerpt ? `<p class="small mx-0 my-6"><b>${esc(f.suggestion)}</b></p>` : ""}
        <div class="row gap-6">${f.autofix ? `<button class="btn sm" data-fix="${esc(f.autofix.id)}">${icon("check")} Aplicar</button>` : f.suggestion && f.path ? `<button class="btn sm" data-sugg="${i}">${icon("check")} Usar esta sugestão</button>` : ""}${(f.choices || []).map((c) => `<button class="btn sm" data-choice="${esc(c)}" data-f="${i}">${esc(c)}</button>`).join("")}${f.path && !f.autofix && !f.choices?.length ? `<a class="small" href="#/profile/${/^experience/.test(f.path) ? "exp" : /^education|^projects/.test(f.path) ? "edu" : "base"}">Editar</a>` : ""}</div></div>`).join("")}`; }).join("")}
    ${r.market ? `<h3 class="mx-0 mt-22 mb-6">O que as vagas de ${esc(r.market.family_pt)} pedem <span class="muted small">(${r.market.jobs} vagas reais)</span></h3>
      <div class="chips static">${r.market.have.map((t) => `<span class="tag ok">${icon("check")} ${esc(t.label)} · ${Math.round(t.df * 100)}%</span>`).join("")}${r.market.missing.map((t) => `<span class="tag">${esc(t.label)} · ${Math.round(t.df * 100)}%</span>`).join("")}</div>` : ""}
    ${r.prompts.length ? `<h3 class="mx-0 mt-22 mb-6">Você tem isso e não colocou?</h3><p class="tiny muted mx-0 mt-0 mb-8">Só diga sim se for verdade: entra no “Fora do CV” e o StampWise usa quando a vaga pedir.</p>
      ${r.prompts.map((pr, i) => `<div class="row tneed"><span class="small flex-1">${esc(pr.question_pt)}</span><button class="btn sm" data-prompt="${i}" data-yes="1">Sim</button><button class="btn sm ghost" data-prompt="${i}" data-yes="0">Não</button></div>`).join("")}` : ""}`;
}
const ANS_KEYS = ANS.flatMap(([, f]) => f.map((x) => x[0]));
const ANS_LABEL = Object.fromEntries(ANS.flatMap(([, f]) => f.map(([k, kind, label]) => [k, { kind, label }])));
// Sugestões (do visto e do perfil) para confirmar de uma vez. Consentimentos nunca vêm sugeridos.
function suggestCard() {
  const S = OC.suggestAnswers?.(state.profile || {}, state.profile?.answers || {});
  const items = (S?.items || []).filter((x) => ANS_LABEL[x.key] && !(OC.SUGGEST_NEVER || []).includes(x.key));
  if (!items.length) return "";
  const field = ({ key, value }) => {
    const { kind } = ANS_LABEL[key];
    return Array.isArray(kind) ? `<select data-sug="${key}">${kind.map(([v, l]) => `<option value="${v}" ${String(value) === v ? "selected" : ""}>${l}</option>`).join("")}</select>`
      : `<input data-sug="${key}" type="${kind === "num" ? "number" : "text"}" value="${esc(value ?? "")}">`;
  };
  return `<div class="card mt-14" id="sugcard"><h3>${icon("sparkle")} Sugestões para confirmar</h3><p class="small muted mt-0">Preenchidas a partir do seu visto e do seu perfil. Mude o que não for verdade e confirme. Nada é gravado sem o seu toque. Autorizações ficam de fora.</p>
    <div class="grid g2">${items.map((x) => `<div><label>${ANS_LABEL[x.key].label}</label>${field(x)}${x.why ? `<span class="tiny muted">${esc(x.why)}</span>` : ""}</div>`).join("")}</div>
    <div class="row mt-14"><button type="button" class="btn primary" id="sugok">${icon("check")} Confirmar todas (${items.length})</button></div></div>`;
}
function bindSuggest(after) {
  const b = $("#sugok"); if (!b) return;
  b.onclick = () => busy(b, async () => {
    const p = state.profile; p.answers ??= {};
    $$("#sugcard [data-sug]").forEach((el) => { const raw = el.value.trim(); if (raw === "") return; p.answers[el.dataset.sug] = raw === "true" ? true : raw === "false" ? false : el.type === "number" ? Number(raw) : raw; });
    p.answers.updated_at = new Date().toISOString();
    await saveProfile(); toast("Respostas confirmadas."); after?.();
  });
}

export { viewProfile };
