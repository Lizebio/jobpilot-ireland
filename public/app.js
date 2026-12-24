// StampWise: app de página única, sem build. Rotas por hash (#/painel etc.).
import { esc, icon, brandLockup, logoMark } from "./ui.js";
import { safeUrl } from "./safe.js";
import { landingHtml, oneclickShare, applyFeedAge } from "./landing.js";
import { mountAuth } from "./auth.js";
import * as errlog from "./errlog.js";
errlog.install();
// Gerador de PDF: só quando a pessoa baixa, compartilha ou envia (fora da 1ª tela; test/platform-budget.test.js).
let cvPdfBytes, letterPdfBytes, pdfName, toBase64;
const pdfReady = () => import("./cv-pdf.js").then((m) => ({ cvPdfBytes, letterPdfBytes, pdfName, toBase64 } = m));
// Ordem das vagas e "Não quero" (src/rank.js, public/prefs.js), com a 1ª lista.
let RANK = null, PREFS = null;
const rankReady = () => (RANK && PREFS ? Promise.resolve() : Promise.all([import("./rank.js"), import("./prefs.js")]).then(([r, p]) => { RANK = r; PREFS = p; }).catch(() => {}));
const prefOwner = () => state.me?.email || "guest";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const app = $("#app");
const state = { me: null, profile: null, config: null, sources: [], lastSearch: { job: [], freelance: [] }, selected: new Set(), savedIds: new Set() };

// Nomes simples, sem jargão.
const STATUS = {
  draft: "Rascunho", ready: "Pronta para enviar", applied: "Enviada", screening: "Em contato",
  interview: "Entrevista", offer: "Oferta", hired: "Contratado", rejected: "Não passou", ghosted: "Sem resposta", withdrawn: "Desisti",
};
const STATUS_COLOR = { draft: "var(--line-2)", ready: "var(--gold)", applied: "var(--ink)", screening: "#3f7d5c", interview: "var(--moss)", offer: "var(--signal)", hired: "#e9b949", rejected: "#c9c2b1", ghosted: "#b9b4a5", withdrawn: "#ddd6c6" };
// O quadro tem 4 grupos (não 9 colunas). Cada cartão mostra a situação exata; soltar num grupo usa a 1ª situação dele.
const BOARD = [
  ["todo", "Para enviar", ["draft", "ready"]],
  ["sent", "Enviadas", ["applied"]],
  ["talk", "Em conversa", ["screening", "interview", "offer", "hired"]],
  ["closed", "Encerradas", ["rejected", "ghosted", "withdrawn"]],
];
const VISA = [
  ["stamp2", "Stamp 2 (estudante)", "Até 20h por semana nas aulas e 40h nas férias"],
  ["stamp1g", "Stamp 1G (graduado)", "Pode trabalhar em tempo integral"],
  ["stamp4", "Stamp 4", "Pode trabalhar em qualquer emprego"],
  ["eu", "Cidadão europeu (UE/EEE)", "Ex.: passaporte italiano ou português"],
  ["stamp1", "Stamp 1 (com employment permit)", "Vinculado a um empregador"],
  ["stamp3", "Stamp 3 (dependente)", "Não permite trabalhar: veja o aviso no perfil"],
  ["needs_sponsorship", "Preciso de sponsorship", "Procuro empresa que pague o permit"],
];
const VISA_LABEL = Object.fromEntries(VISA.map(([k, l]) => [k, l]));
const ROLE_SUGGESTIONS = ["Customer Service", "Barista", "Retail Assistant", "Accommodation Assistant", "Kitchen Porter", "Warehouse Operative", "Cleaner", "Admin Assistant", "Sales Assistant", "Software Developer", "Data Analyst", "Carer / Healthcare Assistant"];
const PLACES = ["Dublin", "Cork", "Galway", "Limerick", "Remote"];

// ---------- infraestrutura ----------
// Versão do navegador (GitHub Pages): o build define window.JOBPILOT_LOCAL e a "API" roda aqui mesmo.
const LOCAL = Boolean(window.JOBPILOT_LOCAL);
const SITE = window.JOBPILOT_SITE || {};
// Leitura dos formulários e respostas do envio em 1 clique (o mesmo código do robô diário do feed).
// Os dois módulos baixam em paralelo (o build já põe modulepreload para o grafo inteiro).
const [local, OC] = await Promise.all([LOCAL ? import("./local-api.js") : null, import("./oneclick.js")]);
// Avaliação do CV, checagem antes de enviar e respostas que saem do perfil (carregados quando precisa).
const cvEngine = () => Promise.all([import("./review.js"), import("./answers.js")]).then(([r, a]) => ({ ...r, ...a }));
const docUrl = (id, kind) => (LOCAL ? `cv.html?id=${id}&kind=${kind}` : `/${kind}/${id}`);
const cfg = () => state.config || {};
// Garantia de resposta: desligada até o dono decidir (site-config.js: guarantee: true). Promessa de reembolso precisa de caixa e de revisão do advogado.
const guaranteeOn = () => (cfg().guarantee ?? SITE.guarantee) === true;

async function api(path, opts = {}) {
  if (LOCAL) {
    try { return await local.localApi(path, opts); }
    catch (e) { if (e.status === 401 && state.me && !path.startsWith("/api/auth")) { state.me = null; goAuth("login"); throw Object.assign(new Error("Entre na sua conta"), { quiet: true }); } throw e; }
  }
  const res = await fetch(path, { ...opts, headers: { "Content-Type": "application/json" }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && state.me && !path.startsWith("/api/auth") && !path.startsWith("/api/account")) { state.me = null; goAuth("login"); throw Object.assign(new Error("Sua sessão expirou. Entre de novo."), { quiet: true }); }
  if (!res.ok) throw Object.assign(new Error(data.error || `Erro ${res.status}`), { status: res.status, upgrade: data.upgrade });
  return data;
}
let toastT;
// Aviso curto. Com { action, onAction } vira um aviso com botão (ex.: "Atualizar"), que fica até a pessoa agir.
function toast(msg, err = false, { action, onAction, sticky = false } = {}) {
  const t = $("#toast");
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button" class="toast-act">${esc(action)}</button>` : ""}`;
  t.className = "show" + (err ? " err" : "") + (action ? " act" : "");
  t.setAttribute("role", err ? "alert" : "status");
  if (action) t.querySelector(".toast-act").onclick = () => { t.className = ""; onAction?.(); };
  clearTimeout(toastT); if (!action && !sticky) toastT = setTimeout(() => (t.className = ""), err ? 6000 : MOBILE ? 3000 : 3800);
}
// Plural simples, sem "vaga(s)": pl(1, "vaga") = "1 vaga"; pl(3, "vaga") = "3 vagas".
const pl = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
// Celular/tablet: a extensão do Chrome não existe lá. O envio automático roda no computador.
const MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
function fail(e) {
  if (e?.stale) return;
  // Erro de programa (ex.: a tela mudou no meio de uma ação): nunca mostra a mensagem crua.
  if (e instanceof TypeError || e instanceof ReferenceError) { console.error(e); if (/of null|of undefined/.test(e.message)) return; return toast("Algo deu errado. Tente de novo.", true); }
  if (e?.upgrade) { refreshMe().catch(() => {}); return showUpgrade(e.message); }
  if (e?.status === 409 && e.sessionChanged) return openModal(`<h2>Outra conta entrou nesta aba</h2><p class="sub">Você entrou com outra conta em outra aba. Recarregue esta página para continuar. Nada foi gravado.</p><button class="btn primary" id="reloadtab">Recarregar</button>`, { narrow: true, refresh: false }),
    $("#reloadtab").onclick = () => location.reload();
  if (e?.status === 507) return openModal(`<h2>O espaço deste navegador acabou</h2><p class="sub">Nada novo foi gravado. Baixe um backup agora (ele guarda perfil, vagas e candidaturas). Depois, em Vagas salvas, apague as vagas que você não vai usar.</p>
    <div class="row">${local ? `<button class="btn primary" id="fullbk">${icon("download")} Baixar backup</button>` : ""}<a class="btn" href="#/jobs" id="tojobs">Abrir Vagas salvas</a></div>`, { narrow: true, refresh: false }),
    $("#tojobs").onclick = () => closeModal(),
    $("#fullbk") && ($("#fullbk").onclick = () => download(`stampwise-backup-${new Date().toISOString().slice(0, 10)}.json`, local.exportData()));
  if (!e?.quiet) toast(e?.message || "Algo deu errado. Tente de novo.", true);
}
async function busy(btn, fn) {
  const old = btn?.innerHTML;
  if (btn) { btn.disabled = true; btn.innerHTML = `<span class="spin"></span>${btn.textContent.trim() ? " Aguarde…" : ""}`; }
  try { return await fn(); } catch (e) { fail(e); } finally { if (btn?.isConnected) { btn.disabled = false; btn.innerHTML = old; } }
}
// Liga cada <label> ao seu campo (leitores de tela e toque no rótulo), sem mexer em cada formulário.
let lblN = 0;
function linkLabels(root) {
  root.querySelectorAll("label:not([for])").forEach((l) => {
    if (l.querySelector("input, select, textarea")) return;
    const n = l.nextElementSibling;
    const f = n && (n.matches("input, select, textarea") ? n : n.querySelector?.("input:not([type=hidden]), select, textarea"));
    if (!f) return;
    if (!f.id) f.id = `fld-${++lblN}`;
    l.htmlFor = f.id;
  });
}
// Partes que se redesenham sozinhas (Turbo, abas do perfil) também ganham rótulos ligados.
let lblQueued = false;
new MutationObserver(() => { if (!lblQueued) { lblQueued = true; queueMicrotask(() => { lblQueued = false; linkLabels(app); }); } }).observe(app, { childList: true, subtree: true });
let modalRefresh = true, modalOpener = null;
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
function openModal(html, { narrow = false, refresh = true } = {}) {
  if ($("#modal").hidden) modalOpener = document.activeElement;
  $("#modal-body").innerHTML = html; $(".modal-box").classList.toggle("narrow", narrow);
  $("#modal").hidden = false; modalRefresh = refresh; document.body.style.overflow = "hidden";
  $("#modal").scrollTop = 0; $(".modal-box").scrollTop = 0; // após uma ação, mostra o topo (situação atualizada)
  const box = $(".modal-box"), title = $("#modal-body").querySelector("h1, h2, h3");
  if (title) { title.id ||= "modal-title"; box.setAttribute("aria-labelledby", title.id); } else box.removeAttribute("aria-labelledby");
  linkLabels($("#modal-body"));
  const first = $("#modal-body").querySelector("[autofocus]") || $("#modal-body").querySelector("input:not([type=hidden]):not([type=checkbox]), select, textarea");
  box.tabIndex = -1; (first || box).focus({ preventScroll: true });
}
// Endereço do botão que abriu o modal, para achar o mesmo botão depois que a tela é redesenhada.
const openerKey = (el) => {
  if (!el || el === document.body) return null;
  if (el.id) return `#${CSS.escape(el.id)}`;
  const d = Object.entries(el.dataset || {})[0];
  return d ? `${el.tagName.toLowerCase()}[data-${d[0].replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())}="${CSS.escape(d[1])}"]` : null;
};
function closeModal() {
  $("#modal").hidden = true; document.body.style.overflow = "";
  const opener = modalOpener, key = openerKey(opener);
  modalOpener = null;
  const back = () => {
    const el = opener?.isConnected ? opener : key && document.querySelector(key);
    if (el && !el.closest("[hidden]")) el.focus({ preventScroll: true });
  };
  if (modalRefresh && state.me) route().then(back); else back();
}
$("#modal").addEventListener("click", (e) => { if (e.target.id === "modal" || e.target.closest(".modal-close")) closeModal(); });
document.addEventListener("keydown", (e) => {
  if ($("#modal").hidden) return;
  if (e.key === "Escape") return closeModal();
  if (e.key !== "Tab") return;
  const f = [...$(".modal-box").querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
  if (!f.length) return;
  if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); }
  else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
});
$(".modal-close").innerHTML = icon("x");

// Datas do banco vêm sem fuso ("2026-12-01 10:00:00" = UTC). As do Greenhouse trazem fuso, inclusive negativo ("-05:00").
const toDate = (d) => { if (d instanceof Date) return d; const s = String(d).trim().replace(" ", "T"); return new Date(/(Z|[+-]\d\d:?\d\d)$/i.test(s) || !/T/.test(s) ? s : s + "Z"); };
const fmtDate = (d) => (d ? toDate(d).toLocaleString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const ago = (d) => { if (!d) return ""; const t = toDate(d).getTime(); if (!Number.isFinite(t)) return ""; const days = Math.floor((Date.now() - t) / 864e5); return days <= 0 ? "hoje" : days === 1 ? "ontem" : `há ${days} dias`; };
function download(name, text, type = "application/json") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const firstName = () => { const n = (state.me?.name || "").trim(); return n && n !== "você" ? esc(n.split(" ")[0]) : ""; };
const fitClass = (s) => (s >= 70 ? "hi" : s >= 40 ? "mid" : "lo");
const fitWord = (s) => (s >= 70 ? "Ótimo encaixe" : s >= 40 ? "Encaixe médio" : "Pouco encaixe");
// Encaixe com a vaga (0 a 100): é sempre "encaixe", nunca "nota". A nota do perfil é outra coisa (Meu perfil).
function ring(score, size = 54) {
  const r = 23, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, score ?? 0));
  return `<div class="ring ${fitClass(score ?? 0)}" style="width:${size}px;height:${size}px" title="Encaixe com esta vaga: ${score ?? "–"}%" aria-label="Encaixe com esta vaga: ${score ?? "sem dado"}%">
    <svg viewBox="0 0 54 54" style="width:${size}px;height:${size}px"><circle class="bg" cx="27" cy="27" r="${r}"/><circle class="fg" cx="27" cy="27" r="${r}" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - v / 100)}"/></svg><b>${score ?? "–"}</b></div>`;
}
// Visto: o aviso depende de quem está vendo. Quem já pode trabalhar não precisa de alerta vermelho.
const CAN_WORK = ["eu", "stamp4", "stamp1g", "stamp2", "stamp1"];
const visaTag = (v) => {
  const mine = state.profile?.ireland?.visaStatus || "";
  if (v === 1) return `<span class="tag ok">${icon("check")} oferece sponsorship</span>`;
  if (v === 0) return CAN_WORK.includes(mine) ? `<span class="tag">pede permissão de trabalho</span>` : `<span class="tag no">não oferece sponsorship</span>`;
  return "";
};
const empty = (ic, title, text, action = "") => `<div class="empty"><div class="art">${icon(ic)}</div><h3>${title}</h3><p>${text}</p>${action}</div>`;

// ---------- plano grátis / Pro ----------
const plan = () => state.me?.plan || { tier: "pro" };
const billing = () => Boolean(state.me?.billing);
const isFree = () => billing() && plan().tier === "free";
// Passes (7/30/90 dias, sem renovação). O link leva o e-mail e uma referência da conta e do passe,
// para o Stripe avisar exatamente quem comprou o quê.
const DEFAULT_PASSES = [
  { days: 7, price: "€4,90", name: "Sprint de 7 dias", note: "Para uma semana de candidaturas intensas" },
  { days: 30, price: "€12,90", name: "Passe de 30 dias", note: "Um mês de busca", best: true },
  { days: 90, price: "€29,90", name: "Passe de 90 dias", note: "Até a vaga certa aparecer" },
];
const passes = () => state.me?.passes?.length ? state.me.passes : cfg().passes?.length ? cfg().passes : (SITE.passes || DEFAULT_PASSES);
function passLink(p) {
  if (!p?.url) return "";
  const q = new URLSearchParams({ prefilled_email: state.me?.email || "", ...(state.me?.id ? { client_reference_id: `u${state.me.id}d${p.days}` } : {}) });
  return `${p.url}${p.url.includes("?") ? "&" : "?"}${q}`;
}
const payLink = () => passLink(passes().find((p) => p.best && p.url) || passes().find((p) => p.url));
const cents = (label) => { const m = String(label || "").replace(/\s/g, "").match(/(\d+)(?:[.,](\d{1,2}))?/); return m ? Number(m[1]) * 100 + Number((m[2] || "0").padEnd(2, "0")) : 0; };
const fmtDay = (d) => new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "long" });
const daysLeft = (d) => Math.max(0, Math.ceil((new Date(d) - Date.now()) / 864e5));
// Depois de abrir o pagamento, confere sozinho (a cada 4 s, por até 15 min) se o passe já foi liberado.
let payWatch = null;
function watchPayment() {
  clearInterval(payWatch);
  const until = Date.now() + 15 * 60e3, before = state.me?.plan?.passUntil || null;
  const check = async () => {
    if (Date.now() > until) return clearInterval(payWatch);
    const me = await api("/api/me").catch(() => null);
    if (!me) return;
    if (me.pro && (me.plan?.passUntil || null) !== before) {
      clearInterval(payWatch); state.me = me;
      if (!$("#modal").hidden) { $("#modal").hidden = true; document.body.style.overflow = ""; }
      toast(me.plan?.passUntil ? `Passe ativo até ${fmtDay(me.plan.passUntil)}. Bom proveito!` : "Pro ativado. Obrigado!");
      route();
    }
  };
  payWatch = setInterval(check, 4000);
  addEventListener("focus", check, { once: true });
}
const price = () => cfg().priceLabel || state.me?.priceLabel || SITE.priceLabel || "a partir de €4,90";
function planCard() {
  if (!billing()) return "";
  const p = plan();
  if (p.tier === "pro") return `<div class="plan"><div class="row1"><span>Seu plano</span><span class="pro-badge">${icon("star")} Pro</span></div><p class="tiny muted" style="margin:6px 0 0">${p.passUntil ? `Passe até ${fmtDay(p.passUntil)} (${daysLeft(p.passUntil)} dia${daysLeft(p.passUntil) === 1 ? "" : "s"}).` : "Candidaturas completas ilimitadas."}</p>${p.passUntil && daysLeft(p.passUntil) <= 3 ? `<button class="btn gold sm block" style="margin-top:10px" data-upgrade>Somar mais dias</button>` : ""}</div>`;
  const used = Math.min(p.creditsUsed, p.freeCredits);
  return `<div class="plan"><div class="row1"><span>Plano grátis</span><span class="free-badge">${p.creditsLeft} restante${p.creditsLeft === 1 ? "" : "s"}</span></div>
    <div class="meter ${p.creditsLeft === 0 ? "hot" : ""}"><i style="width:${(used / Math.max(1, p.freeCredits)) * 100}%"></i></div>
    <p class="tiny muted" style="margin:0 0 10px">${p.creditsLeft ? `Restam ${pl(p.creditsLeft, "candidatura completa", "candidaturas completas")} com tudo do Pro.` : "Você usou as candidaturas completas grátis."}</p>
    <button class="btn gold sm block" data-upgrade>${icon("star")} Conhecer o Pro</button></div>`;
}
function showUpgrade(reason = "") {
  const p = plan();
  const done = Math.min(p.creditsUsed ?? 0, p.freeCredits ?? 3);
  const list = (items, no = false) => `<ul>${items.map((x) => `<li class="${no ? "no" : ""}">${icon(no ? "x" : "check")}<span>${x}</span></li>`).join("")}</ul>`;
  let action;
  if (LOCAL) {
    action = SITE.appUrl ? `<div class="callout"><span>${icon("bulb")}</span><div>O Pro funciona no nosso site com conta. <b>Seus dados vão junto:</b> baixe o backup aqui, crie a conta no Pro e importe em <i>Conta → Trazer dados</i>.</div></div>
      <div class="row" style="justify-content:center"><button class="btn" id="upbk">${icon("download")} Baixar meu backup</button><a class="btn primary lg" href="${esc(SITE.appUrl)}" target="_blank" rel="noopener">Assinar o Pro: ${esc(price())} ${icon("arrow")}</a></div>`
      : `<p class="center muted">Nesta versão de demonstração tudo está liberado.</p>`;
  } else if (passes().some((x) => x.url)) {
    action = `<div class="passes">${passes().filter((x) => x.url).map((x) => `<a class="pass ${x.best ? "best" : ""}" href="${esc(passLink(x))}" target="_blank" rel="noopener" data-pay>
        ${x.best ? `<span class="pass-flag">sugerido</span>` : ""}<b>${esc(x.name || `${x.days} dias`)}</b><span class="pass-price">${esc(x.price)}</span>
        <small>${x.days} dias de Pro · €${(cents(x.price) / 100 / x.days).toFixed(2).replace(".", ",")}/dia</small><span class="btn ${x.best ? "primary" : ""} block">Escolher ${icon("arrow")}</span></a>`).join("")}</div>
      <p class="center tiny muted" style="margin-top:12px">Pagamento único pelo Stripe com o e-mail <b>${esc(state.me?.email || "")}</b>. <b>Sem renovação automática</b>: quando acaba, volta ao grátis sem perder nada.${p.passUntil ? ` Comprar agora soma aos ${daysLeft(p.passUntil)} dias que restam.` : ""}</p>
      <p class="center tiny muted" id="paywait" hidden>${icon("refresh")} Esperando a confirmação do Stripe. Esta janela atualiza sozinha. <button class="linkbtn" id="upcheck">Conferir agora</button></p>`;
  } else {
    action = `<p class="center">Fale com o suporte${cfg().contactEmail ? ` em <a href="mailto:${esc(cfg().contactEmail)}">${esc(cfg().contactEmail)}</a>` : ""} para liberar o Pro.</p>`;
  }
  openModal(`<div class="up-head"><div class="crown">${icon("star", "lg")}</div><span class="eyebrow">StampWise Pro</span>
      <h2 style="font-size:28px;margin:6px 0 8px">${done ? `Você já preparou ${done} candidatura${done > 1 ? "s" : ""} completa${done > 1 ? "s" : ""}.` : "Candidaturas sob medida, sem limite."}</h2>
      <p class="sub" style="margin:0 auto 6px">${esc(reason || "Continue gerando CVs e cartas sob medida para cada vaga. É o que faz o recrutador responder.")}</p></div>
    <div class="compare"><div><span class="free-badge">Grátis</span>${list(["Perfil, busca e quadro de candidaturas", "Painel com seus números"])}${list([`Só ${p.freeCredits ?? 3} CVs + cartas sob medida`, "Entrevista e follow-up só nessas"], true)}</div>
      <div class="pro"><span class="pro-badge">${icon("star")} Pro</span>${list(["<b>CV + carta ilimitados</b>", "<b>Modo Turbo</b>: dezenas de vagas de uma vez", "Envio automático por e-mail", "Treino de entrevista e follow-up em todas", "Suporte por e-mail"])}</div></div>
    ${action}
    ${LOCAL || !guaranteeOn() ? "" : `<p class="center tiny muted" style="margin-top:12px">${icon("shield")} <b>Garantia de resposta:</b> envie ${GUARANTEE.apps} candidaturas em ${GUARANTEE.days} dias; se nenhuma empresa responder, devolvemos 100%.</p>`}`, { narrow: true, refresh: false });
  if ($("#upbk")) $("#upbk").onclick = () => download(`stampwise-backup-${new Date().toISOString().slice(0, 10)}.json`, local.exportData());
  $$("[data-pay]").forEach((a) => a.addEventListener("click", () => { $("#paywait").hidden = false; watchPayment(); }));
  if ($("#upcheck")) $("#upcheck").onclick = (e) => busy(e.target, async () => {
    state.me = await api("/api/me");
    if (state.me.pro) { $("#modal").hidden = true; document.body.style.overflow = ""; toast(state.me.plan?.passUntil ? `Passe ativo até ${fmtDay(state.me.plan.passUntil)}.` : "Pro ativado. Obrigado!"); route(); }
    else toast("O Stripe ainda não confirmou. Costuma levar menos de 1 minuto.", true);
  });
}
document.addEventListener("click", (e) => { if (e.target.closest("[data-upgrade]")) { e.preventDefault(); showUpgrade(); } });

// ---------- página inicial e entrada ----------
const AUTH_HASH = { login: "#/entrar", register: "#/criar-conta" };
const authFromHash = () => (location.hash.startsWith("#/entrar") || location.hash.startsWith("#/nova-senha/") ? "login" : location.hash.startsWith("#/criar-conta") ? "register" : null);
let authCtl = null;
function renderLanding() {
  authCtl?.destroy(); authCtl = null;
  document.body.classList.remove("is-auth");
  document.body.classList.add("is-landing");
  app.innerHTML = landingHtml({ price: price(), freeCredits: cfg().freeCredits ?? SITE.freeCredits ?? 3, local: LOCAL, appUrl: SITE.appUrl, contactEmail: cfg().contactEmail || SITE.contactEmail, legalName: cfg().legalName || SITE.legalName, paymentLink: cfg().paymentLink, passes: passes(), guarantee: guaranteeOn() });
  app.onclick = (e) => {
    if (e.target.closest("#lp-pick, [data-pick]")) { e.preventDefault(); return chooseFile(); }
    const b = e.target.closest("[data-go]"); if (!b) return;
    e.preventDefault();
    // Sem CV, na versão do navegador: entra como convidado direto nas perguntas, como quem solta o CV (QA-06).
    if (b.dataset.go === "zero" && LOCAL) { local.startGuest(); enterApp().then(() => { localStorage.setItem("jp-started", "1"); location.hash = "#/start/2"; }); return; }
    goAuth(b.dataset.go === "login" ? "login" : "register");
  };
  shareP.then((sh) => { const el = app.querySelector(".lp-ios"); if (el && sh?.isIOS?.()) { el.textContent = sh.STRINGS.iosHint; el.hidden = false; } });
  revealOnScroll(app);
  // Contador real de vagas abertas (feed diário). Se não carregar, fica o texto genérico.
  (LOCAL ? fetch("feed/meta.json").then((r) => r.json()) : fetch("/api/feed-info").then((r) => r.json())).then((m) => {
    if (!m?.count) return;
    applyFeedAge(app, m); // feed parado: mostra a data, não "hoje" (QA-19)
    app.querySelectorAll("[data-feed-count]").forEach((el) => (el.textContent = `${m.count.toLocaleString("pt-BR")}`));
    if (m.oneclick) app.querySelectorAll("[data-feed-oneclick]").forEach((el) => (el.textContent = m.oneclick.toLocaleString("pt-BR")));
    if (m.oneclick) app.querySelectorAll("[data-feed-share]").forEach((el) => (el.textContent = oneclickShare(m)));
  }).catch(() => {});
  const nav = app.querySelector(".lp-nav"); if (nav) { const on = () => nav.classList.toggle("scrolled", scrollY > 10); addEventListener("scroll", on, { passive: true }); on(); }
  window.scrollTo(0, 0);
}
// Muda a URL; o hashchange mostra a tela (ou só troca o modo, com a animação, se ela já estiver aberta).
function goAuth(mode) {
  if (location.hash === AUTH_HASH[mode]) showAuth(mode); else location.hash = AUTH_HASH[mode];
}
function showAuth(mode) {
  if (LOCAL) localStorage.setItem("jp-started", "1");
  const resetToken = location.hash.startsWith("#/nova-senha/") ? location.hash.slice("#/nova-senha/".length) : "";
  if (authCtl && app.contains(app.querySelector(".au")) && !resetToken) return authCtl.setMode(mode);
  authCtl?.destroy();
  document.body.classList.remove("is-landing");
  document.body.classList.add("is-auth");
  app.onclick = null;
  $("#modal").hidden = true; document.body.style.overflow = "";
  window.scrollTo(0, 0);
  authCtl = mountAuth(app, {
    mode, local: LOCAL, appUrl: SITE.appUrl, mail: !LOCAL && cfg().mail, resetToken,
    onForgot: (email) => api("/api/auth/forgot", { method: "POST", body: { email } }),
    inviteRequired: cfg().inviteRequired, freeCredits: cfg().freeCredits ?? SITE.freeCredits ?? 3,
    billing: LOCAL ? Boolean(SITE.appUrl) : cfg().billing, contactEmail: cfg().contactEmail || SITE.contactEmail,
    onMode: (m) => history.replaceState(null, "", AUTH_HASH[m]),
    onHome: () => { location.hash = "#/"; },
    onSubmit: (m, body) => api(`/api/auth/${m}`, { method: "POST", body }),
    onReset: (email) => local.removeAccount(email),
    onDone: async () => {
      authCtl = null;
      offline?.requestPersist?.().catch?.(() => {});
      document.body.classList.remove("is-auth");
      document.body.classList.add("app-enter");
      setTimeout(() => document.body.classList.remove("app-enter"), 320);
      history.replaceState(null, "", "#/");
      await boot();
    },
  });
  // Convidado criando a senha: os dados do CV já vêm no formulário, e tudo o que fez vem junto para a conta.
  if (state.me?.guest && mode === "register") {
    const pp = state.profile?.personal || {}, n = $("#au-name"), m = $('[data-form="register"] [name=email]');
    if (n && !n.value) n.value = pp.name || "";
    if (m && !m.value) m.value = pp.email || "";
  }
}
// Elementos com data-reveal aparecem quando entram na tela.
function revealOnScroll(root) {
  const els = [...root.querySelectorAll("[data-reveal]")];
  if (!("IntersectionObserver" in window)) return els.forEach((el) => el.classList.add("in"));
  const io = new IntersectionObserver((list) => list.forEach((x) => { if (x.isIntersecting) { x.target.classList.add("in"); io.unobserve(x.target); countUp(x.target); } }), { threshold: 0.15, rootMargin: "0px 0px -40px 0px" });
  els.forEach((el) => io.observe(el));
}
// Números que "contam" até o valor final (respeita quem prefere menos movimento).
function countUp(root) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const el of root.querySelectorAll("[data-count]")) {
    const end = Number(el.dataset.count); if (!Number.isFinite(end) || end <= 0) continue;
    const t0 = performance.now(), dur = 900 + Math.min(end, 60) * 8;
    const tick = (t) => { const k = Math.min(1, (t - t0) / dur); el.textContent = Math.round(end * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(tick); };
    el.textContent = "0"; requestAnimationFrame(tick);
  }
}

