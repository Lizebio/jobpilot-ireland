// Candidatar pelo celular (sem extensão) e "Continuar no computador". Rota: #/turbo/celular/<id da candidatura>.
// No celular não há extensão: ninguém preenche o site da empresa por você. O StampWise faz o resto:
//  1. salva o CV feito para a vaga no aparelho (iPhone: Compartilhar › Salvar em Arquivos; Android: Downloads);
//  2. abre o site da vaga;
//  3. mostra as respostas prontas em inglês, cada uma com "Copiar" (só o que está no perfil; nada inventado);
//  4. quando a pessoa volta, pergunta se conseguiu enviar. "Enviada" só depois que ela confirma.
// O progresso fica salvo (o Android às vezes fecha a aba enquanto a pessoa está no site da empresa).
import {
  autoFixPt, $, LOCAL, OC, PDF_STOP, answersOf, api, applicationFiles, busy, closeModal, confetti, cvEngine, cvPrinted, empty, esc, extProfile, fail,
  hasPortuguese, icon, layout, local, openModal, pl, ring, safeUrl, shareP, state, termsGate, toast,
} from "./app.js";

const KEY = "sw-cel";
const BACK_MS = 12000; // fora há mais que isso = provavelmente tentou enviar no site
const STALE_MS = 6 * 3600e3;
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch { return {}; } };
const store = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* sem espaço: segue sem lembrar */ } };

// ---------- respostas prontas (em inglês, como os formulários irlandeses pedem) ----------
const YESNO = (v) => (v === true ? "Yes" : v === false ? "No" : "");
const VISA_EN = { irish: "Irish citizen", eu: "EU citizen", stamp4: "Stamp 4", stamp1g: "Stamp 1G", stamp2: "Stamp 2", stamp1: "Stamp 1", stamp3: "Stamp 3", needs_sponsorship: "Requires sponsorship" };
const NOTICE_EN = { immediately: "Immediately", "1 week": "1 week", "2 weeks": "2 weeks", "1 month": "1 month", "2 months": "2 months", "3 months": "3 months" };
const DEGREE_EN = { none: "No formal qualifications", secondary: "Secondary school", vocational: "Vocational / QQI certificate", bachelor: "Bachelor's degree", master: "Master's degree", phd: "PhD" };
const HEARD_EN = { job_board: "Job board", company_site: "Company website", linkedin: "LinkedIn", friend: "Referral from a friend" };
const money = (n, unit) => (Number(n) > 0 ? `€${Number(n).toLocaleString("en-IE", { maximumFractionDigits: 2 })} ${unit}` : "");

