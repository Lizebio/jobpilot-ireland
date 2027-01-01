// StampWise: app de página única, sem build. Rotas por hash (#/painel etc.).
import { esc, icon, brandLockup, logoMark } from "./ui.js";
import { safeUrl } from "./safe.js";
import { landingHtml, oneclickShare, oneclickCount, applyFeedAge } from "./landing.js";
import { mountAuth } from "./auth.js";
import * as errlog from "./errlog.js";
let navM = null; // public/nav.js, carregado logo depois da abertura

// ---------- telas carregadas sob demanda (divisão do app.js, rodada 5) ----------
// Cada tela é um módulo (screen-*.js) que importa daqui o que usa. A 1ª chamada baixa o arquivo (o service worker já guardou).
const SCREENS = {
  apps: () => import("./screen-apps.js"),
  dash: () => import("./screen-dashboard.js"),
  start: () => import("./screen-start.js"),
  profile: () => import("./screen-profile.js"),
  search: () => import("./screen-search.js"),
  turbo: () => import("./screen-turbo.js"),
  account: () => import("./screen-account.js"),
  help: () => import("./screen-help.js"),
};
const screenP = {};
function screen(g) {
  // Outra aba atualizou o app: a tela nova não combina com este app.js velho. Recarrega em vez de misturar versões.
  if (!screenP[g] && offline?.isStale?.()) { offline.reloadNow(); return new Promise(() => {}); }
  return (screenP[g] ||= SCREENS[g]().catch((e) => { delete screenP[g]; throw e; }));
}
function addManual(...a) { return screen("search").then((m) => m.addManual(...a)); }
function formItem(...a) { return screen("turbo").then((m) => m.formItem(...a)); }
function openApplication(...a) { return screen("apps").then((m) => m.openApplication(...a)); }
function textsModal(...a) { return screen("turbo").then((m) => m.textsModal(...a)); }
function turboLive(...a) { return screen("turbo").then((m) => m.turboLive(...a)); }
function turboScan(...a) { return screen("turbo").then((m) => m.turboScan(...a)); }
function turboSend(...a) { return screen("turbo").then((m) => m.turboSend(...a)); }
function viewAccount(...a) { return screen("account").then((m) => m.viewAccount(...a)); }
function viewAdmin(...a) { return screen("account").then((m) => m.viewAdmin(...a)); }
function viewDashboard(...a) { return screen("dash").then((m) => m.viewDashboard(...a)); }
function viewGuia(...a) { return screen("help").then((m) => m.viewGuia(...a)); }
function viewHelp(...a) { return screen("help").then((m) => m.viewHelp(...a)); }
function viewJobs(...a) { return screen("apps").then((m) => m.viewJobs(...a)); }
function viewMagic(...a) { return screen("start").then((m) => m.viewMagic(...a)); }
function viewNovo(...a) { return screen("start").then((m) => m.viewNovo(...a)); }
function viewPipeline(...a) { return screen("apps").then((m) => m.viewPipeline(...a)); }
function viewProfile(...a) { return screen("profile").then((m) => m.viewProfile(...a)); }
function viewSearch(...a) { return screen("search").then((m) => m.viewSearch(...a)); }
function viewStart(...a) { return screen("start").then((m) => m.viewStart(...a)); }
function viewTurbo(...a) { return screen("turbo").then((m) => m.viewTurbo(...a)); }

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
// Baixam em paralelo. oneclick.js (16 KB gzip) não segura a 1ª tela: entrar no app (enterApp, route) espera por ele.
const ocP = import("./oneclick.js");
const local = LOCAL ? await import("./local-api.js") : null;
let OC = {};
const ocReady = () => ocP.then((m) => { if (OC !== m) { OC = m; NEED_FIELDS = m.NEED_FIELDS_OF || NEED_FIELDS; } });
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
  // Celular, telas com a barra de baixo: o aviso fica logo acima dela e das barras grudadas no rodapé (QA-M5: no topo
  // ele cobria o resumo da busca e o botão Filtros). Com janela aberta ou teclado, continua no topo.
  const lift = MOBILE && $(".tabbar")?.offsetHeight && $("#modal").hidden && !document.body.classList.contains("kb-open") ? toastLift() : 0;
  if (lift) t.style.setProperty("--toast-b", `${lift + 10}px`);
  t.className = "show" + (err ? " err" : "") + (action ? " act" : "") + (lift ? " low" : "");
  t.setAttribute("role", err ? "alert" : "status");
  if (action) { t.querySelector(".toast-act").onclick = () => { t.className = ""; onAction?.(); }; t.firstChild.onclick = () => { clearTimeout(toastT); t.className = ""; }; } // tocar no texto dispensa
  // Aviso com botão também sai sozinho (no celular ele fica no topo, por cima da tela); só o "sticky" espera a pessoa.
  clearTimeout(toastT); if (!sticky) toastT = setTimeout(() => (t.className = ""), action ? 9000 : err ? 6000 : MOBILE ? 3000 : 3800);
}
// Altura ocupada no rodapé por barras fixas ou grudadas (barra de abas, barra de ação da tela), medida do fundo para cima.
function toastLift() {
  const x = innerWidth / 2; let top = innerHeight;
  for (let y = innerHeight - 2; y > innerHeight * .55; y -= 8) {
    let el = document.elementFromPoint(x, y), fixed = false;
    for (let i = 0; el && i < 10 && el !== document.body; i++, el = el.parentElement) { const p = getComputedStyle(el).position; if (p === "fixed" || p === "sticky") { fixed = true; break; } }
    if (!fixed) break;
    top = y;
  }
  return Math.max(0, Math.round(innerHeight - top));
}
// Plural simples, sem "vaga(s)": pl(1, "vaga") = "1 vaga"; pl(3, "vaga") = "3 vagas".
const pl = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
// Celular/tablet: a extensão do Chrome não existe lá. O envio automático roda no computador.
const MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
const ANDROID = /Android/i.test(navigator.userAgent), FIREFOX = /Firefox\//.test(navigator.userAgent);
// Envio automático aqui: no computador (com a extensão, ou pedindo para instalar) e no celular só quando a extensão
// está neste navegador (Firefox para Android). MOBILE continua valendo para o layout.
const autoHere = () => !MOBILE || Boolean(EXT.on && EXT.queue);
// iPhone: o Safari só mostra o :active (botão que afunda, aba que reage ao dedo) se a página ouve touchstart.
document.addEventListener("touchstart", () => {}, { passive: true });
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
    $("#fullbk") && ($("#fullbk").onclick = () => backupNow());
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
new MutationObserver(() => { if (!lblQueued) { lblQueued = true; queueMicrotask(() => { lblQueued = false; linkLabels(app); hintFields(app); }); } }).observe(app, { childList: true, subtree: true });
// Teclado certo no celular para cada campo, em todo o app, sem mexer em cada tela: e-mail, telefone, endereço, número,
// preenchimento automático (nome, e-mail, telefone) e a tecla de Enter ("Buscar" na busca, "Ir" no último campo de
// um formulário, que é o que o Enter faz). Só completa o que a tela não definiu.
const hinted = new WeakSet();
function hintFields(root) {
  for (const f of root.querySelectorAll("input, textarea")) {
    if (hinted.has(f)) continue; hinted.add(f);
    const t = f.type, key = f.name || f.dataset.bind || f.dataset.f || f.id || "";
    const set = (k, v) => { if (!f.hasAttribute(k)) f.setAttribute(k, v); };
    if (/^(checkbox|radio|file|range|hidden|button|submit|color|date|datetime-local|time|month|password)$/.test(t)) continue;
    if (t === "email" || /(^|\.)e?mail$/i.test(key)) { set("autocomplete", "email"); set("inputmode", "email"); set("autocapitalize", "off"); set("spellcheck", "false"); }
    else if (t === "tel" || /(^|\.)phone$/.test(key)) { if (t === "text") f.type = "tel"; set("autocomplete", "tel"); }
    else if (t === "url" || /(^|\.)(linkedin|website|url)$/.test(key)) { set("inputmode", "url"); set("autocapitalize", "off"); set("autocorrect", "off"); set("spellcheck", "false"); }
    else if (t === "number") set("inputmode", "decimal");
    else if (/(^|\.)name$/.test(key) && f.tagName === "INPUT") { set("autocomplete", "name"); set("autocapitalize", "words"); }
    else if (/one-time-code/.test(f.autocomplete) || f.classList.contains("xfer-code")) { set("autocorrect", "off"); set("spellcheck", "false"); }
    if (f.tagName !== "INPUT") continue;
    const form = f.form, fields = form ? [...form.querySelectorAll("input")].filter((x) => !/^(checkbox|radio|file|hidden|button|submit|range)$/.test(x.type)) : [];
    if (form?.querySelector('input[name="keywords"]') || /^(fq|mt)$/.test(f.id) || /^(Filtrar|Buscar)/.test(f.placeholder)) set("enterkeyhint", "search");
    else if (form && fields.at(-1) === f && form.querySelector("button:not([type=button]), [type=submit]")) set("enterkeyhint", "go");
  }
}
let modalRefresh = true, modalOpener = null;
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
function openModal(html, { narrow = false, refresh = true } = {}) {
  if ($("#modal").hidden) modalOpener = document.activeElement;
  $("#modal-body").innerHTML = html; $(".modal-box").classList.toggle("narrow", narrow);
  $("#modal").hidden = false; modalRefresh = refresh; document.body.style.overflow = "hidden";
  $("#modal").scrollTop = 0; $(".modal-box").scrollTop = 0; // após uma ação, mostra o topo (situação atualizada)
  const box = $(".modal-box"), title = $("#modal-body").querySelector("h1, h2, h3");
  if (title) { title.id ||= "modal-title"; box.setAttribute("aria-labelledby", title.id); } else { box.removeAttribute("aria-labelledby"); box.setAttribute("aria-label", "Janela"); }
  // Fundo fora do alcance do teclado e do leitor de tela enquanto a janela está aberta.
  for (const el of document.querySelectorAll("#main, .tabbar, .side, .topbar")) el.inert = true;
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
  for (const el of document.querySelectorAll("#main, .tabbar, .side, .topbar")) el.inert = false;
  const opener = modalOpener, key = openerKey(opener);
  modalOpener = null;
  // Candidatura aberta por link (#/pipeline/ID): fechar mostra o quadro; senão o redesenho a abriria de novo.
  if (/^#\/pipeline\/\d+/.test(location.hash)) history.replaceState(history.state, "", "#/pipeline");
  const y = scrollY; // o redesenho da tela de trás não perde o lugar na lista
  const back = () => {
    if (Math.abs(scrollY - y) > 2) scrollTo(0, y);
    const el = opener?.isConnected ? opener : key && document.querySelector(key);
    if (el && !el.closest("[hidden]")) el.focus({ preventScroll: true });
  };
  if (modalRefresh && state.me) route().then(back); else back();
}
$("#modal").addEventListener("click", (e) => { if (e.target.id === "modal" || e.target.closest(".modal-close")) closeModal(); });
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("#sheet")?.classList.contains("open") && $("#modal").hidden) return closeSheet(true);
  if ($("#modal").hidden) return;
  if (e.key === "Escape") return closeModal();
  if (e.key !== "Tab") return;
  const f = [...$(".modal-box").querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
  if (!f.length) return;
  if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); }
  else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
});
$(".modal-close").innerHTML = icon("x");
// Alça da janela no celular (sheet): arrastar para baixo fecha (public/nav.js).
$(".modal-box").insertAdjacentHTML("afterbegin", '<div class="modal-grab" aria-hidden="true"></div>');