// ---------- estrutura ----------
// Sem internet: faixa fixa no topo do conteúdo (vem de offline.js). Some quando a conexão volta.
const net = { online: navigator.onLine, feedDate: null };
const netBar = () => net.online ? "" : `<div class="netbar" role="status">${icon("offline")}<span>Sem internet. ${net.feedDate ? `Você vê as vagas de ${esc(net.feedDate)}.` : "Você vê as vagas já baixadas."} CV e carta funcionam normalmente.</span></div>`;
function setNetwork(online, info = {}) {
  net.online = online; if (info.feedDate !== undefined) net.feedDate = info.feedDate;
  const main = $("#main"); if (!main) return;
  main.querySelector(".netbar")?.remove();
  if (!online) main.insertAdjacentHTML("afterbegin", netBar());
}
const NAV = [
  ["dashboard", "home", "Início"], ["turbo", "bolt", "Modo Turbo"], ["search", "search", "Buscar vagas"], ["pipeline", "board", "Candidaturas"], ["profile", "user", "Meu perfil"],
  ["jobs", "bookmark", "Vagas salvas"], ...(LOCAL ? [] : [["freelance", "briefcase", "Freelance"]]), ["guia", "globe", "Guia Irlanda"], ["help", "help", "Ajuda"],
];
// Telas que usam layout(). Uma tela que termina de carregar depois que a pessoa já foi para outra
// (ex.: fechar uma janela redesenha a tela antiga enquanto o Turbo já abriu) é descartada sem tocar no DOM.
const LAYOUT_VIEWS = new Set(["dashboard", "search", "freelance", "jobs", "pipeline", "turbo", "guia", "help", "account", "admin", "profile"]);
const staleView = (view) => { const cur = location.hash.split("/")[1] || "dashboard"; return LAYOUT_VIEWS.has(cur) && cur !== view; };
function layout(view, html) {
  if (state.me && staleView(view)) throw Object.assign(new Error("tela antiga"), { stale: true });
  document.body.classList.remove("is-landing");
  const extra = [["account", "account", LOCAL ? "Meus dados" : "Conta"], ...(state.me.isAdmin ? [["admin", "shield", "Admin"]] : [])];
  const link = (k, ic, l, cls = "nav") => `<a href="#/${k}" class="${cls} ${k === view ? "on" : ""}" data-nav="${k}">${icon(ic)}<span>${l}</span></a>`;
  const brand = `<a class="brand" href="#/dashboard">${brandLockup()}</a>`;
  const p = plan();
  app.innerHTML = `<a class="skip" href="#main" id="skipmain">Pular para o conteúdo</a><div class="shell">
    <aside class="side">${brand}${NAV.slice(0, 5).map((n) => link(...n)).join("")}<div class="navsec eyebrow">Mais</div>${NAV.slice(5).map((n) => link(...n)).join("")}${extra.map((n) => link(...n)).join("")}
      <div class="foot">${planCard()}<div class="who"><span class="avatar">${firstName().slice(0, 1) || "?"}</span><div style="min-width:0"><div class="name">${esc(state.me.name || "Você")}</div><div class="mail">${state.me.guest ? `<a href="#/account">Sem senha: só neste navegador</a>` : esc(state.me.email || "")}</div></div>
        <button class="btn ghost sm" id="logout" title="Sair" aria-label="Sair" style="margin-left:auto">${icon("logout")}</button></div></div></aside>
    <header class="topbar">${brand}<span class="spacer"></span>${billing() ? (p.tier === "pro" ? `<span class="pro-badge">${icon("star")} Pro</span>` : `<button class="free-badge" data-upgrade style="border:0;cursor:pointer">${p.creditsLeft} grátis</button>`) : ""}
      <a class="avatar" href="#/account" aria-label="Conta">${firstName().slice(0, 1) || "?"}</a></header>
    <main id="main" tabindex="-1">${netBar()}${html}</main>
    <nav class="tabbar">${[["dashboard", "home", "Início"], ["search", "search", "Vagas"], ["turbo", "bolt", "Turbo"], ["pipeline", "board", "Candidaturas"]].map(([k, ic, l]) => `<a href="#/${k}" class="${k === view ? "on" : ""} ${k === "turbo" ? "tb-turbo" : ""}" data-nav="${k}">${icon(ic, "lg")}<span>${l}</span></a>`).join("")}
      <button id="moreb" aria-haspopup="true" class="${["profile", "jobs", "freelance", "guia", "help", "account", "admin"].includes(view) ? "on" : ""}">${icon("more", "lg")}<span>Mais</span></button></nav>
    <div class="sheet" id="sheet"><div>${[NAV[4], ...NAV.slice(5)].map((n) => link(...n)).join("")}${extra.map((n) => link(...n)).join("")}<a class="nav" href="#" id="logout2">${icon("logout")}<span>Sair</span></a></div></div></div>`;
  const out = async (e) => {
    e.preventDefault();
    if (state.me?.guest) {
      if (!confirm("Você não tem senha: sair apaga seu perfil e tudo o que fez neste navegador. Para guardar, use “Guardar com senha” em Meus dados. Apagar e sair?")) return;
      local.wipe(); state.me = null; state.profile = null; location.hash = ""; return renderLanding();
    }
    await flushSave(); await api("/api/auth/logout", { method: "POST" }); state.me = null; state.profile = null; toast("Você saiu. Até logo!"); goAuth("login"); };
  if ($("#logout")) $("#logout").onclick = out;
  if ($("#logout2")) $("#logout2").onclick = out;
  countUp($("#main"));
  linkLabels(app);
  $("#skipmain").onclick = (e) => { e.preventDefault(); $("#main").focus(); };
  $("#moreb").onclick = () => $("#sheet").classList.add("open");
  $("#sheet").onclick = (e) => { if (e.target.id === "sheet" || e.target.closest("a")) $("#sheet").classList.remove("open"); };
  refreshBadge();
}
async function refreshBadge(apps) {
  try {
    apps ??= await api("/api/applications");
    const n = apps.filter((a) => a.status === "ready" || a.followup_due).length;
    $$('[data-nav="pipeline"]').forEach((a) => { a.querySelector(".count")?.remove(); if (n) a.insertAdjacentHTML("beforeend", `<span class="count">${n}</span>`); });
    const nj = state.me?.newJobs || 0;
    $$('[data-nav="search"]').forEach((a) => { a.querySelector(".count")?.remove(); if (nj) a.insertAdjacentHTML("beforeend", `<span class="count new" title="Vagas novas">${nj > 99 ? "99+" : nj}</span>`); });
  } catch { /* indicador opcional */ }
}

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
      <p class="muted" style="margin:0">Ele procura ${ap.roles.length ? `<b>${ap.roles.map(esc).join(", ")}</b>` : "os cargos que você quer"} em ${esc(ap.location || "toda a Irlanda")}, guarda as novas e já deixa o CV e a carta prontos para as de maior encaixe${ap.canSend ? ". Quando a vaga pede o CV por e-mail, ele <b>envia sozinho</b>" : ". Para enviar, use o Modo Turbo"}.</p></div>
    <div class="pilot-act"><button class="btn" data-pilot="setup">${icon("plane")} Ligar piloto</button></div></div>`;
  const nextAt = ap.lastRun ? Math.max(0, ap.everyHours - (Date.now() - toDate(ap.lastRun)) / 36e5) : 0;
  return `<div class="card pilot on"><div class="pilot-ic live">${icon("plane", "lg")}</div><div class="pilot-body">
      <div class="row" style="gap:8px"><span class="eyebrow">Piloto automático</span><span class="live-dot">ligado</span></div>
      <h3>Buscando ${ap.roles.map(esc).join(", ")} em ${esc(ap.location)}</h3>
      <p class="muted small" style="margin:0">${ap.local ? "Roda quando você abre o app, uma vez por dia." : `Próxima busca ${nextAt < 1 ? "em breve" : `em ~${Math.round(nextAt)} h`}.`} ${ap.autoPrepare ? `Prepara CV + carta para vagas com ${ap.minScore}%+ de encaixe${ap.autoSend ? " e <b>envia sozinho</b> as que pedem CV por e-mail" : ""}.` : "Só busca (não prepara CVs)."}</p>
      ${pilotSummary(ap.lastSummary)}</div>
    <div class="pilot-act"><button class="btn primary" data-pilot="run">${icon("refresh")} Buscar agora</button><button class="btn ghost" data-pilot="setup">${icon("edit")} Ajustar</button></div></div>`;
}
async function pilotRun(btn, quiet = false) {
  const r = await api("/api/autopilot/run", { method: "POST", body: quiet ? { auto: true } : {} });
  const s = r.lastSummary;
  const ns = s.sent?.length || 0;
  toast(ns ? `Piloto: ${pl(ns, "candidatura enviada", "candidaturas enviadas")} por e-mail` : s.prepared.length ? `Piloto: ${pl(s.prepared.length, "candidatura pronta", "candidaturas prontas")} para enviar` : s.newJobs ? `Piloto: ${pl(s.newJobs, "vaga nova", "vagas novas")}` : "Piloto: nenhuma vaga nova desde a última busca");
  await refreshMe().catch(() => {});
  return r;
}
async function pilotSetup() {
  const ap = await api("/api/autopilot");
  const roles = ap.roles.length ? ap.roles : (state.profile?.targetRoles || []);
  const billing = state.me.billing && !state.me.pro;
  openModal(`<span class="eyebrow">Piloto automático</span><h2 class="big" style="font-size:36px;margin:6px 0 6px">Busca, prepara${ap.canSend ? " e envia" : ""} sozinho.</h2>
    <p class="muted" style="margin-top:0">Uma vez por dia ele procura as vagas, guarda as novas e deixa CV + carta prontos${ap.canSend ? ". Se você deixar, também envia por e-mail as que pedem CV por e-mail" : ". Você só abre e envia"}.</p>
    <form id="pf">
      <label>Cargos para buscar <span class="opt">(separe por vírgula, até 5)</span></label>
      <input name="roles" value="${esc(roles.join(", "))}" placeholder="Ex.: Customer Service, Barista">
      <div class="chips" style="margin-top:8px">${ROLE_SUGGESTIONS.slice(0, 8).map((r) => `<button type="button" class="chip-add" data-r="${esc(r)}">+ ${esc(r)}</button>`).join("")}</div>
      <label>Onde</label><select name="location">${[...new Set([ap.location, ...PLACES])].map((p) => `<option ${p === ap.location ? "selected" : ""}>${esc(p)}</option>`).join("")}</select>
      <label>Preparar CV + carta para vagas com encaixe a partir de <b id="msv">${ap.minScore}%</b></label>
      <input type="range" name="minScore" min="40" max="95" step="5" value="${ap.minScore}">
      <label class="check" style="margin-top:16px"><input type="checkbox" name="autoPrepare" ${ap.enabled && ap.autoPrepare ? "checked" : ""}> <span>Preparar CV + carta automaticamente (até ${ap.maxPerRun} por dia)${billing ? `<br><span class="muted small">Cada CV preparado usa 1 das suas ${state.me.plan.creditsLeft} candidaturas grátis.</span>` : ""}</span></label>
      ${ap.canSend ? `<div class="pilot-send"><label class="check"><input type="checkbox" name="autoSend" ${ap.autoSend ? "checked" : ""}> <span><b>Enviar sozinho</b> quando a vaga pede o CV por e-mail</span></label>
        <p class="tiny muted">Vai do nosso e-mail como <b>“${esc(state.profile?.personal?.name || "Seu nome")} via StampWise”</b>, com a carta no corpo e o CV em PDF anexado. As respostas chegam direto no seu e-mail. Para proteger seu nome: até ${ap.sendMax} por dia, 1 por empresa a cada 30 dias, nunca repete e só para vagas com o encaixe acima. Vagas de formulário saem pelo Modo Turbo, com a extensão.</p></div>`
        : ap.local ? `<p class="tiny muted" style="margin-top:10px">${icon("mail")} Envio automático por e-mail: disponível na versão com servidor.</p>` : ""}
      ${ap.mail ? `<label class="check"><input type="checkbox" name="emailDigest" ${ap.emailDigest ? "checked" : ""}> <span>Me mandar um resumo por e-mail quando houver novidade</span></label>` : ""}
      <div class="row" style="margin-top:22px"><button class="btn primary lg" id="pgo">${icon("sparkle")} ${ap.enabled ? "Salvar" : "Ligar e buscar agora"}</button>
        ${ap.enabled ? `<button type="button" class="btn ghost danger" id="poff">Desligar piloto</button>` : ""}</div>
    </form>`, { narrow: true, refresh: false });
  const f = $("#pf");
  f.minScore.oninput = () => ($("#msv").textContent = f.minScore.value + "%");
  f.onclick = (e) => { const b = e.target.closest("[data-r]"); if (!b) return; const cur = f.roles.value.split(",").map((x) => x.trim()).filter(Boolean); if (!cur.includes(b.dataset.r)) f.roles.value = [...cur, b.dataset.r].slice(0, 5).join(", "); };
  if ($("#poff")) $("#poff").onclick = (e) => busy(e.target, async () => { await api("/api/autopilot", { method: "PUT", body: { enabled: false } }); $("#modal").hidden = true; document.body.style.overflow = ""; toast("Piloto desligado"); route(); });
  f.onsubmit = (e) => {
    e.preventDefault();
    const body = { enabled: true, roles: f.roles.value.split(",").map((x) => x.trim()).filter(Boolean), location: f.location.value, minScore: +f.minScore.value, autoPrepare: f.autoPrepare.checked, emailDigest: f.emailDigest ? f.emailDigest.checked : false, autoSend: f.autoSend ? f.autoSend.checked : false };
    busy($("#pgo"), async () => {
      await api("/api/autopilot", { method: "PUT", body });
      if (!ap.enabled) await pilotRun();
      else toast("Piloto atualizado.");
      $("#modal").hidden = true; document.body.style.overflow = ""; route();
    });
  };
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-pilot]"); if (!b) return;
  e.preventDefault();
  if (b.dataset.pilot === "setup") pilotSetup().catch(fail);
  else busy(b, async () => { await pilotRun(b); route(); });
});

// ---------- força do perfil ----------
function strength(p) {
  const checks = [
    [Boolean(p.personal?.name && (p.personal?.email || LOCAL) && p.personal?.phone), 12, "Coloque nome, e-mail e telefone", "base"],
    [Boolean(p.ireland?.visaStatus), 10, "Informe sua situação de visto", "base"],
    [(p.targetRoles || []).length > 0, 10, "Diga que tipo de vaga você procura", "base"],
    [(p.summary || "").length >= 80, 10, "Escreva um resumo de 3 ou 4 linhas", "base"],
    [(p.skills || []).length >= 6, 14, "Adicione pelo menos 6 competências", "base"],
    [(p.experience || []).length > 0, 16, "Adicione sua experiência mais recente", "exp"],
    [(p.experience || []).some((e) => (e.bullets || []).some((b) => /\d/.test(b))), 8, "Coloque números nos resultados (ex.: 60 clientes/dia)", "exp"],
    [(p.experience || []).some((e) => (e.hidden || []).length) || (p.knowledgeBank || []).length > 0, 12, "Conte o que você fez e não está no CV", "bank"],
    [(p.education || []).length > 0, 8, "Adicione sua formação", "edu"],
  ];
  return { score: checks.reduce((n, [ok, w]) => n + (ok ? w : 0), 0), tips: checks.filter(([ok]) => !ok).map(([, , text, tab]) => ({ text, tab })) };
}
const profileEmpty = (p) => !p?.experience?.length && !p?.skills?.length && !p?.summary;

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
  else if (ready.length) next = { k: "Próximo passo", t: `Envie ${ready.length === 1 ? "a candidatura pronta" : `as ${ready.length} candidaturas prontas`}`, d: ready.length > 1 ? "O CV e a carta já estão feitos. São vagas pelo site da empresa: no modo manual você abre uma atrás da outra, e a extensão preenche." : "O CV e a carta já estão feitos. Abra, baixe o PDF, envie e marque como enviada.", a: ready.length > 1 ? `<a class="btn gold lg" href="#/turbo/fila">${icon("external")} Modo manual ${icon("arrow")}</a>` : `<a class="btn gold lg" href="#/pipeline/${ready[0].id}">Abrir ${icon("arrow")}</a>` };
  else if (due.length) next = { k: "Próximo passo", t: `Faça follow-up em ${due.length} vaga${due.length > 1 ? "s" : ""}`, d: `Enviadas há ${state.me.followupDays || 7}+ dias sem resposta. Um e-mail curto lembra o recrutador de você.`, a: `<a class="btn gold lg" href="#/pipeline/${due[0].id}">Escrever follow-up ${icon("arrow")}</a>` };
  else if (apps.some((a) => a.cv_blocked && a.status === "draft")) { const b = apps.find((a) => a.cv_blocked && a.status === "draft"); next = { k: "1 passo seu", t: "Seu CV precisa de um ajuste", d: "Há pontos em português no perfil, e o CV sai em inglês. Fizemos um rascunho em inglês: confira e aceite.", a: `<a class="btn gold lg" href="#/pipeline/${b.id}">Ajustar o CV ${icon("arrow")}</a>` }; }
  else if (!s.applied) next = MOBILE
    ? { k: "Próximo passo", t: "Prepare seu primeiro CV sob medida", d: "Escolha uma vaga e o StampWise monta o CV e a carta para ela. Nas vagas que aceitam, o envio automático roda no computador, no Chrome com a extensão.", a: `<a class="btn gold lg" href="#/search">${icon("search")} Ver vagas ${icon("arrow")}</a>` }
    : { k: "Próximo passo", t: "Envie as candidaturas que saem sozinhas", d: "Em parte das vagas (formulário Greenhouse ou Workable) o StampWise preenche e envia por você, com um CV feito para cada uma. O Modo Turbo separa essas vagas.", a: `<a class="btn gold lg" href="#/turbo">${icon("bolt")} Abrir o Modo Turbo ${icon("arrow")}</a>` };
  else next = { k: "Mantenha o ritmo", t: s.appliedThisWeek ? `${s.appliedThisWeek} enviada${s.appliedThisWeek > 1 ? "s" : ""} esta semana.` : "Prepare candidaturas para as melhores vagas", d: "Escolha as vagas de melhor encaixe e prepare as candidaturas.", a: `<a class="btn gold lg" href="#/turbo">${icon("bolt")} Rodada Turbo ${icon("arrow")}</a>` };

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
  layout("dashboard", `
  <div class="pagehead"><div><span class="eyebrow">${new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}</span>
    <h1 style="margin-top:6px">${hello}${firstName() ? `, ${firstName()}` : ""}.</h1>
    ${metrics ? `<p class="sub">Você enviou <b>${pl(s.applied, "candidatura")}</b> e ${s.responded === 1 ? "<b>1</b> empresa respondeu" : `<b>${s.responded}</b> empresas responderam`}.</p>` : ""}</div></div>
  <div class="dash-top${st.score >= 40 ? "" : " solo"}">
    ${st.score >= 40 ? `<nav class="today-strip" aria-label="Resumo de hoje">
      <a class="ts hot" href="#/hoje"><b id="ts-new">–</b><span>novas hoje</span></a>
      <a class="ts" href="#/pipeline"><b>${ready.length}</b><span>${ready.length === 1 ? "pronta" : "prontas"}</span></a>
      <a class="ts" href="${due.length ? `#/pipeline/${due[0].id}` : "#/pipeline"}"><b>${due.length}</b><span>follow-up</span></a></nav>` : ""}
    <div class="dash-main">
      <div class="card hero next"><div><span class="eyebrow">${next.k}</span><h2>${next.t}</h2><p class="sub">${next.d}</p></div><div>${next.a}</div></div>
      ${tip ? `<a class="card flat guia-tip" href="#/guia">${icon("globe")}<span><b>${esc(tip.t)}</b><small>${esc(tip.d)}</small></span>${icon("arrow")}</a>` : ""}
      ${st.score >= 40 ? `<section class="hj" id="hoje" aria-labelledby="hj-h"><div class="hj-head"><h3 id="hj-h">Para você hoje</h3><a href="#/search">Buscar vagas</a></div>
        <div id="hoje-box" aria-busy="true">${skelCards(3)}</div></section>` : ""}
    </div>
    ${st.score >= 40 || pilot?.enabled ? `<aside class="dash-side">${st.score >= 40 ? `<div id="week-box"></div>` : ""}${pilot?.enabled ? pilotCard(pilot) : ""}</aside>` : ""}
  </div>
  ${metrics ? `<div class="grid g4" style="margin-bottom:16px">
    <div class="kpi"><span class="eyebrow">Enviadas</span><div class="v">${s.applied}</div><div class="h">${s.appliedThisWeek} nos últimos 7 dias</div></div>
    <div class="kpi"><span class="eyebrow">Responderam</span><div class="v">${s.responseRate}<small>%</small></div><div class="h">${s.responded} de ${s.applied}${s.avgDaysToResponse ? ` · em ~${s.avgDaysToResponse} dias` : ""}</div></div>
    <div class="kpi"><span class="eyebrow">Entrevistas</span><div class="v">${s.interviews}</div><div class="h">${s.offers ? pl(s.offers, "oferta") : `${s.interviewRate}% das enviadas`}</div></div>
    <div class="kpi"><span class="eyebrow">Prontas para enviar</span><div class="v">${s.byStatus.ready}</div><div class="h"><a href="#/pipeline">Abrir candidaturas</a></div></div>
  </div>
  ${due.length > 1 ? `<div class="card"><h3>${icon("mail")} Hora do follow-up</h3><p class="small muted" style="margin-top:-4px">Enviadas há ${state.me.followupDays || 7}+ dias sem resposta.</p>
    ${due.slice(0, 5).map((a) => `<div class="row" style="padding:10px 0;border-top:1px solid var(--line)"><span><b>${esc(a.title)}</b> <span class="muted">· ${esc(a.company || "")} · enviada ${ago(a.applied_at)}</span></span><span class="spacer"></span><a class="btn sm" href="#/pipeline/${a.id}">Escrever follow-up</a></div>`).join("")}</div>` : ""}
  <div class="grid g2">
    <div class="card"><div class="row"><h3 class="m0">Candidaturas por semana</h3><span class="spacer"></span>${goalPicker(goal)}</div>
      <p class="tiny muted goal-line">${goal ? `<b>${cur}</b> de ${goal} nesta semana${cur >= goal ? " · meta cumprida" : ""}` : "Quer uma meta? Escolha quantas por semana. Só você vê."}</p>
      <div class="bars">${weeks.map((w) => `<div class="b ${w.now ? "now" : ""} ${w.n ? "" : "zero"} ${goal && w.n >= goal ? "hit" : ""}" title="Semana de ${w.label}: ${w.n}">${w.n ? `<span>${w.n}</span>` : ""}<i style="height:${(w.n / maxW) * 100}%"></i></div>`).join("")}</div>
      <div class="bars-x">${weeks.map((w) => `<div>${w.label}</div>`).join("")}</div></div>
    <div class="card funnel"><h3>Do envio à oferta</h3>
      ${funnel.map(([l, n]) => `<div class="fr" title="${l}: ${n}"><span>${l}</span><div class="t"><i style="width:${(n / maxF) * 100}%"></i></div><b>${n}</b></div>`).join("")}
      <p class="tiny muted" style="margin-bottom:0">Sem resposta em ${state.me.ghostDays} dias, a candidatura passa para “Sem resposta” sozinha (${s.byStatus.ghosted} até agora).</p></div>
  </div>
  <details class="card more"><summary><h3 style="margin:0">${icon("chart")} Análises detalhadas</h3></summary>
    <div class="grid g2" style="margin-top:14px">
      <div><h3>Por site de vagas</h3>${s.bySource.length ? `<table><tr><th>Fonte</th><th>Enviadas</th><th>Respostas</th></tr>
        ${s.bySource.map((r) => `<tr><td>${esc(sourceLabel(r.source))}</td><td>${r.applied}</td><td>${Math.round((r.responded / r.applied) * 100)}%</td></tr>`).join("")}</table>` : `<p class="muted">Aparece depois das primeiras candidaturas enviadas.</p>`}</div>
      <div><h3>Encaixe com a vaga × resposta</h3>${s.scoreBands.length ? `<table><tr><th>Encaixe</th><th>Enviadas</th><th>Respostas</th></tr>
        ${s.scoreBands.map((r) => `<tr><td>${esc(r.band)}</td><td>${r.applied}</td><td>${Math.round((r.responded / r.applied) * 100)}%</td></tr>`).join("")}</table>
        <p class="tiny muted">Vale mais enviar para menos vagas com encaixe alto?</p>` : `<p class="muted">Aparece depois das primeiras candidaturas enviadas.</p>`}</div></div>
    <div class="row" style="margin-top:10px">${Object.entries(s.byStatus).filter(([k]) => k !== "draft").map(([k, n]) => `<span class="tag"><span class="sdot" style="background:${STATUS_COLOR[k]}"></span>${STATUS[k]}: <b>${n}</b></span>`).join("")}</div></details>`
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

// ---------- Início "Hoje": vagas novas para você (dados e ações em hoje.js, da automação) ----------
const skelCards = (n) => `<div class="hj-list">${Array.from({ length: n }, () => `<div class="hj-card sk" aria-hidden="true"><i class="sk-ring"></i><div><i class="sk-l"></i><i class="sk-l s"></i></div></div>`).join("")}</div>`;
// O que hoje.js recebe (contrato em agents5/hoje-contract.md). Função para ler tudo na hora da chamada.
const hojeCtx = () => ({ api, state, toDate, openJob, showUpgrade, turbo, turboScan, laneJob, offField, companyKey, turboSend, termsGate, plan, isFree, refreshMe, extQ, EXT, MOBILE, homePlaces, qCap, esc, icon, ring, pl, toast, fail, busy });
let hojeSeq = 0;
async function fillHoje(apps = []) {
  const box = $("#hoje-box"); if (!box) return;
  const my = ++hojeSeq, alive = () => my === hojeSeq && document.body.contains(box);
  const done = (html) => { if (!alive()) return; box.innerHTML = html; box.removeAttribute("aria-busy"); };
  const setNew = (n) => { const b = $("#ts-new"); if (b) b.textContent = n; window.__swAttention?.({ newMatches: n }); };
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
// ---------- assistente de primeiro uso ----------
// O assistente lembra o passo em que a pessoa parou (para o painel levar de volta ao mesmo ponto).
const wstepKey = () => `jp-wstep:${state.me?.email || ""}`;
const wizardHref = () => { const n = localStorage.getItem(wstepKey()); return n && n !== "1" ? `#/start/${n}` : "#/start"; };
async function viewStart(step = "1") {
  document.body.classList.remove("is-landing");
  localStorage.setItem(wstepKey(), step);
  state.profile = await api("/api/profile");
  const p = state.profile;
  const prog = `<div class="prog">${[1, 2, 3].map((n) => `<i class="${n <= +step ? "on" : ""}"></i>`).join("")}</div>`;
  const top = `<div class="row" style="margin-bottom:26px"><a class="brand" href="#/dashboard" style="padding:0">${brandLockup()}</a><span class="spacer"></span><a href="#/dashboard" class="btn ghost sm">Pular por agora</a></div>`;
  if (step === "1") {
    app.innerHTML = `<div class="wizard">${top}${prog}<span class="eyebrow">Passo 1 de 3</span><h1>Vamos montar seu perfil mestre.</h1>
      <p class="sub">É daqui que saem todos os currículos sob medida. Escolha o jeito mais fácil para você:</p>
      <div class="choices">
        <label class="choice rec"><span class="ic">${icon("upload", "lg")}</span><b>Enviar meu CV</b><span>PDF, Word, foto ou .txt. Toque aqui ou arraste o arquivo para qualquer lugar da página.</span><input type="file" id="wfile" accept="${esc(ACCEPT)}" hidden></label>
        <button class="choice" id="wpaste"><span class="ic">${icon("paste", "lg")}</span><b>Colar o texto do CV</b><span>Copie do Word ou Google Docs e cole aqui.</span></button>
        <button class="choice" id="wzero"><span class="ic">${icon("edit", "lg")}</span><b>Começar do zero</b><span>Sem CV? Sem problema: respondemos juntos.</span></button>
        <button class="choice" id="wsample"><span class="ic">${icon("eye", "lg")}</span><b>Só quero ver como funciona</b><span>Usamos um perfil de exemplo (dá para trocar depois).</span></button>
      </div><div id="wpastebox" hidden><textarea id="wtext" rows="10" placeholder="Cole aqui o texto completo do seu CV…"></textarea>
        <div class="row" style="margin-top:12px"><button class="btn primary lg" id="wimport">Ler meu CV ${icon("arrow")}</button></div></div></div>`;
    const done = async (r) => { state.profile = r.profile; await saveProfile(); toast("CV lido. Confira o perfil depois."); location.hash = "#/start/2"; };
    $("#wfile").onchange = () => pickFiles($("#wfile").files);
    if (state.openPaste) { state.openPaste = false; $("#wpastebox").hidden = false; $("#wtext").focus(); }
    $("#wpaste").onclick = () => { $("#wpastebox").hidden = false; $("#wtext").focus(); };
    $("#wimport").onclick = (e) => busy(e.target, async () => done(await api("/api/profile/import", { method: "POST", body: { text: $("#wtext").value } })));
    $("#wzero").onclick = () => (location.hash = "#/start/2");
    $("#wsample").onclick = (e) => busy(e.currentTarget.querySelector("b"), async () => { await loadSample(false); location.hash = "#/start/3"; });
    return;
  }
  if (step === "2") {
    // "Começar do zero" (perfil sem nada): nenhuma cidade vem marcada (QA-10) e o passo pergunta a experiência (QA-08).
    const zero = profileEmpty(p) && !(p.education || []).length;
    const untouchedPlace = JSON.stringify(p.ireland?.counties || []) === '["Dublin"]' && /^dublin, ireland$/i.test(p.personal?.location || "");
    const roles = new Set(p.targetRoles || []), places = new Set(zero && untouchedPlace ? [] : homePlaces(p));
    const A = p.answers || {};
    const SC = zero ? await import("./sem-cv.js") : null, expHtml = SC ? SC.zeroExpHtml() : "";
    const yn = (k, label, hint) => `<fieldset class="ynq"><legend>${label}</legend>${hint ? `<p class="tiny muted">${hint}</p>` : ""}<div class="seg">${YN.map(([v, l]) => `<label><input type="radio" name="${k}" value="${v}" ${String(A[k]) === v ? "checked" : ""}><span>${l}</span></label>`).join("")}</div></fieldset>`;
    const draw = () => {
      $("#wroles").innerHTML = [...new Set([...roles, ...ROLE_SUGGESTIONS])].map((r) => `<button type="button" class="chipbtn ${roles.has(r) ? "on" : ""}" data-role="${esc(r)}">${roles.has(r) ? icon("check") + " " : ""}${esc(r)}</button>`).join("");
      $("#wplaces").innerHTML = PLACES.map((r) => `<button type="button" class="chipbtn ${places.has(r) ? "on" : ""}" data-place="${esc(r)}">${places.has(r) ? icon("check") + " " : ""}${esc(r)}</button>`).join("");
    };
    app.innerHTML = `<div class="wizard">${top}${prog}<span class="eyebrow">Passo 2 de 3</span><h1>Você e a Irlanda.</h1>
      <p class="sub">Com isso o StampWise coloca a linha certa de permissão de trabalho no CV e prioriza as vagas que combinam com você.</p>
      <form id="w2"><div class="grid g2"><div><label>Seu nome completo</label><input name="name" required value="${esc(p.personal?.name || state.me.name || "")}"></div>
        <div><label>Telefone <span class="opt">(de preferência irlandês, +353)</span></label><input name="phone" value="${esc(p.personal?.phone || "")}" placeholder="+353 8x xxx xxxx"></div>
        ${LOCAL ? `<div><label>E-mail</label><input name="email" type="email" value="${esc(p.personal?.email || "")}"></div>` : ""}</div>
        <label>Qual é o seu visto?</label><div class="radios">${VISA.map(([k, l, d]) => `<label class="radio"><input type="radio" name="visa" value="${k}" ${p.ireland?.visaStatus === k ? "checked" : ""}><div><b>${l}</b>${d ? `<span>${d}</span>` : ""}</div></label>`).join("")}</div>
        <label>Que vagas você procura? <span class="opt">(toque para escolher; pode digitar outra)</span></label><div class="chiprow" id="wroles"></div>
        <div class="row"><input id="wrole" placeholder="Outra vaga, ex.: Receptionist" style="flex:1"><button type="button" class="btn" id="waddrole">${icon("plus")} Adicionar</button></div>
        <label>Onde?</label><div class="chiprow" id="wplaces"></div>
        ${expHtml}
        <h3 style="margin:28px 0 2px">Duas respostas que liberam mais vagas</h3>
        <p class="small muted" style="margin:0 0 6px">Quase todo formulário pergunta isso. Responda uma vez e o StampWise usa em todos. Dá para mudar em Meu perfil.</p>
        ${yn("consent_privacy", "Posso aceitar o aviso de privacidade da empresa e confirmar que suas informações são verdadeiras?", "Sem isso, a maioria das vagas fica fora do envio automático.")}
        ${yn("declarations", "Você não tem parentes na empresa, não ocupa cargo público e não tem cláusula de não concorrência?", "Se algum for verdade, responda Não: essas vagas vão esperar você.")}
        <div class="row" style="margin-top:26px"><a class="btn ghost" href="#/start">${icon("back")} Voltar</a><span class="spacer"></span><button class="btn primary lg">Continuar ${icon("arrow")}</button></div></form></div>`;
    draw();
    app.onclick = (e) => {
      const r = e.target.closest("[data-role]"), pc = e.target.closest("[data-place]");
      if (r) { roles.has(r.dataset.role) ? roles.delete(r.dataset.role) : roles.add(r.dataset.role); draw(); }
      if (pc) { places.has(pc.dataset.place) ? places.delete(pc.dataset.place) : places.add(pc.dataset.place); draw(); }
    };
    const addRole = () => { const v = $("#wrole").value.trim(); if (v) { roles.add(v); $("#wrole").value = ""; draw(); } };
    $("#waddrole").onclick = addRole;
    $("#wrole").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); addRole(); } };
    $("#w2").onsubmit = (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      busy(e.submitter, async () => {
        p.personal = { ...p.personal, name: f.name, phone: f.phone, ...(LOCAL ? { email: f.email } : {}) };
        p.ireland = { ...p.ireland, visaStatus: f.visa || p.ireland?.visaStatus || "", counties: [...places] };
        const home = [...places].find((x) => x !== "Remote");
        if (zero && home && untouchedPlace) p.personal.location = `${home}, Ireland`;
        if (SC) SC.zeroExpApply(p, f);
        p.targetRoles = [...roles];
        p.answers ??= {};
        for (const k of ["consent_privacy", "declarations"]) if (f[k]) { p.answers[k] = f[k] === "true"; p.answers.updated_at = new Date().toISOString(); }
        await saveProfile(); app.onclick = null;
        if (LOCAL) state.me = await api("/api/me");
        location.hash = "#/start/3";
      });
    };
    return;
  }
  const role = p.targetRoles?.[0] || p.personal?.headline || "";
  const roles = (p.targetRoles?.length ? p.targetRoles : role ? [role] : ["Customer Service"]).slice(0, 3);
  const where = homePlaces(p)[0] || "";
  const score = profileScore(await cvEngine(), p);
  app.innerHTML = `<div class="wizard">${top}${prog}<span class="eyebrow">Passo 3 de 3</span><h1>Tudo pronto${firstName() ? `, ${firstName()}` : ""}.</h1>
    <div class="wcount" id="wcount" aria-live="polite"><div class="skeleton" style="width:60%"></div><div class="skeleton" style="width:40%"></div></div>
    <label class="choice pilot-opt"><input type="checkbox" id="wpilot"><span>${icon("plane", "lg")}</span><div><b>Ligar o piloto automático</b><p class="muted small" style="margin:2px 0 0">Todo dia ele busca ${role ? `vagas de <b>${esc(role)}</b>` : "vagas para você"} e prepara CV e carta para as melhores.${billing() && !state.me.pro ? ` <b>Cada CV preparado usa 1 das suas candidaturas grátis.</b>` : ""} Dá para desligar quando quiser.</p></div></label>
    <div class="row" style="margin-top:22px" id="wacts"><button class="btn primary lg" id="wgo">${icon("search")} Ver as vagas</button></div>
    <p class="small muted" style="margin-top:18px">A nota do seu perfil é <b>${score}</b> de 100. Quanto mais completo, melhores os CVs. <a href="#/profile">Completar depois</a></p></div>`;
  localStorage.setItem(onboardKey(), "1");
  const pilotOn = async () => { if ($("#wpilot")?.checked) await api("/api/autopilot", { method: "PUT", body: { enabled: true, roles } }).catch(() => {}); };
  $("#wgo").onclick = (e) => busy(e.currentTarget, async () => { await pilotOn(); state.autoSearch = role || "customer service"; location.hash = "#/search"; });
  // Números reais para os cargos e a cidade da pessoa: o mesmo cálculo do Modo Turbo.
  try {
    const r = await turboScan(roles, where);
    const ready = r.lanes.filter((l) => ["ready", "ext"].includes(l.lane)).length, needs = r.lanes.filter((l) => l.lane === "needs").length;
    if (!$("#wcount")) return;
    const auto = ready && !MOBILE;
    // Conta só as vagas do cargo (e da cidade), não o teto da busca (QA-09). No teto, diz "pelo menos".
    const wl = where.toLowerCase(), rl = roles.map((x) => x.toLowerCase());
    const mine = r.jobs.filter((j) => rl.some((x) => (j.title || "").toLowerCase().includes(x)) && (!wl || (j.location || "").toLowerCase().includes(wl))).length;
    const capped = mine && mine === r.jobs.length && r.jobs.length >= 40, others = r.jobs.length - mine;
    $("#wcount").innerHTML = `<p class="wbig">${mine ? `${capped ? "Pelo menos " : ""}<b>${mine}</b> ${mine === 1 ? "vaga aberta" : "vagas abertas"} de ${roles.map(esc).join(", ")}${where ? ` em ${esc(where)}` : " na Irlanda"}.` : `Nenhuma vaga com o nome ${roles.map(esc).join(", ")}${where ? ` em ${esc(where)}` : ""} hoje.`}${others > 0 ? ` <span class="wmore">E mais <b>${others}</b> ${others === 1 ? "parecida" : "parecidas"} para você.</span>` : ""}</p>
      ${ready ? `<p class="sub" style="margin:4px 0 0"><b>${ready}</b> ${ready === 1 ? "sai" : "saem"} pelo StampWise${MOBILE ? " no computador" : ""}: o formulário é preenchido e enviado com um CV feito para cada vaga.${needs ? ` Outras ${needs} pedem uma resposta sua antes.` : ""}</p>` : `<p class="sub" style="margin:4px 0 0">Nenhuma delas tem envio automático hoje. Você prepara o CV de cada uma em um toque e envia pelo site da empresa.</p>`}
      ${ready && MOBILE ? `<p class="callout" style="margin-top:12px">${icon("laptop")}<span>O envio automático roda no computador, no Chrome com a extensão do StampWise. No celular você vê as vagas e prepara os CVs.</span></p>` : ""}`;
    if (auto) {
      $("#wacts").insertAdjacentHTML("afterbegin", `<button class="btn primary lg" id="wturbo">${icon("send")} Enviar com StampWise</button>`);
      $("#wgo").className = "btn lg";
      $("#wturbo").onclick = (e) => busy(e.currentTarget, async () => { await pilotOn(); state.turboAuto = { roles, location: where }; location.hash = "#/turbo"; });
    }
    $("#wgo").innerHTML = `${icon("search")} Ver ${r.jobs.length === 1 ? "a vaga" : `as ${r.jobs.length} vagas`}`;
  } catch { if ($("#wcount")) $("#wcount").innerHTML = `<p class="sub">Vamos às vagas.</p>`; }
}
// Cidade de quem está usando: a do CV (ex.: "Cork, Irlanda") vale mais que o padrão "Dublin" de perfil novo.
function homePlaces(p) {
  const c = (p.ireland?.counties || []).filter(Boolean);
  const loc = String(p.personal?.location || "");
  const home = PLACES.find((x) => x !== "Remote" && loc.toLowerCase().includes(x.toLowerCase()));
  if (home && (!c.length || (c.length === 1 && c[0] === "Dublin"))) return [home];
  return c;
}