// [grupo, [{ k, pt (o que é), en (como aparece no site), v (o que copia), long? }]]. Vazio = não entra.
export function readyFields(profile = {}, answers = {}, app = {}) {
  const p = profile.personal || {}, ex = extProfile(), A = answers;
  const name = String(p.name || "").trim().split(/\s+/).filter(Boolean);
  const exp = (profile.experience || [])[0] || {};
  const salary = money(A.salary_year, "per year") || money(A.salary_hour, "per hour");
  const texts = Object.entries(A.texts || {}).filter(([, v]) => typeof v === "string" && v.trim());
  const groups = [
    ["Seus dados", [
      { k: "first", pt: "Nome", en: "First name", v: name[0] || "" },
      { k: "last", pt: "Sobrenome", en: "Last name / Surname", v: name.slice(1).join(" ") },
      { k: "full", pt: "Nome completo", en: "Full name", v: name.join(" ") },
      { k: "email", pt: "E-mail", en: "Email", v: ex.email || "" },
      { k: "phone", pt: "Telefone", en: "Phone", v: p.phone || "" },
      { k: "city", pt: "Cidade", en: "Location / City", v: p.location || "" },
      { k: "eircode", pt: "Eircode", en: "Eircode / Postcode", v: A.postal_code || "" },
      { k: "linkedin", pt: "LinkedIn", en: "LinkedIn profile", v: p.linkedin || "" },
      { k: "site", pt: "Site ou portfólio", en: "Website / Portfolio", v: p.website || p.github || "" },
      { k: "current", pt: "Trabalho atual ou último", en: "Current / most recent job", v: [exp.role, exp.company].filter(Boolean).join(", ") },
    ]],
    ["Visto e disponibilidade", [
      { k: "visa", pt: "Situação de visto", en: "Visa / Immigration status", v: VISA_EN[A.visa] || "" },
      { k: "work_auth", pt: "Pode trabalhar na Irlanda?", en: "Are you legally entitled to work in Ireland?", v: YESNO(A.work_auth) },
      { k: "sponsor_now", pt: "Precisa de patrocínio agora?", en: "Do you require visa sponsorship?", v: YESNO(A.sponsor_now) },
      { k: "sponsor_future", pt: "Vai precisar de patrocínio no futuro?", en: "Will you require sponsorship in the future?", v: YESNO(A.sponsor_future) },
      { k: "visa_expiry", pt: "Visto vale até", en: "Visa expiry date", v: A.visa_expiry || "" },
      { k: "notice", pt: "Quando pode começar", en: "Notice period / Start date", v: NOTICE_EN[A.notice] || "" },
      { k: "salary", pt: "Pretensão salarial (só se o site exigir)", en: "Salary expectation", v: salary },
      { k: "degree", pt: "Escolaridade", en: "Highest level of education", v: DEGREE_EN[A.degree] || "" },
      { k: "driving", pt: "Carteira de motorista", en: "Do you hold a valid driving licence?", v: YESNO(A.driving) },
      { k: "how_heard", pt: "Como soube da vaga", en: "How did you hear about us?", v: HEARD_EN[A.how_heard] || "" },
    ]],
    ["Textos", [
      { k: "letter", pt: "Carta de apresentação", en: "Cover letter", v: app.cover_letter?.body || "", long: true },
      { k: "summary", pt: "Resumo do CV desta vaga", en: "About you / Summary", v: app.cv_data?.summary || "", long: true },
      ...texts.slice(0, 12).map(([q, v], i) => ({ k: `tx${i}`, pt: "Resposta que você já escreveu", en: q, v, long: v.length > 90 })),
    ]],
  ];
  const missing = [];
  const out = groups.map(([g, fs]) => [g, fs.filter((f) => {
    const ok = String(f.v || "").trim() !== "";
    if (!ok && ["phone", "eircode", "work_auth", "sponsor_now", "notice", "salary", "visa"].includes(f.k)) missing.push(f.pt.replace(/ \(.*\)$/, ""));
    return ok;
  })]).filter(([, fs]) => fs.length);
  return { groups: out, missing };
}

// Dica do formulário pelo sistema da vaga (só o que é verdade nesses sites).
const ATS_HINT = {
  greenhouse: "Formulário Greenhouse: o CV vai em “Attach”, no campo Resume/CV. Se pedir carta, use “Enter manually” e cole.",
  lever: "Formulário Lever: o CV vai em “Attach resume/CV”. O site pode pedir uma verificação “não sou robô”: resolva você mesmo.",
  workable: "Workable: toque em “Apply”, anexe o CV em “Upload” e cole o resto.",
  smartrecruiters: "SmartRecruiters: escolha preencher à mão (“Apply” sem LinkedIn), anexe o CV e cole o resto.",
  ashby: "Ashby: anexe o CV em “Upload File” e cole o resto.",
  workday: "Workday pede para criar uma conta com e-mail e senha. A senha é sua: o StampWise não vê nem guarda.",
};
const ATS_URL = [[/greenhouse\.io/, "greenhouse"], [/lever\.co/, "lever"], [/workable\.com/, "workable"], [/smartrecruiters\.com/, "smartrecruiters"], [/ashbyhq\.com/, "ashby"], [/myworkdayjobs|workday/i, "workday"]];
const atsOf = (j) => j.apply?.ats || ATS_URL.find(([re]) => re.test(j.url || ""))?.[1] || "";
const hintFor = (j) => ATS_HINT[atsOf(j)] || ("Procure o botão “Apply”. Anexe o CV que você salvou e cole as respostas abaixo.");
const openUrl = (j) => { const u = safeUrl(j.url); if (!u) return ""; try { return safeUrl(OC.assistUrl?.(u)) || u; } catch { return u; } };

