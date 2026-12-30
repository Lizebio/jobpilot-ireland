// Tela do StampWise: vagas salvas, candidaturas e detalhe da candidatura. Carregada sob demanda pelo app.js (screen("apps")).
// Saiu do app.js sem mudar comportamento; o que é comum a várias telas fica no app.js.
import {
  answerKit, autoHere, autoFixPt, fixAllPt, formItem, oneClick, sendApp, $, $$, EXT, LOCAL, MOBILE, PDF_STOP, STATUS, STATUS_COLOR, addByLink, addManual, ago, api, applicationFiles, batchBar, bindBatch, bindJobList, busy, closeModal, confetti, cvEngine, cvPdfBytes, cvPrinted, docUrl, empty, esc, extPost, extSync, fail, hasPortuguese, icon, jobList, layout, markSeen, openModal, pdfName, pdfReady, pl, rankReady, refreshBadge, refreshMe, ring, safeUrl, saveProfile, shareP, state, termsGate, toDate, toast,
} from "./app.js";

// O quadro tem 4 grupos (não 9 colunas). Cada cartão mostra a situação exata; soltar num grupo usa a 1ª situação dele.
const BOARD = [
  ["todo", "Para enviar", ["draft", "ready"]],
  ["sent", "Enviadas", ["applied"]],
  ["talk", "Em conversa", ["screening", "interview", "offer", "hired"]],
  ["closed", "Encerradas", ["rejected", "ghosted", "withdrawn"]],
];
const BM = () => localStorage.getItem("sw-bm-ok") === "1";
// Formulários de várias páginas: não é "1 clique", e a pessoa precisa saber antes de abrir (feedback real, 30/12, AECOM).
const MULTI = (u) => /jobs\.smartrecruiters\.com|myworkdayjobs\.com|\.workday\.com|successfactors|taleo\.net|icims\.com/i.test(String(u || "")); // favorito StampWise já testado neste aparelho
const fmtDate = (d) => (d ? toDate(d).toLocaleString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const GATE_NOTE = ["off_field", "seniority", "english_level", "letter_short", "years", "pt_profile"];
// Português: um botão só, que corrige tudo (e envia, quando a vaga sai em 1 clique). Fora isso, CV quase vazio: perfil.
const pdfBlockHtml = (b, send = false) => { const pt = b.some((x) => x.code === "pt_text"); return `<div class="callout warn" role="alert">${icon("alert")}<div><b>${pt ? "Tem português no CV ou na carta." : "O PDF fica bloqueado até corrigir o CV."}</b> ${pt ? "A gente corrige sozinho: traduz o que dá com certeza e tira o resto. Seu perfil não muda." : b.map((x) => esc(x.pt)).join(" ")}
  <div class="mt-8">${pt ? `<button type="button" class="btn primary" data-fixall>${icon("sparkle")} ${send ? "Corrigir tudo e enviar" : "Corrigir tudo"}</button>` : `<button type="button" class="btn sm" data-fixcv>${icon("edit")} Corrigir no CV desta vaga</button>`} <a class="btn sm ghost" href="#/profile">Ajustar o perfil</a></div></div></div>`; };
async function viewJobs(kind = "job") {
  markSeen();
  const [jobs] = await Promise.all([api(`/api/jobs?kind=${kind}`), rankReady()]);
  jobs.forEach((j) => state.savedIds.add(j.id));
  const f = state.jobFilter ||= { min: 0, onlyNew: true, visa: false, q: "" };
  const shown = jobs.filter((j) => (j.match_score || 0) >= f.min && (!f.onlyNew || !j.application) && (!f.visa || j.visa_sponsorship !== 0)
    && (!f.q || `${j.title} ${j.company}`.toLowerCase().includes(f.q.toLowerCase())));
  layout("jobs", `<div class="pagehead"><div><span class="eyebrow">Vagas salvas</span><h1 class="mt-6">${jobs.length ? pl(jobs.length, "vaga guardada", "vagas guardadas") : "Suas vagas guardadas."}</h1>
      <p class="sub">${jobs.length ? "Todas as vagas das suas buscas ficam aqui. Escolha as melhores e prepare o CV." : "As vagas que você buscar ou colar ficam aqui, para escolher com calma."}</p></div>
    <div class="row">${LOCAL ? "" : `<button class="btn" id="addlink">${icon("link")} Colar link</button>`}<button class="btn" id="addman">${icon("paste")} Colar vaga</button></div></div>
  ${jobs.length ? `<div class="card row px-14 py-12" id="filters"><div class="flex-2 minw-180"><input id="fq" placeholder="Filtrar por cargo ou empresa" aria-label="Filtrar por cargo ou empresa" value="${esc(f.q)}"></div>
    <label class="check">Encaixe mínimo <select id="fmin" class="w-auto px-10 py-6">${[0, 40, 60, 70, 80].map((v) => `<option value="${v}" ${f.min == v ? "selected" : ""}>${v}%</option>`).join("")}</select></label>
    <label class="check"><input type="checkbox" id="fnew" ${f.onlyNew ? "checked" : ""}> Só as que ainda não preparei</label>
    <label class="check"><input type="checkbox" id="fvisa" ${f.visa ? "checked" : ""}> Esconder as que exigem permissão de trabalho</label></div>` : ""}
  ${batchBar()}<div id="results">${shown.length ? `<div class="jobs">${jobList(shown)}</div>` : jobs.length ? (jobs.every((j) => j.application) && f.onlyNew ? empty("check", pl(jobs.length, "vaga já está em Candidaturas", "vagas já estão em Candidaturas"), "Você já preparou o CV para cada uma.", `<a class="btn sm" href="#/pipeline">Ver candidaturas</a>`) : empty("filter", "Nenhuma vaga com esses filtros", "Mude os filtros acima para ver mais.")) : empty("bookmark", "Nenhuma vaga ainda", "Faça uma busca ou cole uma vaga que você viu em algum site.", `<a class="btn primary" href="#/search">${icon("search")} Buscar vagas</a>`)}</div>`);
  if ($("#fq")) {
    $("#fq").oninput = (e) => { f.q = e.target.value; clearTimeout(state.fqT); state.fqT = setTimeout(() => viewJobs().then(() => { const i = $("#fq"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }), 300); };
    $("#fmin").onchange = (e) => { f.min = +e.target.value; viewJobs(); };
    $("#fnew").onchange = (e) => { f.onlyNew = e.target.checked; viewJobs(); };
    $("#fvisa").onchange = (e) => { f.visa = e.target.checked; viewJobs(); };
  }
  if ($("#addlink")) $("#addlink").onclick = addByLink; $("#addman").onclick = () => addManual("job");
  bindJobList($("#results"), () => viewJobs());
  bindBatch(() => viewJobs());
}

// ---------- candidaturas ----------
async function viewPipeline(openId) {
  const apps = await api("/api/applications");
  const of = (s) => apps.filter((a) => a.status === s || (s === "ready" && a.status === "draft"));
  const inG = (sts) => apps.filter((a) => sts.includes(a.status));
  // CV bloqueado (rascunho com português) não conta como "pronta para enviar" no aviso do quadro.
  const toSend = of("ready").filter((a) => !(a.cv_blocked && a.status === "draft"));
  const sent = apps.filter((a) => a.applied_at).length;
  layout("pipeline", `<div class="pagehead"><div><span class="eyebrow">Candidaturas</span><h1 class="mt-6">${apps.length ? `${sent} enviada${sent === 1 ? "" : "s"}, ${apps.filter((a) => ["screening", "interview", "offer"].includes(a.status)).length} em conversa.` : "Seu quadro de candidaturas."}</h1>
      <p class="sub">${apps.length ? `Toque numa candidatura para ver o CV, a carta e o histórico.${MOBILE ? "" : " Dá para arrastar os cartões entre os grupos."}` : "Cada vaga que você preparar aparece aqui, com o CV, a carta e o que aconteceu depois."}</p></div>
    <div class="row"><button class="btn" id="addtrack">${icon("plus")} Registrar candidatura feita por fora</button></div></div>
  ${toSend.length ? `<div class="callout gold">${icon("send")}<div>${toSend.length === 1 ? "Uma candidatura está pronta" : `<b>${toSend.length}</b> candidaturas estão prontas`} para enviar. ${MOBILE && !EXT.on ? `No celular, o StampWise salva o CV, abre o site e deixa as respostas prontas para copiar.
    <div class="row gap-6 mt-10"><a class="btn sm primary" href="#/turbo/celular">${icon("send")} Enviar pelo celular</a><button type="button" class="btn sm" id="topc">${icon("laptop")} Continuar no computador</button></div>` : "Abra, baixe o CV, envie no site da vaga e marque como enviada."}</div></div>` : ""}
  ${apps.length ? `<div class="kanban">${BOARD.map(([g, title, sts]) => `<div class="col ${inG(sts).length ? "" : "empty-col"}" data-col="${sts.at(-1) === "ready" ? "ready" : sts[0]}" data-group="${g}"><h4>${title}<span class="n">${inG(sts).length}</span></h4>
    ${inG(sts).map((a) => `<div class="kcard" draggable="true" data-app="${a.id}" tabindex="0" role="button" aria-label="${esc(`${a.title || ""}${a.company ? " · " + a.company : ""}: abrir candidatura`)}">
      <div class="t">${esc(a.title)}</div><div class="c">${esc(a.company || "")}</div>
      <div class="meta"><span class="kst"><span class="sdot" style="background:${STATUS_COLOR[a.status === "draft" ? "ready" : a.status]}"></span>${a.cv_blocked && a.status === "draft" ? "CV precisa de você" : STATUS[a.status === "draft" ? "ready" : a.status]}</span>${a.kind === "freelance" ? `<span class="tag">freela</span>` : ""}${a.match_score != null ? `<span>${a.match_score}% de encaixe</span>` : ""}<span>${a.applied_at ? "enviada " + ago(a.applied_at) : "atualizada " + ago(a.updated_at)}</span></div>
      ${a.followup_due ? `<span class="tag signal mt-8">${icon("mail")} hora do follow-up</span>` : ""}</div>`).join("") || `<div class="hintdrop">Nada aqui</div>`}</div>`).join("")}</div>`
    : `<div class="card">${empty("board", "Nenhuma candidatura ainda", "Prepare um CV para uma vaga e ela aparece aqui. Já se candidatou por fora? Registre para acompanhar.", `<div class="row jc-center"><a class="btn primary" href="#/search">${icon("search")} Buscar vagas</a><button class="btn" id="addtrack2">Registrar candidatura</button></div>`)}</div>`}`);
  let drag;
  $$(".kcard").forEach((c) => {
    c.ondragstart = () => (drag = c.dataset.app); c.onclick = () => openApplication(+c.dataset.app);
    c.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openApplication(+c.dataset.app); } };
  });
  $$(".col").forEach((col) => {
    col.ondragover = (e) => { e.preventDefault(); col.classList.add("over"); };
    col.ondragleave = () => col.classList.remove("over");
    col.ondrop = async (e) => { e.preventDefault(); col.classList.remove("over"); if (!drag) return;
      try { await api(`/api/applications/${drag}`, { method: "PATCH", body: { status: col.dataset.col } }); toast(`Movida para “${STATUS[col.dataset.col]}”`); viewPipeline(); } catch (err) { fail(err); } };
  });
  if ($("#topc")) $("#topc").onclick = () => import("./celular-envio.js").then((m) => m.handoff()).catch(fail);
  [$("#addtrack"), $("#addtrack2")].forEach((b) => b && (b.onclick = () => addManual("job", { track: true })));
  refreshBadge(apps);
  // Candidatura que não existe mais (excluída agora ou link antigo): volta ao quadro em vez de erro solto.
  if (openId) { if (apps.some((a) => a.id === +openId)) openApplication(+openId); else history.replaceState(null, "", "#/pipeline"); }
}