async function importFile(f) {
  if (!f) throw new Error("Escolha um arquivo");
  if (f.size > 8 * 1024 * 1024) throw new Error("Arquivo maior que 8 MB");
  const isPdf = /\.pdf$/i.test(f.name) || f.type === "application/pdf";
  if (!isPdf && !/\.(txt|md)$/i.test(f.name) && !/^text\//.test(f.type)) throw new Error("Envie o CV em PDF ou .txt (Word: Arquivo › Salvar como › PDF).");
  if (!isPdf) return api("/api/profile/import", { method: "POST", body: { text: await f.text() } });
  if (LOCAL) {
    // Versão estática: o PDF é lido aqui no navegador e nunca sai do seu aparelho.
    let text = "";
    try { text = await (await import("./pdf-text.js")).pdfToText(f); }
    catch { throw new Error("Não consegui abrir este PDF. Tente salvar de novo como PDF ou cole o texto do CV."); }
    if (text.replace(/\s/g, "").length < 50) throw new Error("Este PDF parece ser uma imagem escaneada, sem texto. Cole o texto do CV.");
    return api("/api/profile/import", { method: "POST", body: { text } });
  }
  const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = no; r.readAsDataURL(f); });
  return api("/api/profile/import-file", { method: "POST", body: { filename: f.name, data } });
}
async function loadSample(ask = true) {
  if (ask && !profileEmpty(state.profile) && !confirm("Isto troca o seu perfil atual pelo perfil de exemplo. Continuar?")) return false;
  const { SAMPLE_PROFILE } = await import("./sample-profile.js");
  state.profile = structuredClone(SAMPLE_PROFILE);
  await saveProfile();
  if (LOCAL) state.me = await api("/api/me");
  toast("Perfil de exemplo carregado.");
  return true;
}