// ---------- copiar (com reserva para navegador sem permissão de área de transferência) ----------
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch { /* sem permissão: tenta o jeito antigo */ }
  const ta = Object.assign(document.createElement("textarea"), { value: t, readOnly: true });
  ta.className = "sr-only"; document.body.append(ta); ta.select(); ta.setSelectionRange(0, t.length);
  let ok = false; try { ok = document.execCommand("copy"); } catch { /* nada */ } ta.remove();
  return ok;
}
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// ---------- a tela ----------
const queueIds = (apps) => apps.filter((a) => ["ready", "draft"].includes(a.status) && a.kind !== "freelance" && !a.cv_blocked).map((a) => a.id);

export async function viewCelular(startId) {
  if (!state.profile) state.profile = await api("/api/profile");
  const apps = await api("/api/applications");
  const S = load();
  // Fila: as prontas para enviar, com a escolhida primeiro. A ordem fica guardada para "Pular" funcionar depois de recarregar.
  let ids = queueIds(apps);
  if (Array.isArray(S.ids)) ids = [...S.ids.filter((x) => ids.includes(x)), ...ids.filter((x) => !S.ids.includes(x))];
  const want = +startId || 0;
  if (want && apps.some((a) => a.id === want)) ids = [want, ...ids.filter((x) => x !== want)];
  S.ids = ids; S.copied ||= {}; S.did ||= 0; store(S);
  const cur = want || ids[0];
  if (!cur) return doneScreen(S);
  if (!want) history.replaceState(null, "", `#/turbo/celular/${cur}`);
  return showOne(cur);
}