async function openApplication(id) {
  const a = await api(`/api/applications/${id}`);
  const j = a.job, cv = a.cv_data, L = a.cover_letter;
  const isF = j.kind === "freelance", tracked = !L;
  const offerTab = ["offer", "hired"].includes(a.status) && !isF ? `<button data-t="offer">${icon("star")} Oferta</button>` : "";
  const letter = L || { subject: "", body: "" };
  const mailto = j.apply_email && L ? `mailto:${j.apply_email}?subject=${encodeURIComponent(letter.subject)}&body=${encodeURIComponent(letter.body)}` : "";
  // CV com português ou com algo que não está no perfil não sai em PDF (a mesma checagem do envio automático).
  const ptCv = false; // a checagem (pdfCheck, logo abaixo) decide; ela corrige o português sozinha
  const step = (n, title, inner, done = false) => `<div class="s ${done ? "done" : ""}"><span class="k">PASSO ${n}</span><b>${title}</b>${inner}</div>`;
  const emailed = a.events.find((ev) => ev.type === "emailed");
  const sendBox = emailed ? `<div class="callout ok sendbox">${icon("mail")}<div><b>Enviada por e-mail${a.sent_to ? ` para ${esc(a.sent_to)}` : ""}</b> ${ago(emailed.created_at)}, com o CV em PDF anexado e a carta no corpo. As respostas chegam no seu e-mail.</div></div>`
    : a.send?.ok ? `<div class="callout gold sendbox">${icon("mail")}<div><b>Esta vaga aceita candidatura por e-mail.</b> A gente envia por você para <b>${esc(a.send.to)}</b>: carta no corpo e CV em PDF anexado, com respostas direto no seu e-mail.
        <div class="mt-10"><button class="btn primary" id="sendnow">${icon("mail")} Enviar agora</button></div></div></div>`
    : a.send && ["profile", "cap", "dup", "bademail"].includes(a.send.code) && !a.applied_at ? `<div class="callout sendbox">${icon("bulb")}<div>${esc(a.send.reason)}${a.send.code === "profile" ? ` <a href="#/profile">Abrir perfil</a>` : ""}</div></div>` : "";
  // Vaga de envio em 1 clique, ainda não enviada: o botão fica aqui mesmo, sem voltar ao Turbo nem à lista.
  // No computador com a extensão, envia; sem a extensão, leva para instalar. No celular vale o "Candidatar pelo celular".
  const oc = !isF && L && !a.applied_at && ["draft", "ready"].includes(a.status) && oneClick(j) && autoHere();
  const canSend = Boolean(oc && EXT.on && EXT.queue);
  const ocBox = !oc || emailed || a.send?.ok ? "" : EXT.on && EXT.queue
    ? `<div class="callout gold sendbox ocbox">${icon("bolt")}<div><b>Esta vaga sai em 1 clique.</b> O StampWise preenche o formulário da ${esc(j.company || "empresa")} com o seu perfil, anexa este CV e esta carta e envia. Você acompanha em Envios.
        <div class="mt-10"><button class="btn gold lg" id="ocsend">${icon("bolt")} Enviar em 1 clique</button></div></div></div>`
    : `<div class="callout gold sendbox ocbox">${icon("bolt")}<div><b>Esta vaga sai em 1 clique com a extensão do StampWise.</b> ${EXT.on ? "Atualize a extensão para a versão nova e o botão de enviar aparece aqui." : "Instale a extensão no Chrome (2 minutos) e o botão de enviar aparece aqui."}
        <div class="mt-10"><a class="btn primary" href="#/help">${icon("download")} ${EXT.on ? "Atualizar a extensão" : "Instalar a extensão"}</a></div></div></div>`;
  openModal(`<div class="mhead">${ring(j.match_score, 58)}<div class="flex-1 minw-0"><h2>${esc(j.title)}</h2><p class="muted mx-0 mt-4 mb-0">${esc(j.company || "")}${j.location ? " · " + esc(j.location) : ""}</p></div></div>
    <div class="row mt-14"><label class="check fw-600">Situação:</label><select id="st" class="w-auto px-12 py-7">${a.status === "draft" ? `<option value="draft" selected>${a.cv_data?.needs_fix || a.cv_data?.cv_empty ? "CV precisa de você" : STATUS.draft}</option>` : ""}${Object.entries(STATUS).filter(([k]) => k !== "draft").map(([k, l]) => `<option value="${k}" ${a.status === k ? "selected" : ""}>${l}</option>`).join("")}</select>
      ${a.applied_at ? `<span class="tag ok">${icon("check")} enviada ${ago(a.applied_at)}</span>` : ""}</div>
    ${a.applied_at && !["hired", "withdrawn"].includes(a.status) ? `<div class="resp-quick"><span class="tiny muted">A empresa respondeu?</span>${[["rejected", "Não passei", "x"], ["screening", "Entraram em contato", "mail"], ["interview", "Entrevista", "calendar"], ["offer", "Oferta", "star"], ["hired", "Contratado!", "check"]].filter(([k]) => k !== a.status).map(([k, l, ic]) => `<button class="btn sm ${k === "hired" ? "gold" : "ghost"}" data-resp="${k}">${icon(ic)} ${l}</button>`).join("")}</div>` : ""}
  ${sendBox}${ocBox}
  <div id="pdfblock">${ptCv ? pdfBlockHtml([{ code: "pt_text", pt: "Há texto em português no CV." }], canSend) : ""}</div><div id="gatenote"></div>
  ${tracked ? `<div class="callout mt-16">${icon("bulb")}<div>Candidatura registrada para acompanhar. Quer um CV e uma carta sob medida para ela também?<div class="mt-10"><button class="btn primary sm" id="prepnow">${icon("sparkle")} Criar CV + carta</button></div></div></div>`
    : `<div class="howto">
      ${isF ? step(1, "Copie a proposta", `<button class="btn sm" id="copyl">${icon("copy")} Copiar</button>`)
        : step(1, "Baixe o CV em PDF", `<div class="row gap-6">${ptCv ? `<button class="btn sm" id="cvpdf" disabled>${icon("file")} Baixar PDF</button>` : LOCAL ? `<button class="btn sm" id="cvpdf">${icon("file")} Baixar PDF</button>` : `<a class="btn sm" id="cvpdf" href="/cv/${a.id}.pdf?dl=1" download>${icon("file")} Baixar PDF</a>`}<a class="btn sm ghost" href="${docUrl(a.id, "cv")}" target="_blank" aria-label="Ver o CV (abre em outra aba)">Ver CV</a></div>`)}
      ${isF ? step(2, "Abra o projeto", safeUrl(j.url) ? `<a class="btn sm" href="${esc(safeUrl(j.url))}" target="_blank" rel="noopener">${icon("external")} Abrir</a>` : `<span class="tiny muted">Na plataforma onde você viu</span>`)
        : step(2, "Copie a carta", `<div class="row gap-6"><button class="btn sm" id="copyl">${icon("copy")} Copiar</button><a class="btn sm ghost" href="${docUrl(a.id, "letter")}" target="_blank" aria-label="Carta em PDF (abre em outra aba)">Carta em PDF</a></div>`)}
      ${step(3, a.send?.ok || emailed || (oc && EXT.on && EXT.queue) ? "Ou envie você mesmo" : "Envie no site da vaga", MOBILE && !EXT.on && !isF && !a.applied_at && ["draft", "ready"].includes(a.status) && (safeUrl(j.url) || mailto) ? `<div class="row gap-6">${BM() && safeUrl(j.url) ? `<button class="btn sm primary" id="bmfill">${icon("bolt")} Abrir e preencher</button><a class="btn sm ghost" id="celgo" href="#/turbo/celular/${a.id}">Respostas para copiar</a>` : `<a class="btn sm primary" id="celgo" href="#/turbo/celular/${a.id}">${icon("send")} Candidatar pelo celular</a>`}${safeUrl(j.url) ? `<a class="btn sm ghost" href="${esc(safeUrl(j.url))}" target="_blank" rel="noopener">${icon("external")} Abrir vaga</a>` : ""}</div><span class="tiny muted">${BM() ? "Na página da vaga, toque no favorito StampWise." : `Respostas prontas para copiar e o CV para anexar. <a href="#/favorito">Preencher sozinho com o favorito</a>`}</span>` : EXT.on && j.url && !isF && !mailto ? `<button class="btn sm primary" id="extfill">${icon("sparkle")} Abrir e preencher</button>` : mailto ? `<a class="btn sm" href="${esc(mailto)}">${icon("mail")} Enviar por e-mail</a>` : safeUrl(j.url) && !isF ? `<div class="row gap-6"><button class="btn sm primary" id="bmfill">${icon("bolt")} Abrir e preencher</button>${BM() ? "" : `<a class="tiny" href="#/favorito">Ativar o favorito (1 min)</a>`}</div>` : `<span class="tiny muted">${isF ? "Cole a proposta e envie" : "Pelo site onde você viu a vaga"}</span>`)}
      ${MULTI(j.url) && !a.applied_at ? `<p class="callout small m-0">${icon("bulb")}<span>Este site tem várias páginas (dados, perguntas, revisão). O StampWise preenche cada uma: você confere, toca em Next e, na última, em Submit.</span></p>` : ""}
      ${step(4, "Marque como enviada", a.applied_at ? `<span class="tag ok">${icon("check")} Feito</span>` : `<button class="btn sm primary" id="markap">${icon("check")} Marquei como enviada</button>`, Boolean(a.applied_at))}
    </div>`}
  ${a.applied_at && !isF ? `<div class="card ${a.followup_due ? "gold" : "flat"} px-16 py-14"><div class="row"><div class="flex-1 minw-200"><b>${icon("mail")} Follow-up</b><div class="small muted">${a.followup_due ? "Já passou uma semana sem resposta: é a hora certa de mandar um e-mail curto." : "Se não responderem em uma semana, mande um e-mail curto. A gente escreve para você."}</div></div>
      <button class="btn ${a.followup_due ? "primary" : ""}" id="fu">${icon("edit")} Escrever follow-up</button></div><div id="fubox"></div></div>` : ""}
  ${cv ? `<div class="tabs"><button class="on" data-t="cv">CV desta vaga</button><button data-t="letter">Carta</button><button data-t="prep">${icon("mic")} Entrevista</button>${offerTab}<button data-t="hist">Histórico e notas</button></div>`
    : `<div class="tabs">${L ? `<button class="on" data-t="letter">${isF ? "Proposta" : "Carta"}</button>` : ""}<button data-t="hist" ${L ? "" : 'class="on"'}>Histórico e notas</button>${tracked && !isF ? `<button data-t="prep">${icon("mic")} Entrevista</button>${offerTab}` : ""}</div>`}
  <div id="tabbody"></div>
  <div class="row mt-18 bt-line pt-16"><button class="btn ghost danger" id="delapp">${icon("trash")} Excluir</button><span class="spacer"></span>${L ? `<button class="btn" id="regen">${icon("refresh")} Gerar de novo</button><button class="btn primary" id="saveapp">Salvar alterações</button>` : `<button class="btn primary" id="saveapp">Salvar notas</button>`}</div>`);

  const draft = { cv: cv ? structuredClone(cv) : null, letter: { ...letter }, notes: a.notes || "" };
  const pdfCheck = async () => {
    if (!draft.cv || isF) return [];
    const E = await cvEngine();
    const g = E.qualityGate({ profile: state.profile || {}, job: j, cv: draft.cv, letter: draft.letter?.body ? draft.letter : null });
    const b = g.blockers.filter((x) => PDF_STOP.includes(x.code));
    // Português no CV ou na carta: refaz os dois sozinho (já em inglês), sem pedir revisão.
    if (await autoFixPt(id, j.id, b)) { toast("Tinha português no CV ou na carta: refizemos tudo em inglês, sozinhos."); openApplication(id); return []; }
    const notes = [...g.blockers, ...g.warnings].filter((x) => GATE_NOTE.includes(x.code));
    const box = $("#pdfblock"), btn = $("#cvpdf"), nb = $("#gatenote");
    if (box) box.innerHTML = b.length ? pdfBlockHtml(b, canSend) : "";
    if (nb) nb.innerHTML = notes.length ? `<div class="callout gold">${icon("bulb")}<div><b>Antes de enviar, saiba:</b> ${notes.map((x) => esc(x.pt)).join(" ")}${notes.some((x) => x.code === "off_field") ? " Por isso esta vaga não entra no envio automático, a não ser que você marque “Enviar mesmo assim” no Turbo." : ""}</div></div>` : "";
    if (btn && b.length && btn.tagName === "A") btn.outerHTML = `<button class="btn sm" id="cvpdf" disabled>${icon("file")} Baixar PDF</button>`;
    else if (btn) btn.disabled = b.length > 0;
    return b;
  };
  pdfCheck().catch(() => {});
  if ($("#cvpdf") && LOCAL) $("#cvpdf").onclick = async (e) => {
    if (!termsGate(e.currentTarget)) return;
    if ((await pdfCheck().catch(() => [])).length) return toast("Corrija o CV antes de baixar: veja o aviso acima.", true);
    await pdfReady();
    const blob = new Blob([cvPdfBytes(draft.cv, state.profile || {})], { type: "application/pdf" });
    // iPhone: Compartilhar (Salvar em Arquivos); baixar direto falha no app da Tela de Início. Sem Compartilhar, baixa.
    const sh = await shareP;
    if (sh?.isIOS?.() && sh.sendFile) { const how = await sh.sendFile(new File([blob], pdfName(state.profile?.personal?.name, "CV"), { type: "application/pdf" }), { title: "CV" }); if (how === "downloaded") toast("PDF salvo em Arquivos › Downloads."); return; }
    const u = URL.createObjectURL(blob), link = Object.assign(document.createElement("a"), { href: u, download: pdfName(state.profile?.personal?.name, "CV") });
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
  };
  if ($("#celgo")) $("#celgo").onclick = (e) => { e.preventDefault(); location.hash = `#/turbo/celular/${a.id}`; closeModal(); };
  // Sem extensão: abre o formulário e o favorito StampWise preenche (public/favorito.js).
  if ($("#bmfill")) $("#bmfill").onclick = (e) => { if (!termsGate(e.currentTarget)) return; const w = window.open("about:blank", "_blank"); save().catch(() => {});
    import("./favorito.js").then((m) => m.openForm({ ...a, cv_data: draft.cv || a.cv_data, cover_letter: L ? draft.letter : a.cover_letter }, w)); };
  if ($("#extfill")) $("#extfill").onclick = (e) => termsGate(e.currentTarget) && busy(e.target, async () => {
    // Abre já (evita o bloqueio de pop-up); a extensão espera os arquivos chegarem e preenche sozinha.
    // Abre já (no clique, senão o navegador bloqueia) e vai para o formulário quando as respostas ficam prontas.
    const w = safeUrl(j.url) ? window.open("about:blank", "_blank") : null;
    extSync();
    // Greenhouse, Workable e Ashby: as respostas do formulário (perguntas da empresa, cidade, carta) vão junto, e o
    // preenchedor da fila cuida da página sem enviar (feedback real: a pergunta de híbrido e a cidade ficavam vazias).
    let fills = null, url = safeUrl(j.url), files = null;
    if (/^(gh|wk|ab)-/.test(String(j.external_id || ""))) {
      const r = await formItem({ ...a, cv_data: draft.cv || a.cv_data, cover_letter: L ? draft.letter : a.cover_letter }, { allowOff: true }).catch(() => null);
      if (r?.item) { files = r.item.files; if (r.item.url) url = r.item.url; if (r.item.fills?.length) fills = r.item.fills; }
    }
    files ||= await applicationFiles(a, draft.cv, draft.letter);
    extPost({ type: "apply", data: { url, appId: a.id, title: j.title, company: j.company || "", letter: draft.letter.body, letterSubject: draft.letter.subject, fills, kit: answerKit(j), ...files } });
    if (w) { try { w.location.href = url; } catch { window.open(url, "_blank"); } }
    toast(MULTI(url) ? "Abrimos a vaga: a extensão preenche cada página. Confira, toque em Next e, na última, em Submit." : "Abrimos a vaga: a extensão preenche e anexa. Confira e clique em Enviar.");
  });
  const tabs = {
    cv: () => `${a.ai_mode === "heuristic" ? `<div class="callout">${icon("bulb")}<div>Montamos este CV escolhendo e reorganizando os pontos do seu perfil que mais combinam com a vaga. Você pode editar tudo abaixo antes de baixar.</div></div>` : ""}
      ${cv.advice?.length ? `<div class="callout gold">${icon("target")}<div>${cv.advice.map(esc).join("<br>")}</div></div>` : ""}
      <div class="grid g2"><div><label>Palavras da vaga que estão no CV</label>${cv.keywords_matched.map((k) => `<span class="tag ok">${esc(k)}</span>`).join("") || `<span class="muted">nenhuma</span>`}</div>
      <div><label>A vaga pede e não está no CV</label>${cv.keywords_missing.length ? `<p class="tiny muted mx-0 mt-0 mb-6">Você tem alguma? Toque nela: entra no seu perfil (fica salva) e neste CV.</p><div class="chiprow addsks">${cv.keywords_missing.map((k) => `<button type="button" class="tag miss addsk" data-addsk="${esc(k)}" aria-label="Eu tenho ${esc(k)}: pôr no meu perfil e neste CV">${icon("plus")} ${esc(k)}</button>`).join("")}</div><p class="tiny muted mx-0 mt-4 mb-0">Só toque no que você sabe de verdade: não inventamos nada.</p>` : `<span class="muted">nada</span>`}</div></div>
      <label>Título</label><input data-cv="headline" value="${esc(draft.cv.headline)}">
      <label>Resumo</label><textarea data-cv="summary" rows="4">${esc(draft.cv.summary)}</textarea>
      <label>Competências <span class="opt">(separadas por vírgula)</span></label><input data-cv="skills" value="${esc(draft.cv.skills.join(", "))}">
      ${draft.cv.experience.map((e, i) => `<label>${esc(e.role)}, ${esc(e.company)} <span class="opt">(um ponto por linha)</span></label><textarea data-exp="${i}" rows="5">${esc(e.bullets.join("\n"))}</textarea>`).join("")}`,
    // Entrevista e oferta: public/entrevista.js (perguntas da área e da vaga, rascunhos só com fatos do perfil, e-mails, conferência da oferta).
    prep: () => `<div id="ivroot" data-iv="prep"><p class="muted">Carregando a preparação…</p></div>`,
    offer: () => `<div id="ivroot" data-iv="offer"><p class="muted">Carregando…</p></div>`,
    letter: () => `<label>Assunto</label><input data-l="subject" value="${esc(draft.letter.subject)}"><label>Texto</label><textarea data-l="body" rows="16">${esc(draft.letter.body)}</textarea>`,
    hist: () => `<label>Notas <span class="opt">(nome do recrutador, salário combinado, perguntas da entrevista…)</span></label><textarea id="notes" rows="5">${esc(draft.notes)}</textarea>
      <label>Linha do tempo</label><div class="timeline">${a.events.map((ev) => `<div><span class="muted">${esc(fmtDate(ev.created_at))}</span> · ${esc(eventText(ev))}</div>`).join("") || "<div>Nada ainda.</div>"}</div>
      ${j.description ? `<label>Descrição da vaga</label><pre class="desc">${esc(j.description)}</pre>` : ""}`,
  };
  const show = (t) => {
    $$("#modal-body .tabs button").forEach((b) => b.classList.toggle("on", b.dataset.t === t)); $("#tabbody").innerHTML = tabs[t]();
    if (t === "prep" || t === "offer") import("./entrevista.js").then((m) => m.mount(t, $(`#ivroot[data-iv="${t}"]`), { app: a, job: j, profile: state.profile || {}, api, toast })).catch(fail);
  };
  // Com entrevista ou oferta marcada, abre direto na aba que ajuda agora.
  const nowTab = a.status === "interview" ? "prep" : ["offer", "hired"].includes(a.status) ? "offer" : "";
  show((nowTab && $(`#modal-body .tabs button[data-t="${nowTab}"]`) ? nowTab : "") || $("#modal-body .tabs button.on")?.dataset.t || "hist");
  $$("#modal-body .tabs button").forEach((b) => (b.onclick = () => show(b.dataset.t)));
  // "Eu tenho Excel": vai para as competências do perfil (vale para as próximas vagas) e entra já neste CV, sem refazer
  // o que a pessoa editou aqui. Desfazer tira dos dois.
  $("#tabbody").addEventListener("click", (e) => {
    const b = e.target.closest("[data-addsk]"); if (!b || b.disabled) return;
    const k = b.dataset.addsk, low = (x) => String(x?.name ?? x ?? "").trim().toLowerCase();
    b.disabled = true;
    busy(null, async () => {
      const p = state.profile ||= await api("/api/profile");
      const had = (p.skills ||= []).some((x) => low(x) === low(k));
      if (!had) p.skills.push({ name: k });
      await saveProfile();
      if (!draft.cv.skills.some((x) => low(x) === low(k))) draft.cv.skills.unshift(k);
      cv.keywords_missing = cv.keywords_missing.filter((x) => low(x) !== low(k));
      if (!cv.keywords_matched.some((x) => low(x) === low(k))) cv.keywords_matched.push(k);
      cv.advice = (cv.advice || []).map((t) => /^A vaga pede: /.test(t) && cv.keywords_missing.length ? t.replace(/^A vaga pede: [^.]*\./, `A vaga pede: ${cv.keywords_missing.join(", ")}.`) : t).filter((t) => !/^A vaga pede: /.test(t) || cv.keywords_missing.length);
      draft.cv.keywords_missing = cv.keywords_missing; draft.cv.keywords_matched = cv.keywords_matched; draft.cv.advice = cv.advice;
      await save();
      show("cv");
      toast(`${k} está no seu perfil e neste CV.`, false, { action: "Desfazer", onAction: () => busy(null, async () => {
        if (!had) { p.skills = p.skills.filter((x) => low(x) !== low(k)); await saveProfile(); }
        draft.cv.skills = draft.cv.skills.filter((x) => low(x) !== low(k));
        cv.keywords_matched = cv.keywords_matched.filter((x) => low(x) !== low(k)); cv.keywords_missing.push(k);
        draft.cv.keywords_missing = cv.keywords_missing; draft.cv.keywords_matched = cv.keywords_matched;
        await save(); show("cv");
      }) });
    }).catch((x) => { b.disabled = false; fail(x); });
  });
  $("#tabbody").addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset.cv) draft.cv[t.dataset.cv] = t.dataset.cv === "skills" ? t.value.split(",").map((s) => s.trim()).filter(Boolean) : t.value;
    if (t.dataset.exp) draft.cv.experience[+t.dataset.exp].bullets = t.value.split("\n").map((s) => s.trim()).filter(Boolean);
    if (t.dataset.l) draft.letter[t.dataset.l] = t.value;
    if (t.id === "notes") draft.notes = t.value;
  });
  const save = (extra = {}) => api(`/api/applications/${id}`, { method: "PATCH", body: { notes: draft.notes, ...(L ? { cover_letter: draft.letter } : {}), ...(draft.cv ? { cv_data: draft.cv } : {}), ...extra } });
  // 1 clique daqui: guarda o que foi editado, corrige o português sozinho se tiver, confere e põe na fila da extensão.
  const fixAndSend = (el) => termsGate(el) && busy(el, async () => {
    await save();
    const ok = await fixAllPt(id);
    if (!ok) { toast(fixAllPt.left ? `Este trecho continua em português: “${fixAllPt.left}”. Mude ou apague no CV desta vaga.` : "Não deu para tirar todo o português sozinho. Veja o CV desta vaga.", true); return openApplication(id); }
    if (!canSend) { toast("Pronto: CV e carta em inglês."); return openApplication(id); }
    await sendApp(await api(`/api/applications/${id}`), { allowOff: true });
  });
  if ($("#ocsend")) $("#ocsend").onclick = (e) => fixAndSend(e.currentTarget);
  $("#pdfblock").onclick = (e) => { const b = e.target.closest("[data-fixall]"); if (b) fixAndSend(b); };
  $("#saveapp").onclick = (e) => busy(e.target, async () => { await save(); toast("Salvo."); pdfCheck().catch(() => {}); });
  const setStatus = async (st) => {
    try {
      await save({ status: st });
      toast(st === "hired" ? "Contratado! Parabéns." : st === "offer" ? "Oferta! Parabéns." : st === "rejected" ? "Registrado. Cada “não” deixa o próximo CV melhor." : `Situação: ${STATUS[st]}`);
      if (["offer", "hired", "interview"].includes(st)) confetti();
      openApplication(id);
    } catch (x) { fail(x); }
  };
  $("#st").onchange = (e) => setStatus(e.target.value);
  $$("[data-resp]").forEach((b) => (b.onclick = () => setStatus(b.dataset.resp)));
  if ($("#markap")) $("#markap").onclick = (e) => busy(e.target, async () => { await save({ status: "applied" }); toast("Enviada. Agora é acompanhar."); openApplication(id); });
  if ($("#sendnow")) $("#sendnow").onclick = (e) => busy(e.target, async () => {
    if (!confirm(`Enviar a candidatura para ${a.send.to} agora?`)) return;
    await save(); await api(`/api/applications/${id}/send`, { method: "POST" });
    toast("Enviada por e-mail. As respostas chegam no seu e-mail."); openApplication(id);
  });
  if ($("#copyl")) $("#copyl").onclick = async () => { try { await navigator.clipboard.writeText(draft.letter.body); toast("Carta copiada. Cole no site da vaga."); } catch { toast("Não deu para copiar. Selecione o texto na aba Carta.", true); } };
  if ($("#regen")) $("#regen").onclick = (e) => { if (confirm("Gerar de novo substitui as edições feitas aqui. Continuar?")) busy(e.target, async () => { await api(`/api/jobs/${j.id}/prepare`, { method: "POST" }); toast("Gerado de novo."); openApplication(id); }); };
  if ($("#prepnow")) $("#prepnow").onclick = (e) => busy(e.target, async () => { await api(`/api/jobs/${j.id}/prepare`, { method: "POST" }); await refreshMe(); toast("CV e carta prontos."); openApplication(id); });
  $("#delapp").onclick = async () => { if (confirm("Excluir esta candidatura? (a vaga continua salva)")) { await api(`/api/applications/${id}`, { method: "DELETE" }); closeModal(); } };
  // Follow-up da candidatura: texto e botões em public/entrevista.js (fora da 1ª tela).
  if ($("#fu")) $("#fu").onclick = (e) => busy(e.target, async () => (await import("./entrevista.js")).followUp($("#fubox"), { app: a, job: j, profile: state.profile || {}, api, toast, busy, reopen: () => openApplication(id) }));
}
function eventText(ev) {
  if (ev.type === "status" && /→/.test(ev.detail || "")) { const [from, to] = ev.detail.split("→").map((s) => s.trim()); if (STATUS[to]) return `${STATUS[from] || from} → ${STATUS[to]}`; }
  return ev.detail || ev.type;
}

export { openApplication, viewJobs, viewPipeline };