// ---------- primeira vez: "solte o CV e pronto" ----------
// Toda porta de entrada (soltar o arquivo em qualquer ponto, colar, escolher, Compartilhar do Android, "Abrir com" no PC)
// passa por handleIncoming. A leitura mostra só passos reais; cada linha ganha o check quando a etapa termina de fato.
const shareP = import("./share.js").catch(() => null);
let ACCEPT = ".pdf,.docx,.odt,.rtf,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
shareP.then((m) => { if (m?.ACCEPT) ACCEPT = m.ACCEPT; });
const mark = (n) => { try { performance.mark(n); } catch { /* sem suporte */ } };
let FR = {};
let IXP = null; // índice do feed (promessa), compartilhado entre leituras
const TERMS_KEY = "jp-terms:guest";
const needTerms = () => Boolean(state.me?.guest) && !localStorage.getItem(TERMS_KEY);
// Termos para quem entrou como convidado: o aceite vem antes do primeiro envio ou download, nunca marcado.
// Devolve true se pode seguir; senão mostra a linha do aceite ao lado do botão e repete o clique quando a pessoa marca.
function termsGate(btn) {
  if (!needTerms()) return true;
  const host = btn?.closest(".row, .s, .tfoot, div") || btn?.parentElement;
  if (host && !host.parentElement.querySelector(".termsln")) {
    host.insertAdjacentHTML("afterend", `<label class="termsln"><input type="checkbox" class="terms-ck"><span>Aceito os <a href="terms.html" target="_blank">termos de uso</a> e a <a href="privacy.html" target="_blank">privacidade</a> do StampWise.</span></label>`);
    host.parentElement.querySelector(".terms-ck").onchange = (e) => { if (e.target.checked) { localStorage.setItem(TERMS_KEY, new Date().toISOString()); btn.click(); } };
  }
  toast("Antes do primeiro envio, marque o aceite dos termos.");
  return false;
}
function pickFiles(files) {
  files = [...(files || [])].filter(Boolean);
  if (!files.length) return;
  let f = files[0];
  if (files.length > 1) {
    f = files.find((x) => /\b(cv|curr[ií]culo|resume|r[ée]sum[ée])\b/i.test(x.name)) || files.find((x) => /\.(pdf|docx?)$/i.test(x.name)) || files[0];
    toast(`Recebi ${files.length} arquivos. Usei “${f.name}”.`);
  }
  handleIncoming(f);
}
function chooseFile() {
  const inp = Object.assign(document.createElement("input"), { type: "file", accept: ACCEPT });
  inp.onchange = () => pickFiles(inp.files);
  inp.click();
}
function installDrop() {
  const veil = document.createElement("div");
  veil.id = "dropveil"; veil.className = "dropveil"; veil.setAttribute("aria-hidden", "true");
  veil.innerHTML = `<div class="dv-box">${icon("upload", "lg")}<b>Solte seu CV aqui</b><span>${LOCAL ? "Lido neste aparelho. Nada sai daqui." : "Lido neste navegador. Nada é enviado antes de você criar a conta."}</span><small>PDF, Word, foto do CV ou .txt</small></div>`;
  document.body.append(veil);
  let depth = 0;
  const has = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
  const off = () => { depth = 0; veil.classList.remove("on"); };
  addEventListener("dragenter", (e) => { if (!has(e)) return; e.preventDefault(); if (++depth === 1 && !FR.busy) veil.classList.add("on"); });
  addEventListener("dragover", (e) => { if (!has(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = FR.busy ? "none" : "copy"; });
  addEventListener("dragleave", (e) => { if (!has(e)) return; if (--depth <= 0) off(); });
  // Sempre segura o arquivo: o PDF nunca abre na aba (a pessoa sairia do site).
  addEventListener("drop", (e) => { if (!has(e)) return; e.preventDefault(); off(); if (!FR.busy) pickFiles(e.dataTransfer.files); });
  addEventListener("paste", (e) => {
    const files = [...(e.clipboardData?.files || [])];
    if (!files.length || e.target.closest?.("input, textarea, [contenteditable]")) return;
    e.preventDefault(); pickFiles(files);
  });
}
installDrop();

async function handleIncoming(file, info = {}) {
  if (!file) return;
  if (FR.busy) return toast("Ainda estou lendo o arquivo anterior.");
  const sh = await shareP;
  const kind = sh?.sniff ? await sh.sniff(file).catch(() => "cv") : "cv";
  if (kind === "unknown") return toast(sh?.STRINGS?.unknownFile?.(file.name) || `Não sei abrir “${file.name}”. Envie o CV em PDF, Word, foto ou .txt.`, true);
  if (kind === "transfer" || kind === "backup") return dataFileIn(file, kind, sh);
  if (LOCAL && !state.me) { local.startGuest(); await enterApp(); }
  FR = { file, source: info.source || "drop", prev: state.me && state.profile && !profileEmpty(state.profile) ? structuredClone(state.profile) : null };
  if (!state.me) return frServerPreview();
  if (location.hash === "#/novo") route(); else location.hash = "#/novo";
}
window.__sw = { handleIncoming };
// Convidado (versão do navegador): entra no app sem tela de cadastro.
async function enterApp() {
  authCtl?.destroy(); authCtl = null;
  document.body.classList.remove("is-auth", "is-landing");
  state.me = await api("/api/me"); state.profile = await api("/api/profile");
}
// Passagem do celular (.stampwise) ou backup antigo (.json).
async function dataFileIn(file, kind, sh) {
  if (!LOCAL) return toast("Aqui os dados ficam na sua conta. Entre com ela para ver tudo.", true);
  if (!state.me) { local.startGuest(); await enterApp(); }
  try {
    let data;
    if (kind === "transfer") {
      data = await new Promise((ok) => {
        openModal(`<h2>Dados do celular</h2><p class="sub">${esc(sh.STRINGS.transferAsk)}</p><input id="xin" class="xfer-code" autocomplete="off" autocapitalize="characters" placeholder="XXXXX-XXXXX" aria-label="Código"><p class="small" id="xerr" style="color:var(--bad);min-height:1.2em"></p><div class="row"><button class="btn primary" id="xgo">Abrir</button></div>`, { narrow: true, refresh: false });
        $("#xin").focus();
        $("#xgo").onclick = (e) => busy(e.currentTarget, async () => {
          try { const d = (await sh.importTransfer(file, $("#xin").value)).data; $("#modal").hidden = true; document.body.style.overflow = ""; ok(d); }
          catch (x) { $("#xerr").textContent = x.message; }
        });
        $("#xin").onkeydown = (e) => e.key === "Enter" && $("#xgo").click();
      });
    } else data = await file.text();
    if (!profileEmpty(state.profile) && !confirm(sh?.STRINGS?.transferReplace || "Isto troca os dados deste navegador pelos do arquivo. Continuar?")) return;
    local.importData(data);
    state.profile = await api("/api/profile"); state.me = await api("/api/me");
    toast(kind === "transfer" ? sh.STRINGS.transferDone : sh?.STRINGS?.backupPlain || "Backup restaurado.");
    location.hash = "#/dashboard"; route();
  } catch (e) { fail(e); }
}

// Leitor: public/cv-file.js (papel arquivos). Sem ele, o leitor antigo (PDF e .txt).
async function readCvText(f, onStep) {
  let mod = null;
  try { mod = await import("./cv-file.js"); } catch { /* ainda não publicado */ }
  if (mod?.readCvFile) {
    try { return await mod.readCvFile(f, { onStep }); }
    catch (e) {
      if (e?.code === "reader_unavailable" && !LOCAL) return { upload: true };
      if (e?.code === "reader_unavailable") throw Object.assign(new Error("O leitor de PDF ainda não está neste aparelho. Conecte à internet uma vez e tente de novo, ou cole o texto do CV."), { code: e.code });
      throw Object.assign(new Error(e?.pt || e?.message || "Não consegui ler este arquivo."), { code: e?.code }); }
  }
  if (f.size > 15 * 1024 * 1024) throw new Error("Arquivo maior que 15 MB. Mande uma versão menor do CV.");
  const isPdf = /\.pdf$/i.test(f.name) || f.type === "application/pdf";
  if (!isPdf && (/\.(txt|md)$/i.test(f.name) || /^text\//.test(f.type))) return { text: await f.text(), kind: "txt", pages: 1, confirm: [], warnings: [] };
  if (!isPdf) throw Object.assign(new Error("Este tipo de arquivo ainda não abre aqui. Mande o CV em PDF (no Word: Arquivo › Salvar como › PDF)."), { code: "unknown" });
  if (!LOCAL) return { upload: true };
  let text = "";
  try {
    const { getDocumentProxy, extractText } = await import("./vendor/unpdf/index.mjs");
    const pdf = await getDocumentProxy(new Uint8Array(await f.arrayBuffer()));
    onStep?.({ step: "pages", kind: "pdf", pages: pdf.numPages });
    text = (await extractText(pdf, { mergePages: true })).text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  } catch { throw Object.assign(new Error("Não consegui abrir este PDF. Salve de novo como PDF ou mande o arquivo do Word."), { code: "pdf_broken" }); }
  if (text.replace(/\s/g, "").length < 50) throw Object.assign(new Error("Este PDF é uma imagem, sem texto. Mande o PDF original ou o arquivo do Word."), { code: "no_text" });
  return { text, kind: "pdf", confirm: [], warnings: [] };
}

const FR_STEPS = [["open", "Abrindo seu CV"], ["profile", "Lendo o que você fez"], ["jobs", "Procurando vagas para você"], ["ready", "Vendo quais saem daqui"]];
const frShell = (step, inner) => `<div class="fr" data-step="${step}"><div class="fr-top"><a class="brand" href="#/dashboard">${brandLockup()}</a><span class="spacer"></span>${step === "q" ? `<span class="tiny muted" id="fr-count"></span>` : ""}</div>${inner}</div>`;
function frStepsHtml() {
  return frShell("ler", `<span class="eyebrow">${LOCAL ? `${icon("lock")} Lido neste aparelho` : `${icon("lock")} Lido neste navegador`}</span><h1 class="fr-h">Lendo seu CV.</h1>
    <ol class="fr-steps" id="fr-steps" aria-live="polite">${FR_STEPS.map(([k, t]) => `<li data-k="${k}"><span class="fr-dot"></span><div><b>${t}</b><small></small></div></li>`).join("")}</ol><div id="fr-below"></div>`);
}
function frStep(k, cls, text) {
  const li = $(`#fr-steps li[data-k="${k}"]`); if (!li) return;
  li.className = cls;
  if (text !== undefined) li.querySelector("small").innerHTML = text;
}
const KIND_PT = { pdf: "PDF", docx: "Word", odt: "documento", rtf: "documento", txt: "texto", image: "foto" };

async function viewNovo() {
  document.body.classList.remove("is-landing");
  if (FR.done) return frNext();
  if (!FR.file && !FR.text) { location.hash = profileEmpty(state.profile) ? "#/start" : "#/pronto"; return; }
  app.innerHTML = frStepsHtml();
  FR.busy = true;
  try { await frRead(); }
  finally { FR.busy = false; }
}
function frError(k, e) {
  frStep(k, "err", esc(e?.message || "Algo deu errado."));
  $("#fr-below").innerHTML = `<div class="fr-err"><p>Duas saídas:</p><div class="row"><button class="btn primary" id="fr-retry">${icon("upload")} Escolher outro arquivo</button><button class="btn" id="fr-paste">${icon("paste")} Colar o texto do CV</button></div></div>`;
  $("#fr-retry").onclick = chooseFile;
  $("#fr-paste").onclick = () => { state.openPaste = true; location.hash = "#/start"; };
}
async function frRead() {
  // 1. Abrir o arquivo.
  let r = FR.read;
  if (!r && FR.text) r = { text: FR.text, kind: "txt", confirm: [], warnings: [] };
  frStep("open", "on", FR.file ? esc(FR.file.name) : "");
  if (!r) {
    try {
      r = await readCvText(FR.file, (ev) => {
        if (ev.step === "pages") frStep("open", "on", `${KIND_PT[ev.kind] || "Arquivo"} com ${pl(ev.pages, "página")}`);
        else if (ev.step === "ocr-load") frStep("open", "on", `Baixando o leitor de fotos (${Math.round(ev.pct || 0)}%), só na primeira vez`);
        else if (ev.step === "ocr") frStep("open", "on", `Lendo a foto: página ${ev.page} de ${ev.pages} (${Math.round(ev.pct || 0)}%)`);
      });
    } catch (e) { return frError("open", e); }
  }
  FR.read = r; mark("sw:read");
  frStep("open", "done", `${KIND_PT[r.kind] || "Arquivo"}${r.pages ? ` com ${pl(r.pages, "página")}` : ""}${r.ocr ? ", lido por foto" : ""}`);
  // 2. Montar o perfil.
  frStep("profile", "on");
  // O perfil salvo agora (não a cópia de quando o arquivo chegou): "Juntar" parte do que a pessoa tem de verdade (QA-18).
  if (FR.prev && state.me) FR.prev = await api("/api/profile").catch(() => FR.prev);
  let imp;
  try {
    if (r.upload) imp = await importFile(FR.file); // modo servidor, já com conta: o arquivo vai só para o seu servidor
    else imp = await api("/api/profile/import", { method: "POST", body: { text: r.text } });
  } catch (e) { return frError("profile", e); }
  FR.hints = imp.hints || imp.profile?.hints || null;
  let p = imp.profile; delete p.hints; delete p._rawText;
  if (FR.prev) {
    const choice = await frDiff(FR.prev, p);
    if (choice === "replace") p = { ...p, experience: imp.profile.experience, knowledgeBank: [], answers: FR.prev.answers };
    else p = mergeProfiles(FR.prev, p);
  }
  state.profile = p;
  try { await saveProfile(); } catch (e) { return frError("profile", e); }
  const name = p.personal?.name || "";
  frStep("profile", "done", `${name ? `${esc(name)}: ` : ""}${pl(p.experience?.length || 0, "experiência")}, ${pl(p.skills?.length || 0, "habilidade")}${p.languages?.length ? `, ${pl(p.languages.length, "idioma")}` : ""}`);
  mark("sw:profile");
  // 3. Vagas para a pessoa (plano da primeira vez: src/firstrun.js, papel inferencia).
  frStep("jobs", "on", "No feed de hoje");
  FR.plan = await frPlan();
  const s = FR.plan.stats;
  frStep("jobs", "done", s.matched ? `${pl(s.matched, "vaga combina", "vagas combinam")} com você${FR.plan.scarcity ? `, ${s.local || 0} no seu condado` : ""}` : "Pouca vaga para o seu perfil no feed de hoje. Ele muda todo dia.");
  frStep("ready", "on");
  const ready = s.readyAfterAll ?? s.ready ?? 0;
  frStep("ready", "done", ready ? `${pl(ready, "sai", "saem")} pelo StampWise, sem abrir site${MOBILE ? " (envio pelo computador)" : ""}` : "Nenhuma sai sozinha hoje: você prepara o CV e envia pelo site da empresa");
  mark("sw:ready");
  FR.done = true; FR.qi = 0; FR.file = null;
  FR.questions = (FR.plan.questions || []).filter((q) => !answered(q));
  FR.confira = conferItems();
  setTimeout(() => { if (location.hash === "#/novo") frNext(); }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 200 : 900);
}
const answered = (q) => {
  const A = state.profile?.answers || {};
  return q.key === "visa" ? Boolean(A.visa) : A[q.key] !== undefined && A[q.key] !== "";
};
// Junta o CV novo ao perfil: experiências novas entram, as antigas ficam; banco de conhecimento e respostas não mudam.
// Juntar = o perfil manda (QA-18). Do CV novo entra só o que falta: empregos novos, competências, idiomas, formação e
// cursos que não estão no perfil, e campos vazios. Resumo, contato e textos já corrigidos ou traduzidos ficam como estão.
function mergeProfiles(prev, next) {
  const low = (x) => String(x || "").toLowerCase().replace(/\s+/g, " ").trim();
  const same = (a, b) => low(a.company) && low(a.company) === low(b.company) && (low(a.role) === low(b.role) || (a.start && low(a.start) === low(b.start)) || (a.end && low(a.end) === low(b.end)));
  const union = (A = [], B = [], k = low) => [...A, ...B.filter((x) => !A.some((y) => k(y) === k(x)))];
  const fill = (A = {}, B = {}) => Object.fromEntries([...new Set([...Object.keys(B), ...Object.keys(A)])].map((k) => [k, A[k] != null && A[k] !== "" && !(Array.isArray(A[k]) && !A[k].length) ? A[k] : B[k]]));
  const pe = prev.experience || [], ne = next.experience || [];
  const experience = [...ne.map((e) => { const o = pe.find((x) => same(x, e)); return o ? { ...fill(o, e), bullets: o.bullets?.length ? o.bullets : e.bullets || [] } : e; }), ...pe.filter((o) => !ne.some((e) => same(o, e)))];
  return {
    ...fill(prev, next),
    personal: fill(prev.personal, next.personal), ireland: fill(prev.ireland, next.ireland),
    summary: prev.summary || next.summary || "",
    experience,
    skills: union(prev.skills, next.skills, (x) => low(x?.name ?? x)),
    languages: union(prev.languages, next.languages, (x) => low(x?.name ?? x)),
    education: union(prev.education, next.education, (x) => low(`${x?.degree}|${x?.school}`)),
    certifications: union(prev.certifications, next.certifications),
    projects: union(prev.projects, next.projects, (x) => low(x?.name ?? x)),
    targetRoles: union(prev.targetRoles, next.targetRoles),
    knowledgeBank: prev.knowledgeBank || [], answers: prev.answers,
  };
}
// Nome diferente no CV novo (QA-18): "Lucas Pereira" × "Ana Souza". Sobrenome a mais ou a menos não conta.
const otherPerson = (prev, next) => { const w = (n) => String(n || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/\s+/).filter(Boolean); const a = w(prev.personal?.name), b = w(next.personal?.name); return a.length > 0 && b.length > 0 && a[0] !== b[0]; };
function frDiff(prev, next) {
  const key = (e) => `${String(e.company || "").toLowerCase().trim()}|${String(e.role || "").toLowerCase().trim()}`;
  const old = new Set((prev.experience || []).map(key));
  const added = (next.experience || []).filter((e) => !old.has(key(e)));
  const gone = (prev.experience || []).filter((e) => !(next.experience || []).some((x) => key(x) === key(e)));
  const skillsNew = (next.skills || []).length - (prev.skills || []).length;
  const li = (e) => `<li>${esc(e.role || "Cargo")}${e.company ? `, ${esc(e.company)}` : ""}</li>`;
  $("#fr-below").innerHTML = `<div class="fr-diff card" data-step="diff"><h3>Você já tem um perfil. O que faço com este CV?</h3>
    ${added.length ? `<p class="small"><b>Novo neste CV:</b></p><ul class="small">${added.map(li).join("")}</ul>` : `<p class="small">Nenhuma experiência nova neste CV.</p>`}
    ${gone.length ? `<p class="small muted">No perfil, mas não neste CV: ${gone.map((e) => esc(e.role || e.company || "")).join(", ")}.</p>` : ""}
    ${skillsNew > 0 ? `<p class="small muted">${pl(skillsNew, "habilidade nova", "habilidades novas")}.</p>` : ""}
    ${otherPerson(prev, next) ? `<p class="callout warn small">${icon("bulb")}<span>Este CV é de <b>${esc(next.personal.name)}</b>, e o seu perfil é de <b>${esc(prev.personal.name)}</b>. Juntar não troca o seu nome nem o contato, mas pode misturar empregos de outra pessoa.</span></p>` : ""}
    <p class="tiny muted">Juntar mantém o seu perfil como está (resumo, contato, textos que você corrigiu ou traduziu, respostas prontas) e só acrescenta o que é novo neste CV.</p>
    <div class="row"><button class="btn primary" id="fr-merge">Juntar com o meu perfil</button><button class="btn ghost" id="fr-replace">Trocar pelo CV novo</button></div></div>`;
  return new Promise((ok) => {
    $("#fr-merge").onclick = () => { $("#fr-below").innerHTML = ""; ok("merge"); };
    $("#fr-replace").onclick = () => { if (confirm("Trocar o perfil pelo CV novo? O que você contou fora do CV sai. As respostas prontas ficam.")) { $("#fr-below").innerHTML = ""; ok("replace"); } };
  });
}
// Plano: firstRun sobre o índice do feed (versão do navegador). Sem ele, as mesmas contas do Modo Turbo.
async function frPlan(accept) {
  const p = state.profile;
  if (LOCAL) {
    try {
      const [{ firstRun }, ix0] = await Promise.all([import("./firstrun.js"), IXP || null]);
      const ix = ix0 || await fetch("feed/index.json").then((r) => r.json());
      IXP = Promise.resolve(ix);
      const plan = firstRun(p, { ...ix, auto: autoNorm(ix.auto) }, { rawText: FR.read?.text || "", hints: FR.hints || undefined, ext: !MOBILE, answers: p.answers || {}, accept });
      plan.batch ||= plan.firstBatch || [];
      plan.stats ||= {}; plan.stats.matched ??= plan.stats.found ?? 0;
      window.__sw.plan = plan; // para os testes: a mesma fonte dos números da tela
      return plan;
    } catch (e) { console.warn("firstRun:", e); }
  }
  const roles = (p.targetRoles?.length ? p.targetRoles : [p.personal?.headline || "Customer Service"]).slice(0, 3);
  const where = homePlaces(p)[0] || "";
  let stats = { matched: 0, readyAfterAll: 0 };
  let batch = [];
  try {
    const r = await turboScan(roles, where);
    const ready = r.lanes.filter((l) => ["ready", "ext"].includes(l.lane)).length;
    stats = { matched: r.jobs.length, readyAfterAll: ready, readyNow: ready };
    batch = r.jobs.slice(0, 10).map((j) => ({ id: j.external_id, title: j.title, company: j.company, score: j.match_score, lane: laneJob(j).lane }));
  } catch { /* sem vagas: segue com zero */ }
  const A = p.answers || {};
  const yn = [{ value: true, label: "Sim" }, { value: false, label: "Não" }];
  const vis = p.ireland?.visaStatus || FR.hints?.visa?.value || null;
  const questions = [
    { key: "visa", kind: "visa", label: "Qual é o seu visto?", help: "Muda a frase de permissão no CV e quais vagas aparecem.", options: VISA.map(([value, label, hint]) => ({ value, label, hint })), prefill: vis, evidence: FR.hints?.visa?.evidence ? `No seu CV: “${FR.hints.visa.evidence}”` : null },
    { key: "consent_privacy", kind: "consent", label: "Posso aceitar o aviso de privacidade da empresa e confirmar que suas informações são verdadeiras?", help: "Quase todo formulário pede isso.", options: yn },
    { key: "declarations", kind: "consent", label: "Você não tem parentes na empresa, não ocupa cargo público e não tem cláusula de não concorrência?", help: "Se algum for verdade, responda Não.", options: yn },
  ].filter((q) => !(q.key in A) || q.key === "visa");
  return { stats, batch, questions, fields: {}, terms: roles, scarcity: null };
}
// Campos para conferir: dedução fraca (conf < 0,7), leitura por foto ou CV sem contato.
function conferItems() {
  const p = state.profile, f = FR.plan?.fields || {}, out = new Map();
  const add = (path, label, why) => { if (!out.has(path)) out.set(path, { path, label, why, value: getPath(p, path) || "" }); };
  const LABEL = { "personal.name": "Nome", "personal.email": "E-mail", "personal.phone": "Telefone", "personal.location": "Cidade" };
  for (const [k, path] of [["name", "personal.name"], ["email", "personal.email"], ["phone", "personal.phone"]]) {
    const x = f[k]; if (x && x.value && x.conf < 0.7) add(path, LABEL[path], x.why || "");
  }
  for (const path of FR.read?.confirm || []) if (LABEL[path]) add(path, LABEL[path], FR.read.ocr ? "Lido por foto: confira." : "");
  if (!p.personal?.name || /curriculum|vitae|resume|curr[ií]culo/i.test(p.personal.name)) add("personal.name", "Nome", "Não achei o seu nome no CV.");
  if (!p.personal?.email) add("personal.email", "E-mail", "Não achei e-mail no CV. As empresas respondem por ele.");
  if (!p.personal?.phone) add("personal.phone", "Telefone", "Não achei telefone no CV. De preferência irlandês (+353).");
  return [...out.values()];
}
function frNext() {
  if (FR.confira?.length) return frConfira();
  const q = FR.questions?.[FR.qi];
  if (q) return frQuestion(q);
  if (location.hash === "#/pronto") route(); else location.hash = "#/pronto";
}
function frConfira() {
  const items = FR.confira;
  app.innerHTML = frShell("confira", `<span class="eyebrow">Quase lá</span><h1 class="fr-h">Confira ${items.length === 1 ? "uma coisa" : `${items.length} coisas`}.</h1>
    <p class="sub">${FR.read?.ocr ? "Lemos o seu CV por foto. Confira o que é fácil de errar." : items.every((x) => !x.value) ? "Não achei isto no seu CV. As empresas usam para responder você." : "Não ficou claro no seu CV. Confira antes de seguir."}</p>
    <form id="fr-confira" class="stack">${items.map((x) => `<div><label>${x.label}</label><input data-f="${x.path}" value="${esc(x.value)}" ${x.path.endsWith("email") ? 'type="email"' : x.path.endsWith("phone") ? 'type="tel" placeholder="+353 8x xxx xxxx"' : ""}>${x.why ? `<p class="tiny muted">${esc(x.why)}</p>` : ""}</div>`).join("")}
    <div class="row"><button class="btn primary lg" id="fr-ok">Tudo certo ${icon("arrow")}</button></div></form>`);
  linkLabels(app);
  $("#fr-confira").onsubmit = (e) => {
    e.preventDefault();
    busy($("#fr-ok"), async () => {
      for (const inp of $$("[data-f]")) setPath(state.profile, inp.dataset.f, inp.value.trim());
      await saveProfile(); FR.confira = []; frNext();
    });
  };
}
// Evidência longa: só o trecho em volta do visto ("No seu CV: “…now on Stamp 1G.”").
function evShort(t) {
  t = String(t || ""); if (t.length <= 150) return t;
  const body = t.replace(/^O seu CV diz\s*/i, "").replace(/^["“]|["”]$/g, "");
  const i = body.search(/stamp|visto|visa|passaport|passport|citizen|cidadan|estudante|student/i);
  const a = Math.max(0, i - 50), snip = i < 0 ? body.slice(0, 110) : body.slice(a, i + 70);
  return `No seu CV: “${a > 0 ? "…" : ""}${snip.trim()}${a + snip.length < body.length ? "…" : ""}”`;
}
const VISA_SHORT = Object.fromEntries(VISA.map(([k, l]) => [k, l.replace(/\s*\(.*\)$/, "")]));
function frQuestion(q) {
  const n = FR.questions.length, i = FR.qi;
  const opts = q.options || (q.kind === "visa" ? VISA.map(([value, label, hint]) => ({ value, label, hint })) : null);
  const pre = q.kind === "consent" ? null : q.prefill;
  const unlock = q.unlocks > 0 ? `<p class="fr-unlock">${icon("bolt")} Libera mais ${pl(q.unlocks, "vaga")} para envio</p>` : "";
  const scarce = q.key === "near" && FR.plan.scarcity?.message ? `<p class="fr-scarce callout">${icon("target")}<span>${esc(FR.plan.scarcity.message)}</span></p>` : "";
  const body = opts
    ? `${pre != null && q.kind === "visa" ? `<button class="btn primary lg fr-yes fro pre" data-v='${esc(JSON.stringify(pre))}'>${icon("check")} Sim, ${esc(VISA_SHORT[pre] || opts.find((o) => o.value === pre)?.label || pre)}</button><p class="tiny muted" style="margin:14px 0 6px">Não é esse? Escolha:</p>` : ""}
       <div class="fr-opts ${q.kind === "visa" ? "grid2" : ""}">${opts.filter((o) => !(q.kind === "visa" && o.value === pre)).map((o) => `<button class="fro ${o.value === pre ? "pre" : ""}" data-v='${esc(JSON.stringify(o.value))}'><b>${esc(o.label)}</b>${o.hint ? `<span>${esc(o.hint)}</span>` : ""}</button>`).join("")}</div>`
    : `<div class="row"><input id="fr-num" inputmode="${q.kind === "salary" ? "numeric" : "text"}" style="flex:1" placeholder="${q.kind === "salary" ? "Ex.: 14" : ""}"><button class="btn primary" id="fr-next">Continuar</button></div>`;
  app.innerHTML = frShell("q", `<div class="frq" data-q="${esc(q.key)}"><span class="eyebrow">Pergunta ${i + 1} de ${n}</span><h1 class="fr-h">${esc(q.label)}</h1>
    ${q.help ? `<p class="sub">${esc(q.help)}</p>` : ""}${q.evidence ? `<p class="frq-ev">${icon("file")} ${esc(evShort(q.evidence))}</p>` : ""}${scarce}${body}${unlock}
    <div class="row fr-foot">${i ? `<button class="btn ghost sm" id="fr-back">${icon("back")} Voltar</button>` : ""}<span class="spacer"></span>${i && n - i > 1 ? `<button class="linkbtn" id="fr-later">Ver minhas vagas agora</button>` : ""}${q.kind !== "consent" && q.key !== "visa" ? `<button class="linkbtn" id="fr-skip">Responder depois</button>` : q.kind === "consent" ? `<span class="tiny muted">Você pode mudar em Meu perfil › Respostas.</span>` : ""}</div></div>`);
  $("#fr-count").textContent = `${i + 1}/${n}`;
  const go = (v) => busy(null, async () => { await frAnswer(q, v); FR.qi++; frNext(); });
  $$(".fro").forEach((b) => (b.onclick = () => go(JSON.parse(b.dataset.v))));
  if ($("#fr-next")) { const sub = () => { const v = $("#fr-num").value.trim(); if (v) go(q.kind === "salary" ? Number(v.replace(/[^\d.]/g, "")) || v : v); }; $("#fr-next").onclick = sub; $("#fr-num").onkeydown = (e) => e.key === "Enter" && sub(); $("#fr-num").focus(); }
  if ($("#fr-skip")) $("#fr-skip").onclick = () => { FR.qi++; frNext(); };
  if ($("#fr-later")) $("#fr-later").onclick = () => { FR.qi = FR.questions.length; frNext(); };
  if ($("#fr-back")) $("#fr-back").onclick = () => { FR.qi--; frNext(); };
}
async function frAnswer(q, v) {
  const p = state.profile; p.answers ??= {};
  if (q.key === "visa") {
    p.answers.visa = v;
    for (const [k, x] of Object.entries(OC.VISA_DEFAULTS?.[v] || {})) if (p.answers[k] === undefined) p.answers[k] = x;
    p.ireland = { ...p.ireland, visaStatus: v === "irish" ? "eu" : v };
  } else if (q.key === "near") {
    if (v === true || v === "true") {
      p.ireland = { ...p.ireland, counties: [...new Set([...(p.ireland?.counties || []), ...(FR.plan.fields?.near?.value || FR.plan.scarcity?.nearCounties || [])])] };
      FR.accept = { near: true };
    }
  } else if (q.kind === "salary") {
    const unit = q.unit || q.options?.[0]?.unit || (Number(v) < 200 ? "hour" : "year");
    p.answers[unit === "hour" ? "salary_hour" : "salary_year"] = v;
  } else if (q.kind === "consent" || q.kind === "yesno") p.answers[q.key] = v === true || v === "true";
  else p.answers[q.key] = v;
  for (const k of q.writes || []) if (p.answers[k] === undefined && k === q.key) p.answers[k] = v;
  p.answers.updated_at = new Date().toISOString();
  await saveProfile();
}

// ---------- momento mágico ----------
async function viewMagic() {
  document.body.classList.remove("is-landing");
  const p = state.profile = await api("/api/profile");
  if (profileEmpty(p)) { location.hash = "#/start"; return; }
  app.innerHTML = frShell("pronto", `<div id="fr-magic" class="fr-magic"><div class="skeleton" style="width:70%;height:44px"></div><div class="skeleton" style="width:45%"></div></div>`);
  FR.plan = await frPlan(FR.accept);
  await rankReady(); if (PREFS?.keepPlan(p, FR.plan)) saveProfile().catch(() => {}); // Pronto = Turbo = Início (QA-01)
  localStorage.setItem(onboardKey(), "1");
  // "Prontas" = com as respostas que a pessoa já deu (o plano é refeito agora). O que depende de pergunta pulada
  // aparece à parte, com o convite para responder.
  const s = FR.plan.stats || {}, ready = s.ready ?? s.readyAfterAll ?? 0, matched = s.matched || 0;
  const pending = (FR.plan.questions || []).filter((q) => q.unlocks > 0), later = Math.max(0, (s.readyAfterAll ?? ready) - ready);
  const first = firstName();
  const ext = EXT.on && EXT.queue && !MOBILE;
  const guest = Boolean(state.me?.guest);
  const box = $("#fr-magic"); if (!box) return;
  box.innerHTML = `<span class="eyebrow">${icon("sparkle")} Pronto${first ? `, ${esc(first)}` : ""}</span>
    <h1 class="fr-big">${matched ? `<b data-n="matched">${matched}</b> ${matched === 1 ? "vaga combina" : "vagas combinam"} com você.` : `<span data-n="matched" hidden>0</span>Seu perfil está pronto.`}</h1>
    <p class="fr-sub">${ready ? `<b data-n="ready">${ready}</b> ${ready === 1 ? "sai" : "saem"} pelo StampWise: o formulário é preenchido e enviado com um CV feito para cada vaga.${MOBILE ? " O envio roda no computador, com a extensão do Chrome." : ext ? "" : " Falta só a extensão do Chrome."}` : `<span data-n="ready" hidden>0</span>Nenhuma sai sozinha hoje. Você recebe o CV pronto e envia pelo site da empresa.`}${s.assist ? ` ${ready ? "Outras" : "Mas"} <b>${s.assist}</b> ${s.assist === 1 ? "sai preenchida" : "saem preenchidas"} para você: você confere e clica em Enviar.` : ""}</p>
    ${later && pending.length ? `<p class="fr-unlock">${icon("bolt")} Responda ${pl(pending.length, "pergunta")} e libere mais ${pl(later, "vaga")}. <button class="linkbtn" id="fr-answer">Responder agora</button></p>` : ""}
    ${FR.plan.scarcity?.message ? `<p class="callout fr-scarce">${icon("target")}<span>${esc(FR.plan.scarcity.message)}</span></p>` : ""}
    <div id="fr-cv" class="fr-cv"><div class="fr-cvload"><span class="spin"></span> Preparando o seu primeiro CV sob medida…</div></div>
    <div class="fr-acts" id="fr-acts"></div>
    ${guest ? `<div class="fr-guest"><p class="small">${icon("lock")} Seus dados estão só neste navegador.</p><div class="row"><button class="btn sm" id="fr-save">Guardar com senha</button><button class="linkbtn danger" id="fr-wipe">Apagar tudo deste navegador</button></div></div>` : ""}`;
  if ($("#fr-save")) $("#fr-save").onclick = () => { localStorage.setItem("jp-started", "1"); goAuth("register"); };
  if ($("#fr-answer")) $("#fr-answer").onclick = () => { FR.questions = pending; FR.qi = 0; FR.confira = []; frNext(); };
  if ($("#fr-wipe")) $("#fr-wipe").onclick = () => { if (confirm("Apagar seu perfil e tudo o que fez neste navegador? Não dá para desfazer.")) { local.wipe(); state.me = null; state.profile = null; FR = {}; location.hash = ""; renderLanding(); toast("Tudo apagado deste navegador."); } };
  // 1º CV: o melhor da vaga que sai em 1 clique, preparado sozinho só uma vez.
  let got = null;
  try { got = await frFirstCv(FR.plan); } catch (e) { if (e?.upgrade) { $("#fr-cv").innerHTML = ""; return showUpgrade(e.message); } console.warn(e); }
  // A pessoa saiu da tela antes do CV terminar: o Início (ou Candidaturas) se atualiza com ele (QA-17).
  const cvBox = $("#fr-cv"); if (!cvBox) { if (got && /^#\/(dashboard|pipeline)?$/.test(location.hash || "#/")) route(); return; }
  if (!got) { cvBox.innerHTML = `<p class="small muted">Ainda não achei uma vaga boa para o primeiro CV. Abra a busca e escolha uma.</p>`; frActs(null); return; }
  mark("sw:cv");
  const { a, job } = got;
  cvBox.innerHTML = `<button class="fr-cvcard" data-open-app="${a.id}"><span class="ring-mini">${job.match_score || "–"}</span><span><small>${a.cv_data?.needs_fix ? "Seu primeiro CV: falta passar uns pontos para o inglês" : "Seu primeiro CV, feito para esta vaga"}</small><b>${esc(job.title)}</b><em>${esc([job.company, job.location].filter(Boolean).join(" · "))}</em></span>${icon("arrow")}</button>`;
  cvBox.querySelector("[data-open-app]").onclick = () => openApplication(a.id);
  // O plano não contou nenhuma pronta, mas esta vaga sai pelo StampWise: a frase acompanha o botão.
  if (!ready && oneClick(job) && $(".fr-sub")) $(".fr-sub").innerHTML = `<span data-n="ready" hidden>0</span>Esta vaga sai pelo StampWise: o formulário é preenchido e enviado com o CV feito para ela.${MOBILE ? " O envio roda no computador, com a extensão do Chrome." : EXT.on ? "" : " Falta só a extensão do Chrome."}`;
  frActs(got);
}
async function frFirstCv(plan) {
  const firstKey = `jp-firstcv:${state.me?.email || "guest"}`;
  const p = state.profile;
  const terms = (plan.terms?.length ? plan.terms : p.targetRoles || []).slice(0, 3);
  if (!terms.length) return null;
  const where = plan.fields?.county?.value || homePlaces(p)[0] || "";
  const prevId = +localStorage.getItem(firstKey);
  if (prevId) {
    const a = await api(`/api/applications/${prevId}`).catch(() => null);
    if (a) return { a, job: a.job };
  }
  const r = await turboScan(terms, where);
  const byExt = new Map(r.jobs.map((j) => [String(j.external_id), j]));
  const fromBatch = (plan.batch || []).map((b) => byExt.get(String(b.id))).filter(Boolean);
  const lane = (j) => laneJob(j).lane;
  const job = fromBatch.find((j) => ["ready", "ext"].includes(lane(j))) || r.jobs.find((j) => ["ready", "ext"].includes(lane(j)) && !offField(j)) || fromBatch[0] || r.jobs[0];
  if (!job) return null;
  if (PREFS?.addPlanJob(p, job.external_id)) saveProfile().catch(() => {});
  const a = await api(`/api/jobs/${job.id}/prepare`, { method: "POST" });
  localStorage.setItem(firstKey, String(a.id));
  await refreshMe().catch(() => {});
  return { a: await api(`/api/applications/${a.id}`), job };
}
function frActs(got) {
  const box = $("#fr-acts"); if (!box) return;
  if (got?.a?.cv_data?.needs_fix) return frFixPt(got, box);
  const ext = EXT.on && EXT.queue && !MOBILE;
  const oc = got && oneClick(got.job);
  const p = plan(), more = Math.max(0, Math.min(5, (FR.plan.stats?.readyAfterAll || FR.plan.stats?.matched || 0) - 1));
  const cost = billing() && !state.me.pro ? ` <small>(usa ${more} de ${p.creditsLeft ?? 0} grátis)</small>` : "";
  const terms = needTerms() && got ? `<label class="termsln"><input type="checkbox" id="fr-terms"><span>Aceito os <a href="terms.html" target="_blank">termos de uso</a> e a <a href="privacy.html" target="_blank">privacidade</a>.</span></label>` : "";
  box.innerHTML = `${terms}<div class="row">
    ${got && oc && ext ? `<button class="btn primary lg" id="fr-send">${icon("send")} Enviar este CV</button>` : ""}
    ${got && oc && !ext && !MOBILE ? `<a class="btn primary lg" id="fr-ext" href="#/help">${icon("download")} Instalar a extensão e enviar</a>` : ""}
    ${got && MOBILE ? `<button class="btn primary lg" id="fr-share">${icon("send")} Compartilhar o PDF</button>` : ""}
    ${got ? `<button class="btn ${oc && (ext || !MOBILE) || MOBILE ? "" : "primary"} lg" id="fr-open">${icon("eye")} Ver o CV</button>` : ""}
    </div><div class="row fr-more">
    ${more > 0 && got ? `<button class="btn ghost" id="fr-more">${icon("bolt")} Preparar mais ${more}${cost}</button>` : ""}
    <a class="btn ghost" id="fr-turbo" href="#/${MOBILE ? "search" : "turbo"}">${icon(MOBILE ? "search" : "bolt")} ${MOBILE ? "Ver as vagas" : "Abrir o Modo Turbo"}</a></div>`;
  const okTerms = () => { if (!$("#fr-terms") || $("#fr-terms").checked) { if ($("#fr-terms")) localStorage.setItem(TERMS_KEY, new Date().toISOString()); return true; } toast("Marque o aceite dos termos para continuar."); $("#fr-terms").focus(); return false; };
  if ($("#fr-send")) $("#fr-send").onclick = (e) => { if (okTerms()) busy(e.currentTarget, () => sendApp(got.a)); };
  if ($("#fr-open")) $("#fr-open").onclick = () => openApplication(got.a.id);
  if ($("#fr-share")) $("#fr-share").onclick = (e) => { if (okTerms()) busy(e.currentTarget, () => frSharePdf(got.a)); };
  if ($("#fr-more")) $("#fr-more").onclick = (e) => {
    if (cost && !confirm(`Preparar mais ${more} CVs usa ${more} das suas candidaturas grátis. Continuar?`)) return;
    const btn = e.currentTarget; let n = 0;
    busy(btn, async () => {
      const r = await turboScan((FR.plan.terms || state.profile.targetRoles || []).slice(0, 3), FR.plan.fields?.county?.value || homePlaces(state.profile)[0] || "");
      const pick = PREFS.spreadPick(r.jobs.filter((j) => !j.application && !offField(j)).sort((x, y) => (["ready", "ext"].includes(laneJob(y).lane) ? 1 : 0) - (["ready", "ext"].includes(laneJob(x).lane) ? 1 : 0)), r.jobs.filter((j) => j.application)).slice(0, more);
      for (const j of pick) { try { await api(`/api/jobs/${j.id}/prepare`, { method: "POST" }); n++; btn.innerHTML = `<span class="spin"></span> ${n}/${pick.length}`; } catch (x) { if (x?.upgrade) { showUpgrade(x.message); break; } } }
      await refreshMe().catch(() => {});
      toast(`${pl(n, "CV pronto", "CVs prontos")}. Estão em Candidaturas.`, false, { action: "Ver", onAction: () => (location.hash = "#/pipeline") });
    }).then(() => { if (n && btn.isConnected) btn.outerHTML = `<a class="btn" href="#/pipeline">${icon("check")} ${pl(n, "pronta", "prontas")} · Ver candidaturas</a>`; });
  };
}
// 1º CV com pontos em português (QA-12): rascunho em inglês na própria tela "Pronto" (public/sem-cv.js).
function frFixPt(got, box) { return Promise.all([import("./sem-cv.js"), cvEngine()]).then(([m, E]) => m.frFixPt(got, box, { $, api, busy, toast, fail, openApplication, frActs, E, state, saveProfile, pl })); }
async function frSharePdf(a) {
  const [E] = await Promise.all([cvEngine(), pdfReady()]);
  const g = E.qualityGate({ profile: state.profile || {}, job: a.job, cv: a.cv_data, letter: null });
  if (g.blockers.some((x) => PDF_STOP.includes(x.code)) || hasPortuguese(cvPrinted(a.cv_data))) { toast("Antes de compartilhar, corrija o CV: veja o aviso.", true); return openApplication(a.id); }
  const file = new File([cvPdfBytes(a.cv_data, state.profile || {})], pdfName(state.profile?.personal?.name, "CV"), { type: "application/pdf" });
  const sh = await shareP;
  const how = sh?.sendFile ? await sh.sendFile(file, { title: a.job?.title || "CV" }) : (download(file.name, file, "application/pdf"), "downloaded");
  if (how === "downloaded") toast("PDF baixado.");
}
// Modo servidor sem conta: lê e mostra a prévia aqui; nada sobe antes do cadastro.
async function frServerPreview() {
  document.body.classList.remove("is-landing");
  document.body.classList.add("is-flow");
  app.innerHTML = frStepsHtml();
  FR.busy = true;
  try {
    frStep("open", "on", esc(FR.file.name));
    let r;
    try { r = await readCvText(FR.file, (ev) => { if (ev.step === "pages") frStep("open", "on", `${KIND_PT[ev.kind] || "Arquivo"} com ${pl(ev.pages, "página")}`); }); }
    catch (e) { return frError("open", e); }
    const sh = await shareP;
    if (r.upload) {
      await sh?.keep?.(FR.file).catch(() => {});
      frStep("open", "done", "Guardado neste navegador");
    } else {
      mark("sw:read");
      frStep("open", "done", `${KIND_PT[r.kind] || "Arquivo"}${r.pages ? ` com ${pl(r.pages, "página")}` : ""}`);
      frStep("profile", "on");
      const { heuristicImport } = await import("./heuristic.js");
      const p = heuristicImport(r.text);
      FR.preview = p;
      sessionStorage.setItem("sw-pending-cv", r.text);
      frStep("profile", "done", `${p.personal?.name ? `${esc(p.personal.name)}: ` : ""}${pl(p.experience?.length || 0, "experiência")}, ${pl(p.skills?.length || 0, "habilidade")}`);
      mark("sw:profile");
    }
    $("#fr-below").innerHTML = `<div class="card fr-gate"><h3>Crie sua conta para ver as vagas e o seu CV.</h3><p class="small muted">Nada foi enviado ainda. O seu CV só vai para o servidor depois do cadastro.</p><button class="btn primary lg" id="fr-signup">Criar conta ${icon("arrow")}</button></div>`;
    $("#fr-signup").onclick = () => { document.body.classList.remove("is-flow"); goAuth("register"); setTimeout(() => {
      const n = $("#au-name"), m = $('[data-form="register"] [name=email]');
      if (n && !n.value && FR.preview?.personal?.name) n.value = FR.preview.personal.name;
      if (m && !m.value && FR.preview?.personal?.email) m.value = FR.preview.personal.email;
    }, 350); };
  } finally { FR.busy = false; }
}

// ---------- perfil (salva sozinho) ----------
const getPath = (o, p) => p.split(".").reduce((a, k) => a?.[k], o);
function setPath(o, p, v) { const ks = p.split("."); const last = ks.pop(); ks.reduce((a, k) => (a[k] ??= /^\d+$/.test(k) ? [] : {}), o)[last] = v; }
const field = (label, path, type = "text", ph = "", hint = "") => `<div><label>${label}${hint ? ` <span class="opt">${hint}</span>` : ""}</label>${type === "textarea"
  ? `<textarea data-bind="${path}" placeholder="${esc(ph)}">${esc(getPath(state.profile, path) || "")}</textarea>`
  : `<input type="${type}" data-bind="${path}" value="${esc(getPath(state.profile, path) || "")}" placeholder="${esc(ph)}">`}</div>`;
const lines = (label, path, ph = "", hint = "") => `<div><label>${label}${hint ? ` <span class="opt">${hint}</span>` : ""}</label><textarea data-lines="${path}" rows="4" placeholder="${esc(ph)}">${esc((getPath(state.profile, path) || []).join("\n"))}</textarea></div>`;
const chips = (label, path, ph, objKey = null, hint = "") => `<div><label>${label}${hint ? ` <span class="opt">${hint}</span>` : ""}</label><div class="chips" data-chips="${path}" data-key="${objKey || ""}">
  ${(getPath(state.profile, path) || []).map((v, i) => `<span>${esc(objKey ? v[objKey] : v)}<button type="button" data-rm="${i}" aria-label="Remover ${esc(objKey ? v[objKey] : v)}">×</button></span>`).join("")}
  <input placeholder="${esc(ph)}" enterkeyhint="done"></div></div>`;

let saveT = null;
function markSaved(s) { const el = $("#saved"); if (el) { el.className = "saved" + (s === "ok" ? " on" : ""); el.innerHTML = s === "ok" ? `${icon("check")} Salvo` : s === "err" ? "Não salvou. Verifique a conexão." : "Salvando…"; } if ($("#saveprof")) $("#saveprof").hidden = s === "ok"; }
function queueSave() { clearTimeout(saveT); markSaved("busy"); saveT = setTimeout(flushSave, 700); }
async function flushSave() {
  if (!saveT) return; clearTimeout(saveT); saveT = null;
  try { await saveProfile(); markSaved("ok"); } catch { markSaved("err"); }
}
async function saveProfile() {
  const p = state.profile;
  if (p.languages_txt) p.languages = p.languages_txt.map((l) => { const [name, level = ""] = l.split(/\s+[–-]\s+/); return { name, level }; });
  const { languages_txt, ...clean } = p;
  await api("/api/profile", { method: "PUT", body: clean });
}

async function viewProfile(tab = "base", reload = false) {
  if (reload || !state.profile) state.profile = await api("/api/profile");
  const p = state.profile;
  p.languages_txt ??= (p.languages || []).map((l) => (typeof l === "string" ? l : [l.name, l.level].filter(Boolean).join(" – ")));
  const st = strength(p);
  // Uma nota só para o perfil: a da avaliação do CV (review.js). O que falta preencher vira lista de dicas.
  const E0 = await cvEngine();
  const score = profileScore(E0, p);
  const tabs = [["base", "Dados e Irlanda"], ["exp", `Experiências (${p.experience.length})`], ["bank", `Fora do CV (${p.knowledgeBank.length})`], ["edu", "Formação"], ["review", "Nota do perfil"], ["answers", `Respostas (${ANS_KEYS.filter((k) => answersOf(p)[k] !== undefined && answersOf(p)[k] !== "").length}/${ANS_KEYS.length})`], ["import", "Importar CV"]];
  let body = "";
  if (tab === "base") body = `
    <div class="grid g3">${field("Nome completo", "personal.name")}${field("Título profissional", "personal.headline", "text", "Ex.: Customer Service Representative", "(como você se apresenta)")}${field("Cidade", "personal.location", "text", "Dublin, Ireland")}
    ${field("E-mail", "personal.email", "email")}${field("Telefone", "personal.phone", "tel", "+353 8x xxx xxxx")}${field("LinkedIn", "personal.linkedin", "text", "linkedin.com/in/…", "(opcional)")}</div>
    <div class="grid g2"><div><label>Situação de visto</label><select data-bind="ireland.visaStatus"><option value="">Escolha…</option>${VISA.map(([k, l]) => `<option value="${k}" ${p.ireland.visaStatus === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      ${field("Site ou portfólio", "personal.website", "text", "", "(opcional)")}</div>
    ${p.ireland.visaStatus === "stamp2" ? `<div class="callout">${icon("bulb")}<div>Stamp 2: até 20h/semana nas aulas e 40h nas férias (junho a setembro e 15/dez a 15/jan). Vagas part-time sobem no encaixe e as de tempo integral descem, com um aviso para você confirmar as horas.</div></div>` : ""}
    ${p.ireland.visaStatus === "stamp3" ? `<div class="callout warn">${icon("bulb")}<div><b>Stamp 3 não permite trabalhar na Irlanda.</b> Se o seu parceiro ou parceira tem Critical Skills Employment Permit, você pode pedir o Stamp 1G, que libera o trabalho sem permit. Confira no site do ISD (irishimmigration.ie) antes de se candidatar. Sem uma permissão, o CV não leva linha de visto e as vagas que exigem permissão ficam com encaixe baixo.</div></div>` : ""}
    ${p.ireland.visaStatus === "needs_sponsorship" ? `<div class="callout warn">${icon("bulb")}<div>Vagas que pedem “right to work” ficam com encaixe baixo. Foque em profissões da Critical Skills Occupations List (TI, engenharia, saúde, finanças).</div></div>` : ""}
    <div class="grid g2">${chips("Vagas que você procura", "targetRoles", "Ex.: Customer Service e Enter")}${chips("Onde", "ireland.counties", "Dublin, Cork, Remote… e Enter")}</div>
    ${field("Resumo profissional", "summary", "textarea", "3 ou 4 linhas: quem você é, sua experiência principal e o que busca. Em inglês.", "(o StampWise adapta para cada vaga)")}
    ${chips("Competências", "skills", "Ex.: Zendesk, Excel, HACCP, atendimento… e Enter", "name", "(ferramentas e habilidades)")}
    <div class="grid g2">${lines("Idiomas", "languages_txt", "English – C1\nPortuguese – Native", "(um por linha)")}${lines("Certificados e cursos", "certifications", "Manual Handling (2024)\nSafe Pass", "(um por linha)")}</div>`;
  if (tab === "exp") body = `<div class="callout">${icon("bulb")}<div>Cada experiência tem dois campos: <b>o que está no seu CV</b> e <b>o que você também fez e nunca colocou</b>. Para cada vaga, o StampWise escolhe o que é relevante. Nada é inventado.</div></div>
    ${p.experience.map((e, i) => `<div class="repeat"><div class="rh"><span class="eyebrow">Experiência ${i + 1}</span><span class="spacer"></span><button class="btn ghost sm danger" data-del="experience.${i}">${icon("trash")} Remover</button></div>
      <div class="grid g3">${field("Cargo", `experience.${i}.role`, "text", "Ex.: Barista")}${field("Empresa", `experience.${i}.company`)}${field("Cidade", `experience.${i}.location`)}
      ${field("Início", `experience.${i}.start`, "text", "Mar 2022")}${field("Fim", `experience.${i}.end`, "text", "Present (se ainda trabalha)")}${chips("Ferramentas usadas", `experience.${i}.tech`, "Ex.: Excel e Enter")}</div>
      <div class="grid g2">${lines("O que está no CV", `experience.${i}.bullets`, "Served 200+ customers a day…\nTrained 3 new staff…", "(um por linha, com números se puder)")}${lines("O que mais você fez (fora do CV)", `experience.${i}.hidden`, "Fiz o inventário semanal\nResolvia reclamações de clientes", "(pode escrever em português)")}</div></div>`).join("")}
    ${p.experience.length ? "" : empty("briefcase", "Nenhuma experiência ainda", "Inclua trabalhos no Brasil também: atendimento, vendas, estágio, freela. Tudo conta.")}
    <button class="btn" data-add="experience">${icon("plus")} Adicionar experiência</button>`;
  if (tab === "edu") body = `<h3>Formação</h3>${p.education.map((e, i) => `<div class="repeat"><div class="grid g4">${field("Curso", `education.${i}.degree`, "text", "BSc Business / QQI Level 5")}${field("Instituição", `education.${i}.school`)}${field("Início", `education.${i}.start`)}${field("Fim", `education.${i}.end`)}</div>
      <div class="row end"><button class="btn ghost sm danger" data-del="education.${i}">${icon("trash")} Remover</button></div></div>`).join("")}
    <button class="btn" data-add="education">${icon("plus")} Adicionar formação</button>
    <h3 style="margin-top:26px">Projetos <span class="opt muted" style="font-weight:400">(opcional)</span></h3>${p.projects.map((e, i) => `<div class="repeat"><div class="grid g2">${field("Nome", `projects.${i}.name`)}${field("Link", `projects.${i}.link`)}</div>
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
    const E = await cvEngine();
    if (LOCAL && state.market === undefined) state.market = await fetch("feed/market.json").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    rev = E.reviewCV({ profile: p, market: state.market || undefined });
    state.review = { E, rev };
    body = reviewHtml(rev);
  }
  if (tab === "answers") body = `<div class="callout">${icon("bolt")}<div>Responda uma vez. O StampWise usa estas respostas para <b>enviar sozinho</b> as candidaturas de formulário no Modo Turbo. Nada é inventado: se uma vaga perguntar algo que não está aqui, ela espera você.</div></div>
    <p class="small" style="margin:14px 0 0">Visto: <b>${esc(VISA.find(([k]) => k === p.ireland?.visaStatus)?.[1] || "não informado")}</b> · <a href="#/profile/base">mudar</a></p>
    ${suggestCard()}
    ${ansForm()}
    <p class="tiny muted" style="margin-top:18px">Sempre automáticos: perguntas de diversidade (gênero, etnia, deficiência…) = “prefiro não informar”; receber novidades ou marketing da empresa = “não”.</p>`;
  if (tab === "import") body = `<p style="margin-top:0">Lemos seu CV e preenchemos contato, resumo, experiências, formação e idiomas. Depois é só revisar. O que você já preencheu não é apagado.</p>
    <div class="row" style="margin-bottom:14px"><label class="btn primary" style="margin:0">${icon("upload")} Enviar CV (PDF ou .txt)<input type="file" id="cvfile" accept="${esc(ACCEPT)}" hidden></label>
      <span class="muted small">ou arraste o arquivo para esta página, ou cole o texto abaixo</span><span class="spacer"></span><button class="btn" id="sample">${icon("eye")} Usar perfil de exemplo</button></div>
    <textarea id="cvtext" rows="12" placeholder="Cole aqui o texto do CV…"></textarea><div class="row" style="margin-top:12px"><button class="btn primary" id="doimport">Ler texto e preencher perfil</button></div>`;

  layout("profile", `<div class="pagehead"><div><span class="eyebrow">Meu perfil</span><h1 style="margin-top:6px">Tudo o que você sabe, num lugar só.</h1>
      <p class="sub">A base de todos os seus currículos. Salva sozinho enquanto você escreve.</p></div>
    <div class="row"><span id="saved" class="saved on">${icon("check")} Salvo</span><button class="btn sm" id="saveprof" hidden>Salvar agora</button></div></div>
  ${tab === "review" ? "" : `<div class="card pscore"><div class="strength"><div class="big">${score}</div><div><div class="row"><b>Nota do perfil</b><span class="tiny muted">de 100</span><span class="spacer"></span><a class="small" href="#/profile/review">Ver detalhes</a></div>
    <div class="meter"><i style="width:${score}%"></i></div>
    ${st.tips.length ? `<ul class="tips">${st.tips.slice(0, 3).map((t) => `<li>${icon("plus")}<a href="#/profile/${t.tab}">${t.text}</a></li>`).join("")}</ul>` : `<p class="small muted" style="margin:0">Perfil completo. O encaixe com cada vaga aparece na lista de vagas.</p>`}</div></div></div>`}
  <div class="tabs">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? "on" : ""}">${l}</button>`).join("")}</div><div class="card" id="pform">${body}</div>`);
  // Pontos em português no perfil: aviso com o rascunho em inglês (o CV sai todo em inglês).
  cvEngine().then((E) => {
    const n = E.draftEnglishBullets?.(p)?.length;
    if (!n || !$("#pform") || $("#ptwarn")) return;
    $(".tabs").insertAdjacentHTML("beforebegin", `<div class="callout warn" id="ptwarn">${icon("alert")}<div><b>${pl(n, "ponto do perfil está", "pontos do perfil estão")} em português.</b> O CV sai em inglês: aceite a versão em inglês de cada um ou deixe de fora.
      <div style="margin-top:8px"><button type="button" class="btn sm primary" data-ptdraft>${icon("edit")} Ver rascunho em inglês</button></div></div></div>`);
  }).catch(() => {});

  const form = $("#pform");
  form.addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset.bind) { setPath(p, t.dataset.bind, t.value); queueSave(); }
    if (t.dataset.lines) { setPath(p, t.dataset.lines, t.value.split("\n").map((x) => x.trim()).filter(Boolean)); queueSave(); }
  });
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
    const rm = b.dataset.rm, del = b.dataset.del, add = b.dataset.add;
    if (rm !== undefined) {
      const arr = getPath(p, b.closest("[data-chips]").dataset.chips), [gone] = arr.splice(+rm, 1); queueSave(); viewProfile(tab);
      toast(`Removido: ${typeof gone === "string" ? gone : Object.values(gone || {})[0] || ""}`, false, { action: "Desfazer", onAction: () => { arr.splice(+rm, 0, gone); queueSave(); viewProfile(tab); } });
    }
    if (del && confirm("Remover este item?")) { const ks = del.split("."); const i = +ks.pop(); getPath(p, ks.join(".")).splice(i, 1); queueSave(); viewProfile(tab); }
    if (add) {
      const blank = { experience: { role: "", company: "", location: "", start: "", end: "", bullets: [], hidden: [], tech: [] }, education: { degree: "", school: "", start: "", end: "" }, projects: { name: "", link: "", description: "", tech: [] }, knowledgeBank: { text: "", tags: [] } }[add];
      p[add].push(blank); queueSave(); viewProfile(tab).then(() => { const reps = $$("#pform .repeat"); reps[reps.length - 1]?.scrollIntoView({ behavior: "smooth", block: "center" }); reps[reps.length - 1]?.querySelector("input, textarea")?.focus(); });
    }
  });
  $$("[data-tab]").forEach((b) => (b.onclick = async () => { await flushSave(); history.replaceState(null, "", `#/profile/${b.dataset.tab}`); viewProfile(b.dataset.tab); }));
  if (rev) form.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-fix], [data-fixall], [data-choice], [data-prompt], [data-sugg]"); if (!b) return;
    const { E } = state.review;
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
  $("#saveprof").onclick = (e) => busy(e.target, async () => { clearTimeout(saveT); saveT = null; await saveProfile(); markSaved("ok"); toast("Perfil salvo."); });
  const imported = async (r) => { state.profile = r.profile; await saveProfile(); toast("CV lido. Revise e complete as abas."); history.replaceState(null, "", "#/profile"); viewProfile("base"); };
  if ($("#doimport")) $("#doimport").onclick = (e) => busy(e.target, async () => imported(await api("/api/profile/import", { method: "POST", body: { text: $("#cvtext").value } })));
  if ($("#sample")) $("#sample").onclick = async () => { if (await loadSample()) { history.replaceState(null, "", "#/profile"); viewProfile("base"); } };
  const file = $("#cvfile");
  if (file) {
    file.onchange = () => pickFiles(file.files);
  }
}

// ---------- vagas ----------
// Envio pelo StampWise (o mesmo caminho do Turbo: CV da vaga → leitura do formulário → checagem → fila da extensão).
// A etiqueta aparece em toda vaga de formulário que a extensão envia; o botão só quando dá para enviar agora
// (computador com a extensão, respostas prontas e encaixe de 60% ou mais). A checagem de qualidade roda antes de entrar na fila.
// Plataformas com envio automático ligado hoje (o feed diz: { greenhouse, workable }).
// Chave de envio por plataforma, como o app entende: Greenhouse ligado até alguém desligar; Workable só se ligado; o resto, não.
const autoNorm = (a) => new Proxy({}, { get: (_, k) => (k === "greenhouse" ? a?.greenhouse !== false : k === "workable" ? a?.workable === true : k === "smartrecruiters" ? a?.smartrecruiters === true : k === "ashby" ? a?.ashby === true : false) });
const autoOn = (ats) => (ats === "greenhouse" ? turbo.auto?.greenhouse !== false : ats === "workable" ? turbo.auto?.workable === true : false);
const oneClick = (j) => { const ap = j?.apply || {}; return ap.oc === "form" && autoOn(ap.ats) && !ap.mm; };
async function loadFeedAuto() {
  if (turbo.auto) return;
  const info = await (LOCAL ? local.feedInfo() : api("/api/feed-info")).catch(() => null);
  turbo.auto = info?.auto || { greenhouse: true }; turbo.feedV ||= info?.updated_at || "";
}
const canSendNow = (j) => oneClick(j) && !j.application && !MOBILE && EXT.on && EXT.queue && (j.match_score || 0) >= 60 && laneJob(j).lane === "ready";
const ocTag = (j) => (oneClick(j) && !j.application ? `<span class="tag oc" title="${MOBILE ? "O envio automático roda no computador, com a extensão" : "O StampWise preenche e envia o formulário por você"}">${icon("bolt")} envio em 1 clique</span>` : "");
const refusedText = (why) => (why === "already_sent" ? "Esta vaga já foi enviada antes." : why === "company_limit" ? "Você já tem 2 candidaturas nesta empresa no mês." : "Esta vaga já está na fila de envio.");
async function sendOne(id) {
  if (MOBILE) return toast("O envio automático roda no computador, no Chrome com a extensão do StampWise.");
  const a = await api(`/api/jobs/${id}/prepare`, { method: "POST" });
  await refreshMe().catch(() => {});
  return sendApp(a);
}
// Manda para a fila da extensão uma candidatura já preparada (Turbo, lista de vagas e o momento mágico).
async function sendApp(a) {
  if (MOBILE) return toast("O envio automático roda no computador, no Chrome com a extensão do StampWise.");
  const r = await formItem(a);
  if (r.item) {
    const q = await extQ("q-add", { items: [r.item], cap: qCap(), auto: qAuto() });
    if (q?.refused?.length) throw new Error(refusedText(q.refused[0].why));
    if (!$("#modal").hidden) { $("#modal").hidden = true; document.body.style.overflow = ""; }
    return toast("Na fila de envio. A extensão preenche e envia.", false, { action: "Acompanhar", onAction: () => (location.hash = "#/turbo/envios") });
  }
  if (r.missing) { turbo.apps = [a]; turbo.held = { [a.id]: r.missing }; return textsModal(a.id); }
  toast(r.error || "Não deu para enviar esta vaga.", true, { action: "Revisar", onAction: () => openApplication(a.id) });
}
// Versão do navegador: a busca não grava as vagas. "Salvar" guarda a vaga em Vagas salvas (preparar e registrar também guardam).
const isSaved = (j) => !LOCAL || !!j.application || state.savedIds.has(j.id);
const savedBtn = (id) => `<button class="btn sm ghost" data-save="${id}" aria-pressed="true" disabled>${icon("bookmark")} Salva</button>`;
const saveBtn = (j) => (!LOCAL || j.application ? "" : isSaved(j) ? savedBtn(j.id)
  : `<button class="btn sm ghost" data-save="${j.id}" aria-pressed="false">${icon("bookmark")} Salvar</button>`);
async function loadSaved() {
  if (!LOCAL) return;
  try { const [a, b] = await Promise.all([api("/api/jobs?kind=job"), api("/api/jobs?kind=freelance")]); state.savedIds = new Set([...a, ...b].map((j) => j.id)); } catch {}
}
async function saveJob(id, btn) {
  await api(`/api/jobs/${id}/save`, { method: "POST" });
  state.savedIds.add(+id);
  $$(`[data-save="${id}"]`).forEach((b) => { b.outerHTML = savedBtn(id); });
  if (btn?.id === "savejob") btn.outerHTML = `<button class="btn" id="savejob" disabled>${icon("bookmark")} Salva</button>`;
  toast("Vaga salva.", false, { action: "Ver salvas", onAction: () => { closeModal(); location.hash = "#/jobs"; } });
}
// Vagas quase iguais (mesma empresa, cargo e local, ex.: vários postos da Aramark em Dublin) viram um cartão só,
// com "+N parecidas" para abrir as outras. Cada uma continua sendo uma vaga de verdade, com o seu link.
const sameKey = (j) => `${j.company || ""}|${j.title || ""}|${j.location || ""}`.toLowerCase().replace(/\s+/g, " ");
const shownJobs = new Map();
function jobList(jobs, opts = {}) {
  if (PREFS && opts.rank !== false) jobs = PREFS.visibleRanked(jobs, prefOwner(), state.profile, opts.q);
  // Resultado de busca: o cargo digitado vem antes (title_hit da busca, QA-24); a ordem do rank vale dentro de cada grupo.
  if (jobs.some((j) => j.title_hit)) jobs = [...jobs.filter((j) => j.title_hit), ...jobs.filter((j) => !j.title_hit)];
  jobs.forEach((j) => shownJobs.set(j.id, j));
  const groups = new Map();
  for (const j of jobs) { const k = sameKey(j); groups.has(k) ? groups.get(k).push(j) : groups.set(k, [j]); }
  return [...groups.values()].map((g) => g.length === 1 ? jobCard(g[0], opts)
    : jobCard(g[0], opts, `<button type="button" class="btn sm ghost" data-grp="${g[0].id}" aria-expanded="false">+${g.length - 1} parecida${g.length > 2 ? "s" : ""}</button>`)
      + `<div class="jgrp" id="jgrp-${g[0].id}" hidden>${g.slice(1).map((j) => jobCard(j, opts)).join("")}</div>`).join("");
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-grp]"); if (!b) return;
  const box = document.getElementById(`jgrp-${b.dataset.grp}`); if (!box) return;
  box.hidden = !box.hidden; b.setAttribute("aria-expanded", String(!box.hidden));
  b.textContent = box.hidden ? `+${box.children.length} parecida${box.children.length > 1 ? "s" : ""}` : "Esconder parecidas";
});
function jobCard(j, { selectable = true, kind = "job" } = {}, more = "") {
  return `<div class="job" data-id="${j.id}">
      ${selectable && !j.application ? `<label class="selhit"><input type="checkbox" data-sel="${j.id}" ${state.selected.has(j.id) ? "checked" : ""} aria-label="Selecionar ${esc(j.title)}"></label>` : `<span class="nosel"></span>`}
      ${ring(j.match_score)}
      <div style="min-width:0"><div class="t" data-open="${j.id}">${esc(j.title)}</div>
        <div class="c">${esc(j.company || "Empresa não informada")}${j.location ? ` · ${esc(j.location)}` : ""}${j.salary ? ` · ${esc(j.salary)}` : ""}</div>
        <div><span class="fit ${fitClass(j.match_score || 0)}">${fitWord(j.match_score || 0)}</span> ${ocTag(j)}${j.source === "demo" ? `<span class="tag demo">exemplo</span>` : ""}<span class="muted tiny">· ${esc(sourceLabel(j.source))}${j.posted_at ? " · " + ago(j.posted_at) : ""}</span>${RANK?.isNew(j) ? ` <span class="tag gold new">Nova</span>` : ""}</div>
        <div>${visaTag(j.visa_sponsorship)}${j.remote ? `<span class="tag moss">remoto/híbrido</span>` : ""}${(j.match_data?.keywords_matched || []).slice(0, 4).map((k) => `<span class="tag ok">${esc(k)}</span>`).join("")}</div>
        ${PREFS?.cardWhy(j) ? `<p class="why tiny muted" style="margin:4px 0 0">${esc(PREFS.cardWhy(j))}</p>` : ""}</div>
      <div class="actions">
        <button class="btn sm" data-open="${j.id}">Detalhes</button>${saveBtn(j)}
        ${j.application ? `<a class="btn sm" href="#/pipeline/${j.application.id}"><span class="sdot" style="background:${STATUS_COLOR[j.application.status]}"></span>${STATUS[j.application.status]}</a>`
          : canSendNow(j) ? `<button class="btn sm" data-prep="${j.id}">Só o CV</button><button class="btn sm primary" data-send="${j.id}">${icon("send")} Enviar com StampWise</button>`
          : `<button class="btn sm primary" data-prep="${j.id}">${kind === "freelance" ? "Preparar proposta" : "Preparar CV"}</button>`}${more}
        ${!j.application && PREFS && kind !== "freelance" ? `<button class="btn sm ghost" data-nope="${j.id}" aria-label="Não quero: ${esc(j.title)}">Não quero</button>` : ""}
      </div></div>`;
}
function bindJobList(root, refresh) {
  root.addEventListener("change", (e) => { const id = +e.target.dataset.sel; if (id) { e.target.checked ? state.selected.add(id) : state.selected.delete(id); updateBatchBar(); } });
  root.addEventListener("click", async (e) => {
    const open = e.target.closest("[data-open]"); if (open) return openJob(+open.dataset.open);
    const sv = e.target.closest("button[data-save]");
    if (sv) return busy(sv, async () => { await saveJob(+sv.dataset.save); const j = shownJobs.get(+sv.dataset.save); if (j && PREFS) PREFS.liked(prefOwner(), j); });
    const no = e.target.closest("button[data-nope]");
    if (no) return notWanted(shownJobs.get(+no.dataset.nope), no);
    const s = e.target.closest("button[data-send]");
    if (s) return termsGate(s) && busy(s, async () => { await sendOne(+s.dataset.send); const j = shownJobs.get(+s.dataset.send); if (j && PREFS) PREFS.liked(prefOwner(), j); refresh?.(); });
    const b = e.target.closest("button[data-prep]");
    if (b) await busy(b, async () => { const a = await api(`/api/jobs/${b.dataset.prep}/prepare`, { method: "POST" }); await refreshMe(); toast("CV e carta prontos."); openApplication(a.id); refresh?.(); });
  });
}
// "Não quero": esconde a vaga neste aparelho; com motivo, a ordem aprende (public/prefs.js).
const notWanted = (j, btn) => j && PREFS && PREFS.askNotWanted(prefOwner(), j, { openModal, closeModal, esc, toast, $ }, () => btn?.closest(".job")?.remove());
// Atualiza o medidor do plano (barra lateral e topo) sem redesenhar a tela.
async function refreshMe() {
  state.me = await api("/api/me");
  refreshBadge();
  if (!billing()) return;
  const card = $(".side .plan"); if (card) card.outerHTML = planCard();
  const p = plan(), top = $(".topbar .free-badge, .topbar .pro-badge");
  if (top) top.outerHTML = p.tier === "pro" ? `<span class="pro-badge">${icon("star")} Pro</span>` : `<button class="free-badge" data-upgrade style="border:0;cursor:pointer">${p.creditsLeft} grátis</button>`;
}
function updateBatchBar() {
  const bar = $("#batchbar"); if (!bar) return;
  bar.hidden = !state.selected.size;
  $("#batchn").textContent = state.selected.size; $("#batchw").textContent = state.selected.size === 1 ? "selecionada" : "selecionadas";
}
const batchBar = () => `<div class="batch" id="batchbar" hidden><b><span id="batchn">0</span> <span id="batchw">selecionadas</span></b><span class="spacer"></span><button class="btn sm" id="batchclear">Limpar</button><button class="btn sm gold" id="batchgo">${icon("sparkle")} Preparar CV + carta para todas</button></div>`;
function bindBatch(after) {
  $("#batchclear").onclick = () => { state.selected.clear(); $$("[data-sel]").forEach((c) => (c.checked = false)); updateBatchBar(); };
  $("#batchgo").onclick = (e) => busy(e.target, async () => {
    const r = await api("/api/jobs/prepare-batch", { method: "POST", body: { ids: [...state.selected] } });
    const ok = r.filter((x) => x.ok).length, up = r.some((x) => x.upgrade);
    await refreshMe();
    toast(ok ? `${pl(ok, "candidatura pronta", "candidaturas prontas")}. Veja em Candidaturas › Prontas.` : "Nenhuma candidatura preparada.", !ok);
    state.selected.clear(); await after?.();
    if (up) showUpgrade(`${ok ? `${ok} ficaram prontas. ` : ""}As outras precisam do Pro: você usou as candidaturas completas grátis.`);
  });
  updateBatchBar();
}