async function showOne(id) {
  const S = load(), a = await api(`/api/applications/${id}`), j = a.job || {};
  const ids = S.ids || [id], pos = Math.max(0, ids.indexOf(id)), sent = Boolean(a.applied_at);
  const { groups, missing } = readyFields(state.profile || {}, answersOf(), a);
  const copied = new Set(S.copied?.[id] || []);
  const url = openUrl(j), mail = !url && j.apply_email && a.cover_letter ? `mailto:${j.apply_email}?subject=${encodeURIComponent(a.cover_letter.subject || "")}&body=${encodeURIComponent(a.cover_letter.body || "")}` : "";
  const row = (f) => `<li class="ce-f ${copied.has(f.k) ? "done" : ""}" data-k="${esc(f.k)}"><div class="ce-l"><span class="ce-en">${esc(f.en)}</span><span class="ce-pt">${esc(f.pt)}</span>
      <span class="ce-v ${f.long ? "long" : ""}">${esc(f.v)}</span></div>
      <button type="button" class="btn sm ce-cp" data-copy="${esc(f.k)}" aria-label="Copiar ${esc(f.pt)}">${copied.has(f.k) ? `${icon("check")} Copiado` : `${icon("copy")} Copiar`}</button></li>`;
  layout("turbo", `<div class="ce">
    <div class="ce-top"><a class="btn ghost sm" href="#/pipeline">${icon("back")} Candidaturas</a><span class="spacer"></span>${ids.length > 1 ? `<span class="eyebrow">${pos + 1} de ${ids.length}</span>` : ""}</div>
    ${ids.length > 1 ? `<div class="meter"><i id="ce-m"></i></div>` : ""}
    <div class="tq mt-8">${ring(j.match_score, 56)}<div class="flex-1 minw-0"><span class="eyebrow">Pelo celular</span><h1 class="ce-h">${esc(j.title || "Vaga")}</h1><p class="muted mx-0 mt-2 mb-0">${esc(j.company || "")}${j.location ? " · " + esc(j.location) : ""}</p></div></div>
    <div id="ce-back"></div>
    ${!sent && S.pc?.ids?.includes(id) ? `<div class="callout gold" id="ce-pcnote">${icon("laptop")}<div><b>Você levou esta candidatura para o computador em ${esc(new Date(S.pc.at).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }))}. Já enviou por lá?</b> Assim a empresa não recebe duas vezes.
      <div class="row gap-6 mt-8"><button type="button" class="btn sm primary" data-pcsent>Sim, enviei</button><button type="button" class="btn sm" data-pchere>Não, vou enviar daqui</button></div></div></div>` : ""}
    ${sent ? `<div class="callout ok">${icon("check")}<div><b>Você marcou esta como enviada.</b> Agora é acompanhar em Candidaturas.</div></div>` : ""}
    <ol class="ce-steps">
      <li><b>Salve o CV no celular</b><span class="small muted" id="ce-savehint">${saveHint()}</span><div id="ce-block"></div>
        <div class="row gap-6 mt-8"><button type="button" class="btn primary" id="ce-cv">${icon("download")} Salvar o CV (PDF)</button>${a.cover_letter ? `<button type="button" class="btn" id="ce-cl">${icon("file")} Carta em PDF</button>` : ""}</div></li>
      <li><b>${url ? "Abra o site da vaga" : mail ? "Abra o e-mail com a carta" : "Candidate-se onde você viu a vaga"}</b><span class="small muted">${url ? esc(hintFor(j)) : mail ? "O e-mail abre com a carta no texto. Anexe o CV que você salvou e envie." : "Esta vaga não tem link. Use o site ou e-mail onde você a encontrou."}</span>
        ${url || mail ? `<div class="row gap-6 mt-8"><a class="btn primary" id="ce-open" href="${esc(url || mail)}" ${url ? 'target="_blank" rel="noopener"' : ""}>${icon(url ? "external" : "mail")} ${url ? "Abrir o site da vaga" : "Abrir o e-mail"}</a></div>` : ""}
        <span class="tiny muted">O StampWise fica aberto aqui. Troque de aba para copiar cada resposta e volte ao site para colar.</span></li>
      <li><b>Copie e cole as respostas</b><span class="small muted">Em inglês, do seu perfil. Toque em Copiar e cole no campo do site com o mesmo nome.</span></li>
    </ol>
    ${groups.map(([g, fs]) => `<h2 class="ce-g">${esc(g)}</h2><ul class="ce-list">${fs.map(row).join("")}</ul>`).join("")}
    ${missing.length ? `<div class="callout mt-12">${icon("bulb")}<div>Sem resposta pronta: ${esc(missing.join(", "))}. Se o site perguntar, responda lá, ou <a href="#/profile/answers">responda uma vez aqui</a> e vale para as próximas.</div></div>` : ""}
    <p class="tiny muted mt-12">Perguntas abertas do site (“Why do you want to work here?”) são com você: o StampWise não responde nada que não esteja no seu perfil.</p>
    <div class="row tfoot ce-foot">${ids.length > 1 ? `<button type="button" class="btn ghost" id="ce-skip">Pular</button>` : `<button type="button" class="btn ghost" id="ce-pc">${icon("laptop")} No computador</button>`}<span class="spacer"></span>
      ${sent ? `<button type="button" class="btn gold lg" id="ce-next">Próxima ${icon("arrow")}</button>` : `<button type="button" class="btn gold lg" id="ce-sent">${icon("check")} Já enviei</button>`}</div>
  </div>`);
  const m = $("#ce-m"); if (m) m.style.width = `${Math.round((pos / ids.length) * 100)}%`;

  // PDF: a mesma trava do detalhe da candidatura (português no CV ou algo fora do perfil não sai).
  const blockers = async () => {
    const E = await cvEngine();
    const g = E.qualityGate({ profile: state.profile || {}, job: j, cv: a.cv_data, letter: a.cover_letter?.body ? a.cover_letter : null });
    const b = g.blockers.filter((x) => PDF_STOP.includes(x.code));
    return b;
  };
  const showBlock = (b) => { const box = $("#ce-block"); if (box) box.innerHTML = b.length ? `<div class="callout warn mt-8" role="alert">${icon("alert")}<div><b>O PDF fica bloqueado até corrigir o CV.</b> ${b.map((x) => esc(x.pt)).join(" ")} <a href="#/pipeline/${a.id}">Corrigir o CV desta vaga</a></div></div>` : ""; if ($("#ce-cv")) $("#ce-cv").disabled = b.length > 0; };
  // Os PDFs ficam prontos antes do toque: o Safari só abre o Compartilhar se ele vier logo depois do toque.
  let pdfs = null, SH = null, okCv = false;
  shareP.then((m) => (SH = m)).catch(() => {});
  const build = () => (pdfs ||= applicationFiles(a, a.cv_data, a.cover_letter || { subject: "", body: "" }).then((f) => ({
    cv: new File([fromB64(f.cv)], f.cvName, { type: "application/pdf" }), letter: new File([fromB64(f.coverPdf)], f.coverName, { type: "application/pdf" }) })));
  const ready = { cv: null, letter: null };
  if (a.cv_data) blockers().then(async (b) => {
    // Português no CV ou na carta: refaz sozinho em inglês e abre esta vaga de novo, sem pedir revisão.
    if (await autoFixPt(a.id, j.id, b)) { toast("Tinha português no CV ou na carta: refizemos tudo em inglês, sozinhos."); return showOne(id); }
    showBlock(b); okCv = !b.length; return okCv ? build().then((x) => Object.assign(ready, x)) : null; }).catch(() => {});
  else if ($("#ce-cv")) $("#ce-cv").disabled = true;
  const save = async (btn, which) => {
    if (!termsGate(btn)) return;
    if (which === "cv" && !okCv) { const b = await blockers(); showBlock(b); okCv = !b.length; if (!okCv) return toast("Corrija o CV antes de salvar: veja o aviso.", true); }
    const file = ready[which] || (await build())[which], sh = SH || (await shareP);
    const how = await saveFile(file, sh);
    if (how === "shared") toast(sh?.isIOS?.() ? "Pronto. No site, toque em anexar › Procurar e escolha o arquivo." : "Pronto. No site, toque em anexar e escolha o arquivo.");
    else if (how === "downloaded") toast("PDF salvo em Downloads. No site, toque em anexar e escolha o arquivo.");
  };
  $("#ce-cv").onclick = (e) => busy(e.currentTarget, () => save(e.currentTarget, "cv"));
  if ($("#ce-cl")) $("#ce-cl").onclick = (e) => busy(e.currentTarget, () => save(e.currentTarget, "letter"));

  // Copiar: marca o campo (fica marcado se a aba recarregar).
  const all = groups.flatMap(([, fs]) => fs);
  $(".ce").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-copy]"); if (!b) return;
    const f = all.find((x) => x.k === b.dataset.copy); if (!f) return;
    if (!(await copyText(f.v))) return toast("Não deu para copiar. Toque e segure no texto para copiar.", true);
    const s = load(); s.copied ||= {}; s.copied[id] = [...new Set([...(s.copied[id] || []), f.k])]; store(s);
    b.closest(".ce-f")?.classList.add("done"); b.innerHTML = `${icon("check")} Copiado`;
    toast(`Copiado: ${f.en}. Cole no site.`);
  });

  // Abrir o site: guarda a hora para perguntar "conseguiu enviar?" na volta (mesmo se o celular fechar esta aba).
  if ($("#ce-open")) $("#ce-open").addEventListener("click", () => { const s = load(); s.opened = { id, at: Date.now() }; store(s); });
  const askBack = () => {
    const s = load(), o = s.opened;
    if (!o || o.id !== id || sent || Date.now() - o.at < BACK_MS || Date.now() - o.at > STALE_MS || !$("#ce-back")) return;
    $("#ce-back").innerHTML = `<div class="callout gold ce-ask" role="status">${icon("send")}<div><b>Você voltou do site${j.company ? ` da ${esc(j.company)}` : ""}. Conseguiu enviar?</b>
      <div class="row gap-6 mt-8"><button type="button" class="btn primary sm" data-back="sent">Sim, enviei</button><button type="button" class="btn sm" data-back="later">Ainda não</button><button type="button" class="btn sm ghost" data-back="problem">Deu problema</button></div></div></div>`;
    $("#ce-back").scrollIntoView?.({ block: "nearest" });
  };
  const onVis = () => { if (document.visibilityState === "visible") askBack(); };
  document.addEventListener("visibilitychange", onVis);
  const gone = new MutationObserver(() => { if (!$("#ce-back")) { document.removeEventListener("visibilitychange", onVis); gone.disconnect(); } });
  gone.observe($("#app") || document.body, { childList: true, subtree: true });
  askBack();
  $("#ce-back").onclick = (e) => {
    const b = e.target.closest("[data-back]"); if (!b) return;
    const s = load(); delete s.opened; store(s);
    if (b.dataset.back === "sent") return confirmSent(a, id);
    if (b.dataset.back === "later") { $("#ce-back").innerHTML = ""; return; }
    $("#ce-back").innerHTML = `<div class="callout">${icon("bulb")}<div><b>Sem problema. Ela continua em “Para enviar”.</b> Site que trava no celular, pede conta ou não aceita o arquivo costuma funcionar melhor no computador.
      <div class="row gap-6 mt-8"><button type="button" class="btn sm" data-pc>${icon("laptop")} Continuar no computador</button>${ids.length > 1 ? `<button type="button" class="btn sm ghost" data-skip>Ir para a próxima</button>` : ""}</div></div></div>`;
  };
  $("#ce-back").addEventListener("click", (e) => { if (e.target.closest("[data-pc]")) handoff(); if (e.target.closest("[data-skip]")) next(id); });

  if ($("#ce-pcnote")) $("#ce-pcnote").onclick = (e) => {
    if (e.target.closest("[data-pcsent]")) return confirmSent(a, id);
    if (!e.target.closest("[data-pchere]")) return;
    const s = load(); if (s.pc) s.pc.ids = s.pc.ids.filter((x) => x !== id); store(s); $("#ce-pcnote").remove();
  };
  if ($("#ce-sent")) $("#ce-sent").onclick = () => confirmSent(a, id);
  if ($("#ce-next")) $("#ce-next").onclick = () => next(id);
  if ($("#ce-skip")) $("#ce-skip").onclick = () => next(id);
  if ($("#ce-pc")) $("#ce-pc").onclick = () => handoff();
}