// Datas do banco vêm sem fuso ("2026-12-01 10:00:00" = UTC). As do Greenhouse trazem fuso, inclusive negativo ("-05:00").
const toDate = (d) => { if (d instanceof Date) return d; const s = String(d).trim().replace(" ", "T"); return new Date(/(Z|[+-]\d\d:?\d\d)$/i.test(s) || !/T/.test(s) ? s : s + "Z"); };
const ago = (d) => { if (!d) return ""; const t = toDate(d).getTime(); if (!Number.isFinite(t)) return ""; const days = Math.floor((Date.now() - t) / 864e5); return days <= 0 ? "hoje" : days === 1 ? "ontem" : `há ${days} dias`; };
// Cópia de tudo (modo navegador). No iPhone vai pelo Compartilhar (Salvar em Arquivos); no resto, baixa. persist.js.
// Carregado depois da 1ª tela (layout() já pede): no toque o módulo está pronto e o Safari ainda vê o gesto para o Compartilhar.
const persistP = () => (persistP.p ||= import("./persist.js").catch((e) => { persistP.p = null; throw e; }));
const backupNow = () => persistP().then((P) => P.saveBackup(local.exportData()).then((how) => { if (how !== "cancelled") toast(P.savedText(how)); })).catch(fail);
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
  return `<div class="ring ${fitClass(score ?? 0)}" role="img" style="width:${size}px;height:${size}px" title="Encaixe com esta vaga: ${score ?? "–"}%" aria-label="Encaixe com esta vaga: ${score ?? "sem dado"}%">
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
  if (p.tier === "pro") return `<div class="plan"><div class="row1"><span>Seu plano</span><span class="pro-badge">${icon("star")} Pro</span></div><p class="tiny muted mx-0 mt-6 mb-0">${p.passUntil ? `Passe até ${fmtDay(p.passUntil)} (${daysLeft(p.passUntil)} dia${daysLeft(p.passUntil) === 1 ? "" : "s"}).` : "Candidaturas completas ilimitadas."}</p>${p.passUntil && daysLeft(p.passUntil) <= 3 ? `<button class="btn gold sm block mt-10" data-upgrade>Somar mais dias</button>` : ""}</div>`;
  const used = Math.min(p.creditsUsed, p.freeCredits);
  return `<div class="plan"><div class="row1"><span>Plano grátis</span><span class="free-badge">${p.creditsLeft} restante${p.creditsLeft === 1 ? "" : "s"}</span></div>
    <div class="meter ${p.creditsLeft === 0 ? "hot" : ""}"><i style="width:${(used / Math.max(1, p.freeCredits)) * 100}%"></i></div>
    <p class="tiny muted mx-0 mt-0 mb-10">${p.creditsLeft ? `Restam ${pl(p.creditsLeft, "candidatura completa", "candidaturas completas")} com tudo do Pro.` : "Você usou as candidaturas completas grátis."}</p>
    <button class="btn gold sm block" data-upgrade>${icon("star")} Conhecer o Pro</button></div>`;
}
function showUpgrade(reason = "") {
  const p = plan();
  const done = Math.min(p.creditsUsed ?? 0, p.freeCredits ?? 3);
  const list = (items, no = false) => `<ul>${items.map((x) => `<li class="${no ? "no" : ""}">${icon(no ? "x" : "check")}<span>${x}</span></li>`).join("")}</ul>`;
  let action;
  if (LOCAL) {
    action = SITE.appUrl ? `<div class="callout"><span>${icon("bulb")}</span><div>O Pro funciona no nosso site com conta. <b>Seus dados vão junto:</b> baixe o backup aqui, crie a conta no Pro e importe em <i>Conta → Trazer dados</i>.</div></div>
      <div class="row jc-center"><button class="btn" id="upbk">${icon("download")} Baixar meu backup</button><a class="btn primary lg" href="${esc(SITE.appUrl)}" target="_blank" rel="noopener">Assinar o Pro: ${esc(price())} ${icon("arrow")}</a></div>`
      : `<p class="center muted">Nesta versão de demonstração tudo está liberado.</p>`;
  } else if (passes().some((x) => x.url)) {
    action = `<div class="passes">${passes().filter((x) => x.url).map((x) => `<a class="pass ${x.best ? "best" : ""}" href="${esc(passLink(x))}" target="_blank" rel="noopener" data-pay>
        ${x.best ? `<span class="pass-flag">sugerido</span>` : ""}<b>${esc(x.name || `${x.days} dias`)}</b><span class="pass-price">${esc(x.price)}</span>
        <small>${x.days} dias de Pro · €${(cents(x.price) / 100 / x.days).toFixed(2).replace(".", ",")}/dia</small><span class="btn ${x.best ? "primary" : ""} block">Escolher ${icon("arrow")}</span></a>`).join("")}</div>
      <p class="center tiny muted mt-12">Pagamento único pelo Stripe com o e-mail <b>${esc(state.me?.email || "")}</b>. <b>Sem renovação automática</b>: quando acaba, volta ao grátis sem perder nada.${p.passUntil ? ` Comprar agora soma aos ${daysLeft(p.passUntil)} dias que restam.` : ""}</p>
      <p class="center tiny muted" id="paywait" hidden>${icon("refresh")} Esperando a confirmação do Stripe. Esta janela atualiza sozinha. <button class="linkbtn" id="upcheck">Conferir agora</button></p>`;
  } else {
    action = `<p class="center">Fale com o suporte${cfg().contactEmail ? ` em <a href="mailto:${esc(cfg().contactEmail)}">${esc(cfg().contactEmail)}</a>` : ""} para liberar o Pro.</p>`;
  }
  openModal(`<div class="up-head"><div class="crown">${icon("star", "lg")}</div><span class="eyebrow">StampWise Pro</span>
      <h2 class="fs-2xl mx-0 mt-6 mb-8">${done ? `Você já preparou ${done} candidatura${done > 1 ? "s" : ""} completa${done > 1 ? "s" : ""}.` : "Candidaturas sob medida, sem limite."}</h2>
      <p class="sub mx-auto mt-0 mb-6">${esc(reason || "Continue gerando CVs e cartas sob medida para cada vaga. É o que faz o recrutador responder.")}</p></div>
    <div class="compare"><div><span class="free-badge">Grátis</span>${list(["Perfil, busca e quadro de candidaturas", "Painel com seus números"])}${list([`Só ${p.freeCredits ?? 3} CVs + cartas sob medida`, "Entrevista e follow-up só nessas"], true)}</div>
      <div class="pro"><span class="pro-badge">${icon("star")} Pro</span>${list(["<b>CV + carta ilimitados</b>", "<b>Envio em 1 clique</b>: várias vagas de uma vez, no computador", "Envio automático por e-mail", "Treino de entrevista e follow-up em todas", "Suporte por e-mail"])}</div></div>
    ${action}
    ${LOCAL || !guaranteeOn() ? "" : `<p class="center tiny muted mt-12">${icon("shield")} <b>Garantia de resposta:</b> envie ${GUARANTEE.apps} candidaturas em ${GUARANTEE.days} dias; se nenhuma empresa responder, devolvemos 100%.</p>`}`, { narrow: true, refresh: false });
  if ($("#upbk")) $("#upbk").onclick = () => backupNow();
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
// Câmera aberta para o CV: o leitor de fotos já começa a descer (cv-file.js › warmOcr).
const warmPhoto = () => import("./cv-file.js").then((m) => m.warmOcr?.()).catch(() => {});
function renderLanding() {
  authCtl?.destroy(); authCtl = null;
  document.body.classList.remove("is-auth");
  document.body.classList.add("is-landing");
  const keep = app.contains(document.activeElement) && document.activeElement.id; // Tab dado na cópia pré-renderizada não se perde
  app.innerHTML = landingHtml({ firefoxAddonUrl: SITE.firefoxAddonUrl || "", price: price(), freeCredits: cfg().freeCredits ?? SITE.freeCredits ?? 3, local: LOCAL, appUrl: SITE.appUrl, contactEmail: cfg().contactEmail || SITE.contactEmail, legalName: cfg().legalName || SITE.legalName, paymentLink: cfg().paymentLink, passes: passes(), guarantee: guaranteeOn() });
  const seoT = $("#seo-links"); if (seoT) app.querySelector("[data-seo-links]")?.replaceWith(seoT.content.cloneNode(true)); // links das páginas de vagas (só no build do Pages)
  if (keep) document.getElementById(keep)?.focus({ preventScroll: true });
  window.__swLanding = true; // boot.js deixa de guardar toques: daqui em diante o app responde
  if (window.__swGo) setTimeout(() => { const go = window.__swGo; window.__swGo = null; if (go) app.querySelector(`[data-go="${CSS.escape(go)}"]`)?.click(); });
  app.onclick = (e) => {
    if (e.target.closest("#lp-campick, #lp-cam")) warmPhoto();
    if (e.target.closest("#lp-pick, #lp-file, #lp-campick, #lp-cam")) return; // <label> do <input type=file>: o seletor nativo abre sozinho
    if (e.target.closest("[data-pick]")) { e.preventDefault(); return chooseFile(); }
    const b = e.target.closest("[data-go]"); if (!b) return;
    e.preventDefault();
    // Sem CV, na versão do navegador: entra como convidado direto nas perguntas, como quem solta o CV (QA-06).
    if (b.dataset.go === "zero" && LOCAL) { local.startGuest(); enterApp().then(() => { localStorage.setItem("jp-started", "1"); location.hash = "#/start/2"; }); return; }
    // "Começar grátis" na versão do navegador: conta com senha não é preciso (nada sai do aparelho). Entra como convidado
    // na tela "Como quer começar?" (CV, foto, colar, do zero); "Guardar com senha" fica para depois, na tela Pronto.
    if (b.dataset.go === "start" && LOCAL) { local.startGuest(); enterApp().then(() => { localStorage.setItem("jp-started", "1"); location.hash = "#/start"; }); return; }
    goAuth(b.dataset.go === "login" ? "login" : "register");
  };
  // "Escolher meu CV" é o <input type=file> da página (funciona antes do JS). O Chrome só abre o seletor com Espaço.
  app.onchange = (e) => { if (["lp-file", "lp-restore", "lp-cam"].includes(e.target.id)) { pickFiles(e.target.files, e.target.id === "lp-cam" ? { source: "camera" } : {}); e.target.value = ""; } };
  app.onkeydown = (e) => { if (e.key === "Enter" && ["lp-file", "lp-cam"].includes(e.target.id)) { e.preventDefault(); e.target.click(); } };
  // Onde está o CV no celular (WhatsApp, e-mail, Drive): dica do iPhone e do Android (share.js › landingHint).
  shareP.then((sh) => { const el = app.querySelector(".lp-ios"), t = sh?.landingHint?.() ?? (sh?.isIOS?.() ? sh.STRINGS.iosHint : ""); if (el && t) { el.textContent = t; el.hidden = false; } });
  // Aberto dentro do Instagram, Facebook, TikTok...: avisa antes de a pessoa montar o perfil num lugar que perde os dados.
  persistP().then((P) => { const pv = P.platform(); if (pv.inApp && !app.querySelector(".pv-inapp")) app.querySelector(".lp-cta")?.insertAdjacentHTML("afterend", `<p class="callout warn pv-inapp small mt-12" role="note">${icon("alert")}<span>${esc(P.inAppText(pv))}</span></p>`); }).catch(() => {});
  revealOnScroll(app);
  // Contador real de vagas abertas (feed diário). Se não carregar, fica o texto genérico.
  (LOCAL ? fetch("feed/meta.json").then((r) => r.json()) : fetch("/api/feed-info").then((r) => r.json())).then((m) => {
    if (!m?.count) return;
    applyFeedAge(app, m); // feed parado: mostra a data, não "hoje" (QA-19)
    app.querySelectorAll("[data-feed-count]").forEach((el) => (el.textContent = `${m.count.toLocaleString("pt-BR")}`));
    if (m.oneclick) app.querySelectorAll("[data-feed-oneclick]").forEach((el) => (el.textContent = oneclickCount(m).toLocaleString("pt-BR")));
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
    // Servidor sem SMTP: a conta de admin é criada pelo link com ?admin=<ADMIN_SETUP_TOKEN> (veja o README).
    onSubmit: (m, body) => api(`/api/auth/${m}`, { method: "POST", body: m === "register" && new URLSearchParams(location.search).get("admin") ? { ...body, adminToken: new URLSearchParams(location.search).get("admin") } : body }),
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
  ["dashboard", "home", "Início"], ["umclique", "bolt", "Vagas de 1 clique"], ["search", "search", "Buscar vagas"], ["pipeline", "board", "Candidaturas"], ["profile", "user", "Meu perfil"],
  ["jobs", "bookmark", "Vagas salvas"], ["turbo", "send", "Modo Turbo"], ...(LOCAL ? [] : [["freelance", "briefcase", "Freelance"]]), ["guia", "globe", "Guia Irlanda"], ["help", "help", "Ajuda"],
];
// Telas que usam layout(). Uma tela que termina de carregar depois que a pessoa já foi para outra
// (ex.: fechar uma janela redesenha a tela antiga enquanto o Turbo já abriu) é descartada sem tocar no DOM.
// "Para que serve esta tela", numa frase, embaixo do título de cada tela, no menu do computador (ao passar o mouse) e em Ajuda.
const WHAT = {
  dashboard: "Seu resumo do dia: o que fazer agora, vagas novas e o andamento das candidaturas.",
  umclique: "Só vagas que o StampWise envia sozinho: CV e carta feitos para cada uma, formulário preenchido e enviado.",
  search: "Todas as vagas reais da Irlanda para o seu perfil, de 0 a 100% de encaixe, com o jeito de candidatar em cada uma.",
  pipeline: "Em que pé está cada candidatura: preparada, enviada, entrevista, oferta. Com lembrete para cobrar a empresa.",
  profile: "Seu CV em dados: experiências, habilidades, idiomas, visto e as respostas prontas que vão nos formulários.",
  jobs: "Vagas que você guardou ou colou para ver depois.",
  turbo: "Para escolher você mesmo: outros cargos, outra cidade e o encaixe mínimo, e enviar várias de uma vez.",
  freelance: "Trabalhos por projeto (freela) de sites como o Freelancer.com.",
  guia: "Visto, PPS, impostos e direitos de quem trabalha na Irlanda, explicado em português.",
  help: "Como instalar a extensão, como funciona cada parte e respostas para as dúvidas mais comuns.",
  account: "Seus dados, cópia de segurança, levar para outro aparelho e apagar tudo.",
};
// Tela com subtítulo (.sub): o "para que serve" vira o subtítulo (nada dito duas vezes). Sem subtítulo: uma linha a mais.
function withWhat(view, html) {
  if (view === "umclique" || !WHAT[view] || !/<\/h1>/.test(html)) return html;
  const sub = /(<\/h1>\s*<p class="sub[^"]*">)[\s\S]*?(<\/p>)/;
  return sub.test(html) ? html.replace(sub, (m, a, b) => `${a}${WHAT[view]}${b}`) : html.replace(/<\/h1>/, (m) => m + whatLine(view));
}
const whatLine = (view) => (WHAT[view] ? `<p class="what">${icon("info")} ${WHAT[view]}</p>` : "");
const LAYOUT_VIEWS = new Set(["dashboard", "umclique", "search", "freelance", "jobs", "pipeline", "turbo", "guia", "help", "account", "admin", "profile"]);
const staleView = (view) => { const cur = location.hash.split("/")[1] || "dashboard"; return LAYOUT_VIEWS.has(cur) && cur !== view; };
function layout(view, html) {
  if (state.me && staleView(view)) throw Object.assign(new Error("tela antiga"), { stale: true });
  document.body.classList.remove("is-landing");
  const extra = [["account", "account", LOCAL ? "Meus dados" : "Conta"], ...(state.me.isAdmin ? [["admin", "shield", "Admin"]] : [])];
  const link = (k, ic, l, cls = "nav") => `<a href="#/${k}" class="${cls} ${k === view ? "on" : ""}"${k === view ? ' aria-current="page"' : ""} data-nav="${k}"${WHAT[k] ? ` title="${esc(WHAT[k])}"` : ""}>${icon(ic)}<span>${l}</span></a>`;
  const brand = `<a class="brand" href="#/dashboard">${brandLockup()}</a>`;
  const p = plan();
  app.innerHTML = `<a class="skip" href="#main" id="skipmain">Pular para o conteúdo</a><div class="shell">
    <aside class="side">${brand}${NAV.slice(0, 5).map((n) => link(...n)).join("")}<div class="navsec eyebrow">Mais</div>${NAV.slice(5).map((n) => link(...n)).join("")}${extra.map((n) => link(...n)).join("")}
      <div class="foot">${planCard()}<div class="who"><span class="avatar">${firstName().slice(0, 1) || "?"}</span><div class="minw-0"><div class="name">${esc(state.me.name || "Você")}</div><div class="mail">${state.me.guest ? `<a href="#/account">Sem senha: só neste navegador</a>` : esc(state.me.email || "")}</div></div>
        <button class="btn ghost sm ml-auto" id="logout" title="Sair" aria-label="Sair">${icon("logout")}</button></div></div></aside>
    <header class="topbar">${SUBVIEW.has(view) ? `<button type="button" class="tb-back" aria-label="Voltar">${icon("back", "lg")}</button><span class="tb-title">${esc(VIEW_TITLE[view] || "")}</span>` : brand}<span class="spacer"></span>${billing() ? (p.tier === "pro" ? `<span class="pro-badge">${icon("star")} Pro</span>` : `<button class="free-badge b-0 pointer" data-upgrade>${p.creditsLeft} grátis</button>`) : ""}
      <a class="avatar" href="#/account" aria-label="Conta">${firstName().slice(0, 1) || "?"}</a></header>
    <main id="main" tabindex="-1">${netBar()}${withWhat(view, html)}</main>
    <nav class="tabbar" aria-label="Menu">${[["dashboard", "home", "Início"], ["search", "search", "Vagas"], ["umclique", "bolt", "1 clique"], ["pipeline", "board", "Candidaturas"]].map(([k, ic, l]) => `<a href="#/${k}" class="${k === view ? "on" : ""} ${k === "umclique" ? "tb-turbo" : ""}"${k === view ? ' aria-current="page"' : ""} data-nav="${k}">${icon(ic, "lg")}<span>${l}</span></a>`).join("")}
      <button id="moreb" aria-haspopup="dialog" aria-expanded="false" aria-controls="sheet" class="${["profile", "jobs", "turbo", "freelance", "guia", "help", "account", "admin"].includes(view) ? "on" : ""}">${icon("more", "lg")}<span>Mais</span></button></nav>
    <div class="sheet" id="sheet"><div role="dialog" aria-label="Mais opções"><span class="sheet-grab" aria-hidden="true"></span>${[NAV[4], ...NAV.slice(5)].map((n) => link(...n)).join("")}${extra.map((n) => link(...n)).join("")}<a class="nav" href="#" id="logout2">${icon("logout")}<span>Sair</span></a></div></div></div>`;
  // iPhone/Safari: o navegador apaga os dados do site em 7 dias sem uso. Aviso honesto + cópia (persist.js).
  if (LOCAL) { const main = $("#main"); persistP().then((P) => view === "dashboard" && P.mountNotice(main, { hasData: !profileEmpty(state.profile), exportData: () => local.exportData(), openModal, toast, icon })).catch(() => {}); }
  const out = async (e) => {
    e.preventDefault();
    if (state.me?.guest) {
      if (!confirm("Você não tem senha: sair apaga seu perfil e tudo o que fez neste navegador. Para guardar, use “Guardar com senha” em Meus dados. Apagar e sair?")) return;
      const gone = state.me?.email || ""; local.wipe(); import("./safe.js").then((m) => m.wipeLeftovers(gone, { othersLeft: local.hasAccounts() })).catch(() => {}); state.me = null; state.profile = null; location.hash = ""; return renderLanding();
    }
    await flushSave(); await api("/api/auth/logout", { method: "POST" }); state.me = null; state.profile = null; toast("Você saiu. Até logo!"); goAuth("login"); };
  if ($("#logout")) $("#logout").onclick = out;
  if ($("#logout2")) $("#logout2").onclick = out;
  countUp($("#main"));
  linkLabels(app);
  $("#skipmain").onclick = (e) => { e.preventDefault(); $("#main").focus(); };
  $("#moreb").onclick = () => { $("#sheet").classList.add("open"); $("#moreb").setAttribute("aria-expanded", "true"); navM?.opened("sheet"); $("#sheet a.on, #sheet a")?.focus({ preventScroll: true }); };
  $("#sheet").onclick = (e) => { if (e.target.id === "sheet" || e.target.closest("a")) closeSheet(e.target.id === "sheet"); };
  // Tocar na aba em que a pessoa já está sobe ao topo (como no iPhone e no Android).
  $(".tabbar").addEventListener("click", (e) => { const a = e.target.closest("a[data-nav]"); if (a && a.getAttribute("href") === location.hash && scrollY > 0) { e.preventDefault(); scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" }); } });
  // "Voltar" do cabeçalho nas telas do menu Mais: volta para onde a pessoa estava; aberta direto por link, vai ao Início.
  if ($(".tb-back")) $(".tb-back").onclick = () => (navM?.canGoBack() ? history.back() : (location.hash = "#/dashboard"));
  refreshBadge();
}
// Telas que se abrem pelo menu "Mais": no celular, o cabeçalho tem "voltar" e o nome da tela.
const SUBVIEW = new Set(["profile", "jobs", "freelance", "guia", "help", "account", "admin"]);
function closeSheet(focusBack = false) {
  const sh = $("#sheet"); if (!sh?.classList.contains("open")) return;
  sh.classList.remove("open"); $("#moreb")?.setAttribute("aria-expanded", "false");
  if (focusBack) $("#moreb")?.focus({ preventScroll: true });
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
  openModal(`<span class="eyebrow">Piloto automático</span><h2 class="big fs-hero mx-0 my-6">Busca, prepara${ap.canSend ? " e envia" : ""} sozinho.</h2>
    <p class="muted mt-0">Uma vez por dia ele procura as vagas, guarda as novas e deixa CV + carta prontos${ap.canSend ? ". Se você deixar, também envia por e-mail as que pedem CV por e-mail" : ". Você só abre e envia"}.</p>
    <form id="pf">
      <label>Cargos para buscar <span class="opt">(separe por vírgula, até 5)</span></label>
      <input name="roles" value="${esc(roles.join(", "))}" placeholder="Ex.: Customer Service, Barista">
      <div class="chips mt-8">${ROLE_SUGGESTIONS.slice(0, 8).map((r) => `<button type="button" class="chip-add" data-r="${esc(r)}">+ ${esc(r)}</button>`).join("")}</div>
      <label>Onde</label><select name="location">${[...new Set([ap.location, ...PLACES])].map((p) => `<option ${p === ap.location ? "selected" : ""}>${esc(p)}</option>`).join("")}</select>
      <label>Preparar CV + carta para vagas com encaixe a partir de <b id="msv">${ap.minScore}%</b></label>
      <input type="range" name="minScore" min="40" max="95" step="5" value="${ap.minScore}">
      <label class="check mt-16"><input type="checkbox" name="autoPrepare" ${ap.enabled && ap.autoPrepare ? "checked" : ""}> <span>Preparar CV + carta automaticamente (até ${ap.maxPerRun} por dia)${billing ? `<br><span class="muted small">Cada CV preparado usa 1 das suas ${state.me.plan.creditsLeft} candidaturas grátis.</span>` : ""}</span></label>
      ${ap.canSend ? `<div class="pilot-send"><label class="check"><input type="checkbox" name="autoSend" ${ap.autoSend ? "checked" : ""}> <span><b>Enviar sozinho</b> quando a vaga pede o CV por e-mail</span></label>
        <p class="tiny muted">Vai do nosso e-mail como <b>“${esc(state.profile?.personal?.name || "Seu nome")} via StampWise”</b>, com a carta no corpo e o CV em PDF anexado. As respostas chegam direto no seu e-mail. Para proteger seu nome: até ${ap.sendMax} por dia, 1 por empresa a cada 30 dias, nunca repete e só para vagas com o encaixe acima. Vagas de formulário saem pelo Modo Turbo, com a extensão.</p></div>`
        : ap.local ? `<p class="tiny muted mt-10">${icon("mail")} Envio automático por e-mail: disponível na versão com servidor.</p>` : ""}
      ${ap.mail ? `<label class="check"><input type="checkbox" name="emailDigest" ${ap.emailDigest ? "checked" : ""}> <span>Me mandar um resumo por e-mail quando houver novidade</span></label>` : ""}
      <div class="row mt-22"><button class="btn primary lg" id="pgo">${icon("sparkle")} ${ap.enabled ? "Salvar" : "Ligar e buscar agora"}</button>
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