async function openJob(id) {
  const j = await api(`/api/jobs/${id}`);
  const m = j.match_data || {};
  const locked = isFree() && plan().creditsLeft === 0 && !j.application?.cover_letter;
  openModal(`<div class="mhead">${ring(j.match_score, 62)}<div style="min-width:0"><h2>${esc(j.title)}</h2><p class="muted" style="margin:4px 0 0">${esc(j.company || "")}${j.location ? " · " + esc(j.location) : ""}${j.salary ? " · " + esc(j.salary) : ""}</p>
      <div><span class="fit ${fitClass(j.match_score || 0)}">${fitWord(j.match_score || 0)} com a vaga</span> ${ocTag(j)}${visaTag(j.visa_sponsorship)}</div></div></div>
    ${oneClick(j) && !j.application && MOBILE ? `<p class="callout" style="margin-top:14px">${icon("laptop")}<span>Esta vaga sai sozinha pelo computador, no Chrome com a extensão do StampWise. Aqui você pode preparar o CV.</span></p>` : ""}
    ${m.summary ? `<div class="callout" style="margin-top:16px">${icon("target")}<div>${esc(m.summary)}</div></div>` : ""}
    <div class="grid g2" style="margin-top:8px"><div><label>A vaga pede e você tem</label>${(m.keywords_matched || []).map((k) => `<span class="tag ok">${esc(k)}</span>`).join("") || "<span class='muted'>nada</span>"}</div>
      <div><label>A vaga pede e não achamos no seu perfil</label>${(m.keywords_missing || []).map((k) => `<span class="tag miss">${esc(k)}</span>`).join("") || "<span class='muted'>nada</span>"}
      ${(m.keywords_missing || []).length ? `<p class="tiny muted" style="margin:6px 0 0">Se você tem alguma dessas, adicione no <a href="#/profile">perfil</a> antes de preparar o CV.</p>` : ""}</div></div>
    <label>Descrição da vaga</label><pre class="desc">${esc(j.description)}</pre>
    <div class="row" style="margin-top:18px">${safeUrl(j.url) ? `<a class="btn" href="${esc(safeUrl(j.url))}" target="_blank" rel="noopener">${icon("external")} Ver anúncio</a>` : ""}
      ${LOCAL && !j.application ? `<button class="btn" id="savejob" ${isSaved(j) ? "disabled" : ""}>${icon("bookmark")} ${isSaved(j) ? "Salva" : "Salvar vaga"}</button>` : ""}${state.me.aiEnabled ? `<button class="btn" id="ana">${icon("target")} Análise detalhada</button>` : ""}<button class="btn ghost danger" id="deljob">${icon("trash")} Excluir</button><span class="spacer"></span>
      ${j.application ? `<button class="btn primary" id="goapp">Abrir candidatura ${icon("arrow")}</button>` : `<button class="btn" id="track" title="Para vagas em que você já se candidatou por fora">${icon("check")} Já me candidatei</button>
        <button class="btn ${locked ? "gold" : canSendNow(j) ? "" : "primary"}" id="prep">${locked ? icon("lock") : ""} Preparar ${j.kind === "freelance" ? "proposta" : "CV e carta"}${locked ? " (Pro)" : ""}</button>
        ${canSendNow(j) && !locked ? `<button class="btn primary" id="sendsw">${icon("send")} Enviar com StampWise</button>` : ""}`}</div>`);
  if ($("#sendsw")) $("#sendsw").onclick = (e) => busy(e.currentTarget, () => sendOne(id));
  if ($("#savejob")) $("#savejob").onclick = (e) => { const b = e.currentTarget; busy(b, () => saveJob(id, b)); };
  if ($("#ana")) $("#ana").onclick = (e) => busy(e.target, async () => { await api(`/api/jobs/${id}/analyze`, { method: "POST" }); openJob(id); });
  $("#deljob").onclick = async () => { if (confirm("Excluir esta vaga?")) { await api(`/api/jobs/${id}`, { method: "DELETE" }); closeModal(); } };
  if ($("#goapp")) $("#goapp").onclick = () => openApplication(j.application.id);
  if ($("#track")) $("#track").onclick = (e) => busy(e.target, async () => { const a = await api(`/api/jobs/${id}/track`, { method: "POST" }); toast("Registrada como enviada."); openApplication(a.id); });
  if ($("#prep")) $("#prep").onclick = (e) => busy(e.target, async () => { const a = await api(`/api/jobs/${id}/prepare`, { method: "POST" }); await refreshMe(); openApplication(a.id); });
}

// Bloqueia o PDF: português no CV (pt_text) ou CV sem estrutura (cv_structure). Outros avisos do portão não bloqueiam.
const PDF_STOP = ["pt_text", "cv_structure"];
const GATE_NOTE = ["off_field", "seniority", "english_level", "letter_short", "years", "pt_profile"];
const pdfBlockHtml = (b) => `<div class="callout warn" role="alert">${icon("alert")}<div><b>O PDF fica bloqueado até corrigir o CV.</b> ${b.map((x) => esc(x.pt)).join(" ")}${b.some((x) => x.code === "pt_text") ? " A vaga é em inglês: o CV precisa estar todo em inglês e só com o que está no seu perfil." : ""}
  <div style="margin-top:8px">${b.some((x) => x.code === "pt_text") ? `<button type="button" class="btn sm primary" data-ptdraft>${icon("edit")} Ver rascunho em inglês</button> ` : ""}<button type="button" class="btn sm" data-fixcv>${icon("edit")} Corrigir no CV desta vaga</button> <a class="btn sm ghost" href="#/profile">Ajustar o perfil</a></div></div></div>`;
// Rascunho em inglês dos pontos em português (public/sem-cv.js, carregado só quando precisa).
function ptDraftsPanel(host, o = {}) { return Promise.all([import("./sem-cv.js"), cvEngine()]).then(([m, E]) => m.ptDraftsPanel(host, { ...o, D: { E, state, busy, saveProfile, toast, pl } })); }
// No portão do PDF: abre o rascunho logo abaixo do aviso. Quando acaba, o CV desta vaga precisa ser gerado de novo.
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-ptdraft]");
  if (!b) return;
  const at = b.closest("#pdfblock") || b.closest(".callout"); // fora do #pdfblock: ele é redesenhado a cada checagem
  let host = at.nextElementSibling?.classList.contains("ptd-host") ? at.nextElementSibling : null;
  if (!host) { host = document.createElement("div"); host.className = "ptd-host"; at.after(host); }
  b.disabled = true;
  const n = await ptDraftsPanel(host, { onChange: (left) => {
    if (left || !$("#regen")) return;
    host.querySelector("#ptd-end").innerHTML = `Pronto. Agora gere o CV desta vaga de novo para usar o texto em inglês. <button type="button" class="btn sm primary" data-ptregen>${icon("refresh")} Gerar de novo</button>`;
    host.querySelector("[data-ptregen]").onclick = () => $("#regen").click();
  } }).catch((err) => { fail(err); return -1; });
  if (n === 0) host.innerHTML = `<p class="small muted">Os pontos do seu perfil já estão em inglês. O português está no CV desta vaga: use “Corrigir no CV desta vaga”.</p>`;
  host.querySelector("textarea, button")?.focus();
});
document.addEventListener("click", (e) => { if (e.target.closest("[data-fixcv]")) { const t = $('#modal .tabs [data-t="cv"]'); t?.click(); t?.scrollIntoView({ behavior: "smooth", block: "start" }); } });
// Avaliação do CV (src/review.js): nota, pontos fortes, o que ajustar (com correção em 1 clique) e o que o mercado pede.
const SEV = [["blocker", "Impede o envio", "danger"], ["high", "Importante", "warn"], ["medium", "Vale ajustar", ""], ["low", "Detalhe", ""], ["info", "Dica", ""]];
// Nota do perfil (0 a 100): sai da avaliação do CV. Perfil vazio = 0, sem erro.
// Perfil quase vazio (sem experiência, competências, resumo): a nota não passa da nota de completude, a mesma que o Início usa (QA-07).
function profileScore(E, p) {
  const st = strength(p).score;
  try { const r = Math.round(E.reviewCV({ profile: p, market: state.market || undefined }).score) || 0; return st < 40 ? Math.min(r, st) : r; } catch { return st; }
}
function reviewHtml(r) {
  const tone = r.score >= 85 ? "ok" : r.score >= 70 ? "gold" : r.score >= 50 ? "" : "no";
  return `<div class="strength"><div class="big">${Math.round(r.score)}</div><div style="flex:1"><div class="row"><b>Nota do perfil</b><span class="tag ${tone}">${esc(r.grade_pt)}</span><span class="spacer"></span><span class="tiny muted">É a mesma nota em todo o app. O encaixe com cada vaga é outra coisa.</span></div>
      <div class="revbars">${r.categories.map((c) => `<div class="rb"><span>${esc(c.label_pt)}</span><div class="meter"><i style="width:${(c.score / c.max) * 100}%"></i></div><b>${Math.round(c.score)}/${c.max}</b></div>`).join("")}</div></div></div>
    ${r.strengths.length ? `<h3 style="margin:22px 0 6px">Pontos fortes</h3><ul class="tips">${r.strengths.map((x) => `<li>${icon("check")}<span>${esc(x)}</span></li>`).join("")}</ul>` : ""}
    ${r.autofixes.length ? `<div class="callout" style="margin-top:18px">${icon("sparkle")}<div style="flex:1"><b>${r.autofixes.length} ajuste${r.autofixes.length > 1 ? "s" : ""} automático${r.autofixes.length > 1 ? "s" : ""}</b> (inglês, verbos, datas, formato). Confira abaixo ou aplique todos.</div><button class="btn sm primary" data-fixall>${icon("check")} Corrigir tudo</button></div>` : ""}
    ${SEV.map(([sev, label, cls]) => { const fs = r.findings.map((f, i) => ({ f, i })).filter(({ f }) => f.severity === sev); if (!fs.length) return "";
      return `<h3 style="margin:22px 0 6px">${label} <span class="muted small">(${fs.length})</span></h3>${fs.map(({ f, i }) => `<div class="repeat ${cls}"><b>${esc(f.title_pt)}</b>${f.detail_pt ? `<p class="small muted" style="margin:4px 0">${esc(f.detail_pt)}</p>` : ""}<p class="small" style="margin:4px 0">${esc(f.fix_pt)}</p>
        ${f.excerpt ? `<p class="small" style="margin:6px 0">${f.suggestion ? `<s class="muted">${esc(f.excerpt)}</s> → <b>${esc(f.suggestion)}</b>` : `<span class="muted">“${esc(f.excerpt)}”</span>`}</p>` : ""}
        ${f.suggestion && !f.excerpt ? `<p class="small" style="margin:6px 0"><b>${esc(f.suggestion)}</b></p>` : ""}
        <div class="row" style="gap:6px">${f.autofix ? `<button class="btn sm" data-fix="${esc(f.autofix.id)}">${icon("check")} Aplicar</button>` : f.suggestion && f.path ? `<button class="btn sm" data-sugg="${i}">${icon("check")} Usar esta sugestão</button>` : ""}${(f.choices || []).map((c) => `<button class="btn sm" data-choice="${esc(c)}" data-f="${i}">${esc(c)}</button>`).join("")}${f.path && !f.autofix && !f.choices?.length ? `<a class="small" href="#/profile/${/^experience/.test(f.path) ? "exp" : /^education|^projects/.test(f.path) ? "edu" : "base"}">Editar</a>` : ""}</div></div>`).join("")}`; }).join("")}
    ${r.market ? `<h3 style="margin:22px 0 6px">O que as vagas de ${esc(r.market.family_pt)} pedem <span class="muted small">(${r.market.jobs} vagas reais)</span></h3>
      <div class="chips static">${r.market.have.map((t) => `<span class="tag ok">${icon("check")} ${esc(t.label)} · ${Math.round(t.df * 100)}%</span>`).join("")}${r.market.missing.map((t) => `<span class="tag">${esc(t.label)} · ${Math.round(t.df * 100)}%</span>`).join("")}</div>` : ""}
    ${r.prompts.length ? `<h3 style="margin:22px 0 6px">Você tem isso e não colocou?</h3><p class="tiny muted" style="margin:0 0 8px">Só diga sim se for verdade: entra no “Fora do CV” e o StampWise usa quando a vaga pedir.</p>
      ${r.prompts.map((pr, i) => `<div class="row tneed"><span style="flex:1" class="small">${esc(pr.question_pt)}</span><button class="btn sm" data-prompt="${i}" data-yes="1">Sim</button><button class="btn sm ghost" data-prompt="${i}" data-yes="0">Não</button></div>`).join("")}` : ""}`;
}

// ---------- extensão do navegador ----------
// A extensão (pasta extension/) avisa que está instalada; o app manda o perfil e, ao abrir uma vaga,
// a carta e o CV em PDF. A extensão devolve vagas capturadas em outros sites (LinkedIn, Indeed, IrishJobs…).
const EXT = { on: false, version: "" };
const extPost = (m) => window.postMessage({ source: "stampwise-app", ...m }, location.origin);
function extProfile() {
  const pr = state.profile || {}, p = pr.personal || {}, e = (pr.experience || [])[0] || {};
  return { name: p.name || "", email: p.email && (!/@example\./.test(p.email) || !state.me?.email) ? p.email : (state.me?.email || p.email || ""), phone: p.phone || "", location: p.location || "",
    linkedin: p.linkedin || "", github: p.github || "", website: p.website || "", visa: pr.ireland?.visaStatus || "", experience: [{ company: e.company || "", role: e.role || "" }] };
}
let hojeSync = null; // resumo diário da extensão (hoje.js): cargo, lugares e candidaturas sem resposta, no máximo a cada 5 min
function extSync() { if (EXT.on && state.me && state.profile) { extPost({ type: "profile", profile: extProfile() }); if (EXT.daily) import("./hoje.js").then((m) => (hojeSync ||= m.createHoje(hojeCtx())).sync()).catch(() => {}); } }
const capturedDone = new Set(JSON.parse(sessionStorage.getItem("sw-captured") || "[]"));
async function importCaptured(job) {
  if (!job?.id || capturedDone.has(job.id)) return;
  if (!state.me) { sessionStorage.setItem("sw-capture-wait", JSON.stringify(job)); return; }
  capturedDone.add(job.id); sessionStorage.setItem("sw-captured", JSON.stringify([...capturedDone]));
  try {
    const saved = await api("/api/jobs", { method: "POST", body: { source: "extension", external_id: job.url || job.id, title: job.title, company: job.company || "",
      location: job.location || "", description: job.description, url: job.url || "", apply_email: job.apply_email || "", remote: !!job.remote, posted_at: job.posted_at || null } });
    extPost({ type: "captured-ok", id: job.id });
    toast(`Vaga capturada: ${job.title}`);
    location.hash = "#/jobs"; setTimeout(() => openJob(saved.id), 300);
  } catch (e) { capturedDone.delete(job.id); fail(e); }
}
// Fila de envio automático (mora na extensão): pedido com resposta e estado ao vivo.
let qRid = 0;
const qWait = new Map();
function extQ(type, data = {}) {
  if (!EXT.on) return Promise.reject(new Error("Instale a extensão do StampWise para enviar sozinho."));
  if (!EXT.queue) return Promise.reject(new Error("Atualize a extensão do StampWise para a versão nova."));
  return new Promise((ok, no) => {
    const rid = ++qRid; qWait.set(rid, ok); extPost({ type, rid, ...data });
    setTimeout(() => { if (qWait.delete(rid)) no(new Error("A extensão não respondeu. Recarregue a página e tente de novo.")); }, 20000);
  });
}
window.addEventListener("message", (e) => {
  if (e.source !== window || e.origin !== location.origin || e.data?.source !== "stampwise-ext") return;
  const d = e.data;
  if (d.type === "hello") { EXT.queue = !!d.queue; EXT.sr = !!d.sr; EXT.daily = !!d.daily; EXT.ashby = !!d.ashby; if (!EXT.on) { EXT.on = true; EXT.version = d.version; extSync(); extPost({ type: "ready" }); } }
  else if (d.type === "captured") importCaptured(d.job);
  else if (d.type === "q-reply") { const ok = qWait.get(d.rid); if (ok) { qWait.delete(d.rid); ok(d.reply); } }
  else if (d.type === "q-state") { EXT.q = d.state; onQueue(); }
});

// ---------- respostas prontas ----------
// O que a pessoa respondeu uma vez e vale para todo formulário. Sem resposta aqui = a vaga espera por ela.
function answersOf(p = state.profile || {}) {
  const visa = p.ireland?.visaStatus || "";
  return { ...(OC.VISA_DEFAULTS[visa] || {}), ...(p.answers || {}), visa, marketing: false, eeo: "decline" };
}
const YN = [["true", "Sim"], ["false", "Não"]];
const ANS = [
  ["Trabalho e visto", [
    ["work_auth", YN, "Pode trabalhar na Irlanda hoje, sem nova permissão?", "Vem do seu visto; mude se for diferente."],
    ["sponsor_now", YN, "Precisa que a empresa patrocine um visto ou permit agora?"],
    ["sponsor_future", YN, "Vai precisar de patrocínio no futuro?", "Stamp 1G e Stamp 2: sim, em geral."],
    ["work_abroad", YN, "Tem direito de trabalhar no Reino Unido ou nos EUA?", "Algumas vagas irlandesas perguntam isso."],
    ["visa_expiry", "text", "Seu visto vale até", "Opcional. Ex.: 03/2027"],
  ]],
  ["Disponibilidade e salário", [
    ["notice", [["immediately", "Posso começar já"], ["1 week", "1 semana"], ["2 weeks", "2 semanas"], ["1 month", "1 mês"], ["2 months", "2 meses"], ["3 months", "3 meses"]], "Aviso prévio / quando pode começar"],
    ["salary_year", "num", "Pretensão salarial anual (€ bruto)", "Ex.: 32000. Só vai quando o formulário exige."],
    ["salary_hour", "num", "Ou por hora (€)", "Para vagas pagas por hora. Ex.: 14"],
    ["onsite_ok", YN, "Topa trabalhar no escritório (presencial ou híbrido)?"],
    ["remote_pref", [["remote", "Remoto"], ["hybrid", "Híbrido"], ["onsite", "Presencial"]], "Modelo que prefere"],
    ["relocate", YN, "Topa mudar de cidade pela vaga?"],
    ["shifts_ok", YN, "Topa turnos, fins de semana ou noites?"],
    ["job_travel", YN, "Topa viajar a trabalho?"],
    ["job_conditions", YN, "Aceita condições que a vaga avisa (comissão, contrato temporário, autônomo)?"],
    ["internship", YN, "Aceita estágio?"],
  ]],
  ["Perguntas comuns", [
    ["how_heard", [["job_board", "Site de vagas"], ["company_site", "Site da empresa"], ["linkedin", "LinkedIn"], ["friend", "Indicação de amigo"]], "Como soube da vaga"],
    ["degree", [["none", "Sem formação formal"], ["secondary", "Ensino médio"], ["vocational", "Técnico / QQI"], ["bachelor", "Graduação"], ["master", "Mestrado / pós"], ["phd", "Doutorado"]], "Escolaridade mais alta"],
    ["driving", YN, "Tem carteira de motorista válida na Irlanda?"],
    ["age_18", YN, "Tem 18 anos ou mais?"],
    ["background_check", YN, "Aceita checagem de antecedentes (background check)?"],
    ["criminal", [["no", "Não tenho condenações"], ["ask", "Prefiro responder vaga a vaga"]], "Condenação criminal"],
    ["declarations", YN, "Não tenho parentes na empresa, não ocupo cargo público e não tenho cláusula de não concorrência", "Se algum for verdade, marque Não: essas vagas vão esperar você."],
    ["ai_usage", [["regular", "Uso sempre"], ["some", "Uso às vezes"], ["none", "Não uso"]], "Usa ferramentas de IA no trabalho?"],
    ["postal_code", "text", "Eircode", "Ex.: D08 X1Y2"],
  ]],
  ["Autorizações (desligadas até você ligar)", [
    ["consent_privacy", YN, "Autorizo o StampWise a aceitar o aviso de privacidade da empresa e a confirmar que minhas informações são verdadeiras", "Quase todo formulário exige. Sem isso, essas vagas ficam fora do envio automático."],
    ["consent_recording", YN, "Aceito que entrevistas sejam gravadas ou transcritas, quando a empresa perguntar", "Não = responde “não consinto”."],
    ["consent_demographic", YN, "Autorizo enviar as respostas de diversidade (sempre “prefiro não informar”)", "Algumas empresas (MongoDB, Datadog, Twilio…) exigem esta caixa. Sem ela, essas vagas ficam fora do envio automático."],
  ]],
];
const ANS_KEYS = ANS.flatMap(([, f]) => f.map((x) => x[0]));
// Chave de "necessidade" (NEED_LABEL) → campos do painel.
const NEED_FIELDS = OC.NEED_FIELDS_OF || { work: ["work_auth", "sponsor_now", "sponsor_future"], salary: ["salary_year", "salary_hour"], start_date: ["notice"] };
// Necessidades que não são resposta: levam a pessoa ao lugar certo do perfil.
const NEED_PLACE = { profile_education: ["#/profile/edu", "Adicionar formação"] };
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
  return `<div class="card" id="sugcard" style="margin-top:14px"><h3>${icon("sparkle")} Sugestões para confirmar</h3><p class="small muted" style="margin-top:0">Preenchidas a partir do seu visto e do seu perfil. Mude o que não for verdade e confirme. Nada é gravado sem o seu toque. Autorizações ficam de fora.</p>
    <div class="grid g2">${items.map((x) => `<div><label>${ANS_LABEL[x.key].label}</label>${field(x)}${x.why ? `<span class="tiny muted">${esc(x.why)}</span>` : ""}</div>`).join("")}</div>
    <div class="row" style="margin-top:14px"><button type="button" class="btn primary" id="sugok">${icon("check")} Confirmar todas (${items.length})</button></div></div>`;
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
function ansForm(needs = null) {
  const A = answersOf();
  const want = needs ? new Set(needs.flatMap((k) => NEED_FIELDS[k] || [k])) : null;
  return ANS.map(([title, fields]) => {
    const fs = fields.filter(([k]) => !want || want.has(k));
    if (!fs.length) return "";
    return `${needs ? "" : `<h3 style="margin:22px 0 8px">${title}</h3>`}<div class="grid g2">${fs.map(([k, kind, label, hint]) => {
      const v = A[k];
      const input = Array.isArray(kind)
        ? `<select data-ans="${k}"><option value="">Escolha…</option>${kind.map(([val, l]) => `<option value="${val}" ${String(v) === val ? "selected" : ""}>${l}</option>`).join("")}</select>`
        : `<input data-ans="${k}" type="${kind === "num" ? "number" : "text"}" ${kind === "num" ? 'min="0" step="any"' : ""} value="${esc(v ?? "")}">`;
      return `<div><label>${label}</label>${input}${hint ? `<span class="tiny muted">${hint}</span>` : ""}</div>`;
    }).join("")}</div>`;
  }).join("");
}
function readAns(root) {
  const p = state.profile; p.answers ??= {};
  root.querySelectorAll("[data-ans]").forEach((el) => {
    const k = el.dataset.ans, raw = el.value.trim();
    if (raw === "") return void delete p.answers[k];
    p.answers[k] = raw === "true" ? true : raw === "false" ? false : el.type === "number" ? Number(raw) : raw;
  });
  p.answers.updated_at = new Date().toISOString();
}
extPost({ type: "ready" });
// CV e carta em PDF da candidatura, para a extensão anexar (no servidor, o mesmo PDF do envio por e-mail).
async function applicationFiles(a, cv, letter) {
  await pdfReady();
  const prof = state.profile || {}, name = prof.personal?.name || "";
  let cvB64 = "";
  if (!LOCAL) { const r = await fetch(`/cv/${a.id}.pdf`, { credentials: "same-origin" }); if (r.ok) cvB64 = toBase64(new Uint8Array(await r.arrayBuffer())); }
  if (!cvB64) cvB64 = toBase64(cvPdfBytes(cv, prof));
  return { cv: cvB64, cvName: pdfName(name, "CV"), coverPdf: toBase64(letterPdfBytes(letter, prof)), coverName: pdfName(name, "Cover_Letter") };
}