function saveHint() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
    ? "Feito para esta vaga. No iPhone, escolha “Salvar em Arquivos”: no site da empresa, o botão de anexar abre os Arquivos."
    : "Feito para esta vaga. O PDF vai para Downloads: no site da empresa, o botão de anexar mostra o arquivo em Recentes.";
}
// iPhone: Compartilhar (tem "Salvar em Arquivos"; baixar direto falha no app instalado). Android e PC: baixa.
async function saveFile(file, sh) {
  const ios = sh?.isIOS?.() ?? /iPad|iPhone|iPod/.test(navigator.userAgent);
  if (ios && sh?.sendFile) return sh.sendFile(file, { title: file.name });
  const u = URL.createObjectURL(file), link = Object.assign(document.createElement("a"), { href: u, download: file.name });
  document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000);
  return "downloaded";
}

// "Já enviei": a pessoa confirma numa segunda tela. Só então vira "Enviada".
function confirmSent(a, id) {
  const j = a.job || {};
  openModal(`<h2>Enviou a candidatura${j.company ? ` para a ${esc(j.company)}` : ""}?</h2>
    <p class="sub">Marque só se você tocou no botão de enviar do site (pode estar escrito “Submit” ou “Apply”) e apareceu a confirmação, ou se chegou o e-mail da empresa. O StampWise não vê o site da empresa: quem confirma é você.</p>
    <div class="row mt-14"><button type="button" class="btn ghost" id="ce-no">Ainda não</button><span class="spacer"></span><button type="button" class="btn primary" id="ce-yes">${icon("check")} Sim, enviei</button></div>`, { narrow: true, refresh: false });
  $("#ce-no").onclick = () => closeModal();
  $("#ce-yes").onclick = (e) => busy(e.currentTarget, async () => {
    await api(`/api/applications/${id}`, { method: "PATCH", body: { status: "applied" } });
    const s = load(); s.did = (s.did || 0) + 1; delete s.opened; if (s.copied) delete s.copied[id]; if (s.pc?.ids) s.pc.ids = s.pc.ids.filter((x) => x !== id); store(s);
    closeModal(); toast("Marcada como enviada por você. Agora é acompanhar.");
    next(id, true);
  });
}

