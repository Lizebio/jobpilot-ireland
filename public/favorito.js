// Favorito "StampWise" (preencher sem extensão), grátis no computador, no Android e no iPhone.
// - openForm(a): "Abrir e preencher" sem extensão. Abre o formulário da vaga numa aba nova e guarda quem ela é; quando a
//   pessoa toca no favorito lá, esta aba responde (só para a janela que abriu e só para o endereço da vaga).
// - viewPreencher(u): a janelinha que o favorito abre quando a página da vaga não veio do StampWise. Mostra o site e a
//   vaga e só manda os dados depois do toque em "Preencher".
// - viewFavorito(): o passo a passo, com o aparelho já escolhido, e um formulário de treino para testar na hora.
// Os dados vão de uma aba para outra do mesmo navegador (postMessage). Nada passa por servidor.
import { $, $$, EXT, SITE, answerKit, api, applicationFiles, busy, esc, extProfile, formItem, icon, layout, openApplication, safeUrl, state, toast } from "./app.js";
import { BM_CODE, BM_VER } from "./bookmarklet-code.js";

export const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
const ANDROID_UA = /Android/i.test(navigator.userAgent);
export const device = () => (IOS ? "ios" : ANDROID_UA ? "android" : "pc");
export const bmReady = () => localStorage.getItem("sw-bm-ok") === "1";
const appUrl = () => location.origin + location.pathname;
// O endereço do favorito: o código do preenchedor com o endereço deste app. "%" vira "%25" (o navegador decodifica).
export const bmHref = () => "javascript:" + BM_CODE.replaceAll("__APP__", appUrl()).replace(/%/g, "%25");

// Sites de candidatura conhecidos: nos outros, a janelinha avisa para conferir o endereço.
const ATS = /(^|\.)(greenhouse\.io|lever\.co|workable\.com|smartrecruiters\.com|ashbyhq\.com|myworkdayjobs\.com|workday\.com|personio\.(de|com)|teamtailor\.com|recruitee\.com|bamboohr\.com|jobvite\.com|icims\.com|successfactors\.(com|eu)|taleo\.net|breezy\.hr|pinpointhq\.com|rippling\.com|applytojob\.com|jobs\.ie|irishjobs\.ie|publicjobs\.ie|join\.com|homerun\.co|welcometothejungle\.com|dover\.com|gem\.com)$/i;

// ---------- dados que o favorito recebe ----------
async function buildData(a0) {
  const a = a0.cv_data !== undefined ? a0 : await api(`/api/applications/${a0.id}`);
  const L = a.cover_letter || {};
  let item = null, files = null, formUrl = "";
  // Greenhouse, Workable e Ashby: as respostas do formulário (perguntas da empresa, cidade, carta), como na fila da extensão.
  if (/^(gh|wk|ab|sr)-/.test(String(a.job?.external_id || ""))) {
    const r = await formItem(a, { allowOff: true }).catch(() => null);
    if (r?.item) { files = r.item.files; formUrl = r.item.url || ""; if (r.item.fills?.length) item = { id: "bm", fills: r.item.fills, title: r.item.title }; }
  }
  if (!files) files = await applicationFiles(a, a.cv_data, L);
  return {
    sw: "data", bmv: BM_VER, appId: a.id, item, files, profile: extProfile(),
    pending: { url: formUrl || safeUrl(a.job?.url) || "", title: a.job?.title || "", company: a.job?.company || "", letter: L.body || "", letterSubject: L.subject || "", kit: answerKit(a.job), ...files, at: Date.now() },
    formUrl,
  };
}