// ---------- Início "Hoje": vagas novas para você (dados e ações em hoje.js, da automação) ----------
const skelCards = (n) => `<div class="hj-list">${Array.from({ length: n }, () => `<div class="hj-card sk" aria-hidden="true"><i class="sk-ring"></i><div><i class="sk-l"></i><i class="sk-l s"></i></div></div>`).join("")}</div>`;
// O que hoje.js recebe (contrato em agents5/hoje-contract.md). Função para ler tudo na hora da chamada.
const hojeCtx = () => ({ api, state, toDate, openJob, showUpgrade, prefOwner, turbo, turboScan, laneJob, offField, companyKey, turboSend, termsGate, plan, isFree, refreshMe, extQ, EXT, MOBILE, autoHere, homePlaces, qCap, esc, icon, ring, pl, toast, fail, busy });
// ---------- assistente de primeiro uso ----------
// O assistente lembra o passo em que a pessoa parou (para o painel levar de volta ao mesmo ponto).
const wstepKey = () => `jp-wstep:${state.me?.email || ""}`;
// Cidade de quem está usando: a do CV (ex.: "Cork, Irlanda") vale mais que o padrão "Dublin" de perfil novo.
function homePlaces(p) {
  const c = (p.ireland?.counties || []).filter(Boolean);
  const loc = String(p.personal?.location || "");
  const home = PLACES.find((x) => x !== "Remote" && loc.toLowerCase().includes(x.toLowerCase()));
  if (home && (!c.length || (c.length === 1 && c[0] === "Dublin"))) return [home];
  return c;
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
const resetFR = () => { FR = {}; }; // telas em módulo não podem reatribuir FR
let IXP = null; // índice do feed (promessa), compartilhado entre leituras
const TERMS_KEY = "jp-terms:guest";
const needTerms = () => Boolean(state.me?.guest) && !localStorage.getItem(TERMS_KEY);
// Termos para quem entrou como convidado: o aceite vem antes do primeiro envio ou download, nunca marcado.
// Devolve true se pode seguir; senão mostra a linha do aceite ao lado do botão e repete o clique quando a pessoa marca.
function termsGate(btn) {
  if (!needTerms()) return true;
  // O aviso já está colado no botão (linha "Ao tocar em Enviar todas, você aceita…"): o toque é o aceite.
  if (btn?.dataset.terms === "inline") { localStorage.setItem(TERMS_KEY, new Date().toISOString()); return true; }
  const host = btn?.closest(".row, .s, .tfoot, div") || btn?.parentElement;
  if (host && !host.parentElement.querySelector(".termsln")) {
    host.insertAdjacentHTML("afterend", `<label class="termsln"><input type="checkbox" class="terms-ck"><span>Aceito os <a href="terms.html" target="_blank">termos de uso</a> e a <a href="privacy.html" target="_blank">privacidade</a> do StampWise.</span></label>`);
    host.parentElement.querySelector(".terms-ck").onchange = (e) => { if (e.target.checked) { localStorage.setItem(TERMS_KEY, new Date().toISOString()); btn.click(); } };
  }
  toast("Antes de continuar, marque o aceite dos termos logo abaixo.");
  return false;
}
// info.source: "camera" (Tirar foto do CV) faz a leitura perguntar se o CV tem outra página.
function pickFiles(files, info = {}) {
  files = [...(files || [])].filter(Boolean);
  if (!files.length) return;
  let f = files[0];
  // Várias fotos de uma vez (CV de papel com 2 páginas): todas são lidas, na ordem, como páginas do mesmo CV.
  const photo = (x) => /^image\//.test(x.type) || /\.(jpe?g|png|webp|hei[cf])$/i.test(x.name);
  if (files.length > 1 && files.length <= 4 && files.every(photo)) { toast(`Recebi ${files.length} fotos. Leio todas como páginas do mesmo CV.`); return handleIncoming(f, { ...info, more: files.slice(1) }); }
  if (files.length > 1) {
    f = files.find((x) => /\b(cv|curr[ií]culo|resume|r[ée]sum[ée])\b/i.test(x.name)) || files.find((x) => /\.(pdf|docx?)$/i.test(x.name)) || files[0];
    toast(`Recebi ${files.length} arquivos. Usei “${f.name}”.`);
  }
  handleIncoming(f, info);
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
  FR = { file, more: info.more || [], source: info.source || "drop", prev: state.me && state.profile && !profileEmpty(state.profile) ? structuredClone(state.profile) : null };
  if (!state.me) return frServerPreview();
  if (location.hash === "#/novo") route(); else location.hash = "#/novo";
}
window.__sw = { handleIncoming };
// Convidado (versão do navegador): entra no app sem tela de cadastro.
async function enterApp() {
  await ocReady();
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
        openModal(`<h2>Dados do celular</h2><p class="sub">${esc(sh.STRINGS.transferAsk)}</p><input id="xin" class="xfer-code" autocomplete="off" autocapitalize="characters" placeholder="XXXXX-XXXXX" aria-label="Código"><p class="small c-bad minh-line" id="xerr"></p><div class="row"><button class="btn primary" id="xgo">Abrir</button></div>`, { narrow: true, refresh: false });
        $("#xin").focus();
        $("#xgo").onclick = (e) => busy(e.currentTarget, async () => {
          try { const d = (await sh.importTransfer(file, $("#xin").value)).data; $("#modal").hidden = true; document.body.style.overflow = ""; ok(d); }
          catch (x) { $("#xerr").textContent = x.message; }
        });
        $("#xin").onkeydown = (e) => e.key === "Enter" && $("#xgo").click();
      });
    } else {
      // Backup .json sem código: pergunta sempre. Um site pode empurrar um arquivo pelo "Compartilhar" (share-target)
      // e plantar dados de contato que depois iriam para os formulários.
      if (!confirm(`Abrir o backup “${String(file.name || "arquivo").slice(0, 60)}” no StampWise? Só continue se foi você que escolheu este arquivo.`)) return;
      data = await file.text();
    }
    if (!profileEmpty(state.profile) && !confirm(sh?.STRINGS?.transferReplace || "Isto troca os dados deste navegador pelos do arquivo. Continuar?")) return;
    local.importData(data);
    persistP().then((P) => P.markBackup()).catch(() => {}); // quem restaurou tem a cópia na mão: o lembrete de cópia recomeça a contar daqui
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
function frError(k, e) {
  frStep(k, "err", esc(e?.message || "Algo deu errado."));
  $("#fr-below").innerHTML = `<div class="fr-err"><p>Duas saídas:</p><div class="row"><button class="btn primary" id="fr-retry">${icon("upload")} Escolher outro arquivo</button><button class="btn" id="fr-paste">${icon("paste")} Colar o texto do CV</button></div></div>`;
  $("#fr-retry").onclick = chooseFile;
  $("#fr-paste").onclick = () => { state.openPaste = true; location.hash = "#/start"; };
}
// Plano: firstRun sobre o índice do feed (versão do navegador). Sem ele, as mesmas contas do Modo Turbo.
async function frPlan(accept) {
  const p = state.profile;
  if (LOCAL) {
    try {
      const ctx = { rawText: FR.read?.text || "", hints: FR.hints || undefined, ext: autoHere(), answers: p.answers || {}, accept };
      // No worker da busca (search.js): ler o índice de 2,5 MB e passar pelas 2.779 vagas travava a tela ~0,5 s no
      // celular barato. Sem worker (ou se ele falhar), roda aqui, como antes.
      const plan = await import("./search.js").then(async (S) => {
        const A = autoNorm((await S.searchInfo()).auto);
        return S.firstRunPlan(p, ctx, Object.fromEntries(["greenhouse", "workable", "smartrecruiters", "ashby"].map((k) => [k, A[k]])));
      }).catch(async () => {
        const [{ firstRun }, ix0] = await Promise.all([import("./firstrun.js"), IXP || null]);
        const ix = ix0 || await fetch("feed/index.json").then((r) => r.json());
        IXP = Promise.resolve(ix);
        return firstRun(p, { ...ix, auto: autoNorm(ix.auto) }, ctx);
      });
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
function frNext() {
  FR.saveResume?.(); // screen-start.js: guarda a pergunta da vez (recarregar ou a aba descartada retoma nela)
  if (FR.confira?.length) return frConfira();
  const q = FR.questions?.[FR.qi];
  if (q) return frQuestion(q);
  if (location.hash === "#/pronto") route(); else location.hash = "#/pronto";
}
// Teclado e preenchimento automático certos no celular para cada campo do "Confira".
const frKbd = (path) => path.endsWith("email") ? 'type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false"'
  : path.endsWith("phone") ? 'type="tel" inputmode="tel" autocomplete="tel" placeholder="+353 8x xxx xxxx"'
  : path.endsWith("name") ? 'autocomplete="name" autocapitalize="words"' : path.endsWith("location") ? 'autocomplete="address-level2" autocapitalize="words"' : "";
function frConfira() {
  const items = FR.confira;
  app.innerHTML = frShell("confira", `<span class="eyebrow">Quase lá</span><h1 class="fr-h">Confira ${items.length === 1 ? "uma coisa" : `${items.length} coisas`}.</h1>
    <p class="sub">${FR.read?.ocr ? "Lemos o seu CV por foto. Confira o que é fácil de errar." : items.every((x) => !x.value) ? "Não achei isto no seu CV. As empresas usam para responder você." : "Não ficou claro no seu CV. Confira antes de seguir."}</p>
    <form id="fr-confira" class="stack">${items.map((x) => `<div><label>${x.label}</label><input data-f="${x.path}" value="${esc(x.value)}" ${frKbd(x.path)} enterkeyhint="${x === items.at(-1) ? "done" : "next"}">${x.why ? `<p class="tiny muted">${esc(x.why)}</p>` : ""}</div>`).join("")}
    <div class="row"><button class="btn primary lg" id="fr-ok">Tudo certo ${icon("arrow")}</button></div></form>`);
  linkLabels(app); document.title = "Confira · StampWise"; focusH1(app);
  // "Próximo" no teclado do celular vai para o campo seguinte; só o último confirma.
  $$("#fr-confira [data-f]").forEach((inp, i, all) => (inp.onkeydown = (e) => { if (e.key === "Enter" && all[i + 1]) { e.preventDefault(); all[i + 1].focus(); } }));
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
    ? `${pre != null && q.kind === "visa" ? `<button class="btn primary lg fr-yes fro pre" data-v='${esc(JSON.stringify(pre))}'>${icon("check")} Sim, ${esc(VISA_SHORT[pre] || opts.find((o) => o.value === pre)?.label || pre)}</button><p class="tiny muted mx-0 mt-14 mb-6">Não é esse? Escolha:</p>` : ""}
       <div class="fr-opts ${q.kind === "visa" || q.multi ? "grid2" : ""}" ${q.multi ? 'role="group"' : ""}>${opts.filter((o) => !(q.kind === "visa" && o.value === pre)).map((o) => `<button class="fro ${o.value === pre ? "pre" : ""}" ${q.multi ? `aria-pressed="${[].concat(state.profile?.answers?.[q.key] || []).includes(o.value)}"` : ""} data-v='${esc(JSON.stringify(o.value))}'><b>${q.multi ? `<i class="fro-ck" aria-hidden="true">${icon("check")}</i>` : ""}${esc(o.label)}</b>${o.hint ? `<span>${esc(o.hint)}</span>` : ""}</button>`).join("")}</div>
       ${q.multi ? `<button class="btn primary lg fr-multi" id="fr-multi" disabled>Escolha pelo menos uma</button>` : ""}`
    : `<div class="row"><input id="fr-num" inputmode="${q.kind === "salary" ? "decimal" : "text"}" autocomplete="off" enterkeyhint="done" class="flex-1" aria-label="${esc(q.label)}" placeholder="${q.kind === "salary" ? "Ex.: 14" : ""}"><button class="btn primary" id="fr-next">Continuar</button></div>`;
  app.innerHTML = frShell("q", `<div class="frq" data-q="${esc(q.key)}"><span class="eyebrow">Pergunta ${i + 1} de ${n}</span><h1 class="fr-h">${esc(q.label)}</h1>
    ${q.help ? `<p class="sub">${esc(q.help)}</p>` : ""}${q.evidence ? `<p class="frq-ev">${icon("file")} ${esc(evShort(q.evidence))}</p>` : ""}${scarce}${body}${unlock}
    <div class="row fr-foot">${i ? `<button class="btn ghost sm" id="fr-back">${icon("back")} Voltar</button>` : ""}<span class="spacer"></span>${i && n - i > 1 ? `<button class="linkbtn" id="fr-later">Ver minhas vagas agora</button>` : ""}${q.kind !== "consent" && q.key !== "visa" ? `<button class="linkbtn" id="fr-skip">Responder depois</button>` : q.kind === "consent" ? `<span class="tiny muted">Você pode mudar em Meu perfil › Respostas.</span>` : ""}</div></div>`);
  $("#fr-count").textContent = `${i + 1}/${n}`;
  document.title = `Pergunta ${i + 1} de ${n} · StampWise`;
  const go = (v) => busy(null, async () => { await frAnswer(q, v); FR.qi++; frNext(); });
  // Várias escolhas (tipo de vaga): o toque marca e desmarca; "Continuar" leva todas.
  if (q.multi) {
    const sync = () => { const n = $$('.fro[aria-pressed="true"]').length, m = $("#fr-multi"); m.disabled = !n; m.textContent = n ? `Continuar com ${n === 1 ? "1 escolhida" : `${n} escolhidas`}` : "Escolha pelo menos uma"; };
    $$(".fro").forEach((b) => (b.onclick = () => { b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") === "true" ? "false" : "true"); sync(); }));
    $("#fr-multi").onclick = () => go($$('.fro[aria-pressed="true"]').map((b) => JSON.parse(b.dataset.v)));
    sync();
  } else $$(".fro").forEach((b) => (b.onclick = () => go(JSON.parse(b.dataset.v))));
  if ($("#fr-next")) { const sub = () => { const v = $("#fr-num").value.trim(); if (v) go(q.kind === "salary" ? Number(v.replace(/[^\d.]/g, "")) || v : v); }; $("#fr-next").onclick = sub; $("#fr-num").onkeydown = (e) => e.key === "Enter" && sub(); $("#fr-num").focus(); }
  if ($("#fr-skip")) $("#fr-skip").onclick = () => { FR.qi++; frNext(); };
  if ($("#fr-later")) $("#fr-later").onclick = () => { FR.qi = FR.questions.length; frNext(); };
  if ($("#fr-back")) $("#fr-back").onclick = () => { FR.qi--; frNext(); };
  focusH1(app);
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
  } else if (q.kind === "roles") {
    // Áreas escolhidas → cargos de verdade em "Vagas que procuro" (perfil), que a busca, o Turbo e o plano usam.
    const vals = [].concat(v), titles = vals.map((x) => q.options?.find((o) => o.value === x)?.role).filter(Boolean);
    p.answers.roles = vals;
    p.targetRoles = [...new Set([...(p.targetRoles || []), ...titles])];
  } else if (q.kind === "consent" || q.kind === "yesno") p.answers[q.key] = v === true || v === "true";
  else p.answers[q.key] = v;
  for (const k of q.writes || []) if (p.answers[k] === undefined && k === q.key) p.answers[k] = v;
  p.answers.updated_at = new Date().toISOString();
  await saveProfile();
}
function frActs(got) {
  const box = $("#fr-acts"); if (!box) return;
  if (got?.a?.cv_data?.needs_fix) return frFixPt(got, box);
  const ext = EXT.on && EXT.queue;
  const oc = got && oneClick(got.job);
  const p = plan(), more = Math.max(0, Math.min(5, (FR.plan.stats?.readyAfterAll || FR.plan.stats?.matched || 0) - 1));
  const cost = billing() && !state.me.pro ? ` <small>(usa ${more} de ${p.creditsLeft ?? 0} grátis)</small>` : "";
  // Aceite pelo próprio botão (o aviso fica colado nele): sem caixinha que trava o passo principal e só avisa num toast.
  const terms = needTerms() && got ? `<p class="termsln tiny muted" id="fr-terms">Ao continuar, você aceita os <a href="terms.html" target="_blank">termos de uso</a> e a <a href="privacy.html" target="_blank">privacidade</a>.</p>` : "";
  const phone = got && MOBILE && !(oc && ext);
  box.innerHTML = `${terms}<div class="row">
    ${got && oc && ext ? `<button class="btn primary lg" id="fr-send">${icon("send")} Enviar este CV</button>` : ""}
    ${got && oc && !ext && !MOBILE ? `<a class="btn primary lg" id="fr-ext" href="#/help#extensao">${icon("download")} Instalar a extensão e enviar</a>` : ""}
    ${!got && !ext && !MOBILE ? `<a class="btn lg" id="fr-ext" href="#/help">${icon("download")} Instalar a extensão</a><a class="btn primary lg" href="#/search">${icon("search")} Ver as vagas</a>` : ""}
    ${phone ? `<button class="btn primary lg" id="fr-apply">${icon("send")} Candidatar agora</button>` : ""}
    ${got ? `<button class="btn ${oc && (ext || !MOBILE) || MOBILE ? "" : "primary"} lg" id="fr-open">${icon("eye")} Ver o CV</button>` : ""}
    </div><div class="row fr-more">
    ${more > 0 && got ? `<button class="btn ghost" id="fr-more">${icon("bolt")} Preparar mais ${more}${cost}</button>` : ""}
    ${!ext && localStorage.getItem("sw-bm-ok") !== "1" ? `<a class="btn ghost" id="fr-bm" href="#/favorito">${icon("bolt")} No iPhone: favorito que preenche num toque (grátis)</a>` : ""}
    <a class="btn ${ext && !got ? "primary lg" : "ghost"}" id="fr-turbo" href="#/umclique">${icon("bolt")} ${MOBILE && !ext ? "No computador: vagas de 1 clique" : "Ver as vagas de 1 clique"}</a></div>`;
  // Tocou no botão ao lado do aviso: aceite registrado (vale também para o PDF dentro da candidatura).
  const okTerms = () => { if ($("#fr-terms")) localStorage.setItem(TERMS_KEY, new Date().toISOString()); return true; };
  if ($("#fr-send")) $("#fr-send").onclick = (e) => { okTerms(); busy(e.currentTarget, () => sendApp(got.a)); };
  if ($("#fr-open")) $("#fr-open").onclick = () => { okTerms(); openApplication(got.a.id); };
  // Celular: direto para o envio pelo celular (salvar o CV, abrir o site, respostas prontas para copiar).
  if ($("#fr-apply")) $("#fr-apply").onclick = () => { okTerms(); location.hash = `#/turbo/celular/${got.a.id}`; };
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
  if (g.blockers.some((x) => PDF_STOP.includes(x.code))) { toast("Antes de compartilhar, corrija o CV: veja o aviso.", true); return openApplication(a.id); }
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

let saveT = null;
const cancelSave = () => { clearTimeout(saveT); saveT = null; };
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

// ---------- vagas ----------
// Envio pelo StampWise (o mesmo caminho do Turbo: CV da vaga → leitura do formulário → checagem → fila da extensão).
// A etiqueta aparece em toda vaga de formulário que a extensão envia; o botão só quando dá para enviar agora
// (computador com a extensão, respostas prontas e encaixe de 60% ou mais). A checagem de qualidade roda antes de entrar na fila.
// Plataformas com envio automático ligado hoje (o feed diz: { greenhouse, workable }).
// Chave de envio por plataforma, como o app entende: Greenhouse ligado até alguém desligar; Workable só se ligado; o resto, não.
const autoNorm = (a) => new Proxy({}, { get: (_, k) => (k === "greenhouse" ? a?.greenhouse !== false : k === "workable" ? a?.workable === true : k === "smartrecruiters" ? a?.smartrecruiters === true : k === "ashby" ? a?.ashby === true : false) });
const autoOn = (ats) => (ats === "greenhouse" ? turbo.auto?.greenhouse !== false : ["workable", "smartrecruiters", "ashby"].includes(ats) ? turbo.auto?.[ats] === true : false);
// SmartRecruiters e Ashby: 1 clique com a extensão 1.8+ (ela percorre as páginas e confere a página de "obrigado").
// Sem extensão também contam (a instalada hoje já é a nova); com uma extensão antiga, ficam "preenchidas para você".
const ASSIST_SEND = ["smartrecruiters", "ashby"];
const assistSends = () => (!EXT.on || EXT.srSend ? ASSIST_SEND : []);
const oneClick = (j) => { const ap = j?.apply || {}; return !ap.mm && autoOn(ap.ats) && (ap.oc === "form" || (ap.oc === "assist" && assistSends().includes(ap.ats))); };
const canSendNow = (j) => oneClick(j) && !j.application && EXT.on && EXT.queue && (j.match_score || 0) >= 60 && laneJob(j).lane === "ready";
const ocTag = (j) => (oneClick(j) && !j.application ? `<span class="tag oc" title="${MOBILE ? "O envio automático roda no computador, com a extensão" : "O StampWise preenche e envia o formulário por você"}">${icon("bolt")} ${MOBILE ? "1 clique no computador" : "envio em 1 clique"}</span>` : ""); // QA-M4: no celular o title não aparece
const NO_AUTO_MSG = () => (ANDROID && SITE.firefoxAddonUrl ? "No Android, o envio automático roda no Firefox com a extensão do StampWise (veja em Ajuda). No computador, no Chrome com a extensão." : "O envio automático roda no computador, no Chrome com a extensão do StampWise.");
const refusedText = (why) => (why === "already_sent" ? "Esta vaga já foi enviada antes." : why === "company_limit" ? "Você já tem 2 candidaturas nesta empresa no mês." : "Esta vaga já está na fila de envio.");
async function sendOne(id) {
  if (!autoHere()) return toast(NO_AUTO_MSG());
  const a = await api(`/api/jobs/${id}/prepare`, { method: "POST" });
  await refreshMe().catch(() => {});
  return sendApp(a);
}
// Manda para a fila da extensão uma candidatura já preparada (Turbo, lista de vagas e o momento mágico).
async function sendApp(a, opts = {}) {
  if (!autoHere()) return toast(NO_AUTO_MSG());
  const r = await formItem(a, opts);
  if (r.item) {
    const q = await extQ("q-add", { items: [r.item], cap: qCap(), auto: qAuto(), trust: qTrust() });
    if (q?.refused?.length) throw new Error(refusedText(q.refused[0].why));
    if (!$("#modal").hidden) { $("#modal").hidden = true; document.body.style.overflow = ""; }
    return toast("Na fila de envio. A extensão preenche e envia.", false, { action: "Acompanhar", onAction: () => (location.hash = "#/turbo/envios") });
  }
  if (r.missing) { turbo.apps = [a]; turbo.held = { [a.id]: r.missing }; return textsModal(a.id); }
  toast(r.error || "Não deu para enviar esta vaga.", true, { action: "Revisar", onAction: () => openApplication(a.id) });
}
// Versão do navegador: a busca não grava as vagas. "Salvar" guarda a vaga em Vagas salvas (preparar e registrar também guardam).
const isSaved = (j) => !LOCAL || !!j.application || state.savedIds.has(j.id);
const savedBtn = (id) => `<button class="btn sm ghost" data-save="${id}" aria-pressed="true" aria-label="Salva" disabled>${icon("bookmark")}<span class="bl"> Salva</span></button>`;
const saveBtn = (j) => (!LOCAL || j.application ? "" : isSaved(j) ? savedBtn(j.id)
  : `<button class="btn sm ghost" data-save="${j.id}" aria-pressed="false" aria-label="Salvar ${esc(j.title)}">${icon("bookmark")}<span class="bl"> Salvar</span></button>`);
async function saveJob(id, btn) {
  await api(`/api/jobs/${id}/save`, { method: "POST" });
  state.savedIds.add(+id);
  $$(`[data-save="${id}"]`).forEach((b) => { b.outerHTML = savedBtn(id); });
  if (btn?.id === "savejob") btn.outerHTML = `<button class="btn" id="savejob" aria-label="Salva" disabled>${icon("bookmark")}<span class="bl"> Salva</span></button>`;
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
      <div class="minw-0"><div class="t" data-open="${j.id}">${esc(j.title)}</div>
        <div class="c">${esc(j.company || "Empresa não informada")}${j.location ? ` · ${esc(PREFS?.placeLabel?.(j.location) || j.location)}` : ""}${j.salary ? ` · ${esc(j.salary)}` : ""}</div>
        <div><span class="fit ${fitClass(j.match_score || 0)}">${fitWord(j.match_score || 0)}</span> ${ocTag(j)}${j.source === "demo" ? `<span class="tag demo">exemplo</span>` : ""}<span class="muted tiny">·&nbsp;${esc(sourceLabel(j.source))}${j.posted_at ? " · " + ago(j.posted_at) : ""}</span>${RANK?.isNew(j) ? ` <span class="tag gold new">Nova</span>` : ""}</div>
        <div>${visaTag(j.visa_sponsorship)}${j.remote ? `<span class="tag moss">remoto/híbrido</span>` : ""}${(j.match_data?.keywords_matched || []).slice(0, 4).map((k) => `<span class="tag ok kw">${esc(k)}</span>`).join("")}</div>
        ${PREFS?.cardWhy(j) ? `<p class="why tiny muted mx-0 mt-4 mb-0">${esc(PREFS.cardWhy(j))}</p>` : ""}</div>
      <div class="actions">
        <button class="btn sm jdet" data-open="${j.id}">Detalhes</button>${saveBtn(j)}
        ${j.application ? `<a class="btn sm" href="#/pipeline/${j.application.id}"><span class="sdot" style="background:${STATUS_COLOR[j.application.status]}"></span>${STATUS[j.application.status]}</a>`
          : canSendNow(j) ? `<button class="btn sm" data-prep="${j.id}">Só o CV</button><button class="btn sm primary" data-send="${j.id}">${icon("send")} Enviar com StampWise</button>`
          : `<button class="btn sm primary" data-prep="${j.id}">${kind === "freelance" ? "Preparar proposta" : "Preparar CV"}</button>`}${more}
        ${!j.application && PREFS && kind !== "freelance" ? `<button class="btn sm ghost" data-nope="${j.id}" aria-label="Não quero: ${esc(j.title)}">${icon("x")}<span class="bl"> Não quero</span></button>` : ""}
      </div></div>`;
}
function bindJobList(root, refresh) {
  root.addEventListener("change", (e) => { const id = +e.target.dataset.sel; if (id) { e.target.checked ? state.selected.add(id) : state.selected.delete(id); updateBatchBar(); } });
  root.addEventListener("click", async (e) => {
    const open = e.target.closest("[data-open]"); if (open) return openJob(+open.dataset.open);
    // Toque em qualquer parte do cartão (fora dos botões) abre a vaga: no celular o cartão é o alvo.
    const card = e.target.closest(".job[data-id]");
    if (card && !e.target.closest("button, a, input, label, .nope-row") && getSelection().isCollapsed) return openJob(+card.dataset.id);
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
const notWanted = (j, btn) => j && PREFS && PREFS.nopeInline(prefOwner(), j, btn?.closest(".job"), { esc, toast });
// Atualiza o medidor do plano (barra lateral e topo) sem redesenhar a tela.
async function refreshMe() {
  state.me = await api("/api/me");
  refreshBadge();
  if (!billing()) return;
  const card = $(".side .plan"); if (card) card.outerHTML = planCard();
  const p = plan(), top = $(".topbar .free-badge, .topbar .pro-badge");
  if (top) top.outerHTML = p.tier === "pro" ? `<span class="pro-badge">${icon("star")} Pro</span>` : `<button class="free-badge b-0 pointer" data-upgrade>${p.creditsLeft} grátis</button>`;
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
  openModal(`<div class="mhead">${ring(j.match_score, 62)}<div class="minw-0"><h2>${esc(j.title)}</h2><p class="muted mx-0 mt-4 mb-0">${esc(j.company || "")}${j.location ? " · " + esc(PREFS?.placeLabel?.(j.location) || j.location) : ""}${j.salary ? " · " + esc(j.salary) : ""}</p>
      <div><span class="fit ${fitClass(j.match_score || 0)}">${fitWord(j.match_score || 0)} com a vaga</span> ${ocTag(j)}${visaTag(j.visa_sponsorship)}</div></div></div>
    ${oneClick(j) && !j.application && MOBILE ? `<p class="callout mt-14">${icon("laptop")}<span>Esta vaga sai sozinha pelo computador, no Chrome com a extensão do StampWise. Aqui você pode preparar o CV.</span></p>` : ""}
    ${m.summary ? `<div class="callout mt-16">${icon("target")}<div>${esc(m.summary)}</div></div>` : ""}
    <div class="grid g2 mt-8"><div><label>A vaga pede e você tem</label>${(m.keywords_matched || []).map((k) => `<span class="tag ok">${esc(k)}</span>`).join("") || "<span class='muted'>nada</span>"}</div>
      <div><label>A vaga pede e não achamos no seu perfil</label>${(m.keywords_missing || []).map((k) => `<span class="tag miss">${esc(k)}</span>`).join("") || "<span class='muted'>nada</span>"}
      ${(m.keywords_missing || []).length ? `<p class="tiny muted mx-0 mt-6 mb-0">Se você tem alguma dessas, adicione no <a href="#/profile">perfil</a> antes de preparar o CV.</p>` : ""}</div></div>
    <label>Descrição da vaga</label><pre class="desc">${esc(j.description)}</pre>
    <div class="row mt-18 jmore">${safeUrl(j.url) ? `<a class="btn" href="${esc(safeUrl(j.url))}" target="_blank" rel="noopener">${icon("external")} Ver anúncio</a>` : ""}
      ${state.me.aiEnabled ? `<button class="btn" id="ana">${icon("target")} Análise detalhada</button>` : ""}${j.application ? "" : `<button class="btn" id="track" title="Para vagas em que você já se candidatou por fora">${icon("check")} Já me candidatei</button>`}<button class="btn ghost danger" id="deljob">${icon("trash")} Excluir</button></div>
    <div class="jact">${LOCAL && !j.application ? `<button class="btn" id="savejob" aria-label="${isSaved(j) ? "Salva" : "Salvar vaga"}" ${isSaved(j) ? "disabled" : ""}>${icon("bookmark")}<span class="bl"> ${isSaved(j) ? "Salva" : "Salvar vaga"}</span></button>` : ""}
      ${!j.application && PREFS && j.kind !== "freelance" ? `<button class="btn" id="nopejob" aria-label="Não quero esta vaga">${icon("x")}<span class="bl"> Não quero</span></button>` : ""}
      ${safeUrl(j.url) && (navigator.share || navigator.clipboard) ? `<button class="btn" id="sharejob" aria-label="${navigator.share ? "Compartilhar a vaga" : "Copiar o link da vaga"}">${icon(navigator.share ? "upload" : "link")}<span class="bl"> ${navigator.share ? "Compartilhar" : "Copiar link"}</span></button>` : ""}<span class="spacer"></span>
      ${j.application ? `<button class="btn primary" id="goapp">Abrir candidatura ${icon("arrow")}</button>` : `<button class="btn ${locked ? "gold" : canSendNow(j) ? "" : "primary"}" id="prep">${locked ? icon("lock") : ""} Preparar ${j.kind === "freelance" ? "proposta" : "CV e carta"}${locked ? " (Pro)" : ""}</button>
        ${canSendNow(j) && !locked ? `<button class="btn primary" id="sendsw">${icon("send")} Enviar com StampWise</button>` : ""}`}</div>`);
  // "Não quero" no detalhe: esconde, fecha e oferece Desfazer. "Compartilhar": só o link público do anúncio (WhatsApp, e-mail), nada do seu perfil.
  if ($("#nopejob")) $("#nopejob").onclick = () => { PREFS.notWanted(prefOwner(), j, ""); closeModal(); toast("Vaga escondida.", false, { action: "Desfazer", onAction: () => { PREFS.undoHide(prefOwner(), j); route(); } }); };
  if ($("#sharejob")) $("#sharejob").onclick = async () => {
    const url = safeUrl(j.url), text = `${j.title}${j.company ? " · " + j.company : ""}${j.location ? " · " + j.location : ""}`;
    if (navigator.share) { try { await navigator.share({ title: j.title, text, url }); } catch { /* a pessoa fechou a folha */ } return; }
    try { await navigator.clipboard.writeText(`${text}\n${url}`); toast("Link da vaga copiado."); } catch { toast("Não deu para copiar o link.", true); }
  };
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
// Corrige o português do CV e da carta desta candidatura sem pedir nada: primeiro limpa o que está guardado (as edições
// ficam), com a mesma regra da checagem; se ainda sobrar, gera de novo com o motor atual e limpa outra vez.
// Devolve true se nada em português ficou.
async function fixAllPt(appId) {
  const E = await cvEngine();
  const clean = async () => {
    const a = await api(`/api/applications/${appId}`), body = {};
    if (a.cover_letter?.body) { const t = E.letterEnglishOnly(a.cover_letter.body); if (t !== a.cover_letter.body) body.cover_letter = { ...a.cover_letter, body: t }; }
    if (a.cv_data) { const c = E.cvEnglishFix(a.cv_data, state.profile || {}, a.job); if (JSON.stringify(c) !== JSON.stringify(a.cv_data)) body.cv_data = c; }
    if (Object.keys(body).length) await api(`/api/applications/${appId}`, { method: "PATCH", body });
    return { ...a, ...body };
  };
  const left = (a) => E.qualityGate({ profile: state.profile || {}, job: a.job, cv: a.cv_data, letter: a.cover_letter?.body ? a.cover_letter : null }).blockers.some((x) => x.code === "pt_text")
    || hasPortuguese(a.cover_letter?.body);
  let a = await clean();
  if (left(a) && a.job?.id) { await api(`/api/jobs/${a.job.id}/prepare`, { method: "POST" }); a = await clean(); }
  if (!left(a)) return true;
  // Sobrou: diz qual trecho, para a pessoa achar na hora (em vez de "veja o CV").
  const f = a.cv_data && E.reviewCV({ profile: state.profile || {}, cv: a.cv_data, job: a.job }).findings.find((x) => x.id === "eng.pt" || x.id === "ats.titles_en");
  const s = f?.excerpt || String(a.cover_letter?.body || "").split(/(?<=[.!?])\s+|\n+/).find((x) => (x.split(/\s+/).filter(Boolean).length >= 4 && E.isPortuguese(x)) || hasPortuguese(x)) || "";
  fixAllPt.left = s.trim().slice(0, 80);
  return false;
}
// Ao abrir uma candidatura com português guardado: corrige sozinho, uma vez por candidatura nesta sessão. Devolve true se mexeu.
const ptFixed = new Set();
async function autoFixPt(appId, jobId, blockers) {
  if (ptFixed.has(appId) || !blockers.some((x) => x.code === "pt_text")) return false;
  ptFixed.add(appId);
  try { await fixAllPt(appId); return true; } catch { return false; }
}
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
// Nota do perfil (0 a 100): sai da avaliação do CV. Perfil vazio = 0, sem erro.
// Perfil quase vazio (sem experiência, competências, resumo): a nota não passa da nota de completude, a mesma que o Início usa (QA-07).
function profileScore(E, p) {
  const st = strength(p).score;
  try { const r = Math.round(E.reviewCV({ profile: p, market: state.market || undefined }).score) || 0; return st < 40 ? Math.min(r, st) : r; } catch { return st; }
}

// ---------- extensão do navegador ----------
// A extensão (pasta extension/) avisa que está instalada; o app manda o perfil e, ao abrir uma vaga,
// a carta e o CV em PDF. A extensão devolve vagas capturadas em outros sites (LinkedIn, Indeed, IrishJobs…).
const EXT = { on: false, version: "" };
const extPost = (m) => window.postMessage({ source: "stampwise-app", ...m }, location.origin);
// Kit de respostas (respostas prontas + perfil) para os formulários sem lista oficial de perguntas: a extensão e o favorito
// respondem na página visto, sponsorship, aviso prévio etc. com a mesma regra do envio automático. Com a vaga, sabe também
// se você já trabalhou na empresa. Fica só no navegador (extensão) ou vai de aba para aba (favorito).
function answerKit(job = null) {
  try { return OC.answerKit?.({ profile: state.profile || {}, answers: answersOf(), job: job ? { company: job.company || "", title: job.title || "" } : null }) || null; } catch { return null; }
}
function extProfile() {
  const pr = state.profile || {}, p = pr.personal || {}, e = (pr.experience || [])[0] || {};
  return { kit: answerKit(), name: p.name || "", email: p.email && (!/@example\./.test(p.email) || !state.me?.email) ? p.email : (state.me?.email || p.email || ""), phone: p.phone || "", location: p.location || "",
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
    // Pedido recusado pela ponte (sem clique da pessoa nesta aba): vira erro, nunca "na fila".
    const rid = ++qRid; qWait.set(rid, (r) => (r?.blocked ? no(new Error(r.error || "Clique na página e tente de novo.")) : ok(r))); extPost({ type, rid, ...data });
    setTimeout(() => { if (qWait.delete(rid)) no(new Error("A extensão não respondeu. Recarregue a página e tente de novo.")); }, 20000);
  });
}
window.addEventListener("message", (e) => {
  if (e.source !== window || e.origin !== location.origin || e.data?.source !== "stampwise-ext") return;
  const d = e.data;
  if (d.type === "hello") { EXT.queue = !!d.queue; EXT.sr = !!d.sr; EXT.srSend = !!d.srSend; EXT.daily = !!d.daily; EXT.ashby = !!d.ashby; if (!EXT.on) { EXT.on = true; EXT.version = d.version; extSync(); extPost({ type: "ready" }); } }
  else if (d.type === "captured") importCaptured(d.job);
  // "Abrir e preencher": a pessoa clicou em Enviar no site e a página da empresa confirmou o recebimento.
  else if (d.type === "sent-by-user" && d.appId) {
    api(`/api/applications/${d.appId}`, { method: "PATCH", body: { status: "applied", auto: { st: "sent", at: new Date(d.at || Date.now()).toISOString(), proof: d.proof || null, byUser: true } } })
      .then(() => { toast("Enviada. A página da empresa confirmou o recebimento."); refreshBadge(); }).catch(() => {});
  }
  else if (d.type === "q-reply") { const ok = qWait.get(d.rid); if (ok) { qWait.delete(d.rid); ok(d.reply); } }
  else if (d.type === "q-state") { EXT.q = d.state; onQueue(); }
});

// ---------- respostas prontas ----------
// O que a pessoa respondeu uma vez e vale para todo formulário. Sem resposta aqui = a vaga espera por ela.
function answersOf(p = state.profile || {}) {
  const visa = p.ireland?.visaStatus || "";
  // "Como soube da vaga": sempre verdade (achou pelo StampWise, um site de vagas). Não para a fila por isso.
  return { how_heard: "job_board", ...(OC.VISA_DEFAULTS?.[visa] || {}), ...(p.answers || {}), visa, marketing: false, eeo: "decline" };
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
  ["Perguntas abertas (texto pronto, em inglês)", [
    ["open_why", "long", "“Why do you want to join us?”", "Em branco: usamos um texto montado com o seu perfil e a vaga. Pode escrever o seu; {empresa} e {cargo} viram os da vaga."],
    ["open_about", "long", "“Tell us about yourself”"],
    ["open_fit", "long", "“What makes you a good fit?” / “Your strengths”"],
    ["open_exp", "long", "“Describe your relevant experience”"],
    ["open_other", "long", "“Anything else you'd like us to know?”"],
  ]],
];
// Chave de "necessidade" (NEED_LABEL) → campos do painel.
let NEED_FIELDS = OC.NEED_FIELDS_OF || { work: ["work_auth", "sponsor_now", "sponsor_future"], salary: ["salary_year", "salary_hour"], start_date: ["notice"] };
function ansForm(needs = null) {
  const A = answersOf();
  const want = needs ? new Set(needs.flatMap((k) => NEED_FIELDS[k] || [k])) : null;
  return ANS.map(([title, fields]) => {
    const fs = fields.filter(([k]) => !want || want.has(k));
    if (!fs.length) return "";
    return `${needs ? "" : `<h3 class="mx-0 mt-22 mb-8">${title}</h3>`}<div class="grid ${fs[0][1] === "long" ? "" : "g2"}">${fs.map(([k, kind, label, hint]) => {
      const v = A[k];
      const input = kind === "long" ? `<textarea data-ans="${k}" rows="4" placeholder="${esc(OC?.openPack?.({ profile: state.profile, answers: {}, job: { title: "{cargo}", company: "{empresa}" } })?.[k.slice(5)] || "")}">${esc(v ?? "")}</textarea>`
        : Array.isArray(kind)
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
function addByLink() {
  openModal(`<span class="eyebrow">Adicionar vaga</span><h2 class="mx-0 mt-6 mb-4">Colar o link da vaga</h2><p class="sub">Funciona com a maioria dos sites: IrishJobs, Jobs.ie, Indeed, LinkedIn, Publicjobs, Greenhouse, Lever, Workday… Se algum bloquear, use “Colar vaga”.</p>
    <input id="lurl" type="url" placeholder="https://…" autofocus><div class="row mt-14"><span class="spacer"></span><button class="btn primary" id="lgo">Buscar vaga</button></div>`, { narrow: true });
  $("#lgo").onclick = (e) => busy(e.target, async () => { const j = await api("/api/jobs", { method: "POST", body: { url: $("#lurl").value.trim() } }); toast("Vaga adicionada."); openJob(j.id); });
}

async function markSeen() {
  if (!state.me?.newJobs) return;
  state.me.newJobs = 0;
  $$('[data-nav="search"] .count').forEach((c) => c.remove());
  await api("/api/jobs/seen", { method: "POST" }).catch(() => {});
}
const themeNow = () => localStorage.getItem("sw-theme") || "auto";
function applyTheme(t = themeNow()) {
  const dark = t === "dark" || (t === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0b1f15" : "#123826"); // o --forest de cada tema (o topo do app)
}
applyTheme();
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => applyTheme());

// Indicar a um amigo (public/sem-cv.js): só o endereço do site, sem código, sem rastreio.
const shareAppBtn = (cls = "btn ghost") => `<button type="button" class="${cls}" data-shareapp>${icon("send")} Mandar o StampWise para um amigo</button>`;
const bindShareApp = () => import("./sem-cv.js").then((m) => m.bindShareApp(toast)).catch(() => {});

// ---------- roteador ----------
let routeSeq = 0;
addEventListener("unhandledrejection", (e) => { if (e.reason?.stale) e.preventDefault(); });
// Leitor de tela e teclado: a cada tela nova, o título da aba diz onde a pessoa está e o foco vai para o título
// da tela (antes caía no <body> e nada era anunciado). Só quando a troca veio da pessoa (hashchange ou um passo).
const TITLE0 = document.title;
const VIEW_TITLE = { dashboard: "Início", hoje: "Início", search: "Buscar vagas", jobs: "Vagas salvas", freelance: "Vagas salvas", pipeline: "Candidaturas", turbo: "Modo Turbo", umclique: "Vagas de 1 clique", profile: "Meu perfil", guia: "Guia Irlanda", help: "Ajuda", account: LOCAL ? "Meus dados" : "Conta", admin: "Admin", start: "Montar o perfil", novo: "Lendo seu CV", pronto: "Pronto" };
let navFocus = false;
function focusH1(root = $("#main") || app) {
  if (!$("#modal").hidden) return;
  const a = document.activeElement; if (a && a !== document.body && a.isConnected && root?.contains(a)) return; // a tela já pôs o foco num campo
  const h = root?.querySelector("h1"); if (!h) return;
  h.tabIndex = -1; h.focus({ preventScroll: true });
}
function viewDone(view) {
  document.title = VIEW_TITLE[view] ? `${VIEW_TITLE[view]} · StampWise` : TITLE0;
  if (navFocus) { navFocus = false; focusH1(); }
}
async function route() {
  if (!state.me) return;
  const seq = ++routeSeq;
  if (OC !== await ocP) await ocReady(); // 1ª vez só (oneclick.js chega junto com o app)
  extSync();
  const wait = sessionStorage.getItem("sw-capture-wait");
  if (wait) { sessionStorage.removeItem("sw-capture-wait"); importCaptured(JSON.parse(wait)); }
  // Favorito StampWise: a janelinha "Preencher esta vaga" (#/preencher?u=<endereço do formulário>).
  if (location.hash.startsWith("#/preencher")) {
    const u = new URLSearchParams(location.hash.split("?")[1] || "").get("u") || "";
    return import("./favorito.js").then((m) => m.viewPreencher(u)).catch(fail);
  }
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
    else if (view === "umclique") await screen("turbo").then((m) => m.viewUmClique());
    else if (view === "guia") await viewGuia();
    else if (view === "help") await viewHelp();
    else if (view === "favorito") await import("./favorito.js").then((m) => m.viewFavorito());
    else if (view === "account") await viewAccount();
    else if (view === "admin" && state.me.isAdmin) await viewAdmin();
    else location.hash = "#/dashboard";
    if (view !== "start") app.onclick = null;
    if (seq === routeSeq) viewDone(view);
  } catch (e) { if (state.me && !e?.stale && seq === routeSeq) fail(e); else if (!e?.stale) console.warn("tela antiga:", e); }
  finally {
    clearTimeout(skel);
    const m = $("#main");
    if (m?.getAttribute("aria-busy") === "true" && seq === routeSeq) { state.lastRouted = ""; m.removeAttribute("aria-busy"); m.innerHTML = `<div class="hj-err page-err">${icon("bulb")}<p>Não deu para abrir esta tela.</p><button type="button" class="btn sm" data-reroute>Tentar de novo</button></div>`; }
  }
}
const skelPage = (view) => `<div class="sk-page" aria-label="Carregando"><i class="sk-l s"></i><i class="sk-l h"></i>${view === "pipeline" ? `<div class="sk-cols">${"<i class='sk-box'></i>".repeat(3)}</div>` : view === "dashboard" ? `<i class="sk-box hero"></i>${skelCards(3)}` : skelCards(4)}</div>`;
document.addEventListener("click", (e) => { if (e.target.closest("[data-reroute]")) route(); });
window.addEventListener("hashchange", () => { if (!navM?.isSkipping()) onHash(); });
async function onHash() {
  if (!state.me) { const m = authFromHash(); return m ? showAuth(m) : renderLanding(); }
  if (authFromHash()) return state.me.guest ? showAuth(authFromHash()) : (history.replaceState(null, "", "#/dashboard"), route());
  if (authCtl) { authCtl.destroy(); authCtl = null; document.body.classList.remove("is-auth"); }
  $("#modal").hidden = true; document.body.style.overflow = ""; closeSheet();
  const y = navM?.savedY(); // voltar/avançar: a rolagem que a tela tinha; tela nova: topo
  await flushSave(); // não perde o que foi digitado no perfil
  navFocus = true;
  const done = route();
  if (y == null) { window.scrollTo(0, 0); navM?.settled(); } else done.then(() => navM?.restore(y));
}
// Voltar do Android, gesto de voltar, rolagem, teclado e janela que arrasta (public/nav.js). Fora da 1ª tela.
import("./nav.js").then((m) => { navM = m; m.init({ close: (k) => (k === "modal" ? closeModal() : closeSheet(true)), onHash }); }).catch(() => {});

const boxFile = (box) => box?.file || (box?.text && box.text.trim().length > 50 ? new File([box.text], "cv.txt", { type: "text/plain" }) : null);
const onboardKey = () => `jp-onboarded:${state.me?.email || ""}`;
// Vindo de uma página de vagas (vagas/*.html): ?busca=barista&onde=Dublin preenche a busca. Sai da URL na hora.
function seoWish() {
  const u = new URL(location.href);
  if (!u.searchParams.has("busca") && !u.searchParams.has("onde")) return null;
  const w = { q: (u.searchParams.get("busca") || "").trim().slice(0, 80), loc: (u.searchParams.get("onde") || "").trim().slice(0, 40) };
  u.searchParams.delete("busca"); u.searchParams.delete("onde");
  history.replaceState(history.state, "", u.pathname + u.search + u.hash);
  if (w.q) state.lastQuery = { ...(state.lastQuery || {}), job: w.q };
  if (w.loc) state.lastLoc = w.loc;
  return w;
}
async function boot() {
  // Arquivo escolhido na cópia pré-renderizada, antes do app carregar (o botão é um <label> do input): não se perde.
  const early = document.getElementById("lp-file"), earlyCam = document.getElementById("lp-cam"); // "Tirar foto do CV" também
  let earlyReady = false; // antes da página inicial do app aparecer, o arquivo espera (lido logo abaixo)
  const takeEarly = () => { earlyReady = true; if (early?.files?.length || earlyCam?.files?.length) window.__swGo = null; /* arquivo escolhido ganha do toque guardado */ if (early?.files?.length) pickFiles(early.files); else if (earlyCam?.files?.length) pickFiles(earlyCam.files, { source: "camera" }); };
  if (early) early.onchange = () => earlyReady && pickFiles(early.files);
  if (earlyCam) earlyCam.onchange = () => earlyReady && pickFiles(earlyCam.files, { source: "camera" });
  app.classList.remove("prerendered"); // a cópia pronta da página inicial (para buscadores) sai de cena aqui
  const wanted = authFromHash();
  const seo = seoWish();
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
      if (!localStorage.getItem("jp-started") && (!location.hash || location.hash === "#/")) { renderLanding(); return takeEarly(); }
      return goAuth(local.hasAccounts() ? "login" : "register");
    }
    state.me = await api("/api/me"); state.profile = await api("/api/profile");
  } else {
    state.config ??= await fetch("/api/config").then((r) => r.json()).catch(() => ({}));
    try { state.me = await api("/api/me?soft"); } catch { state.me = null; }
    if (!state.me) {
      if (inbox && !wanted) { const box = await sh.takeInbox(); const f = boxFile(box); if (f) return handleIncoming(f, { source: box.source }); }
      if (wanted) return showAuth(wanted);
      renderLanding(); return takeEarly();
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
  // Perfil pronto e veio de uma página de vagas: abre a busca já rodando com o cargo e a cidade da página.
  if (seo && !wanted && (!location.hash || location.hash === "#/") && !profileEmpty(state.profile)) { state.autoSearch = seo.q || null; history.replaceState(null, "", "#/search"); }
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
      onUpdate: (apply) => toast("Nova versão do StampWise.", false, { action: "Atualizar", onAction: () => apply(), sticky: true }),
      onNetwork: (online, info = {}) => setNetwork(online, info),
      onFeed: ({ added } = {}) => { if (added > 0 && state.me) toast(`${pl(added, "vaga nova", "vagas novas")} no feed de hoje.`, false, { action: "Ver", onAction: () => (location.hash = "#/search") }); },
      beforeReload: () => flushSave(),
    });
    // Convite para instalar (só Chrome/Edge, só quem já voltou outro dia, no máximo 2 vezes). Depois dos avisos do boot.
    if (state.me) setTimeout(() => o.nudgeInstall?.({ toast, busy: () => Boolean($("#toast")?.classList.contains("show")) || !$("#modal")?.hidden }), 8000);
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
    const [{ attention, badgeCount, setBadge, storageWarning }, input] = [await import("./attention.js"), local.attentionInput?.()];
    if (!input) return null;
    const a = attention({ ...input, queue: EXT.q ? { ...EXT.q, items: qItems() } : null, newMatches: attnNew ?? state.me?.newJobs ?? 0 });
    await setBadge(badgeCount(a));
    // Aviso de vagas novas ligado (Ajuda › App no celular): o sw.js recebe os cargos e lugares de agora (offline.js).
    if (offline?.notifyOn?.()) offline.syncWatch(await offline.watchFrom({ profile: state.profile || {}, autopilot: await api("/api/autopilot").catch(() => null), places: homePlaces(state.profile || {}), base: a.total - a.newMatches }));
    // Espaço do navegador passando de 80%: avisa antes de encher (uma vez por dia), com o backup a um toque.
    const w = storageWarning?.(local.storageUse?.(), localStorage.getItem("sw-space-warned") || "");
    if (w) { localStorage.setItem("sw-space-warned", w.key); toast(w.text, true, { action: "Baixar backup", onAction: () => backupNow(), sticky: true }); }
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
  // Em fila, do mais urgente (ler o CV) ao menos, para não disputar a rede nem baixar o mesmo arquivo 2 vezes.
  // pdf.js (1,4 MB de código) e o índice do feed (2,5 MB) são lidos nos workers (cv-worker.js, search-worker.js):
  // import()/JSON.parse deles na página travava a página inicial do celular barato.
  const go = async () => {
    import("./share.js").catch(() => {});
    const cf = await import("./cv-file.js").catch(() => null);
    // Quem já tem perfil não vai soltar CV agora: não gasta 1,4 MB de rede disputando com o feed das vagas.
    if (fast && profileEmpty(state.profile)) {
      await cf?.warmPdf?.();
      // 1ª visita: o pdf.js pode ter descido antes do service worker controlar a página. Ele copia do cache do
      // navegador (sem rede) para o CV abrir sem internet depois (sw.js › keepReader).
      navigator.serviceWorker?.ready.then((r) => r.active?.postMessage({ type: "KEEP_READER" })).catch(() => {});
    }
    await local?.engineReady?.().catch(() => {}); // motor do CV e da busca, já com a 1ª tela pronta
    if (fast) import("./search.js").then((S) => S.searchInfo()).catch(() => {}); // índice do feed, no worker da busca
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
const normTitle = (s) => String(s || "").toLowerCase().replace(/\(.*?\)|[-–|,].*$/g, "").replace(/\b(senior|junior|sr|jr|ii|iii|i)\b/g, "").replace(/\s+/g, " ").trim();
const companyKey = (s) => String(s || "").toLowerCase().replace(/\b(inc|ltd|limited|plc|group|ireland)\b|[^a-z0-9]/g, "");
function laneJob(j) {
  const A = answersOf(), ap = j.apply || {};
  if (j.application && !["draft", "ready"].includes(j.application.status)) return { lane: "done", why: "Você já se candidatou" };
  if (turbo.recentTitle?.has(companyKey(j.company) + "|" + normTitle(j.title))) return { lane: "done", why: "Você já se candidatou a este cargo nesta empresa (últimos 90 dias)" };
  if (!LOCAL && j.apply_email && !["manual", "import", "extension"].includes(j.source)) return { lane: "ready", via: "email" }; // vaga à mão: o servidor não envia
  if (ap.mm) return { lane: "out", why: "Pede alguém de fora da Irlanda ou outro idioma" };
  // SmartRecruiters/Ashby: com a extensão 1.8+ preenche todas as páginas e envia (1 clique); extensão antiga só preenche.
  if (ap.oc === "assist" && autoNorm(turbo.auto)[ap.ats] && assistSends().includes(ap.ats)) return !EXT.on || !EXT.queue ? { lane: "ext", via: "form" } : { lane: "ready", via: "form" };
  if (ap.oc === "assist" && OC.laneOf({ ...ap, apply_email: null }, { ext: true, auto: autoNorm(turbo.auto) }).lane === "assist") return { lane: "assist", via: "assist", noExt: !(EXT.on && EXT.sr) };
  const autoAts = ap.ats === "greenhouse" || (ap.ats === "workable" && turbo.auto?.workable === true);
  if (ap.oc !== "form" || !autoAts) {
    return { lane: "out", why: ap.ats === "lever" ? "O site da empresa pede uma verificação “não sou um robô” que só você pode fazer" : ap.ats === "greenhouse" ? "Pergunta própria da empresa que só você pode responder" : ["workable", "smartrecruiters", "ashby"].includes(ap.ats) ? "Formulário que o StampWise ainda não envia sozinho" : ap.ats ? "Candidatura no site da empresa" : j.apply_email ? "Pede o CV por e-mail (envio automático só na versão com servidor)" : "Candidatura no site da empresa, com cadastro" };
  }
  // A mesma regra do plano da primeira vez (src/firstrun.js): OC.laneOf. Assim os números batem entre as telas.
  const L = OC.laneOf({ ...ap, apply_email: null }, { answers: A, ext: true, auto: autoNorm(turbo.autoOn === false ? { greenhouse: false } : turbo.auto) });
  if (!L.ok) return L.needs?.length ? { lane: "needs", needs: L.needs } : { lane: "out", why: "Envio automático pausado pelo StampWise (manutenção)" };
  if (!EXT.on || !EXT.queue) return { lane: "ext", via: "form" };
  return { lane: "ready", via: "form" };
}
// Vaga de outra área (o encaixe já diz): nunca entra sozinha na seleção; só se a pessoa marcar.
const offField = (j) => (j?.match_data?.blockers || []).includes("off_field");

// Texto em português no CV ou na carta não sai sozinho (a vaga é em inglês).
const PT_WORDS = /\b(não|você|experiência|trabalho|atendimento|empresa|equipe|também|clientes|vendas|responsável|através|além)\b/gi;
const hasPortuguese = (s) => (String(s || "").match(PT_WORDS) || []).length >= 2;
// Só o que sai impresso no CV (as dicas em português para você, em cv.advice, não contam).
const cvPrinted = (cv) => { if (!cv) return ""; const pick = (x) => (x == null ? "" : typeof x === "string" ? x : Array.isArray(x) ? x.map(pick).join(" ") : typeof x === "object" ? Object.values(x).map(pick).join(" ") : String(x));
  return pick([cv.headline, cv.summary, cv.experience, cv.skills, cv.education, cv.projects, cv.certifications, cv.languages]); };
const qCap = () => Math.min(30, Math.max(1, +localStorage.getItem("sw-cap") || 15));
const qAuto = () => localStorage.getItem("sw-auto") !== "0";
// "Enviar desde a primeira": escolha explícita da pessoa (desligada por padrão). Sem ela, as 3 primeiras de cada site são conferidas.
const qTrust = () => localStorage.getItem("sw-trust") === "1";
// A fila mora na extensão: uma só por navegador, para todas as contas dele. O id do item leva a conta
// ("<conta>:<id da candidatura>", conta = resumo do e-mail), e cada conta só vê e só sincroniza os seus.
// Itens antigos, sem ":", continuam de quem já os via (como antes). O "key" (vaga) não muda: nunca 2 envios da mesma vaga.
const qOwner = () => { const s = String(state.me?.email || (state.me?.guest ? "guest" : state.me?.id ?? "")); let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h.toString(36); };
const qid = (appId) => `${qOwner()}:${appId}`;
const qMine = (x) => typeof x?.id === "string" && (!x.id.includes(":") || x.id.startsWith(qOwner() + ":"));
const qAppId = (x) => +String(x?.id ?? "").slice(String(x?.id ?? "").indexOf(":") + 1);
const qItems = () => (EXT.q?.items || []).filter(qMine);
const qWaiting = () => qItems().filter((x) => ["needs_you", "needs_code", "unconfirmed", "review"].includes(x.st));
// Resultado da extensão → candidaturas: "enviada" só com prova, uma vez só.
const qSynced = new Set(JSON.parse(localStorage.getItem("sw-qsynced") || "[]"));
let qWaitN = -1;
async function onQueue() {
  for (const x of qItems()) {
    if (x.st !== "sent" || qSynced.has(x.id) || !state.me) continue;
    qSynced.add(x.id); localStorage.setItem("sw-qsynced", JSON.stringify([...qSynced].slice(-500)));
    api(`/api/applications/${qAppId(x)}`, { method: "PATCH", body: { status: "applied", auto: { st: "sent", at: x.sentAt, proof: x.proof, answers: x.answers, byUser: !!x.byUser } } }).catch(() => {});
  }
  if (location.hash === "#/turbo/envios") turboLive();
  const w = qWaiting().length;
  if (w !== qWaitN) { const first = qWaitN < 0; qWaitN = w; if (!first && (location.hash === "#/" || location.hash === "#/dashboard" || location.hash === "")) route(); }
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

// O que as telas usam do núcleo (live bindings: as telas leem o valor atual).
export {
  needTerms,
  formItem, answerKit, assistSends, WHAT, qTrust, ANDROID, FIREFOX, autoHere, autoFixPt, fixAllPt, sendApp, $, $$, ACCEPT, ANS, EXT, FR, GUARANTEE, KIND_PT, LOCAL, MOBILE, NEED_FIELDS, OC, PDF_STOP, PLACES, PREFS, ROLE_SUGGESTIONS, SITE, STATUS, STATUS_COLOR, VISA, YN, addByLink, addManual, ago, ansForm, answersOf, api, app, applicationFiles, applyTheme, backupNow, batchBar, billing, bindBatch, bindJobList, bindShareApp, brandLockup, busy, cancelSave, cfg, closeModal, companyKey, confetti, countUp, cvEngine, cvPdfBytes, cvPrinted, daysLeft, docUrl, download, empty, errlog, esc, extPost, extProfile, extQ, extSync, fail, firstName, fitClass, flushSave, fmtDay, frActs, frError, frNext, frPlan, frShell, frStep, frStepsHtml, getPath, goAuth, guaranteeOn, hasPortuguese, hojeCtx, homePlaces, icon, isFree, jobList, laneJob, layout, loadSample, local, mark, markSaved, markSeen, normTitle, offField, offline, onboardKey, oneClick, openApplication, openJob, openModal, pdfName, pdfReady, pickFiles, pl, plan, prefOwner, price, profileEmpty, profileScore, qAppId, qAuto, qCap, qid, qItems, qWaiting, queueSave, rankReady, readAns, readCvText, refreshBadge, refreshMe, refusedText, renderLanding, resetFR, ring, route, safeUrl, saveProfile, screen, setPath, shareAppBtn, shareP, showUpgrade, skelCards, sourceLabel, state, strength, termsGate, themeNow, toDate, toast, turbo, turboScan, updateBatchBar, wstepKey,
};