function next(id, sentNow = false) {
  const s = load();
  let ids = s.ids || [];
  const i = ids.indexOf(id);
  if (sentNow) ids = ids.filter((x) => x !== id); // enviada sai da fila
  s.ids = ids; store(s);
  const after = sentNow ? ids[i] ?? ids[0] : ids[(i + 1) % Math.max(ids.length, 1)];
  if (!after || (after === id && !sentNow)) return doneScreen(s);
  history.replaceState(null, "", `#/turbo/celular/${after}`);
  showOne(after).catch(fail);
  scrollTo?.(0, 0);
}

function doneScreen(s) {
  const did = s.did || 0;
  layout("turbo", `<div class="card">${did
    ? `<div class="tdone">${icon("check", "lg")}<h1>Fila concluída!</h1><p class="muted">${pl(did, "candidatura marcada", "candidaturas marcadas")} como enviada por você. A gente avisa a hora do follow-up.</p><a class="btn primary lg" href="#/pipeline">Ver candidaturas ${icon("arrow")}</a></div>`
    : empty("check", "Nenhuma candidatura pronta para enviar", "Gere o CV e a carta de uma vaga e ela aparece aqui, com as respostas prontas para copiar.", `<a class="btn primary" href="#/search">${icon("search")} Ver vagas</a>`)}</div>`);
  if (did) { confetti(); s.did = 0; s.ids = []; store(s); }
}