// ---------- abas abertas pelo StampWise ----------
const opened = new Map(); // janela → { origin, appId, data }
let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  addEventListener("message", async (e) => {
    const o = opened.get(e.source);
    if (!o || !o.origin || e.origin !== o.origin) return;
    if (e.data?.sw === "hello") {
      const d = await o.data.catch(() => null);
      if (d) e.source.postMessage({ ...d, pending: { ...d.pending, url: String(e.data.url || d.pending.url), at: Date.now() } }, e.origin);
    } else if (e.data?.sw === "sent" && o.appId) { o.sent = true; markSent(o.appId, e.data.proof); }
    else if (e.data?.sw === "bm-ok") practiceOk();
  });
}
async function markSent(id, proof, said = false) {
  // said: a própria pessoa disse que enviou (sem confirmação da empresa). Nunca dizemos que a empresa confirmou sem prova.
  await api(`/api/applications/${id}`, { method: "PATCH", body: said ? { status: "applied" } : { status: "applied", auto: { st: "sent", at: new Date().toISOString(), proof: proof || null, byUser: true } } }).catch(() => {});
  toast(said ? "Marcada como enviada. Agora é acompanhar." : "Enviada. A página da empresa confirmou o recebimento.");
  if (location.hash.startsWith("#/pipeline")) openApplication(id).catch(() => {});
}
// Precisa rodar no clique (senão o navegador bloqueia a aba nova). Abre em branco e vai para a vaga quando os dados ficam prontos.
export function openForm(a, w = window.open("about:blank", "_blank")) {
  if (!w) { toast("O navegador bloqueou a aba nova. Permita pop-ups para o StampWise e tente de novo.", true); return; }
  try { w.document.title = "Abrindo a vaga…"; w.document.body.innerHTML = "<p style='font:16px system-ui;padding:24px'>Abrindo a vaga…</p>"; } catch { /* outra origem */ }
  listen();
  const data = buildData(a);
  const o = { appId: a.id, origin: null, data };
  data.then((d) => {
    const u = d.formUrl || d.pending.url;
    if (!u) throw new Error("sem endereço");
    o.origin = new URL(u).origin;
    opened.set(w, o);
    w.location.href = u;
  }).catch(() => { try { w.close(); } catch { /* já fechou */ } toast("Não deu para abrir a vaga.", true); });
  // Voltou para esta aba depois de um tempo: pergunta se enviou (a página de confirmação da empresa costuma recarregar
  // a aba da vaga, e aí o favorito não consegue avisar sozinho).
  const t0 = Date.now(), back = () => {
    if (document.hidden || Date.now() - t0 < 15000) return;
    document.removeEventListener("visibilitychange", back);
    if (o.sent) return;
    toast(`Enviou a candidatura${a.job?.company ? ` da ${a.job.company}` : ""}?`, false, { action: "Sim, marcar como enviada", onAction: () => markSent(a.id, null, true) });
  };
  document.addEventListener("visibilitychange", back);
  toast(bmReady() ? (/smartrecruiters\.com|workday/i.test(String(a.job?.url || "")) ? "Na página da vaga, toque no favorito “StampWise”. Ele preenche esta página e as próximas quando você toca em Next; no fim, você envia."
      : "Na página da vaga, toque no favorito “StampWise”. Ele preenche tudo; você confere e envia.") : "Abrimos a vaga. Para preencher sozinho, ative o favorito “StampWise” (1 minuto).", false,
    bmReady() ? undefined : { action: "Como ativar", onAction: () => { location.hash = "#/favorito"; } });
}

// ---------- janelinha do favorito: "Preencher esta vaga?" ----------
const idOf = (u) => { try { const x = new URL(u); return x.searchParams.get("token") || x.searchParams.get("gh_jid") || (x.pathname.match(/(\d{5,})|([A-Z0-9]{8,12})(?=\/|$)/i) || [])[0] || ""; } catch { return ""; } };
const hostOf = (u) => { try { return new URL(u).hostname; } catch { return ""; } };
function fit(a, u) {
  const id = idOf(u), h = hostOf(u);
  let s = 0;
  if (id && (String(a.url || "").includes(id))) s += 10;
  if (h && hostOf(a.url) === h) s += 3;
  if (["ready", "draft"].includes(a.status)) s += 2;
  if (a.applied_at) s -= 4;
  return s;
}
export async function viewPreencher(u) {
  const host = hostOf(u), op = window.opener;
  const apps = (await api("/api/applications")).filter((a) => a.title && !["rejected", "withdrawn", "ghosted"].includes(a.status));
  const list = apps.map((a) => ({ a, s: fit(a, u) })).sort((x, y) => y.s - x.s).slice(0, 6).map((x) => x.a);
  const known = ATS.test(host);
  layout("pipeline", `<div class="bm-pop">
    <span class="eyebrow">Favorito StampWise</span><h1 class="mt-6">Preencher esta vaga</h1>
    ${!op || !host ? `<p class="callout warn">${icon("alert")}<span>Abra esta janela pelo favorito <b>StampWise</b>, na página do formulário da vaga.</span></p>`
      : `<p class="bm-site">${icon(known ? "check" : "alert")} Formulário em <b>${esc(host)}</b></p>
      ${known ? "" : `<p class="callout warn">${icon("alert")}<span>Este endereço não é de um site de vagas que conhecemos. Só continue se for mesmo a página da candidatura.</span></p>`}
      ${list.length ? `<p class="small muted">Qual vaga é esta?</p><div class="bm-list" role="radiogroup" aria-label="Vaga">${list.map((a, i) => `<label class="bm-opt"><input type="radio" name="bmapp" value="${a.id}" ${i === 0 ? "checked" : ""}><span><b>${esc(a.title)}</b><small>${esc(a.company || "")}${a.applied_at ? " · já enviada" : ""}</small></span></label>`).join("")}</div>
        <button class="btn primary lg w-full mt-14" id="bmgo">${icon("bolt")} Preencher em ${esc(host)}</button>
        <p class="tiny muted mt-10">Vão o seu perfil, as respostas salvas, o CV e a carta desta vaga, direto para a outra aba. Nada é enviado: você confere e clica em Enviar no formulário.</p>`
      : `<p class="callout">${icon("bulb")}<span>Você ainda não preparou nenhuma vaga. Abra a vaga no StampWise, clique em “Preparar CV e carta” e volte aqui.</span></p>`}`}
  </div>`);
  $("#bmgo")?.addEventListener("click", (e) => busy(e.currentTarget, async () => {
    const id = $("input[name=bmapp]:checked")?.value;
    const a = apps.find((x) => String(x.id) === String(id));
    if (!a || !window.opener) return toast("A página da vaga foi fechada.", true);
    const d = await buildData(a);
    window.opener.postMessage({ ...d, pending: { ...d.pending, url: u, at: Date.now() } }, new URL(u).origin);
    $(".bm-pop").innerHTML = `<div class="center"><span class="big-ok">${icon("check")}</span><h2>Pronto!</h2><p class="muted">Volte para a página da vaga, confira e clique em Enviar.</p></div>`;
    setTimeout(() => window.close(), 1200);
  }));
}