const SOURCE_LABEL = { feed: "vaga real", jooble: "Jooble", careerjet: "Careerjet", freelancer: "Freelancer.com", link: "link colado", manual: "colada por você", extension: "extensão", demo: "exemplo fictício", boards: "página de carreira", remotive: "Remotive" };
const sourceLabel = (s) => SOURCE_LABEL[s] || s || "";
async function viewSearch(kind = "job") {
  if (kind === "job") markSeen();
  [state.sources] = await Promise.all([api("/api/sources"), loadSaved(), loadFeedAuto(), rankReady()]);
  const srcs = state.sources.filter((s) => s.kind === kind);
  const isF = kind === "freelance";
  const last = state.lastSearch[kind];
  const roles = (state.profile?.targetRoles || []).slice(0, 6);
  const q = state.autoSearch || state.lastQuery?.[kind] || roles[0] || "";
  layout(isF ? "freelance" : "search", `<div class="pagehead${isF ? "" : " ph-search"}"><div><span class="eyebrow">${isF ? "Freelance" : "Buscar vagas"}</span>
      <h1 style="margin-top:6px">${isF ? "Projetos freelance remotos." : "Ache vagas que combinam com você."}</h1>
      <p class="sub">${isF ? "Encontre projetos e gere uma proposta a partir do seu perfil." : "Procuramos em vários sites de uma vez e mostramos primeiro as de melhor encaixe."}</p></div>
    ${isF ? "" : `<div class="row">${LOCAL ? "" : `<button type="button" class="btn" id="addlink">${icon("link")} Colar link</button>`}<button type="button" class="btn" id="addman">${icon("paste")} Colar vaga</button></div>`}</div>
  <form id="sf"><div class="searchbox"><div class="f">${icon("search")}<input name="keywords" required value="${esc(q)}" placeholder="${isF ? "Ex.: wordpress, logo, tradução" : "Cargo ou palavra-chave, ex.: barista"}" aria-label="O que você procura"></div>
    ${isF ? "" : `<div class="f">${icon("globe")}<input name="location" placeholder="Cidade ou Ireland" value="${esc(state.lastLoc ?? homePlaces(state.profile || {})[0] ?? "")}" aria-label="Onde"></div>`}
    <button class="btn primary lg">Buscar</button></div>
    ${!isF ? `<div class="chiprow">${roles.length ? `<span class="tiny muted">Suas vagas:</span>${roles.map((r) => `<button type="button" class="chipbtn" data-q="${esc(r)}">${esc(r)}</button>`).join("")}<span class="spacer"></span>` : ""}<button type="button" class="chipbtn ${state.ocOnly ? "on" : ""}" id="ocf" aria-pressed="${!!state.ocOnly}">${icon("bolt")} Só envio em 1 clique</button><button type="button" class="chipbtn ${state.wt?.part ? "on" : ""}" data-wt="part" aria-pressed="${!!state.wt?.part}">Meio período</button><button type="button" class="chipbtn ${state.wt?.entry ? "on" : ""}" data-wt="entry" aria-pressed="${!!state.wt?.entry}">Sem experiência</button></div>
    <div id="live" aria-live="polite"></div>` : ""}
    <details class="more"><summary>${icon("filter")} Sites pesquisados (${srcs.filter((s) => s.enabled).length})</summary>
      <div class="row" style="margin-top:10px">${srcs.map((s) => `<label class="check"><input type="checkbox" name="src" value="${s.id}" ${s.enabled ? "checked" : "disabled"}> ${esc(s.label)}${s.enabled ? "" : " <span class='muted tiny'>(não configurado)</span>"}</label>`).join("")}</div></details></form>
  ${isF ? `<div class="callout" style="margin-top:16px">${icon("bulb")}<div>SideShift, Upwork e Fiverr não deixam buscar de fora. Copie o anúncio e use <b>Colar vaga</b> em <a href="#/jobs">Vagas salvas</a>, marcando “é freelance”.</div></div>` : ""}
  <div id="errs" style="margin-top:14px"></div>${batchBar()}
  <div id="results">${last.length ? `<div class="jobs">${jobList(last, { kind })}</div>` : empty("search", "Faça uma busca", isF ? "Digite o tipo de projeto que você faz." : "Digite o cargo que você procura. Dica: em inglês (ex.: customer service, barista, retail).")}</div>`);

  const rerender = () => { const l = state.lastSearch[kind].filter((j) => isF || ((!state.ocOnly || oneClick(j)) && wtOk(j))); $("#results").innerHTML = l.length ? `${!isF ? `<p class="small muted" style="margin:0 0 10px">Marque várias vagas para preparar todas de uma vez${isFree() ? " (no plano grátis, até o limite de candidaturas completas)" : ""}.</p>` : ""}<div class="jobs">${jobList(l, { kind, q: state.lastQuery?.[kind] })}</div>` : empty("search", "Nada encontrado", "Tente outra palavra (em inglês funciona melhor) ou outra cidade."); };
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
        ${r.total > r.jobs.length ? `<p class="tiny muted" style="margin:8px 4px 0">Aperte Enter para ver todas.</p>` : ""}</div>`;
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
function addByLink() {
  openModal(`<span class="eyebrow">Adicionar vaga</span><h2 style="margin:6px 0 4px">Colar o link da vaga</h2><p class="sub">Funciona com a maioria dos sites: IrishJobs, Jobs.ie, Indeed, LinkedIn, Publicjobs, Greenhouse, Lever, Workday… Se algum bloquear, use “Colar vaga”.</p>
    <input id="lurl" type="url" placeholder="https://…" autofocus><div class="row" style="margin-top:14px"><span class="spacer"></span><button class="btn primary" id="lgo">Buscar vaga</button></div>`, { narrow: true });
  $("#lgo").onclick = (e) => busy(e.target, async () => { const j = await api("/api/jobs", { method: "POST", body: { url: $("#lurl").value.trim() } }); toast("Vaga adicionada."); openJob(j.id); });
}
function addManual(kind, { track = false } = {}) {
  openModal(`<span class="eyebrow">${track ? "Registrar candidatura" : "Adicionar vaga"}</span><h2 style="margin:6px 0 4px">${track ? "Uma candidatura que você já enviou" : kind === "freelance" ? "Colar projeto freelance" : "Colar uma vaga"}</h2>
    <p class="sub">${track ? "Para acompanhar no quadro e no painel as candidaturas feitas por fora. Grátis e sem limite." : "Copie o anúncio do site e cole aqui. A descrição completa ajuda a fazer o CV certo."}</p>
    <div class="grid g2"><div><label>Cargo</label><input id="mt" placeholder="Ex.: Barista"></div><div><label>Empresa</label><input id="mc"></div>
    <div><label>Local</label><input id="ml" placeholder="Dublin / Remote"></div><div><label>Link <span class="opt">(opcional)</span></label><input id="mu"></div></div>
    ${track ? "" : `<label class="check" style="margin-top:14px"><input type="checkbox" id="mf" ${kind === "freelance" ? "checked" : ""}> É freelance (SideShift, Upwork, Fiverr…)</label>`}
    <label>Descrição ${track ? `<span class="opt">(opcional)</span>` : ""}</label><textarea id="md" rows="${track ? 4 : 9}" placeholder="Cole o texto do anúncio"></textarea>
    <div class="row" style="margin-top:14px"><span class="spacer"></span><button class="btn primary" id="mgo">${track ? "Registrar como enviada" : "Salvar vaga"}</button></div>`);
  // Colou o anúncio inteiro? As primeiras linhas curtas viram Cargo, Empresa e Local, só nos campos vazios (a pessoa confere).
  $("#md").addEventListener("input", () => {
    const ls = $("#md").value.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 3);
    if (!ls.length || ls[0].length > 70 || /[.!?]$/.test(ls[0])) return;
    const loc = ls.find((l, i) => i && l.length <= 60 && /\b(ireland|dublin|cork|galway|limerick|waterford|kilkenny|remote|hybrid|county|co\.)/i.test(l));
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

async function markSeen() {
  if (!state.me?.newJobs) return;
  state.me.newJobs = 0;
  $$('[data-nav="search"] .count').forEach((c) => c.remove());
  await api("/api/jobs/seen", { method: "POST" }).catch(() => {});
}
async function viewJobs(kind = "job") {
  markSeen();
  const [jobs] = await Promise.all([api(`/api/jobs?kind=${kind}`), rankReady()]);
  jobs.forEach((j) => state.savedIds.add(j.id));
  const f = state.jobFilter ||= { min: 0, onlyNew: true, visa: false, q: "" };
  const shown = jobs.filter((j) => (j.match_score || 0) >= f.min && (!f.onlyNew || !j.application) && (!f.visa || j.visa_sponsorship !== 0)
    && (!f.q || `${j.title} ${j.company}`.toLowerCase().includes(f.q.toLowerCase())));
  layout("jobs", `<div class="pagehead"><div><span class="eyebrow">Vagas salvas</span><h1 style="margin-top:6px">${jobs.length ? pl(jobs.length, "vaga guardada", "vagas guardadas") : "Suas vagas guardadas."}</h1>
      <p class="sub">${jobs.length ? "Todas as vagas das suas buscas ficam aqui. Escolha as melhores e prepare o CV." : "As vagas que você buscar ou colar ficam aqui, para escolher com calma."}</p></div>
    <div class="row">${LOCAL ? "" : `<button class="btn" id="addlink">${icon("link")} Colar link</button>`}<button class="btn" id="addman">${icon("paste")} Colar vaga</button></div></div>
  ${jobs.length ? `<div class="card row" id="filters" style="padding:12px 14px"><div style="flex:2;min-width:180px"><input id="fq" placeholder="Filtrar por cargo ou empresa" value="${esc(f.q)}"></div>
    <label class="check">Encaixe mínimo <select id="fmin" style="width:auto;padding:6px 10px">${[0, 40, 60, 70, 80].map((v) => `<option value="${v}" ${f.min == v ? "selected" : ""}>${v}%</option>`).join("")}</select></label>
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
  const sent = apps.filter((a) => a.applied_at).length;
  layout("pipeline", `<div class="pagehead"><div><span class="eyebrow">Candidaturas</span><h1 style="margin-top:6px">${apps.length ? `${sent} enviada${sent === 1 ? "" : "s"}, ${apps.filter((a) => ["screening", "interview", "offer"].includes(a.status)).length} em conversa.` : "Seu quadro de candidaturas."}</h1>
      <p class="sub">${apps.length ? `Toque numa candidatura para ver o CV, a carta e o histórico.${MOBILE ? "" : " Dá para arrastar os cartões entre os grupos."}` : "Cada vaga que você preparar aparece aqui, com o CV, a carta e o que aconteceu depois."}</p></div>
    <div class="row"><button class="btn" id="addtrack">${icon("plus")} Registrar candidatura feita por fora</button></div></div>
  ${of("ready").length ? `<div class="callout gold">${icon("send")}<div>${of("ready").length === 1 ? "Uma candidatura está pronta" : `<b>${of("ready").length}</b> candidaturas estão prontas`} para enviar. Abra, baixe o CV, envie no site da vaga e marque como enviada.</div></div>` : ""}
  ${apps.length ? `<div class="kanban">${BOARD.map(([g, title, sts]) => `<div class="col ${inG(sts).length ? "" : "empty-col"}" data-col="${sts.at(-1) === "ready" ? "ready" : sts[0]}" data-group="${g}"><h4>${title}<span class="n">${inG(sts).length}</span></h4>
    ${inG(sts).map((a) => `<div class="kcard" draggable="true" data-app="${a.id}" tabindex="0" role="button" aria-label="${esc(`${a.title || ""}${a.company ? " · " + a.company : ""}: abrir candidatura`)}">
      <div class="t">${esc(a.title)}</div><div class="c">${esc(a.company || "")}</div>
      <div class="meta"><span class="kst"><span class="sdot" style="background:${STATUS_COLOR[a.status === "draft" ? "ready" : a.status]}"></span>${a.cv_blocked && a.status === "draft" ? "CV precisa de você" : STATUS[a.status === "draft" ? "ready" : a.status]}</span>${a.kind === "freelance" ? `<span class="tag">freela</span>` : ""}${a.match_score != null ? `<span>${a.match_score}% de encaixe</span>` : ""}<span>${a.applied_at ? "enviada " + ago(a.applied_at) : "atualizada " + ago(a.updated_at)}</span></div>
      ${a.followup_due ? `<span class="tag signal" style="margin-top:8px">${icon("mail")} hora do follow-up</span>` : ""}</div>`).join("") || `<div class="hintdrop">Nada aqui</div>`}</div>`).join("")}</div>`
    : `<div class="card">${empty("board", "Nenhuma candidatura ainda", "Prepare um CV para uma vaga e ela aparece aqui. Já se candidatou por fora? Registre para acompanhar.", `<div class="row" style="justify-content:center"><a class="btn primary" href="#/search">${icon("search")} Buscar vagas</a><button class="btn" id="addtrack2">Registrar candidatura</button></div>`)}</div>`}`);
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
  [$("#addtrack"), $("#addtrack2")].forEach((b) => b && (b.onclick = () => addManual("job", { track: true })));
  refreshBadge(apps);
  if (openId) openApplication(+openId);
}

async function openApplication(id) {
  const a = await api(`/api/applications/${id}`);
  const j = a.job, cv = a.cv_data, L = a.cover_letter;
  const isF = j.kind === "freelance", tracked = !L;
  const offerTab = ["offer", "hired"].includes(a.status) && !isF ? `<button data-t="offer">${icon("star")} Oferta</button>` : "";
  const letter = L || { subject: "", body: "" };
  const mailto = j.apply_email && L ? `mailto:${j.apply_email}?subject=${encodeURIComponent(letter.subject)}&body=${encodeURIComponent(letter.body)}` : "";
  // CV com português ou com algo que não está no perfil não sai em PDF (a mesma checagem do envio automático).
  const ptCv = Boolean(cv) && !isF && hasPortuguese(cvPrinted(cv));
  const step = (n, title, inner, done = false) => `<div class="s ${done ? "done" : ""}"><span class="k">PASSO ${n}</span><b>${title}</b>${inner}</div>`;
  const emailed = a.events.find((ev) => ev.type === "emailed");
  const sendBox = emailed ? `<div class="callout ok sendbox">${icon("mail")}<div><b>Enviada por e-mail${a.sent_to ? ` para ${esc(a.sent_to)}` : ""}</b> ${ago(emailed.created_at)}, com o CV em PDF anexado e a carta no corpo. As respostas chegam no seu e-mail.</div></div>`
    : a.send?.ok ? `<div class="callout gold sendbox">${icon("mail")}<div><b>Esta vaga aceita candidatura por e-mail.</b> A gente envia por você para <b>${esc(a.send.to)}</b>: carta no corpo e CV em PDF anexado, com respostas direto no seu e-mail.
        <div style="margin-top:10px"><button class="btn primary" id="sendnow">${icon("mail")} Enviar agora</button></div></div></div>`
    : a.send && ["profile", "cap", "dup", "bademail"].includes(a.send.code) && !a.applied_at ? `<div class="callout sendbox">${icon("bulb")}<div>${esc(a.send.reason)}${a.send.code === "profile" ? ` <a href="#/profile">Abrir perfil</a>` : ""}</div></div>` : "";
  openModal(`<div class="mhead">${ring(j.match_score, 58)}<div style="flex:1;min-width:0"><h2>${esc(j.title)}</h2><p class="muted" style="margin:4px 0 0">${esc(j.company || "")}${j.location ? " · " + esc(j.location) : ""}</p></div></div>
    <div class="row" style="margin-top:14px"><label class="check" style="font-weight:600">Situação:</label><select id="st" style="width:auto;padding:7px 12px">${a.status === "draft" ? `<option value="draft" selected>${a.cv_data?.needs_fix ? "CV precisa de você" : STATUS.draft}</option>` : ""}${Object.entries(STATUS).filter(([k]) => k !== "draft").map(([k, l]) => `<option value="${k}" ${a.status === k ? "selected" : ""}>${l}</option>`).join("")}</select>
      ${a.applied_at ? `<span class="tag ok">${icon("check")} enviada ${ago(a.applied_at)}</span>` : ""}</div>
    ${a.applied_at && !["hired", "withdrawn"].includes(a.status) ? `<div class="resp-quick"><span class="tiny muted">A empresa respondeu?</span>${[["rejected", "Não passei", "x"], ["screening", "Entraram em contato", "mail"], ["interview", "Entrevista", "calendar"], ["offer", "Oferta", "star"], ["hired", "Contratado!", "check"]].filter(([k]) => k !== a.status).map(([k, l, ic]) => `<button class="btn sm ${k === "hired" ? "gold" : "ghost"}" data-resp="${k}">${icon(ic)} ${l}</button>`).join("")}</div>` : ""}
  ${sendBox}
  <div id="pdfblock">${ptCv ? pdfBlockHtml([{ code: "pt_text", pt: "Há texto em português no CV." }]) : ""}</div><div id="gatenote"></div>
  ${tracked ? `<div class="callout" style="margin-top:16px">${icon("bulb")}<div>Candidatura registrada para acompanhar. Quer um CV e uma carta sob medida para ela também?<div style="margin-top:10px"><button class="btn primary sm" id="prepnow">${icon("sparkle")} Criar CV + carta</button></div></div></div>`
    : `<div class="howto">
      ${isF ? step(1, "Copie a proposta", `<button class="btn sm" id="copyl">${icon("copy")} Copiar</button>`)
        : step(1, "Baixe o CV em PDF", `<div class="row" style="gap:6px">${ptCv ? `<button class="btn sm" id="cvpdf" disabled>${icon("file")} Baixar PDF</button>` : LOCAL ? `<button class="btn sm" id="cvpdf">${icon("file")} Baixar PDF</button>` : `<a class="btn sm" id="cvpdf" href="/cv/${a.id}.pdf?dl=1" download>${icon("file")} Baixar PDF</a>`}<a class="btn sm ghost" href="${docUrl(a.id, "cv")}" target="_blank" aria-label="Ver o CV (abre em outra aba)">Ver CV</a></div>`)}
      ${isF ? step(2, "Abra o projeto", safeUrl(j.url) ? `<a class="btn sm" href="${esc(safeUrl(j.url))}" target="_blank" rel="noopener">${icon("external")} Abrir</a>` : `<span class="tiny muted">Na plataforma onde você viu</span>`)
        : step(2, "Copie a carta", `<div class="row" style="gap:6px"><button class="btn sm" id="copyl">${icon("copy")} Copiar</button><a class="btn sm ghost" href="${docUrl(a.id, "letter")}" target="_blank" aria-label="Carta em PDF (abre em outra aba)">Carta em PDF</a></div>`)}
      ${step(3, a.send?.ok || emailed ? "Ou envie você mesmo" : "Envie no site da vaga", EXT.on && j.url && !isF && !mailto ? `<button class="btn sm primary" id="extfill">${icon("sparkle")} Abrir e preencher</button>` : mailto ? `<a class="btn sm" href="${esc(mailto)}">${icon("mail")} Enviar por e-mail</a>` : safeUrl(j.url) && !isF ? `<a class="btn sm" href="${esc(safeUrl(j.url))}" target="_blank" rel="noopener">${icon("external")} Abrir vaga</a>` : `<span class="tiny muted">${isF ? "Cole a proposta e envie" : "Pelo site onde você viu a vaga"}</span>`)}
      ${step(4, "Marque como enviada", a.applied_at ? `<span class="tag ok">${icon("check")} Feito</span>` : `<button class="btn sm primary" id="markap">${icon("check")} Marquei como enviada</button>`, Boolean(a.applied_at))}
    </div>`}
  ${a.applied_at && !isF ? `<div class="card ${a.followup_due ? "gold" : "flat"}" style="padding:14px 16px"><div class="row"><div style="flex:1;min-width:200px"><b>${icon("mail")} Follow-up</b><div class="small muted">${a.followup_due ? "Já passou uma semana sem resposta: é a hora certa de mandar um e-mail curto." : "Se não responderem em uma semana, mande um e-mail curto. A gente escreve para você."}</div></div>
      <button class="btn ${a.followup_due ? "primary" : ""}" id="fu">${icon("edit")} Escrever follow-up</button></div><div id="fubox"></div></div>` : ""}
  ${cv ? `<div class="tabs"><button class="on" data-t="cv">CV desta vaga</button><button data-t="letter">Carta</button><button data-t="prep">${icon("mic")} Entrevista</button>${offerTab}<button data-t="hist">Histórico e notas</button></div>`
    : `<div class="tabs">${L ? `<button class="on" data-t="letter">${isF ? "Proposta" : "Carta"}</button>` : ""}<button data-t="hist" ${L ? "" : 'class="on"'}>Histórico e notas</button>${tracked && !isF ? `<button data-t="prep">${icon("mic")} Entrevista</button>${offerTab}` : ""}</div>`}
  <div id="tabbody"></div>
  <div class="row" style="margin-top:18px;border-top:1px solid var(--line);padding-top:16px"><button class="btn ghost danger" id="delapp">${icon("trash")} Excluir</button><span class="spacer"></span>${L ? `<button class="btn" id="regen">${icon("refresh")} Gerar de novo</button><button class="btn primary" id="saveapp">Salvar alterações</button>` : `<button class="btn primary" id="saveapp">Salvar notas</button>`}</div>`);

  const draft = { cv: cv ? structuredClone(cv) : null, letter: { ...letter }, notes: a.notes || "" };
  const pdfCheck = async () => {
    if (!draft.cv || isF) return [];
    const E = await cvEngine();
    const g = E.qualityGate({ profile: state.profile || {}, job: j, cv: draft.cv, letter: draft.letter?.body ? draft.letter : null });
    const b = g.blockers.filter((x) => PDF_STOP.includes(x.code));
    if (!b.some((x) => x.code === "pt_text") && hasPortuguese(cvPrinted(draft.cv))) b.unshift({ code: "pt_text", pt: "Há texto em português no CV." });
    const notes = [...g.blockers, ...g.warnings].filter((x) => GATE_NOTE.includes(x.code));
    const box = $("#pdfblock"), btn = $("#cvpdf"), nb = $("#gatenote");
    if (box) box.innerHTML = b.length ? pdfBlockHtml(b) : "";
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
    const u = URL.createObjectURL(blob), link = Object.assign(document.createElement("a"), { href: u, download: pdfName(state.profile?.personal?.name, "CV") });
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
  };
  if ($("#extfill")) $("#extfill").onclick = (e) => termsGate(e.currentTarget) && busy(e.target, async () => {
    // Abre já (evita o bloqueio de pop-up); a extensão espera os arquivos chegarem e preenche sozinha.
    if (safeUrl(j.url)) window.open(safeUrl(j.url), "_blank");
    extSync();
    const files = await applicationFiles(a, draft.cv, draft.letter);
    extPost({ type: "apply", data: { url: j.url, title: j.title, company: j.company || "", letter: draft.letter.body, letterSubject: draft.letter.subject, ...files } });
    toast("Abrimos a vaga: a extensão preenche e anexa. Confira e clique em Enviar.");
  });
  const tabs = {
    cv: () => `${a.ai_mode === "heuristic" ? `<div class="callout">${icon("bulb")}<div>Montamos este CV escolhendo e reorganizando os pontos do seu perfil que mais combinam com a vaga. Você pode editar tudo abaixo antes de baixar.</div></div>` : ""}
      ${cv.advice?.length ? `<div class="callout gold">${icon("target")}<div>${cv.advice.map(esc).join("<br>")}</div></div>` : ""}
      <div class="grid g2"><div><label>Palavras da vaga que estão no CV</label>${cv.keywords_matched.map((k) => `<span class="tag ok">${esc(k)}</span>`).join("") || `<span class="muted">nenhuma</span>`}</div>
      <div><label>A vaga pede e não está no CV</label>${cv.keywords_missing.map((k) => `<span class="tag miss">${esc(k)}</span>`).join("") || `<span class="muted">nada</span>`}<p class="tiny muted" style="margin:4px 0 0">Não inventamos nada. Se você tem, adicione no perfil e gere de novo.</p></div></div>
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
  $("#tabbody").addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset.cv) draft.cv[t.dataset.cv] = t.dataset.cv === "skills" ? t.value.split(",").map((s) => s.trim()).filter(Boolean) : t.value;
    if (t.dataset.exp) draft.cv.experience[+t.dataset.exp].bullets = t.value.split("\n").map((s) => s.trim()).filter(Boolean);
    if (t.dataset.l) draft.letter[t.dataset.l] = t.value;
    if (t.id === "notes") draft.notes = t.value;
  });
  const save = (extra = {}) => api(`/api/applications/${id}`, { method: "PATCH", body: { notes: draft.notes, ...(L ? { cover_letter: draft.letter } : {}), ...(draft.cv ? { cv_data: draft.cv } : {}), ...extra } });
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

// ---------- alertas de vagas por e-mail (opcional) ----------
// No servidor: lista, cria e apaga os alertas da conta. Na versão do navegador: só funciona com um servidor
// configurado em site-config.js (alertsApi), que manda o e-mail de confirmação.
const alertsApi = () => (SITE.alertsApi || SITE.appUrl || "").replace(/\/$/, "");
const alertsOn = () => (LOCAL ? Boolean(alertsApi()) : Boolean(state.me?.mail));
function alertForm(withEmail) {
  const pr = state.profile || {};
  const kw = (pr.targetRoles || []).slice(0, 3).join(", "), loc = pr.preferences?.locations?.[0] || "";
  return `<form id="alertf" class="grid g3 alertf" style="align-items:end">
      ${withEmail ? `<div><label for="al-email">Seu e-mail</label><input id="al-email" name="email" type="email" required autocomplete="email" value="${esc(pr.personal?.email && !/example\./.test(pr.personal.email) ? pr.personal.email : "")}"></div>` : ""}
      <div><label for="al-kw">Que vagas?</label><input id="al-kw" name="keywords" required maxlength="160" placeholder="barista, customer service" value="${esc(kw)}"></div>
      <div><label for="al-loc">Onde? <span class="opt">(opcional)</span></label><input id="al-loc" name="location" maxlength="60" placeholder="Dublin" value="${esc(loc)}"></div>
      <div><button class="btn primary" style="width:100%">${icon("bell")} Criar alerta</button></div></form>
    <p class="small muted" style="margin:10px 0 0">No máximo um e-mail por dia, só quando houver vaga nova. Todo e-mail tem um link para parar.</p>`;
}
// O que a ordem das vagas aprendeu (public/prefs.js). Só neste aparelho; dá para apagar.
const prefsCard = () => rankReady().then(() => (PREFS ? PREFS.prefsCardHtml(prefOwner(), { esc, icon }) : ""));
async function alertsCard() {
  if (!alertsOn()) return "";
  if (LOCAL) return `<div class="card" id="alertsc"><h3>${icon("bell")} Vagas novas no seu e-mail</h3>
      <p class="muted" style="margin-top:0">Receba as vagas novas que combinam com você. Pedimos confirmação por e-mail antes de mandar qualquer coisa.</p>${alertForm(true)}</div>`;
  const list = await api("/api/alerts/mine").catch(() => []);
  const verified = state.me.emailVerified !== false;
  return `<div class="card" id="alertsc"><h3>${icon("bell")} Vagas novas no seu e-mail</h3>
    ${verified ? "" : `<div class="callout gold" style="margin-bottom:14px">${icon("mail")}<div>Confirme seu e-mail para ativar os alertas e o envio de candidaturas. O link foi para <b>${esc(state.me.email)}</b>. <button class="btn sm" id="reverify" type="button">Enviar de novo</button></div></div>`}
    ${list.length ? `<ul class="alerts">${list.map((a) => `<li><div><b>${esc(a.keywords)}</b>${a.location ? ` <span class="muted">· ${esc(a.location)}</span>` : ""}
        <div class="tiny muted">${a.verified_at ? (a.last_sent_at ? `Último envio ${fmtDay(a.last_sent_at.replace(" ", "T") + "Z")}` : "Ativo: o primeiro e-mail sai quando houver vaga nova") : "Esperando confirmação por e-mail"}</div></div>
        <button class="btn sm ghost" data-delalert="${a.id}" aria-label="Apagar alerta ${esc(a.keywords)}">${icon("trash")}</button></li>`).join("")}</ul>` : `<p class="muted" style="margin-top:0">Receba por e-mail as vagas novas que combinam com você. Opcional, e dá para parar quando quiser.</p>`}
    ${list.length < 5 ? alertForm(false) : `<p class="small muted">Você chegou ao limite de 5 alertas. Apague um para criar outro.</p>`}</div>`;
}
function wireAlerts(reload) {
  const f = $("#alertf");
  if (f) f.onsubmit = (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(f));
    busy(e.submitter, async () => {
      if (LOCAL) {
        const r = await fetch(alertsApi() + "/api/alerts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || "Não deu para criar o alerta agora.");
        f.outerHTML = `<div class="callout">${icon("mail")}<div>Quase lá: enviamos um link para <b>${esc(body.email)}</b>. Confirme por lá para começar a receber.</div></div>`;
        return;
      }
      const r = await api("/api/alerts", { method: "POST", body });
      toast(r.confirmed ? "Alerta criado." : "Enviamos um link de confirmação para o seu e-mail");
      reload();
    });
  };
  $$("[data-delalert]").forEach((b) => (b.onclick = () => busy(b, async () => { await api(`/api/alerts/${b.dataset.delalert}`, { method: "DELETE" }); toast("Alerta apagado"); reload(); })));
  const rv = $("#reverify");
  if (rv) rv.onclick = () => busy(rv, async () => { await api("/api/auth/resend-verify", { method: "POST" }); toast("Link enviado. Veja sua caixa de entrada (e o spam)."); });
}

// ---------- aparência (claro, escuro ou igual ao aparelho) ----------
const THEMES = [["auto", "Igual ao aparelho"], ["light", "Claro"], ["dark", "Escuro"]];
const themeNow = () => localStorage.getItem("sw-theme") || "auto";
function applyTheme(t = themeNow()) {
  const dark = t === "dark" || (t === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0f1712" : "#123826");
}
const themeCard = () => `<div class="card"><h3>${icon("moon")} Aparência</h3><div class="seg seg-wide" role="radiogroup" aria-label="Aparência">${THEMES.map(([k, l]) => `<label><input type="radio" name="theme" value="${k}" ${themeNow() === k ? "checked" : ""}><span>${l}</span></label>`).join("")}</div></div>`;
const bindTheme = () => $$('input[name="theme"]').forEach((r) => (r.onchange = () => { localStorage.setItem("sw-theme", r.value); applyTheme(r.value); }));
applyTheme();
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => applyTheme());