// ---------- continuar no computador ----------
// Servidor: é a mesma conta. Navegador: arquivo cifrado (public/share.js) que a pessoa manda para si mesma, mais um código.
export async function handoff({ target = "pc" } = {}) {
  const ff = target === "firefox"; // Android: do Chrome para o Firefox, no mesmo celular (lá a extensão envia em 1 clique)
  const apps = await api("/api/applications").catch(() => []);
  const n = queueIds(apps).length;
  const addr = `${location.origin}${location.pathname}`.replace(/index\.html$/, "");
  const intro = `<p class="sub">${n ? `${pl(n, "candidatura pronta", "candidaturas prontas")} para enviar. ` : ""}No computador, no Chrome com a extensão do StampWise, as vagas de formulário saem em 1 clique e as outras abrem já preenchidas para você conferir.</p>`;
  if (!LOCAL) {
    openModal(`<h2>${icon("laptop")} Continuar no computador</h2>${intro}
      <ol class="ce-pcsteps"><li>No computador, abra <b>${esc(addr)}</b> no Chrome.</li><li>Entre com <b>${esc(state.me?.email || "a mesma conta")}</b>. Tudo já está lá.</li><li>Abra o <b>Modo Turbo</b>.</li></ol>
      <div class="row mt-14"><button type="button" class="btn" id="ce-addr">${icon("copy")} Copiar o endereço</button></div>`, { narrow: true, refresh: false });
    $("#ce-addr").onclick = async () => toast((await copyText(addr)) ? "Endereço copiado." : "Não deu para copiar.");
    return;
  }
  openModal(`<h2>${icon(ff ? "phone" : "laptop")} ${ff ? "Levar para o Firefox" : "Continuar no computador"}</h2>${ff ? `<p class="sub">No Firefox, com a extensão do StampWise, as vagas de formulário saem em 1 clique.</p>` : intro}
    <p class="small muted">Os seus dados ficam só ${ff ? "neste navegador" : "neste celular"}. Para levar, o StampWise cria um arquivo trancado com um código. O arquivo vai pelo seu WhatsApp ou e-mail; sem o código ninguém abre. Não passa por servidor.</p>
    <ol class="ce-pcsteps">
      <li><b>Crie o arquivo trancado</b><div class="mt-8" id="ce-x"><button type="button" class="btn primary" id="ce-mk">${icon("lock")} Criar arquivo e código</button></div></li>
      ${ff ? `<li><b>Salve o arquivo</b> no celular (em Arquivos ou Downloads).</li>
      <li><b>No Firefox:</b> abra <b>${esc(addr)}</b>, toque em “Já usou o StampWise e guardou uma cópia?”, escolha o arquivo e digite o código.</li>`
      : `<li><b>Mande o arquivo para você mesmo</b> (WhatsApp “Você”, e-mail). Não mande o código junto.</li>
      <li><b>No computador:</b> abra <b>${esc(addr)}</b> no Chrome, arraste o arquivo para a página e digite o código.</li>`}
    </ol>
    <p class="tiny muted">Se o StampWise do computador já tiver dados, eles são apagados e ficam iguais aos deste celular (ele pergunta antes).</p>
    <div class="row mt-8"><button type="button" class="btn ghost" id="ce-addr">${icon("copy")} Copiar o endereço do site</button><a class="btn ghost" href="#/help">Como instalar a extensão</a></div>`, { narrow: true, refresh: false });
  $("#ce-addr").onclick = async () => toast((await copyText(addr)) ? "Endereço copiado. Mande para você junto com o arquivo." : "Não deu para copiar.");
  $("#ce-mk").onclick = (e) => busy(e.currentTarget, async () => {
    const sh = await shareP; if (!sh?.exportTransfer || !local) throw new Error("Não disponível neste navegador.");
    const { file, code } = await sh.exportTransfer(local.exportData(), { name: state.profile?.personal?.name || "" });
    // Lembra quais foram levadas: se a pessoa voltar a uma delas no celular, pergunta se já enviou pelo computador (evita 2 envios).
    const s = load(); s.pc = { at: Date.now(), ids: queueIds(apps) }; store(s);
    $("#ce-x").innerHTML = `<p class="tiny muted m-0">Seu código (anote ou deixe esta tela aberta):</p><p class="xfer-code" id="ce-code">${esc(code)}</p>
      <button type="button" class="btn primary" id="ce-send">${icon("send")} Mandar o arquivo para mim</button>`;
    $("#ce-send").onclick = (ev) => busy(ev.currentTarget, async () => {
      const how = await sh.sendFile(file, { title: "StampWise" });
      if (how === "downloaded") toast("Arquivo baixado. Mande para você mesmo e solte no StampWise do computador.");
      else if (how === "shared") toast("Enviado. No computador, solte o arquivo no StampWise e digite o código.");
    });
  });
}