// ---------- passo a passo ----------
function practiceOk() {
  localStorage.setItem("sw-bm-ok", "1");
  const s = $("#bm-test-ok");
  if (s) { s.hidden = false; s.scrollIntoView({ block: "center" }); }
  toast("Funcionou! O favorito está pronto.");
}
function practice() {
  const w = window.open(new URL("treino.html", appUrl()).href, "_blank");
  if (!w) return toast("O navegador bloqueou a aba nova. Permita pop-ups para o StampWise.", true);
  listen();
  const p = state.profile?.personal || {};
  opened.set(w, { origin: location.origin, appId: null, data: Promise.resolve({ sw: "data", bmv: BM_VER, appId: null, item: null, files: null, profile: extProfile(),
    pending: { url: w.location?.href || "", title: "Formulário de treino", company: "StampWise", letter: `Dear Hiring Team,\n\nThis is only a practice form.\n\nKind regards,\n${p.name || ""}`, at: Date.now() } }) });
}
const STEPS = {
  pc: { t: "No computador", icon: "laptop", steps: [
    ["Mostre a barra de favoritos", "Aperte <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>B</kbd> (no Mac, <kbd>⌘</kbd> + <kbd>Shift</kbd> + <kbd>B</kbd>). Ela aparece embaixo da barra de endereço."],
    ["Arraste o botão para a barra", "Segure o botão amarelo abaixo e solte na barra de favoritos.", "drag"],
    ["Teste agora", "Abra o formulário de treino e clique no favorito <b>StampWise</b> na barra.", "test"],
  ] },
  android: { t: "No Android (Chrome)", icon: "phone", steps: [
    ["Copie o código", "Toque no botão abaixo. O código do favorito vai para a área de transferência.", "copy"],
    ["Crie o favorito", "No Chrome, toque em <b>⋮</b> (canto de cima) e na estrela <b>☆</b>. Depois toque em <b>Editar</b> (aparece embaixo, logo em seguida)."],
    ["Troque nome e endereço", "Em <b>Nome</b>, escreva <b>StampWise</b>. Em <b>URL</b>, apague tudo, toque e segure, e <b>Colar</b>. Volte com a seta: está salvo."],
    ["Para usar", "Na página da vaga, toque na barra de endereço, escreva <b>StampWise</b> e toque no favorito com a estrela ☆ que aparece na lista."],
    ["Teste agora", "Abra o formulário de treino e use o favorito como no passo 4.", "test"],
  ] },
  ios: { t: "No iPhone (Safari)", icon: "phone", steps: [
    ["Copie o código", "Toque no botão abaixo. O código do favorito vai para a área de transferência.", "copy"],
    ["Crie um favorito desta página", "Toque em <b>Compartilhar</b> (o quadrado com a seta para cima) › <b>Adicionar Favorito</b> › <b>Salvar</b>."],
    ["Troque o endereço pelo código", "Toque no ícone de <b>livro</b> (Favoritos) › <b>Editar</b> › toque no favorito que você criou. Em nome, escreva <b>StampWise</b>. No endereço, apague tudo, toque e segure, e <b>Colar</b>. Toque em <b>OK</b>."],
    ["Para usar", "Na página da vaga, toque no ícone de <b>livro</b> e em <b>StampWise</b>. Use o StampWise no Safari (não pelo ícone da tela de início), senão o favorito não acha os seus dados."],
    ["Teste agora", "Abra o formulário de treino e toque no favorito como no passo 4.", "test"],
  ] },
};
export function viewFavorito() {
  const dev = device();
  const tabs = ["pc", "android", "ios"];
  const body = (k) => `<ol class="bm-steps">${STEPS[k].steps.map(([t, d, x]) => `<li><b>${t}</b><p>${d}</p>
      ${x === "drag" ? `<a class="bm-drag" href="${esc(bmHref())}" draggable="true" title="Arraste para a barra de favoritos">${icon("bolt")} StampWise</a>
        <p class="tiny muted">Não deu para arrastar? <button class="linkbtn" data-bmcopy>Copie o código</button>, crie um favorito qualquer e cole o código no endereço dele.</p>` : ""}
      ${x === "copy" ? `<button class="btn primary" data-bmcopy>${icon("copy")} Copiar código do favorito</button>` : ""}
      ${x === "test" ? `<button class="btn primary" data-bmtest>${icon("external")} Abrir formulário de treino</button>
        <p class="callout ok mt-10" id="bm-test-ok" ${bmReady() ? "" : "hidden"}>${icon("check")}<span><b>Funcionou!</b> O favorito está pronto. Agora é só usar em cada vaga.</span></p>` : ""}</li>`).join("")}</ol>`;
  layout("help", `<div class="pagehead"><div><span class="eyebrow">Grátis · 1 minuto</span><h1 class="mt-6">Preencher formulários sem digitar</h1>
    <p class="sub">Um favorito do navegador que preenche o formulário da vaga com o seu perfil, as suas respostas, o CV e a carta. Sem instalar nada. Você confere e clica em Enviar. Formulário de várias páginas (SmartRecruiters, Workday): cada página é preenchida quando você toca em Next.</p></div></div>
  ${EXT.on ? `<p class="callout ok">${icon("check")}<span>A extensão do StampWise já está neste navegador: ela faz isso e ainda envia sozinha pela fila. O favorito é para o celular e para outros navegadores.</span></p>` : ""}
  <div class="seg seg-wide" role="tablist" aria-label="Aparelho">${tabs.map((k) => `<button role="tab" data-bmdev="${k}" aria-selected="${k === dev}">${icon(STEPS[k].icon)} ${k === "pc" ? "Computador" : k === "android" ? "Android" : "iPhone"}</button>`).join("")}</div>
  <div class="card mt-14" id="bm-body">${body(dev)}</div>
  <div class="card flat mt-14"><b>No dia a dia</b><ol class="small mb-0"><li>Em <b>Candidaturas</b>, abra a vaga e toque em <b>Abrir e preencher</b>.</li><li>Na página da vaga, toque no favorito <b>StampWise</b>: ele preenche tudo e anexa o CV e a carta.</li><li>Confira, resolva o “não sou um robô” se aparecer e clique em <b>Enviar</b> (Submit). O StampWise marca como enviada quando a empresa confirma.</li></ol></div>
  <p class="tiny muted mt-14">O favorito nunca envia sozinho e só preenche quando você toca nele. Os dados vão desta aba para a aba da vaga, no seu aparelho. ${SITE.firefoxAddonUrl ? "No Android, a extensão pelo Firefox também envia sozinha: veja em Ajuda." : ""}</p>`);
  const bind = () => {
    $$("[data-bmcopy]").forEach((b) => (b.onclick = async () => {
      try { await navigator.clipboard.writeText(bmHref()); toast("Código copiado. Agora siga o próximo passo."); }
      catch { toast("Não deu para copiar. Tente pelo Chrome ou Safari atualizado.", true); }
    }));
    $$("[data-bmtest]").forEach((b) => (b.onclick = practice));
    $$(".bm-drag").forEach((a) => (a.onclick = (e) => { e.preventDefault(); toast("Arraste o botão para a barra de favoritos (não clique).", false); }));
  };
  bind();
  $$("[data-bmdev]").forEach((t) => (t.onclick = () => {
    $$("[data-bmdev]").forEach((x) => x.setAttribute("aria-selected", String(x === t)));
    $("#bm-body").innerHTML = body(t.dataset.bmdev);
    bind();
  }));
}