// ---------- conta / meus dados ----------
async function viewAccount() {
  if (LOCAL) {
    app.addEventListener("click", function guestAct(e) {
      if (e.target.closest("#gsave")) { localStorage.setItem("jp-started", "1"); goAuth("register"); }
      if (e.target.closest("#gwipe") && confirm("Apagar seu perfil e tudo o que fez neste navegador? Não dá para desfazer.")) { local.wipe(); state.me = null; state.profile = null; location.hash = ""; renderLanding(); toast("Tudo apagado deste navegador."); }
      if (!$("#guestcard")) app.removeEventListener("click", guestAct);
    });
    layout("account", `<div class="pagehead"><div><span class="eyebrow">Meus dados</span><h1 style="margin-top:6px">Seus dados ficam neste navegador.</h1>
        <p class="sub">Nada vai para servidor nenhum. Faça um backup de vez em quando. Ele também serve para levar tudo para outro computador.</p></div></div>
      ${state.me.guest ? `<div class="card gold" id="guestcard"><h3>${icon("lock")} Guarde com uma senha</h3><p style="margin-top:0">Você entrou sem conta. Com e-mail e senha, ninguém que usar este navegador abre os seus dados, e você pode ter mais de um perfil aqui.</p><div class="row"><button class="btn primary" id="gsave">Criar senha</button><button class="btn ghost" id="gwipe">Apagar tudo deste navegador</button></div></div>` : ""}
      ${billing() ? `<div class="card gold"><h3>${icon("star")} Plano grátis</h3><p style="margin-top:0">${plan().creditsLeft} de ${plan().freeCredits} candidaturas completas restantes.</p><button class="btn primary" data-upgrade>Conhecer o Pro</button></div>` : ""}
      ${themeCard()}
      ${await alertsCard()}
      ${await prefsCard()}
      <div class="card"><h3>${icon("download")} Backup</h3><p class="small muted" id="stinfo" style="margin:-4px 0 8px"></p><p class="muted" style="margin-top:0">Um arquivo com o perfil, as vagas e as candidaturas.</p>
        <div class="row"><button class="btn primary" id="bexp">${icon("download")} Baixar backup</button><label class="btn" style="margin:0">${icon("upload")} Restaurar backup<input type="file" id="bimp" accept=".json,application/json" hidden></label><button class="btn ghost" id="btransfer">${icon("laptop")} Levar para o computador</button></div></div>
      <div class="card"><h3>${icon("offline")} Usar sem internet</h3><p class="muted" style="margin-top:0">Baixe a descrição de todas as vagas do feed de hoje (cerca de 1,5 MB). Depois, a busca e o “Preparar CV” funcionam mesmo sem conexão.</p>
        <button class="btn" id="dlall">${icon("download")} Baixar vagas para usar sem internet</button></div>
      <div class="card"><h3>${icon("trash")} Apagar conta</h3><p class="muted" style="margin-top:0">Remove a conta ${esc(state.me.email || "")}, o perfil, as vagas e as candidaturas deste navegador. Não dá para desfazer, a não ser com um backup.</p><button class="btn danger" id="wipe">Apagar conta e dados</button></div>`);
    bindTheme();
    if ($("#prefs-reset")) $("#prefs-reset").onclick = () => { PREFS.resetPrefs(prefOwner()); toast("Preferências apagadas. As vagas escondidas voltam a aparecer."); route(); };
    offline?.storageInfo?.().then((i) => { if (!i || !$("#stinfo")) return; const mb = (kb) => (kb / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 }); $("#stinfo").innerHTML = `Espaço usado: ${mb(i.localKB ?? i.usedKB)} MB${i.localPercent != null ? ` (${Math.round(i.localPercent)}% do limite deste navegador)` : ""}.${i.localPercent >= 70 ? " <b>Está quase cheio: baixe um backup e apague vagas antigas.</b>" : ""}`; }).catch(() => {});
    $("#btransfer").onclick = (e) => busy(e.currentTarget, async () => {
      const sh = await shareP; if (!sh?.exportTransfer) throw new Error("Não disponível neste navegador.");
      const { file, code } = await sh.exportTransfer(local.exportData(), { name: state.profile?.personal?.name || "" });
      openModal(`<h2>${esc(sh.STRINGS.transferButton)}</h2><p class="sub">${esc(sh.STRINGS.transferCodeHelp)}</p><p class="xfer-code" id="xcode">${esc(code)}</p><div class="row"><button class="btn primary" id="xsend">${icon("send")} Enviar o arquivo</button></div>`, { narrow: true, refresh: false });
      $("#xsend").onclick = (ev) => busy(ev.currentTarget, async () => { const how = await sh.sendFile(file, { title: "StampWise" }); if (how === "downloaded") toast("Arquivo baixado. Mande para você mesmo e solte no StampWise do computador."); });
    });
    $("#bexp").onclick = () => download(`stampwise-backup-${new Date().toISOString().slice(0, 10)}.json`, local.exportData());
    $("#dlall").onclick = (e) => busy(e.currentTarget, async () => {
      if (!navigator.onLine) throw new Error("Sem internet agora. Tente quando a conexão voltar.");
      const r = await (await import("./search.js")).downloadAllJobs();
      toast(r?.shards ? "Vagas baixadas. A busca funciona sem internet." : "As vagas já estavam baixadas.");
    });
    $("#bimp").onchange = async (e) => {
      try { local.importData(await e.target.files[0].text()); state.profile = await api("/api/profile"); state.me = await api("/api/me"); toast("Backup restaurado."); location.hash = "#/dashboard"; }
      catch (x) { fail(x); }
    };
    wireAlerts(viewAccount);
    $("#wipe").onclick = async () => { if (confirm("Apagar sua conta e TODOS os dados dela deste navegador? Não dá para desfazer.")) { local.wipe(); localStorage.removeItem(onboardKey()); state.me = null; state.profile = null; toast("Conta e dados apagados"); goAuth("register"); } };
    return;
  }
  const [me, gs] = await Promise.all([api("/api/me"), api("/api/stats").catch(() => null)]);
  state.me = me;
  const p = me.plan;
  if (location.hash.endsWith("/confirmado")) { history.replaceState(null, "", "#/account"); toast("E-mail confirmado."); }
  const alerts = await alertsCard();
  const src = { stripe: "pago pelo Stripe", invite: "código de acesso", manual: "liberado pelo suporte", legacy: "conta antiga", admin: "administrador", open: "acesso livre" }[p.source] || "";
  layout("account", `<div class="pagehead"><div><span class="eyebrow">Conta</span><h1 style="margin-top:6px">${esc(me.name)}</h1><p class="sub">${esc(me.email)}</p></div></div>
    ${themeCard()}
    ${me.billing ? `<div class="card ${p.tier === "pro" ? "" : "gold"}"><div class="row"><h3 style="margin:0">Seu plano</h3><span class="spacer"></span>${p.tier === "pro" ? `<span class="pro-badge">${icon("star")} Pro</span>` : `<span class="free-badge">Grátis</span>`}</div>
      ${p.tier === "pro" ? (p.passUntil
          ? `<p style="margin-bottom:6px">Passe ativo até <b>${fmtDay(p.passUntil)}</b>, ${daysLeft(p.passUntil)} dia${daysLeft(p.passUntil) === 1 ? "" : "s"} restante${daysLeft(p.passUntil) === 1 ? "" : "s"}. Sem renovação automática: depois volta ao grátis, sem perder nada.</p>
             <div class="row"><button class="btn sm" data-upgrade>${icon("star")} Somar mais dias</button>${cfg().contactEmail ? `<a class="btn sm ghost" href="mailto:${esc(cfg().contactEmail)}?subject=${encodeURIComponent("Reembolso do passe StampWise")}&body=${encodeURIComponent(`E-mail da conta: ${me.email}\nMotivo (opcional): `)}">Pedir reembolso</a>` : ""}<a class="btn sm ghost" href="terms.html#5" target="_blank">Regras de reembolso</a></div>`
          : `<p style="margin-bottom:0">Pro ativo${src ? ` (${src})` : ""}. Candidaturas completas ilimitadas.</p>${p.source === "stripe" ? `<p class="small muted" style="margin-bottom:0">Assinatura antiga: para cancelar, use o link do recibo do Stripe${cfg().contactEmail ? ` ou escreva para ${esc(cfg().contactEmail)}` : ""}.</p>` : ""}`)
        : `${p.expiredAt ? `<p class="small muted" style="margin:0 0 6px">Seu passe terminou em ${fmtDay(p.expiredAt)}. Tudo o que você fez continua aqui.</p>` : ""}<p>${p.creditsLeft} de ${p.freeCredits} candidaturas completas grátis restantes. Perfil, busca e quadro continuam grátis para sempre.</p><button class="btn primary" data-upgrade>${icon("star")} Ver passes: ${esc(price())}</button>`}</div>` : ""}
    ${me.billing && p.tier === "pro" && gs && guaranteeOn() ? guaranteeCard(gs) : ""}
    ${alerts}
    ${me.replyTracking ? `<div class="card"><h3>${icon("mail")} Respostas das empresas</h3><p class="muted" style="margin:0">Candidaturas enviadas pelo StampWise usam um endereço de resposta próprio: quando a empresa responde, a mensagem chega na hora no seu e-mail e o quadro se atualiza sozinho (entrevista, recusa, proposta). Você recebe também uma cópia de cada candidatura enviada.</p></div>` : ""}
    <form class="card" id="pwf"><h3>${icon("lock")} Trocar senha</h3><div class="grid g2"><div><label>Senha atual</label><input type="password" name="current" required autocomplete="current-password"></div>
      <div><label>Nova senha <span class="opt">(8 ou mais caracteres)</span></label><input type="password" name="password" required minlength="8" autocomplete="new-password"></div></div>
      <div class="row" style="margin-top:14px"><button class="btn primary">Salvar nova senha</button></div></form>
    <div class="card"><h3>${icon("upload")} Trazer dados da versão gratuita</h3><p class="muted" style="margin-top:0">Usou o StampWise no navegador (versão sem conta)? Lá em <i>Meus dados → Baixar backup</i>, baixe o arquivo e envie aqui. Perfil, vagas e candidaturas vêm junto.</p>
      <label class="btn" style="margin:0">${icon("upload")} Enviar arquivo de backup<input type="file" id="impl" accept=".json,application/json" hidden></label></div>
    <div class="card"><h3>${icon("download")} Seus dados (GDPR)</h3><p class="muted" style="margin-top:0">Baixe uma cópia de tudo o que guardamos sobre você.</p><a class="btn" href="/api/account/export">${icon("download")} Baixar meus dados</a>
      <p class="small muted" style="margin-bottom:0"><a href="terms.html" target="_blank">Termos e reembolso</a> · <a href="privacy.html" target="_blank">Privacidade</a></p></div>
    <div class="card"><h3>${icon("trash")} Excluir conta</h3><p class="muted" style="margin-top:0">Apaga a conta e todos os dados, na hora e para sempre. ${p.source === "stripe" ? "Isso não cancela a cobrança: cancele a assinatura pelo link do recibo." : ""}</p><button class="btn danger" id="delacc">Excluir minha conta</button></div>`);
  wireAlerts(viewAccount);
  $("#pwf").onsubmit = (e) => { e.preventDefault(); const body = Object.fromEntries(new FormData(e.target));
    busy(e.submitter, async () => { await api("/api/account/password", { method: "POST", body }); e.target.reset(); toast("Senha alterada."); }); };
  $("#impl").onchange = (e) => busy(e.target.parentElement, async () => {
    const data = JSON.parse(await e.target.files[0].text());
    const r = await api("/api/account/import-local", { method: "POST", body: { data } });
    state.profile = await api("/api/profile");
    toast(`Importado: ${pl(r.applications, "candidatura")}, ${pl(r.jobs, "vaga")}${r.profile ? " e o perfil" : ""}.`);
  });
  bindTheme();
  $("#delacc").onclick = () => {
    openModal(`<h2>Excluir conta</h2><p>Digite sua senha para confirmar. <b>Não há como desfazer.</b></p><input type="password" id="delpw" autocomplete="current-password"><div class="row" style="margin-top:14px"><span class="spacer"></span><button class="btn danger" id="delgo">Excluir definitivamente</button></div>`, { narrow: true, refresh: false });
    $("#delgo").onclick = (e) => busy(e.target, async () => { await api("/api/account", { method: "DELETE", body: { password: $("#delpw").value } }); state.me = null; $("#modal").hidden = true; document.body.style.overflow = ""; location.hash = ""; renderLanding(); toast("Conta excluída"); });
  };
}

// ---------- administração ----------
async function viewAdmin() {
  const d = await api("/api/admin/users");
  const t = d.totals;
  layout("admin", `<div class="pagehead"><div><span class="eyebrow">Administração</span><h1 style="margin-top:6px">Seu negócio</h1>
    <p class="sub">${d.accessControl ? `Plano grátis com ${d.freeCredits} candidaturas completas.` : "<b>Cobrança desligada</b>: todos usam tudo. Configure PAYMENT_LINK_URL e STRIPE_WEBHOOK_SECRET para vender."}</p></div></div>
    <div class="grid g4" style="margin-bottom:16px">
      <div class="kpi"><span class="eyebrow">Contas</span><div class="v" data-count="${t.users}">${t.users}</div></div>
      <div class="kpi"><span class="eyebrow">Pro</span><div class="v" data-count="${t.active}">${t.active}</div><div class="h">${t.users ? Math.round((t.active / t.users) * 100) : 0}% das contas</div></div>
      <div class="kpi"><span class="eyebrow">Usaram o grátis todo</span><div class="v" data-count="${t.freeOut}">${t.freeOut}</div><div class="h">prontos para assinar</div></div>
      <div class="kpi"><span class="eyebrow">Candidaturas</span><div class="v" data-count="${t.prepared}">${t.prepared}</div><div class="h">${t.applied} enviadas</div></div></div>
    <form class="card row" id="grantf"><div style="flex:1;min-width:220px"><input name="email" type="email" required placeholder="email@cliente.com" aria-label="E-mail"></div><select name="days" aria-label="Duração" style="width:auto"><option value="30">30 dias</option><option value="7">7 dias</option><option value="90">90 dias</option><option value="0">Sem prazo</option></select><button class="btn primary">Liberar o Pro</button><span class="small muted">Funciona antes ou depois de a pessoa criar a conta (ex.: pagou por Pix ou Revolut).</span></form>
    <div class="card" style="overflow-x:auto"><table><tr><th>Nome</th><th>E-mail</th><th>Desde</th><th>Plano</th><th>Grátis usado</th><th>Preparadas</th><th>Enviadas</th><th></th></tr>
      ${d.users.map((u) => `<tr><td>${esc(u.name)}${u.isAdmin ? ' <span class="tag moss">admin</span>' : ""}</td><td>${esc(u.email)}</td><td>${esc((u.created_at || "").slice(0, 10))}</td>
        <td>${u.access ? `<span class="pro-badge">Pro</span> <span class="tiny muted">${esc(u.entitlement?.source || "")}${u.entitlement?.expires_at ? ` · até ${fmtDay(u.entitlement.expires_at.replace(" ", "T") + "Z")}` : ""}</span>` : '<span class="free-badge">Grátis</span>'}</td><td>${u.access ? "—" : `${u.credits_used}/${d.freeCredits}`}</td><td>${u.prepared}</td><td>${u.applied}</td>
        <td><div class="row" style="flex-wrap:nowrap;gap:6px">${u.isAdmin ? "" : u.access ? `<button class="btn sm" data-revoke="${esc(u.email)}">Tirar o Pro</button>` : `<button class="btn sm" data-grant="${esc(u.email)}">Dar o Pro</button>`}<button class="btn sm ghost" data-reset="${esc(u.email)}">Nova senha</button></div></td></tr>`).join("")}</table></div>
    ${d.pendingEntitlements.length ? `<div class="card"><h3>Pagaram ou foram liberados, mas ainda sem conta</h3>${d.pendingEntitlements.map((e) => `<div>${esc(e.email)}: ${esc(e.status)} (${esc(e.source)})</div>`).join("")}</div>` : ""}`);
  $("#grantf").onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => { const fd = new FormData(e.target); await api("/api/admin/grant", { method: "POST", body: { email: fd.get("email"), days: +fd.get("days") } }); toast("Pro liberado."); viewAdmin(); }); };
  $("#main").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.grant) busy(b, async () => { await api("/api/admin/grant", { method: "POST", body: { email: b.dataset.grant } }); viewAdmin(); });
    if (b.dataset.revoke && confirm(`Tirar o Pro de ${b.dataset.revoke}?`)) busy(b, async () => { await api("/api/admin/revoke", { method: "POST", body: { email: b.dataset.revoke } }); viewAdmin(); });
    if (b.dataset.reset && confirm(`Gerar nova senha para ${b.dataset.reset}?`)) busy(b, async () => {
      const r = await api("/api/admin/reset-password", { method: "POST", body: { email: b.dataset.reset } });
      openModal(`<h2>Nova senha</h2><p>Envie para <b>${esc(b.dataset.reset)}</b> e peça para trocar em Conta → Trocar senha:</p><pre class="desc" style="font-size:20px;font-family:var(--mono)">${esc(r.tempPassword)}</pre>`, { narrow: true });
    });
  });
}

// Filtros "Meio período" e "Sem experiência" (src/worktype.js): só o que o texto da vaga diz.
// O detector só carrega quando a pessoa liga um dos filtros (fora da 1ª tela).
let workType = null;
const wtReady = () => (workType ? Promise.resolve() : import("./worktype.js").then((m) => { workType = m.workType; }));
const wtOk = (j) => { if (!workType || (!state.wt?.part && !state.wt?.entry)) return true; const w = workType({ title: j.title, description: j.description || j.snippet || "", hours: j.hours }); return (!state.wt.part || w.part) && (!state.wt.entry || w.entry); };

// Indicar a um amigo (public/sem-cv.js): só o endereço do site, sem código, sem rastreio.
const shareAppBtn = (cls = "btn ghost") => `<button type="button" class="${cls}" data-shareapp>${icon("send")} Mandar o StampWise para um amigo</button>`;
const bindShareApp = () => import("./sem-cv.js").then((m) => m.bindShareApp(toast)).catch(() => {});

// ---------- guia Irlanda ----------
async function viewGuia() {
  const G = await import("./guia.js");
  layout("guia", G.guiaHtml({ visa: state.profile?.ireland?.visaStatus || "" }) + `<p class="center small muted guia-share">Conhece alguém procurando emprego na Irlanda? ${shareAppBtn("linkbtn")}</p>`);
  bindShareApp();
  $$("[data-guia]").forEach((b) => (b.onclick = () => $(`#guia-${b.dataset.guia}`)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" })));
}

// ---------- ajuda ----------
async function viewHelp() {
  state.sources = await api("/api/sources");
  const faq = [
    ["Por onde eu começo?", "Monte o perfil (envie o CV ou responda as perguntas) e abra o Modo Turbo no computador. Nas vagas com a etiqueta “envio em 1 clique”, o StampWise faz o CV e envia. Nas outras, clique em “Preparar CV”, abra a candidatura e siga os 4 passos."],
    ["O que é o “encaixe”?", "Um número de 0 a 100 que compara uma vaga com o seu perfil. Acima de 70 é ótimo. É diferente da nota do perfil (em Meu perfil), que mede se o seu perfil está completo."],
    ["O CV inventa coisas?", "Não. Ele só usa o que você contou no perfil. O que a vaga pede e você não tem aparece como “faltando”, para você decidir."],
    ["Quais vagas o StampWise envia sozinho?", "As de formulário Greenhouse ou Workable (hoje cerca de 1 em cada 3 vagas do feed; em hotelaria e varejo são menos), pelo Modo Turbo ou pelo botão “Enviar com StampWise”. Roda no computador, no Chrome com a extensão. Só entra uma vaga quando todas as perguntas têm resposta sua e o CV passa na checagem. As 3 primeiras você confere antes de enviar, e “enviada” só aparece com a página de confirmação da empresa. LinkedIn e Indeed proíbem robôs: lá o StampWise nunca envia, só prepara o CV e captura a vaga."],
    ["Como baixo o CV em PDF?", "Abra a candidatura e vá ao passo 1, “Baixar PDF”. Se o CV ainda tiver texto em português, o download fica bloqueado até corrigir. O PDF tem texto de verdade, lido sem problema pelos sistemas de recrutamento (ATS)."],
    ["O que a extensão faz?", "Nos sites de candidatura (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Workday e outros), ela preenche nome, contato, LinkedIn, cidade e a carta, e anexa o CV e a carta em PDF daquela vaga. Perguntas que só você pode responder (salário, data de início, diversidade) ficam em branco e destacadas, e o envio nesses sites é seu. Nas vagas do Modo Turbo, ela envia por você com as suas respostas prontas. No LinkedIn, Indeed, IrishJobs e outros, o botão “Capturar vaga” traz a vaga para o StampWise."],
    ["Já me candidatei por fora. Posso acompanhar aqui?", "Sim: em Candidaturas, “Registrar candidatura feita por fora”, ou abra uma vaga salva e clique em “Já me candidatei”. É grátis e sem limite."],
    ["O que é follow-up?", "Um e-mail curto para o recrutador perguntando sobre a vaga, uma semana depois de enviar. Mostra interesse e lembra o recrutador de você. O StampWise avisa a hora e escreve o texto."],
  ];
  layout("help", `<div class="pagehead"><div><span class="eyebrow">Ajuda</span><h1 style="margin-top:6px">Como tirar o máximo do StampWise.</h1></div></div>
  <div class="card" id="extensao"><div class="row"><h3 style="margin:0">${icon("sparkle")} Extensão para Chrome e Edge</h3><span class="spacer"></span>${EXT.on ? `<span class="tag ok">${icon("check")} instalada</span>` : ""}</div>
    <p class="muted">Envia as candidaturas do Modo Turbo (formulários Greenhouse e Workable) numa janela separada, com as suas respostas prontas. Em outros sites, preenche o formulário para você conferir e enviar. E captura vagas do LinkedIn, Indeed e IrishJobs.</p>
    ${MOBILE && !EXT.on ? `<p class="callout" style="margin:0">${icon("laptop")}<span>A extensão existe só no computador (Chrome ou Edge). Abra o StampWise lá para enviar pela extensão as vagas que aceitam. No celular você busca vagas e prepara os CVs.</span></p>` : EXT.on ? `<p class="small" style="margin:0">Tudo certo. Abra uma candidatura e use <b>Abrir e preencher</b> no passo 3.</p>`
      : SITE.extensionStoreUrl ? `<a class="btn primary" href="${esc(SITE.extensionStoreUrl)}" target="_blank" rel="noopener">${icon("download")} Instalar da Chrome Web Store</a>`
      : `<ol class="small" style="margin:0 0 12px;padding-left:20px"><li>Baixe o arquivo e descompacte (clique com o botão direito e escolha Extrair tudo).</li><li>No Chrome, abra <b>chrome://extensions</b> e ligue o <b>Modo do desenvolvedor</b> (canto superior direito).</li><li>Clique em <b>Carregar sem compactação</b> e escolha a pasta descompactada.</li><li>Volte aqui e recarregue a página.</li></ol>
      <a class="btn primary" href="stampwise-extension.zip" download>${icon("download")} Baixar a extensão</a>`}</div>
  ${LOCAL ? `<div class="callout warn">${icon("bulb")}<div><b>Versão gratuita do navegador.</b> Tudo roda aqui e os dados ficam só neste navegador (use “Meus dados” para fazer backup). As vagas reais e o CV em PDF funcionam aqui. Importar vaga por link, alertas e envio automático por e-mail precisam da versão com servidor.</div></div>` : ""}
  <div class="card faq">${faq.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join("")}</div>
  <div class="grid g2"><div class="card"><h3>${icon("flag")} Dicas para o mercado irlandês</h3><ul style="padding-left:18px;margin:0" class="stack">
    <li>CV de no máximo 2 páginas, sem foto, data de nascimento ou estado civil.</li>
    <li>Deixe claro seu direito de trabalho (Stamp 2, Stamp 4, EU…). O CV gerado já tem essa linha.</li>
    <li>Telefone irlandês (+353) e endereço na Irlanda aumentam a taxa de resposta.</li>
    <li>Inglês britânico: “organise”, “CV”, “references available on request”.</li>
    <li>Sem resposta em ~3 semanas costuma ser “não”. Siga em frente: o app marca isso sozinho.</li></ul></div>
  <div class="card"><h3>${icon("globe")} Sites de vagas conectados</h3><table>
    ${state.sources.map((s) => `<tr><td>${esc(s.label)}</td><td>${s.kind === "job" ? "Emprego" : "Freelance"}</td><td>${s.enabled ? `<span class="tag ok">ativo</span>` : `<span class="tag">não configurado</span>`}</td></tr>`).join("")}
    ${LOCAL ? "" : `<tr><td>Qualquer site pelo link (LinkedIn, IrishJobs, Indeed…)</td><td>Emprego</td><td><span class="tag ok">ativo</span></td></tr>`}</table></div></div>
  ${cfg().contactEmail || SITE.contactEmail ? `<div class="card"><h3>${icon("mail")} Fale com a gente</h3><p style="margin:0">Escreva para <a href="mailto:${esc(cfg().contactEmail || SITE.contactEmail)}">${esc(cfg().contactEmail || SITE.contactEmail)}</a>.</p></div>` : ""}
  ${installCard()}
  <div class="card" id="relatar"><h3>${icon("alert")} Relatar problema</h3>
    <p class="muted" style="margin-top:0">Algo deu errado? Este texto tem só os erros técnicos guardados neste aparelho, sem CV, e-mail ou perfil. Conte o que você fazia, confira e ${cfg().contactEmail || SITE.contactEmail ? "mande por e-mail" : "copie para mandar a quem preferir"}.</p>
    <textarea id="errtext" aria-label="Texto do relatório" rows="8" class="small" style="width:100%;font-family:var(--mono,monospace)">${esc(errlog.reportText())}</textarea>
    <div class="row" style="margin-top:10px;gap:8px"><button class="btn primary" id="errsend">${icon(cfg().contactEmail || SITE.contactEmail ? "mail" : "copy")} ${cfg().contactEmail || SITE.contactEmail ? "Enviar por e-mail" : "Copiar texto"}</button>${errlog.errors().length ? `<button class="btn ghost" id="errclear">Apagar o registro</button>` : ""}</div></div>`);
  wireHelpExtras();
}
// Ajuda: instalar o app e relatar problema (public/offline.js, public/errlog.js).
function installCard() {
  const inst = globalThis.matchMedia?.("(display-mode: standalone)")?.matches || navigator.standalone === true;
  if (inst || !LOCAL) return "";
  if (window.__swInstall) return `<div class="card" id="instalar"><h3>${icon("download")} Instalar o StampWise</h3><p class="muted" style="margin-top:0">Abre como app, funciona sem internet e mostra no ícone quantas coisas esperam você.</p><button class="btn primary" id="instbtn">${icon("download")} Instalar</button></div>`;
  if (/iPhone|iPad|iPod/.test(navigator.userAgent)) return `<div class="card" id="instalar"><h3>${icon("download")} Instalar no iPhone</h3><p class="muted" style="margin:0">No Safari, toque em Compartilhar e depois em <b>Adicionar à Tela de Início</b>. Abre como app e funciona sem internet.</p></div>`;
  return "";
}
function wireHelpExtras() {
  const ib = $("#instbtn");
  if (ib) ib.onclick = async () => {
    const o = offline || (await import("./offline.js"));
    const r = await o.promptInstall();
    if (r === "accepted") { toast("Pronto: o StampWise está na sua tela inicial."); $("#instalar")?.remove(); }
  };
  const send = $("#errsend");
  if (send) send.onclick = async () => {
    const how = await errlog.report({ text: $("#errtext").value, email: cfg().contactEmail || SITE.contactEmail || "" });
    if (how === "copied") toast("Texto copiado. Cole no e-mail ou na mensagem.");
    else if (!how) { $("#errtext").select(); toast("Não deu para copiar sozinho: o texto está selecionado, copie com Ctrl+C.", true); }
  };
  const clr = $("#errclear");
  if (clr) clr.onclick = () => { errlog.clear(); $("#errtext").value = errlog.reportText(); clr.remove(); toast("Registro apagado."); };
}

// ---------- roteador ----------
let routeSeq = 0;
addEventListener("unhandledrejection", (e) => { if (e.reason?.stale) e.preventDefault(); });
async function route() {
  if (!state.me) return;
  const seq = ++routeSeq;
  extSync();
  const wait = sessionStorage.getItem("sw-capture-wait");
  if (wait) { sessionStorage.removeItem("sw-capture-wait"); importCaptured(JSON.parse(wait)); }
  const [, view = "dashboard", arg] = location.hash.split("/");
  $("#sheet")?.classList.remove("open");
  // Troca de tela lenta (> 250 ms): esqueleto no formato da tela; se a tela não abrir, um erro com "Tentar de novo".
  const changed = view !== state.lastRouted; state.lastRouted = view;
  const skel = changed && LAYOUT_VIEWS.has(view) && $("#main") ? setTimeout(() => { const m = $("#main"); if (m && seq === routeSeq) { m.setAttribute("aria-busy", "true"); m.innerHTML = skelPage(view); } }, 250) : 0;
  try {
    if (view === "dashboard") await viewDashboard();
    else if (view === "hoje") { await viewDashboard(); $("#hoje")?.scrollIntoView({ block: "start" }); }
    else if (view === "start") await viewStart(arg || "1");
    else if (view === "novo") await viewNovo();
    else if (view === "pronto") await viewMagic();
    else if (view === "profile") await viewProfile(arg || "base", true);
    else if (view === "search") await viewSearch("job");
    // Versão do navegador: não há busca de freelas (QA-14). Sobra o honesto: colar o anúncio, em Vagas salvas.
    else if (view === "freelance") { if (LOCAL) { history.replaceState(null, "", "#/jobs"); await viewJobs(); addManual("freelance"); } else await viewSearch("freelance"); }
    else if (view === "jobs") await viewJobs();
    else if (view === "pipeline") await viewPipeline(arg);
    else if (view === "turbo") await viewTurbo(arg);
    else if (view === "guia") await viewGuia();
    else if (view === "help") await viewHelp();
    else if (view === "account") await viewAccount();
    else if (view === "admin" && state.me.isAdmin) await viewAdmin();
    else location.hash = "#/dashboard";
    if (view !== "start") app.onclick = null;
  } catch (e) { if (state.me && !e?.stale && seq === routeSeq) fail(e); else if (!e?.stale) console.warn("tela antiga:", e); }
  finally {
    clearTimeout(skel);
    const m = $("#main");
    if (m?.getAttribute("aria-busy") === "true" && seq === routeSeq) { state.lastRouted = ""; m.removeAttribute("aria-busy"); m.innerHTML = `<div class="hj-err page-err">${icon("bulb")}<p>Não deu para abrir esta tela.</p><button type="button" class="btn sm" data-reroute>Tentar de novo</button></div>`; }
  }
}
const skelPage = (view) => `<div class="sk-page" aria-label="Carregando"><i class="sk-l s"></i><i class="sk-l h"></i>${view === "pipeline" ? `<div class="sk-cols">${"<i class='sk-box'></i>".repeat(3)}</div>` : view === "dashboard" ? `<i class="sk-box hero"></i>${skelCards(3)}` : skelCards(4)}</div>`;
document.addEventListener("click", (e) => { if (e.target.closest("[data-reroute]")) route(); });
window.addEventListener("hashchange", async () => {
  if (!state.me) { const m = authFromHash(); return m ? showAuth(m) : renderLanding(); }
  if (authFromHash()) return state.me.guest ? showAuth(authFromHash()) : (history.replaceState(null, "", "#/dashboard"), route());
  if (authCtl) { authCtl.destroy(); authCtl = null; document.body.classList.remove("is-auth"); }
  $("#modal").hidden = true; document.body.style.overflow = "";
  await flushSave(); // não perde o que foi digitado no perfil
  route(); window.scrollTo(0, 0);
});

const boxFile = (box) => box?.file || (box?.text && box.text.trim().length > 50 ? new File([box.text], "cv.txt", { type: "text/plain" }) : null);
const onboardKey = () => `jp-onboarded:${state.me?.email || ""}`;
async function boot() {
  app.classList.remove("prerendered"); // a cópia pronta da página inicial (para buscadores) sai de cena aqui
  const wanted = authFromHash();
  // Arquivo que chegou de fora (Compartilhar do Android, "Abrir com" no PC): vai direto para a leitura.
  const sh = await shareP;
  sh?.onIncomingFile?.((f, info) => handleIncoming(f, info));
  if (sh?.inboxFailed?.()) toast(sh.STRINGS.shareFailed, true);
  const inbox = sh?.hasInbox ? await sh.hasInbox().catch(() => false) : false;
  if (LOCAL) {
    state.config = { priceLabel: SITE.priceLabel, contactEmail: SITE.contactEmail, freeCredits: SITE.freeCredits ?? 3 };
    if (!local.signedIn() && inbox && !wanted) local.startGuest();
    if (!local.signedIn()) {
      if (wanted) return showAuth(wanted);
      if (!localStorage.getItem("jp-started") && (!location.hash || location.hash === "#/")) return renderLanding();
      return goAuth(local.hasAccounts() ? "login" : "register");
    }
    state.me = await api("/api/me"); state.profile = await api("/api/profile");
  } else {
    state.config ??= await fetch("/api/config").then((r) => r.json()).catch(() => ({}));
    try { state.me = await api("/api/me?soft"); } catch { state.me = null; }
    if (!state.me) {
      if (inbox && !wanted) { const box = await sh.takeInbox(); const f = boxFile(box); if (f) return handleIncoming(f, { source: box.source }); }
      return wanted ? showAuth(wanted) : renderLanding();
    }
    state.profile = await api("/api/profile");
  }
  // CV lido antes do cadastro (modo servidor) ou arquivo compartilhado: continua a leitura com a conta.
  const pend = sessionStorage.getItem("sw-pending-cv");
  const box = !pend && sh?.takeInbox ? await sh.takeInbox().catch(() => null) : null;
  if (pend || boxFile(box)) {
    sessionStorage.removeItem("sw-pending-cv");
    FR = { text: pend || "", file: pend ? null : boxFile(box), source: box?.source || "drop", prev: !profileEmpty(state.profile) ? structuredClone(state.profile) : null };
    history.replaceState(null, "", "#/novo");
    return route();
  }
  if (!location.hash || location.hash === "#/" || wanted) history.replaceState(null, "", profileEmpty(state.profile) && !localStorage.getItem(onboardKey()) ? "#/start" : "#/dashboard");
  await route();
  // Versão do navegador: o piloto roda quando o app abre (no máximo 1 vez por dia).
  if (LOCAL) {
    const ap = await api("/api/autopilot").catch(() => null);
    if (ap?.enabled && ap.roles.length && (!ap.lastRun || Date.now() - toDate(ap.lastRun) > 20 * 36e5)) {
      await pilotRun(null, true).catch(() => {});
      if (location.hash.startsWith("#/dashboard")) route();
    }
  }
}
// Offline, versão nova e feed do dia (public/offline.js, da plataforma). Opcional: sem o arquivo, nada muda.
let offline = null;
function startOffline() {
  import("./offline.js").then((o) => {
    offline = o;
    o.initOffline?.({
      onUpdate: (apply) => toast("Nova versão do StampWise.", false, { action: "Atualizar", onAction: () => apply() }),
      onNetwork: (online, info = {}) => setNetwork(online, info),
      onFeed: ({ added } = {}) => { if (added > 0 && state.me) toast(`${pl(added, "vaga nova", "vagas novas")} no feed de hoje.`, false, { action: "Ver", onAction: () => (location.hash = "#/search") }); },
      beforeReload: () => flushSave(),
    });
  }).catch(() => {});
}
boot().finally(() => { setTimeout(startOffline, 0); setTimeout(warmReader, 900); setTimeout(refreshAttention, 1200); });
// "O que precisa de você" (public/attention.js): número no ícone do app instalado. Mesma conta que a extensão usa.
// A automação chama window.__swAttention({ newMatches }) quando calcula as novas de hoje.
let attnNew = null;
async function refreshAttention(o = {}) {
  try {
    if (Number.isFinite(o?.newMatches)) attnNew = o.newMatches;
    if (!state.me || !LOCAL) return null;
    const [{ attention, badgeCount, setBadge }, input] = [await import("./attention.js"), local.attentionInput?.()];
    if (!input) return null;
    const a = attention({ ...input, queue: EXT.q || null, newMatches: attnNew ?? state.me?.newJobs ?? 0 });
    await setBadge(badgeCount(a));
    return a;
  } catch { return null; }
}
window.__swAttention = refreshAttention;
addEventListener("message", (e) => { if (e.source === window && e.data?.source === "stampwise-ext" && e.data.type === "q-state") setTimeout(refreshAttention, 0); });
addEventListener("hashchange", () => setTimeout(refreshAttention, 300));
document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshAttention(); });
globalThis.caches?.keys?.().then((k) => errlog.setVersion(k.find((x) => x.startsWith("stampwise-shell-"))?.slice(16))).catch(() => {});
// Deixa o leitor de CV guardado (o service worker guarda o que passa por vendor/): soltar o CV funciona sem internet depois.
function warmReader() {
  if (!LOCAL) return;
  // O leitor de PDF tem ~430 KB gzip: só com rede boa (4G/Wi-Fi) e sem "economia de dados". Senão baixa quando a pessoa soltar o CV.
  const c = navigator.connection, fast = !c || (!c.saveData && (!c.effectiveType || c.effectiveType === "4g"));
  const go = () => {
    ["./cv-file.js", ...(fast ? ["./vendor/unpdf/index.mjs", "./vendor/unpdf/pdfjs.mjs"] : []), "./firstrun.js", "./share.js"].forEach((u) => import(u).catch(() => {}));
    local?.engineReady?.().catch(() => {}); // motor do CV e da busca, já com a 1ª tela pronta
    // O índice do feed: o plano da primeira vez e a busca usam o mesmo arquivo (o service worker guarda).
    IXP ||= fetch("feed/index.json").then((r) => (r.ok ? r.json() : Promise.reject(new Error("feed")))).catch(() => (IXP = null, null));
  };
  (window.requestIdleCallback || setTimeout)(go);
}
// Fechar a aba ou trocar de app no celular: grava o que foi digitado no perfil.
addEventListener("pagehide", () => { flushSave(); });
document.addEventListener("visibilitychange", () => { if (document.hidden) flushSave(); });
addEventListener("online", () => setNetwork(true));
addEventListener("offline", () => setNetwork(false));

// ---------- Modo Turbo: envio em 1 clique de verdade ----------
// Só entram as vagas que o StampWise envia sozinho, sem abrir site nem criar conta:
//  - formulário Greenhouse: a extensão preenche com o perfil e as respostas prontas, confere e envia;
//  - vaga que pede CV por e-mail: o servidor envia (na versão com servidor).
// O resto fica de fora, com o motivo. Nada é inventado: pergunta sem resposta pronta = a vaga espera você.
// Encaixe mínimo padrão: 60%. Abaixo disso a vaga aparece, mas nunca vem marcada.
const turbo = { jobs: [], sel: new Set(), apps: [], min: 60, batch: [] };
const TSTEPS = ["Achar vagas", "Escolher", "Gerar CVs", "Enviar"];
function turboSteps(n) {
  return `<ol class="tsteps">${TSTEPS.map((t, i) => `<li class="${i + 1 < n ? "done" : i + 1 === n ? "on" : ""}"><span>${i + 1 < n ? icon("check") : i + 1}</span>${t}</li>`).join("")}</ol>`;
}
const normTitle = (s) => String(s || "").toLowerCase().replace(/\(.*?\)|[-–|,].*$/g, "").replace(/\b(senior|junior|sr|jr|ii|iii|i)\b/g, "").replace(/\s+/g, " ").trim();
const companyKey = (s) => String(s || "").toLowerCase().replace(/\b(inc|ltd|limited|plc|group|ireland)\b|[^a-z0-9]/g, "");
async function viewTurbo(arg) {
  if (!state.profile) state.profile = await api("/api/profile");
  await rankReady();
  layout("turbo", `<div class="pagehead"><div><span class="eyebrow">${icon("bolt")} Modo Turbo</span><h1 style="margin-top:6px">${MOBILE ? "Prepare várias de uma vez." : "Enviar várias de uma vez."}</h1>
      <p class="sub">${MOBILE ? "No celular você acha as vagas e gera um CV e uma carta para cada uma. O envio sai do computador, no Chrome com a extensão." : "Só entram as vagas que o StampWise envia por você: o formulário é preenchido com o seu perfil e as suas respostas prontas, com um CV e uma carta para cada vaga, sem abrir site nem criar conta."}</p></div>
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
        <div class="chips" style="margin-top:8px">${ROLE_SUGGESTIONS.slice(0, 7).map((r) => `<button type="button" class="chip-add" data-r="${esc(r)}">+ ${esc(r)}</button>`).join("")}</div></div>
      <div class="row tf-row"><div style="flex:1;min-width:160px"><label>Onde</label><select name="location">${places.map((p) => `<option ${p === home ? "selected" : ""}>${esc(p)}</option>`).join("")}<option value="" ${home ? "" : "selected"}>Toda a Irlanda</option></select></div>
        <div style="flex:2;min-width:220px"><label>Encaixe mínimo com a vaga: <b id="tmv">${turbo.min}%</b></label><input type="range" name="min" min="0" max="90" step="5" value="${turbo.min}"></div></div>
      <button class="btn primary lg" id="tgo">${icon("search")} Achar vagas que o StampWise envia</button>
      <p class="tiny muted" style="margin:10px 0 0">Hoje cerca de 1 em cada 3 vagas do feed saem sozinhas (formulário Greenhouse ou Workable, pela extensão${LOCAL ? "" : ", ou CV por e-mail"}). Em hotelaria e varejo quase todas usam o SmartRecruiters: o StampWise preenche e você confere e clica em Enviar. As outras aparecem separadas, com o motivo.</p>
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
function laneJob(j) {
  const A = answersOf(), ap = j.apply || {};
  if (j.application && !["draft", "ready"].includes(j.application.status)) return { lane: "done", why: "Você já se candidatou" };
  if (turbo.recentTitle?.has(companyKey(j.company) + "|" + normTitle(j.title))) return { lane: "done", why: "Você já se candidatou a este cargo nesta empresa (últimos 90 dias)" };
  if (!LOCAL && j.apply_email) return { lane: "ready", via: "email" };
  if (ap.mm) return { lane: "out", why: "Pede alguém de fora da Irlanda ou outro idioma" };
  // Preenchida para você (SmartRecruiters): a extensão preenche e você confere e clica em Enviar. Nunca conta como 1 clique.
  if (ap.oc === "assist" && OC.laneOf({ ...ap, apply_email: null }, { ext: true, auto: autoNorm(turbo.auto) }).lane === "assist") return { lane: "assist", via: "assist", noExt: !(EXT.on && EXT.sr) };
  const autoAts = ap.ats === "greenhouse" || (ap.ats === "workable" && turbo.auto?.workable === true);
  if (ap.oc !== "form" || !autoAts) {
    return { lane: "out", why: ap.ats === "lever" ? "O site da vaga exige captcha" : ap.ats === "greenhouse" ? "Pergunta própria da empresa que só você pode responder" : ["workable", "smartrecruiters", "ashby"].includes(ap.ats) ? "Formulário que o StampWise ainda não envia sozinho" : ap.ats ? "Candidatura no site da empresa" : j.apply_email ? "Pede o CV por e-mail (envio automático só na versão com servidor)" : "Candidatura no site da empresa, com cadastro" };
  }
  // A mesma regra do plano da primeira vez (src/firstrun.js): OC.laneOf. Assim os números batem entre as telas.
  const L = OC.laneOf({ ...ap, apply_email: null }, { answers: A, ext: true, auto: autoNorm(turbo.autoOn === false ? { greenhouse: false } : turbo.auto) });
  if (!L.ok) return L.needs?.length ? { lane: "needs", needs: L.needs } : { lane: "out", why: "Envio automático pausado pelo StampWise (manutenção)" };
  if (!EXT.on || !EXT.queue) return { lane: "ext", via: "form" };
  return { lane: "ready", via: "form" };
}
// Vaga de outra área (o encaixe já diz): nunca entra sozinha na seleção; só se a pessoa marcar.
const offField = (j) => (j?.match_data?.blockers || []).includes("off_field");
function turboSelectDefault() {
  const per = { ...(turbo.perCompany || {}) };
  turbo.sel = new Set();
  for (const j of turbo.jobs) {
    const ln = laneJob(j);
    if (!(ln.lane === "ready" || (ln.lane === "assist" && !ln.noExt && !MOBILE)) || (j.match_score || 0) < turbo.min || offField(j)) continue;
    const c = companyKey(j.company);
    if ((per[c] || 0) >= 2) continue;
    per[c] = (per[c] || 0) + 1; turbo.sel.add(j.id);
  }
}
function turboPick() {
  const J = turbo.jobs.map((j) => ({ j, l: laneJob(j) }));
  const ready = J.filter((x) => x.l.lane === "ready"), needs = J.filter((x) => x.l.lane === "needs"), ext = J.filter((x) => x.l.lane === "ext"), out = J.filter((x) => ["out", "done"].includes(x.l.lane));
  const assist = J.filter((x) => x.l.lane === "assist"), assistOff = MOBILE || assist.some((x) => x.l.noExt);
  const byNeed = {};
  needs.forEach((x) => x.l.needs.forEach((k) => (byNeed[k] = (byNeed[k] || 0) + 1)));
  const ansNeeds = Object.keys(byNeed).filter((k) => !NEED_PLACE[k]);
  const perSel = (j) => [...turbo.sel].map((id) => turbo.jobs.find((x) => x.id === id)).filter((x) => companyKey(x?.company) === companyKey(j.company)).length + (turbo.perCompany?.[companyKey(j.company)] || 0);
  const row = ({ j, l }) => {
    const on = turbo.sel.has(j.id), capped = !on && perSel(j) >= 2, noExt = l.lane === "assist" && (l.noExt || MOBILE);
    return `<label class="trow ${capped || noExt ? "dim" : ""}"><input type="checkbox" data-j="${j.id}" ${on ? "checked" : ""} ${capped || noExt ? "disabled" : ""}>${ring(j.match_score, 40)}
      <span class="tt"><b>${esc(j.title)}</b><small>${esc(j.company || "")}${j.location ? " · " + esc(j.location) : ""}</small></span>
      ${capped ? `<span class="tag">2 por empresa/mês</span>` : offField(j) ? `<span class="tag warn" title="Vaga de outra área. Só vai se você marcar.">outra área: marque para enviar mesmo assim</span>` : l.via === "email" ? `<span class="tag ok">${icon("mail")} por e-mail</span>` : l.lane === "assist" ? `<span class="tag">${icon("eye")} você clica Enviar</span>` : `<span class="tag ok">${icon("bolt")} formulário</span>`}</label>`;
  };
  $("#turbo").innerHTML = `${turboSteps(2)}${(turbo.warn || []).map((x) => `<div class="callout warn" style="margin-bottom:12px">${icon("bulb")}<div>${esc(x)}</div></div>`).join("")}
    <div class="tstat"><div><b>${J.length}</b><span>${J.length === 1 ? "vaga encontrada" : "vagas encontradas"}</span></div><div class="hl"><b>${ready.length + ext.length}</b><span>${ready.length + ext.length === 1 ? "sai" : "saem"} em 1 clique${ext.length && !ready.length ? (MOBILE ? " pelo computador" : " com a extensão") : ""}</span></div><div><b>${needs.length}</b><span>${needs.length === 1 ? "espera uma resposta sua" : "esperam respostas suas"}</span></div>${assist.length ? `<div><b>${assist.length}</b><span>${assist.length === 1 ? "preenchida para você" : "preenchidas para você"}</span></div>` : ""}</div>
    ${ext.length ? (MOBILE
      ? `<div class="callout" style="margin:12px 0">${icon("laptop")}<div><b>${pl(ext.length, "vaga sai", "vagas saem")} sozinha${ext.length > 1 ? "s" : ""} pelo computador.</b> O envio automático roda no Chrome do computador, com a extensão do StampWise. Abra o StampWise lá${LOCAL ? "" : " com esta mesma conta"}. No celular, prepare o CV pela lista de vagas e envie pelo site da empresa.</div></div>`
      : `<div class="callout gold" style="margin:12px 0">${icon("bolt")}<div><b>${pl(ext.length, "vaga sai", "vagas saem")} em 1 clique com a extensão.</b> ${EXT.on ? "Atualize a extensão do StampWise para a versão nova (envio automático)." : "Instale a extensão do StampWise no Chrome (2 minutos) e volte aqui."} <a href="#/help">Como instalar</a></div></div>`) + `<details class="tout"><summary>Ver ${pl(ext.length, "vaga", "vagas")}</summary><div class="tlist">${ext.map(({ j }) => `<div class="trow dim">${ring(j.match_score, 34)}<span class="tt"><b>${esc(j.title)}</b><small>${esc(j.company || "")}</small></span></div>`).join("")}</div></details>` : ""}
    ${Object.keys(byNeed).length ? `<div class="tneeds"><h3 style="margin:14px 0 6px">Responda uma vez e libere mais vagas</h3>
      ${Object.entries(byNeed).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<div class="row tneed"><span style="flex:1"><b>${esc(OC.NEED_LABEL[k] || k)}</b> <span class="muted small">libera ${pl(n, "vaga")}</span></span>${NEED_PLACE[k] ? `<a class="btn sm" href="${NEED_PLACE[k][0]}">${NEED_PLACE[k][1]}</a>` : `<button class="btn sm" data-ans-need="${k}">Responder</button>`}</div>`).join("")}
      ${ansNeeds.length ? `<div class="row" style="margin-top:6px"><button class="btn sm primary" data-ans-need="${ansNeeds.join(",")}">${ansNeeds.length > 1 ? `Responder ${ansNeeds.length} perguntas e liberar ${pl(needs.length, "vaga")}` : `Responder e liberar ${pl(needs.length, "vaga")}`}</button></div>` : ""}</div>` : ""}
    <h3 style="margin:18px 0 6px">Prontas para enviar</h3>
    <div class="row tbar"><button class="btn sm" id="tall">Marcar as de ${turbo.min}%+</button><button class="btn sm ghost" id="tnone">Desmarcar todas</button><span class="spacer"></span><span class="muted small"><b id="tn">${turbo.sel.size}</b> selecionadas</span></div>
    <div class="tlist">${ready.map(row).join("") || `<p class="muted small" style="padding:10px 2px">${needs.length ? "Responda as perguntas acima para liberar vagas." : ext.length ? (MOBILE ? "Estas vagas saem pelo computador, com a extensão." : "Instale a extensão para liberar as vagas de formulário.") : "Nenhuma vaga de envio em 1 clique nesta busca. Tente outros cargos ou toda a Irlanda."}</p>`}</div>
    ${assist.length ? `<h3 style="margin:18px 0 6px">Preenchidas para você</h3>
    <p class="small muted" style="margin:0 0 6px">O StampWise abre o formulário da empresa, preenche com o seu perfil e anexa o CV feito para a vaga. Você confere e clica em Enviar no site. Estas não saem sozinhas.${assistOff ? (MOBILE ? " Funciona no computador, com a extensão do Chrome." : ` Precisa da extensão do StampWise 1.3 ou mais nova. <a href="#/help">Como instalar</a>`) : ""}</p>
    <div class="tlist">${assist.map(row).join("")}</div>` : ""}
    ${out.length ? `<details class="tout"><summary>${out.length} fora do Turbo (precisam de você no site da empresa)</summary><div class="tlist">${out.map(({ j, l }) => `<div class="trow dim">${ring(j.match_score, 34)}<span class="tt"><b>${esc(j.title)}</b><small>${esc(j.company || "")} · ${esc(l.why)}</small></span></div>`).join("")}</div>
      <p class="tiny muted">Para estas, gere o CV pela lista de vagas e use “Abrir e preencher” da extensão: ela preenche o que der e você envia.</p></details>` : ""}
    <div class="row tsettings"><label class="row small" style="gap:6px;margin:0">Até <select id="tcap">${[5, 10, 15, 20, 30].map((n) => `<option ${n === qCap() ? "selected" : ""}>${n}</option>`).join("")}</select> envios por dia</label>
      <label class="row small" style="gap:6px;margin:0"><input type="checkbox" id="tauto" ${qAuto() ? "checked" : ""}> Depois das 3 primeiras conferidas, enviar sem eu conferir</label></div>
    <div class="row tfoot"><button class="btn ghost" id="tback">${icon("back")} Mudar busca</button><span class="spacer"></span><button class="btn primary lg" id="tgen">${icon("send")} Gerar CVs e enviar <span id="tn2">${turbo.sel.size}</span></button></div>`;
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
      : `<input data-ans="${k}" type="${kind === "num" ? "number" : "text"}" ${kind === "num" ? 'min="0" step="any" inputmode="decimal"' : ""} value="${esc(v)}"><button type="button" class="btn qnext" style="margin-top:12px">Próxima ${icon("arrow")}</button>`;
    return `<fieldset class="qcard" data-i="${i}" ${i ? "inert" : ""}><legend>${label}</legend>${hint ? `<p class="small muted">${hint}</p>` : ""}${i ? ctl : ctl.replace(/<(button type="button" class="qopt[^"]*"|input data-ans)/, "<$1 autofocus")}</fieldset>`;
  };
  openModal(`<form id="ansf" class="qflow" novalidate><div class="qhead"><span class="eyebrow">Respostas prontas · <span id="qn">1</span> de ${qs.length}</span><div class="meter"><i id="qbar" style="width:${100 / qs.length}%"></i></div></div>
    <div class="qviewport"><div class="qtrack">${qs.map(card).join("")}</div></div>
    <p class="tiny muted" style="margin:14px 0 0">Você responde uma vez e o StampWise usa em todos os formulários que perguntarem isso. Autorizações nunca vêm marcadas. Dá para mudar em Meu perfil › Respostas prontas.</p>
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
    await busy(e.submitter, async () => { await saveProfile(); closeModal(); toast("Respostas salvas."); turboSelectDefault(); if ($("#turbo")) turboPick(); });
  };
}
async function turboGenerate() {
  const list = turbo.jobs.filter((j) => turbo.sel.has(j.id));
  turbo.offOk = new Set(list.filter(offField).map((j) => j.id)); // marcadas pela pessoa mesmo sendo de outra área
  turbo.apps = [];
  $("#turbo").innerHTML = `${turboSteps(3)}
    <div class="tprog"><div class="row"><b>Gerando currículos sob medida</b><span class="spacer"></span><span class="muted small"><b id="tdone">0</b> de ${list.length}</span></div><div class="meter big"><i id="tbar" style="width:0%"></i></div></div>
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

// Texto em português no CV ou na carta não sai sozinho (a vaga é em inglês).
const PT_WORDS = /\b(não|você|experiência|trabalho|atendimento|empresa|equipe|também|clientes|vendas|responsável|através|além)\b/gi;
const hasPortuguese = (s) => (String(s || "").match(PT_WORDS) || []).length >= 2;
// Só o que sai impresso no CV (as dicas em português para você, em cv.advice, não contam).
const cvPrinted = (cv) => { if (!cv) return ""; const pick = (x) => (x == null ? "" : typeof x === "string" ? x : Array.isArray(x) ? x.map(pick).join(" ") : typeof x === "object" ? Object.values(x).map(pick).join(" ") : String(x));
  return pick([cv.headline, cv.summary, cv.experience, cv.skills, cv.education, cv.projects, cv.certifications, cv.languages]); };
// Prepara o envio de uma candidatura: lê o formulário ao vivo e monta as respostas.
// Workable: o formulário não aceita leitura pelo navegador; o robô do feed guarda a especificação em feed/f-<n>.json.
async function workableSpec(id) {
  const { shardOf } = await import("./feed.js");
  const r = await fetch(new URL(`./feed/f-${shardOf(id)}.json?v=${encodeURIComponent(turbo.feedV || "")}`, import.meta.url)).catch(() => null);
  return r?.ok ? (await r.json().catch(() => ({})))[id] || null : null;
}
// SmartRecruiters (preenchida para você): sem a lista de perguntas. A extensão preenche pelo perfil, anexa o CV
// e a pessoa confere e clica em Enviar no site. A mesma checagem de qualidade do envio automático.
async function assistItem(a, { allowOff = false } = {}) {
  const url = (OC.assistUrl || OC.srApplyUrl)?.(String(a.job?.url || "")), key = OC.queueKey?.({ url: a.job?.url || "" });
  if (!url || !key) return { error: "Não achamos o formulário desta vaga." };
  const L = a.cover_letter || {}, E = await cvEngine();
  if (hasPortuguese(cvPrinted(a.cv_data)) || hasPortuguese(L.body)) return { error: "O CV ou a carta tem texto em português. Revise antes de enviar.", fix: true };
  const gate = E.qualityGate({ profile: state.profile, job: a.job, cv: a.cv_data, letter: L, answers: [] });
  const stop = gate.blockers.filter((b) => b.code !== "location" && !(allowOff && b.code === "off_field"));
  if (stop.length) return { error: stop.map((b) => b.pt).join(" "), fix: true, offOnly: stop.every((b) => b.code === "off_field") };
  const files = await applicationFiles(a, a.cv_data, L);
  return { assist: true, item: { id: String(a.id), key, url, title: a.job?.title || "", company: a.job?.company || "", fills: [], files, assist: true, score: a.job?.match_score, posted: a.job?.posted_at || null } };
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
  if (hasPortuguese(cvPrinted(a.cv_data)) || hasPortuguese(L.body)) return { error: "O CV ou a carta tem texto em português. Revise antes de enviar.", fix: true };
  const gate = E.qualityGate({ profile, job: a.job, cv: a.cv_data, letter: L, answers: res.fills.filter((f) => f.src === "cv" || f.src === "saved").map((f) => ({ label: f.l, required: true, answer: String(f.v) })) });
  // Local diferente do que você procura vira aviso: foi você que escolheu a vaga.
  // Vaga de outra área bloqueia, a não ser que a pessoa marque "Enviar mesmo assim" para esta vaga.
  const stop = gate.blockers.filter((b) => b.code !== "location" && !(allowOff && b.code === "off_field"));
  if (stop.length) return { error: stop.map((b) => b.pt).join(" "), fix: true, offOnly: stop.every((b) => b.code === "off_field") };
  const files = await applicationFiles(a, a.cv_data, L);
  const warns = gate.warnings.filter((w) => ["seniority", "english_level", "letter_short", "years"].includes(w.code)).map((w) => w.pt);
  return { warns, item: { id: String(a.id), key, url: spec.url, title: a.job?.title || "", company: a.job?.company || "", fills: res.fills, files, score: a.job?.match_score, posted: a.job?.posted_at || null } };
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
      if (!LOCAL && a.job?.apply_email && !/^gh-/.test(a.job?.external_id || "")) {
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
      else if (r.offOnly) set("q", `${icon("bulb")} outra área`, `<span class="tiny">${esc(r.error)}</span><label class="check tiny" style="margin-top:6px"><input type="checkbox" data-offok="${a.id}"> Enviar mesmo assim</label>`);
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
      const q = await extQ("q-add", { items: [r.item], cap: qCap(), auto: qAuto() });
      if (q?.refused?.length) throw new Error(refusedText(q.refused[0].why));
      c.className = "tcard ok"; c.querySelector(".tc-st").innerHTML = `${icon("check")} na fila`; c.querySelector(".tc-doc").innerHTML = "";
      toast("Na fila de envio.", false, { action: "Acompanhar", onAction: () => { history.replaceState(null, "", "#/turbo/envios"); turboLive(); } });
    } catch (err) { box.checked = false; box.disabled = false; fail(err); }
  };
  if (items.length) {
    try {
      const r = await extQ("q-add", { items, cap: qCap(), auto: qAuto() });
      for (const x of r?.refused || []) { const c = $(`[data-a="${x.id}"]`); if (c) { c.className = "tcard err"; c.querySelector(".tc-st").textContent = x.why === "already_sent" ? "já enviada antes" : x.why === "company_limit" ? "já tem 2 nesta empresa no mês" : "já está na fila"; } }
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
    <form id="txf">${texts.map((m, i) => `<div style="margin-bottom:12px"><label>${esc(m.l)}</label><textarea rows="3" data-tx="${i}" required>${esc(m.draft || "")}</textarea>${m.draft ? `<span class="tiny muted">Rascunho feito com o seu perfil. Confira e ajuste.</span>` : ""}</div>`).join("")}${keys.length ? ansForm(keys) : ""}${keys.filter((k) => NEED_PLACE[k]).map((k) => `<p class="callout warn">${icon("bulb")}<span>${esc(OC.NEED_LABEL[k] || k)}. <a href="${NEED_PLACE[k][0]}">${NEED_PLACE[k][1]}</a></span></p>`).join("")}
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
      await extQ("q-add", { items: [r.item], cap: qCap(), auto: qAuto() });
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
const qCap = () => Math.min(30, Math.max(1, +localStorage.getItem("sw-cap") || 15));
const qAuto = () => localStorage.getItem("sw-auto") !== "0";
const qWaiting = () => (EXT.q?.items || []).filter((x) => ["needs_you", "needs_code", "unconfirmed", "review"].includes(x.st));
function turboLive() {
  const box = $("#turbo"); if (!box) return;
  // Redesenho ao vivo sem apagar o código que a pessoa está digitando.
  const typed = Object.fromEntries([...box.querySelectorAll("[data-code]")].map((f) => [f.dataset.code, f.c.value]));
  const focusId = document.activeElement?.closest?.("[data-code]")?.dataset.code;
  if (!EXT.on) { box.innerHTML = MOBILE ? empty("laptop", "Os envios rodam no computador", `A fila de envio fica no Chrome do computador, com a extensão do StampWise. Abra o StampWise lá${LOCAL ? "" : " com esta mesma conta"} para acompanhar.`, `<a class="btn" href="#/pipeline">Ver candidaturas</a>`)
    : empty("bolt", "A fila de envio fica na extensão", "Instale a extensão do StampWise no Chrome para enviar as vagas que aceitam envio automático e acompanhar aqui.", `<a class="btn primary" href="#/help">Instalar a extensão</a>`); return; }
  const q = EXT.q || { items: [] };
  const items = [...q.items].sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 60);
  const n = (st) => items.filter((x) => st.includes(x.st)).length;
  const card = (x) => {
    const [t, ic, cls] = x.st === "review" && (x.rel || x.assist) ? ["aberta, esperando você clicar em Enviar", "eye", "q"] : Q_ST[x.st] || [x.st, "clock", "wait"];
    const why = x.why ? `<span class="tiny">${esc(Q_WHY[x.why] || x.why)}${x.missing?.length ? `: ${esc(x.missing.slice(0, 2).join("; "))}` : x.detail ? `: ${esc(x.detail.slice(0, 120))}` : ""}</span>` : "";
    const acts = x.st === "sent" ? (safeUrl(x.proof?.url) ? `<a class="tiny" href="${esc(safeUrl(x.proof.url))}" target="_blank" rel="noopener" title="${esc(x.proof.text || "")}">${icon("check")} ver confirmação</a>` : x.byUser ? `<span class="tiny">marcada por você</span>` : "")
      : x.st === "needs_code" ? `<form class="row qcode" data-code="${esc(x.id)}" style="gap:6px"><input name="c" placeholder="Código do e-mail" autocomplete="one-time-code" style="max-width:150px" required><button class="btn sm primary">Enviar</button></form>`
      : ["needs_you", "unconfirmed", "review"].includes(x.st) ? `<div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn sm" data-qshow="${esc(x.id)}">${icon("external")} Mostrar</button><button class="btn sm ghost" data-qdone="${esc(x.id)}">Já enviei</button>${!x.submittedAt && x.st === "needs_you" ? `<button class="btn sm ghost" data-qretry="${esc(x.id)}">Tentar de novo</button>` : ""}<button class="btn sm ghost" data-qskip="${esc(x.id)}">Pular</button></div>` : "";
    return `<div class="tcard ${cls}"><div class="tc-top"><span class="tc-st">${icon(ic)} ${t}</span></div><b>${esc(x.title)}</b><small>${esc(x.company)}</small><div class="tc-doc">${why}${acts}</div></div>`;
  };
  box.innerHTML = `${turboSteps(4)}
    <div class="tstat"><div class="hl"><b>${n(["sent"])}</b><span>enviadas</span></div><div><b>${n(["queued", "opening", "filling", "armed", "submitting"])}</b><span>na fila</span></div><div><b>${qWaiting().length}</b><span>esperando você</span></div></div>
    <div class="row tbar"><span class="muted small">Hoje: ${q.sentToday || 0} de ${q.cap || qCap()} envios · ${q.reviewed >= 3 ? (q.auto ? "envio automático ligado" : "você confere cada envio") : `faltam ${3 - (q.reviewed || 0)} conferidas por você antes do automático`}</span><span class="spacer"></span>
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
// Resultado da extensão → candidaturas: "enviada" só com prova, uma vez só.
const qSynced = new Set(JSON.parse(localStorage.getItem("sw-qsynced") || "[]"));
let qWaitN = -1;
async function onQueue() {
  for (const x of EXT.q?.items || []) {
    if (x.st !== "sent" || qSynced.has(x.id) || !state.me) continue;
    qSynced.add(x.id); localStorage.setItem("sw-qsynced", JSON.stringify([...qSynced].slice(-500)));
    api(`/api/applications/${x.id}`, { method: "PATCH", body: { status: "applied", auto: { st: "sent", at: x.sentAt, proof: x.proof, answers: x.answers, byUser: !!x.byUser } } }).catch(() => {});
  }
  if (location.hash === "#/turbo/envios") turboLive();
  const w = qWaiting().length;
  if (w !== qWaitN) { const first = qWaitN < 0; qWaitN = w; if (!first && (location.hash === "#/" || location.hash === "#/dashboard" || location.hash === "")) route(); }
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
      <div class="tq">${ring(j.match_score, 64)}<div style="flex:1;min-width:0"><h2>${esc(j.title)}</h2><p class="muted" style="margin:2px 0 0">${esc(j.company || "")}${j.location ? " · " + esc(j.location) : ""}</p></div></div>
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
// Comemoração (oferta/contratado/fila concluída). Respeita "reduzir movimento".
function confetti() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const cv = document.createElement("canvas"); cv.className = "confetti"; document.body.appendChild(cv);
  const ctx = cv.getContext("2d"), W = (cv.width = innerWidth), H = (cv.height = innerHeight);
  const cols = ["#e9b949", "#9fd3b5", "#f4f1ea", "#1d5439", "#d8643a"];
  const ps = Array.from({ length: 140 }, () => ({ x: W / 2 + (Math.random() - 0.5) * 200, y: H * 0.35, vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 14 - 4, r: Math.random() * 6 + 4, c: cols[(Math.random() * cols.length) | 0], a: Math.random() * 6, s: Math.random() * 0.3 - 0.15 }));
  let t = 0;
  (function f() {
    ctx.clearRect(0, 0, W, H);
    ps.forEach((p) => { p.vy += 0.35; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.a += p.s; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore(); });
    if (++t < 150) requestAnimationFrame(f); else cv.remove();
  })();
}

// Garantia de resposta (honesta): Pro + pelo menos GUARANTEE.apps candidaturas enviadas em GUARANTEE.days dias
// e nenhuma resposta registrada (nem um "não") = reembolso de 100%. O reembolso é feito pelo suporte no Stripe.
const GUARANTEE = { apps: 30, days: 30 };
function guaranteeCard(all) {
  const s = all.guarantee || all; // janela de 30 dias, sem vagas de exemplo
  const pct = Math.min(100, Math.round((s.applied / GUARANTEE.apps) * 100));
  const got = s.responded > 0;
  return `<div class="card guar"><div class="row"><span class="seal">${icon("shield", "lg")}</span><div style="flex:1;min-width:220px"><h3 style="margin:0">Garantia de resposta</h3>
      <p class="small muted" style="margin:4px 0 0">Envie ${GUARANTEE.apps} candidaturas pelo StampWise em ${GUARANTEE.days} dias. Se nenhuma empresa responder, nem com um “não”, devolvemos 100% do valor.</p></div></div>
    ${got ? `<p class="small" style="margin:14px 0 0">${icon("check")} <b>Você já recebeu ${s.responded} resposta${s.responded > 1 ? "s" : ""}.</b> O método está funcionando: siga no ritmo.</p>`
      : `<div class="meter" style="margin-top:14px"><i style="width:${pct}%"></i></div><p class="tiny muted" style="margin:6px 0 0"><b>${s.applied}</b> de ${GUARANTEE.apps} candidaturas enviadas nos últimos ${GUARANTEE.days} dias. Registre no quadro cada resposta que chegar.${s.applied >= GUARANTEE.apps ? ` Chegou a ${GUARANTEE.days} dias sem nenhuma resposta? ${cfg().contactEmail ? `<a href="mailto:${esc(cfg().contactEmail)}?subject=Garantia%20de%20resposta">Peça o reembolso</a>` : "Fale com o suporte para o reembolso"}.` : ""}</p>`}</div>`;
}
