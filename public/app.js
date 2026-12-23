// StampWise: app de página única, sem build. Rotas por hash (#/painel etc.).
import { esc, icon, brandLockup, logoMark } from "./ui.js";
import { landingHtml } from "./landing.js";
import { mountAuth } from "./auth.js";
import { liquidEdge } from "./liquid.js";
import { cvPdfBytes, letterPdfBytes, pdfName, toBase64 } from "./cv-pdf.js";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const app = $("#app");
const state = { me: null, profile: null, config: null, sources: [], lastSearch: { job: [], freelance: [] }, selected: new Set() };

// Nomes simples, sem jargão.
const STATUS = {
  draft: "Rascunho", ready: "Pronta para enviar", applied: "Enviada", screening: "Em contato",
  interview: "Entrevista", offer: "Oferta", hired: "Contratado", rejected: "Não passou", ghosted: "Sem resposta", withdrawn: "Desisti",
};
const STATUS_COLOR = { draft: "var(--line-2)", ready: "var(--gold)", applied: "var(--ink)", screening: "#3f7d5c", interview: "var(--moss)", offer: "var(--signal)", hired: "#e9b949", rejected: "#c9c2b1", ghosted: "#b9b4a5", withdrawn: "#ddd6c6" };
const KANBAN = ["ready", "applied", "screening", "interview", "offer", "hired", "rejected", "ghosted", "withdrawn"];
const VISA = [
  ["stamp2", "Stamp 2 — estudante", "Até 20h por semana nas aulas e 40h nas férias"],
  ["stamp1g", "Stamp 1G — graduado", "Pode trabalhar em tempo integral"],
  ["stamp4", "Stamp 4", "Pode trabalhar em qualquer emprego"],
  ["eu", "Cidadão europeu (UE/EEE)", "Ex.: passaporte italiano ou português"],
  ["stamp1", "Stamp 1 — com employment permit", "Vinculado a um empregador"],
  ["stamp3", "Stamp 3 — dependente", "Não permite trabalhar: veja o aviso no perfil"],
  ["needs_sponsorship", "Preciso de sponsorship", "Procuro empresa que pague o permit"],
];
const VISA_LABEL = Object.fromEntries(VISA.map(([k, l]) => [k, l]));
const ROLE_SUGGESTIONS = ["Customer Service", "Barista", "Retail Assistant", "Accommodation Assistant", "Kitchen Porter", "Warehouse Operative", "Cleaner", "Admin Assistant", "Sales Assistant", "Software Developer", "Data Analyst", "Carer / Healthcare Assistant"];
const PLACES = ["Dublin", "Cork", "Galway", "Limerick", "Remote"];

// ---------- infraestrutura ----------
// Versão do navegador (GitHub Pages): o build define window.JOBPILOT_LOCAL e a "API" roda aqui mesmo.
const LOCAL = Boolean(window.JOBPILOT_LOCAL);
const SITE = window.JOBPILOT_SITE || {};
const local = LOCAL ? await import("./local-api.js") : null;
// Leitura dos formulários e respostas do envio em 1 clique (o mesmo código do robô diário do feed).
const OC = await import("./oneclick.js");
// Avaliação do CV, checagem antes de enviar e respostas que saem do perfil (carregados quando precisa).
const cvEngine = () => Promise.all([import("./review.js"), import("./answers.js")]).then(([r, a]) => ({ ...r, ...a }));
const docUrl = (id, kind) => (LOCAL ? `cv.html?id=${id}&kind=${kind}` : `/${kind}/${id}`);
const cfg = () => state.config || {};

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
function toast(msg, err = false) {
  const t = $("#toast"); t.textContent = msg; t.className = "show" + (err ? " err" : "");
  clearTimeout(toastT); toastT = setTimeout(() => (t.className = ""), 3800);
}
function fail(e) {
  if (e?.upgrade) { refreshMe().catch(() => {}); return showUpgrade(e.message); }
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
function closeModal() {
  $("#modal").hidden = true; document.body.style.overflow = "";
  if (modalRefresh && state.me) route();
  if (modalOpener?.isConnected) modalOpener.focus({ preventScroll: true });
  modalOpener = null;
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

const toDate = (d) => new Date(String(d).replace(" ", "T") + (String(d).includes("Z") || String(d).includes("+") ? "" : "Z"));
const fmtDate = (d) => (d ? toDate(d).toLocaleString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const ago = (d) => { if (!d) return ""; const days = Math.floor((Date.now() - toDate(d)) / 864e5); return days <= 0 ? "hoje" : days === 1 ? "ontem" : `há ${days} dias`; };
function download(name, text, type = "application/json") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const firstName = () => { const n = (state.me?.name || "").trim(); return n && n !== "você" ? esc(n.split(" ")[0]) : ""; };
const fitClass = (s) => (s >= 70 ? "hi" : s >= 40 ? "mid" : "lo");
const fitWord = (s) => (s >= 70 ? "Ótimo encaixe" : s >= 40 ? "Encaixe médio" : "Pouco encaixe");
function ring(score, size = 54) {
  const r = 23, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, score ?? 0));
  return `<div class="ring ${fitClass(score ?? 0)}" style="width:${size}px;height:${size}px" title="Compatibilidade com o seu perfil: ${score ?? "–"}%">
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
  { days: 30, price: "€12,90", name: "Passe de 30 dias", note: "O mais escolhido", best: true },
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
      toast(me.plan?.passUntil ? `Passe ativo até ${fmtDay(me.plan.passUntil)}. Bom proveito!` : "Pro ativado! Obrigado ✓");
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
    <p class="tiny muted" style="margin:0 0 10px">${p.creditsLeft ? `Restam ${p.creditsLeft} candidatura(s) completa(s) com tudo do Pro.` : "Você usou as candidaturas completas grátis."}</p>
    <button class="btn gold sm block" data-upgrade>${icon("star")} Conhecer o Pro</button></div>`;
}
function showUpgrade(reason = "") {
  const p = plan();
  const done = Math.min(p.creditsUsed ?? 0, p.freeCredits ?? 3);
  const list = (items, no = false) => `<ul>${items.map((x) => `<li class="${no ? "no" : ""}">${icon(no ? "x" : "check")}<span>${x}</span></li>`).join("")}</ul>`;
  let action;
  if (LOCAL) {
    action = SITE.appUrl ? `<div class="callout"><span>${icon("bulb")}</span><div>O Pro funciona no nosso site com conta. <b>Seus dados vão junto:</b> baixe o backup aqui, crie a conta no Pro e importe em <i>Conta → Trazer dados</i>.</div></div>
      <div class="row" style="justify-content:center"><button class="btn" id="upbk">${icon("download")} Baixar meu backup</button><a class="btn primary lg" href="${esc(SITE.appUrl)}" target="_blank" rel="noopener">Assinar o Pro — ${esc(price())} ${icon("arrow")}</a></div>`
      : `<p class="center muted">Nesta versão de demonstração tudo está liberado.</p>`;
  } else if (passes().some((x) => x.url)) {
    action = `<div class="passes">${passes().filter((x) => x.url).map((x) => `<a class="pass ${x.best ? "best" : ""}" href="${esc(passLink(x))}" target="_blank" rel="noopener" data-pay>
        ${x.best ? `<span class="pass-flag">mais escolhido</span>` : ""}<b>${esc(x.name || `${x.days} dias`)}</b><span class="pass-price">${esc(x.price)}</span>
        <small>${x.days} dias de Pro · €${(cents(x.price) / 100 / x.days).toFixed(2).replace(".", ",")}/dia</small><span class="btn ${x.best ? "primary" : ""} block">Escolher ${icon("arrow")}</span></a>`).join("")}</div>
      <p class="center tiny muted" style="margin-top:12px">Pagamento único pelo Stripe com o e-mail <b>${esc(state.me?.email || "")}</b>. <b>Sem renovação automática</b>: quando acaba, volta ao grátis sem perder nada.${p.passUntil ? ` Comprar agora soma aos ${daysLeft(p.passUntil)} dias que restam.` : ""}</p>
      <p class="center tiny muted" id="paywait" hidden>${icon("refresh")} Esperando a confirmação do Stripe. Esta janela atualiza sozinha. <button class="linkbtn" id="upcheck">Conferir agora</button></p>`;
  } else {
    action = `<p class="center">Fale com o suporte${cfg().contactEmail ? ` em <a href="mailto:${esc(cfg().contactEmail)}">${esc(cfg().contactEmail)}</a>` : ""} para liberar o Pro.</p>`;
  }
  openModal(`<div class="up-head"><div class="crown">${icon("star", "lg")}</div><span class="eyebrow">StampWise Pro</span>
      <h2 style="font-size:28px;margin:6px 0 8px">${done ? `Você já preparou ${done} candidatura${done > 1 ? "s" : ""} completa${done > 1 ? "s" : ""}.` : "Candidaturas sob medida, sem limite."}</h2>
      <p class="sub" style="margin:0 auto 6px">${esc(reason || "Continue gerando CVs e cartas sob medida para cada vaga — é o que faz o recrutador responder.")}</p></div>
    <div class="compare"><div><span class="free-badge">Grátis</span>${list(["Perfil, busca e quadro de candidaturas", "Painel com seus números"])}${list([`Só ${p.freeCredits ?? 3} CVs + cartas sob medida`, "Entrevista e follow-up só nessas"], true)}</div>
      <div class="pro"><span class="pro-badge">${icon("star")} Pro</span>${list(["<b>CV + carta ilimitados</b>", "<b>Modo Turbo</b>: dezenas de vagas de uma vez", "Envio automático por e-mail", "Treino de entrevista e follow-up em todas", "Suporte por e-mail"])}</div></div>
    ${action}
    ${LOCAL ? "" : `<p class="center tiny muted" style="margin-top:12px">${icon("shield")} <b>Garantia de resposta:</b> envie ${GUARANTEE.apps} candidaturas em ${GUARANTEE.days} dias; se nenhuma empresa responder, devolvemos 100%.</p>`}`, { narrow: true, refresh: false });
  if ($("#upbk")) $("#upbk").onclick = () => download(`stampwise-backup-${new Date().toISOString().slice(0, 10)}.json`, local.exportData());
  $$("[data-pay]").forEach((a) => a.addEventListener("click", () => { $("#paywait").hidden = false; watchPayment(); }));
  if ($("#upcheck")) $("#upcheck").onclick = (e) => busy(e.target, async () => {
    state.me = await api("/api/me");
    if (state.me.pro) { $("#modal").hidden = true; document.body.style.overflow = ""; toast(state.me.plan?.passUntil ? `Passe ativo até ${fmtDay(state.me.plan.passUntil)} ✓` : "Pro ativado! Obrigado ✓"); route(); }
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
  app.innerHTML = landingHtml({ price: price(), freeCredits: cfg().freeCredits ?? SITE.freeCredits ?? 3, local: LOCAL, appUrl: SITE.appUrl, contactEmail: cfg().contactEmail || SITE.contactEmail, passes: passes() });
  app.onclick = (e) => {
    const b = e.target.closest("[data-go]"); if (!b) return;
    e.preventDefault();
    goAuth(b.dataset.go === "login" ? "login" : "register");
  };
  revealOnScroll(app);
  // Contador real de vagas abertas (feed diário). Se não carregar, fica o texto genérico.
  (LOCAL ? fetch("feed/meta.json").then((r) => r.json()) : fetch("/api/feed-info").then((r) => r.json())).then((m) => {
    if (!m?.count) return;
    app.querySelectorAll("[data-feed-count]").forEach((el) => (el.textContent = `${m.count.toLocaleString("pt-BR")}`));
    if (m.oneclick) app.querySelectorAll("[data-feed-oneclick]").forEach((el) => (el.textContent = m.oneclick.toLocaleString("pt-BR")));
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
      document.body.classList.remove("is-auth");
      document.body.classList.add("app-enter");
      setTimeout(() => document.body.classList.remove("app-enter"), 1400);
      history.replaceState(null, "", "#/");
      await boot();
    },
  });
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
const NAV = [
  ["dashboard", "home", "Início"], ["turbo", "bolt", "Modo Turbo"], ["search", "search", "Buscar vagas"], ["pipeline", "board", "Candidaturas"], ["profile", "user", "Meu perfil"],
  ["jobs", "bookmark", "Vagas salvas"], ["freelance", "briefcase", "Freelance"], ["help", "help", "Ajuda"],
];
function layout(view, html) {
  document.body.classList.remove("is-landing");
  const extra = [["account", "account", LOCAL ? "Meus dados" : "Conta"], ...(state.me.isAdmin ? [["admin", "shield", "Admin"]] : [])];
  const link = (k, ic, l, cls = "nav") => `<a href="#/${k}" class="${cls} ${k === view ? "on" : ""}" data-nav="${k}">${icon(ic)}<span>${l}</span></a>`;
  const brand = `<a class="brand" href="#/dashboard">${brandLockup()}</a>`;
  const p = plan();
  app.innerHTML = `<div class="shell">
    <aside class="side">${brand}${NAV.slice(0, 5).map((n) => link(...n)).join("")}<div class="navsec eyebrow">Mais</div>${NAV.slice(5).map((n) => link(...n)).join("")}${extra.map((n) => link(...n)).join("")}
      <div class="foot">${planCard()}<div class="who"><span class="avatar">${firstName().slice(0, 1) || "?"}</span><div style="min-width:0"><div class="name">${esc(state.me.name || "Você")}</div><div class="mail">${esc(state.me.email || "")}</div></div>
        <button class="btn ghost sm" id="logout" title="Sair" aria-label="Sair" style="margin-left:auto">${icon("logout")}</button></div></div></aside>
    <header class="topbar">${brand}<span class="spacer"></span>${billing() ? (p.tier === "pro" ? `<span class="pro-badge">${icon("star")} Pro</span>` : `<button class="free-badge" data-upgrade style="border:0;cursor:pointer">${p.creditsLeft} grátis</button>`) : ""}
      <a class="avatar" href="#/account" aria-label="Conta">${firstName().slice(0, 1) || "?"}</a></header>
    <main id="main"><svg class="liq-edge" aria-hidden="true" preserveAspectRatio="none"><path/></svg>${html}</main>
    <nav class="tabbar">${[["dashboard", "home", "Início"], ["search", "search", "Vagas"], ["turbo", "bolt", "Turbo"], ["pipeline", "board", "Candidaturas"]].map(([k, ic, l]) => `<a href="#/${k}" class="${k === view ? "on" : ""} ${k === "turbo" ? "tb-turbo" : ""}" data-nav="${k}">${icon(ic, "lg")}<span>${l}</span></a>`).join("")}
      <button id="moreb" aria-haspopup="true" class="${["profile", "jobs", "freelance", "help", "account", "admin"].includes(view) ? "on" : ""}">${icon("more", "lg")}<span>Mais</span></button></nav>
    <div class="sheet" id="sheet"><div>${[NAV[4], ...NAV.slice(5)].map((n) => link(...n)).join("")}${extra.map((n) => link(...n)).join("")}<a class="nav" href="#" id="logout2">${icon("logout")}<span>Sair</span></a></div></div></div>`;
  const out = async (e) => { e.preventDefault(); await flushSave(); await api("/api/auth/logout", { method: "POST" }); state.me = null; state.profile = null; toast("Você saiu. Até logo!"); goAuth("login"); };
  if ($("#logout")) $("#logout").onclick = out;
  if ($("#logout2")) $("#logout2").onclick = out;
  countUp($("#main"));
  liquidEdge($(".liq-edge"));
  linkLabels(app);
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
    <div class="pilot-act"><button class="btn primary lg" data-pilot="setup">${icon("sparkle")} Ligar piloto</button></div></div>`;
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
  toast(ns ? `Piloto: ${ns} candidatura(s) enviada(s) por e-mail ✓` : s.prepared.length ? `Piloto: ${s.prepared.length} candidatura(s) pronta(s) para enviar ✓` : s.newJobs ? `Piloto: ${s.newJobs} vaga(s) nova(s)` : "Piloto: nenhuma vaga nova desde a última busca");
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
      <label class="check" style="margin-top:16px"><input type="checkbox" name="autoPrepare" ${ap.autoPrepare ? "checked" : ""}> <span>Preparar CV + carta automaticamente (até ${ap.maxPerRun} por dia)${billing ? ` <span class="muted small">— usa suas ${state.me.plan.creditsLeft} candidaturas grátis restantes</span>` : ""}</span></label>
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
      else toast("Piloto atualizado ✓");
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
    [(p.summary || "").length >= 80, 10, "Escreva um resumo de 3–4 linhas", "base"],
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
  const [s, apps, pilot] = await Promise.all([api("/api/stats"), api("/api/applications"), api("/api/autopilot").catch(() => null)]);
  const due = apps.filter((a) => a.followup_due), ready = apps.filter((a) => a.status === "ready");
  const st = strength(state.profile || {});
  const prepared = apps.some((a) => a.ai_mode);
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";

  // Um próximo passo por vez.
  let next;
  if (st.score < 40) next = { k: "Primeiro passo", t: "Monte seu perfil", d: "Envie seu CV atual ou responda algumas perguntas. É a base de todos os currículos sob medida.", a: `<a class="btn gold lg" href="${wizardHref()}">Montar meu perfil ${icon("arrow")}</a>` };
  else if (qWaiting().length) next = { k: "1 passo seu", t: `${qWaiting().length} candidatura${qWaiting().length > 1 ? "s precisam" : " precisa"} de você`, d: "O envio automático parou numa pergunta, num código do e-mail ou esperando você conferir. Resolva e a fila continua.", a: `<a class="btn gold lg" href="#/turbo/envios">Resolver ${icon("arrow")}</a>` };
  else if (ready.length) next = { k: "Próximo passo", t: `Envie ${ready.length === 1 ? "a candidatura pronta" : `as ${ready.length} candidaturas prontas`}`, d: ready.length > 1 ? "O CV e a carta já estão feitos. São vagas pelo site da empresa: no modo manual você abre uma atrás da outra, e a extensão preenche." : "O CV e a carta já estão feitos. Abra, baixe o PDF, envie e marque como enviada.", a: ready.length > 1 ? `<a class="btn gold lg" href="#/turbo/fila">${icon("external")} Modo manual ${icon("arrow")}</a>` : `<a class="btn gold lg" href="#/pipeline/${ready[0].id}">Abrir ${icon("arrow")}</a>` };
  else if (due.length) next = { k: "Próximo passo", t: `Faça follow-up em ${due.length} vaga${due.length > 1 ? "s" : ""}`, d: `Enviadas há ${state.me.followupDays || 7}+ dias sem resposta. Um e-mail curto aumenta muito a chance de retorno.`, a: `<a class="btn gold lg" href="#/pipeline/${due[0].id}">Escrever follow-up ${icon("arrow")}</a>` };
  else if (!s.applied) next = { k: "Próximo passo", t: "Envie candidaturas sem abrir site nenhum", d: "O Modo Turbo separa as vagas em que o StampWise preenche e envia o formulário sozinho, monta um CV para cada uma e envia.", a: `<a class="btn gold lg" href="#/turbo">${icon("bolt")} Abrir o Modo Turbo ${icon("arrow")}</a>` };
  else next = { k: "Mantenha o ritmo", t: s.appliedThisWeek ? `${s.appliedThisWeek} enviada${s.appliedThisWeek > 1 ? "s" : ""} esta semana. Bora para mais!` : "Prepare candidaturas para as melhores vagas", d: "Quem envia de 10 a 15 candidaturas sob medida por semana chega às entrevistas mais rápido.", a: `<a class="btn gold lg" href="#/turbo">${icon("bolt")} Rodada Turbo ${icon("arrow")}</a>` };

  const checklist = [
    [st.score >= 60, "Montar o perfil (60% ou mais)", st.score < 40 ? wizardHref() : "#/profile"],
    [s.jobsSaved > 0, "Buscar vagas", "#/search"],
    [prepared, "Preparar o primeiro CV sob medida", "#/jobs"],
    [s.applied > 0, "Enviar a primeira candidatura", "#/pipeline"],
    [s.responded > 0, "Receber a primeira resposta", "#/pipeline"],
  ];
  const doneN = checklist.filter(([ok]) => ok).length;
  const weeks = [];
  for (let i = 7; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - i * 7);
    const key = d.toISOString().slice(0, 10);
    const hit = s.weekly.find((w) => Math.abs(new Date(w.start) - new Date(key)) < 4 * 864e5);
    weeks.push({ label: d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }), n: hit?.n || 0, now: i === 0 });
  }
  const maxW = Math.max(1, ...weeks.map((w) => w.n));
  const funnel = [["Enviadas", s.applied], ["Responderam", s.responded], ["Entrevistas", s.interviews], ["Ofertas", s.offers]];
  const maxF = Math.max(1, s.applied);

  layout("dashboard", `
  <div class="pagehead"><div><span class="eyebrow">${new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}</span>
    <h1 style="margin-top:6px">${hello}${firstName() ? `, ${firstName()}` : ""}.</h1>
    <p class="sub">${s.applied ? `Você enviou <b>${s.applied}</b> candidatura${s.applied > 1 ? "s" : ""} e <b>${s.responded}</b> ${s.responded === 1 ? "empresa respondeu" : "empresas responderam"}.` : "Vamos conseguir sua próxima entrevista. Siga o próximo passo abaixo."}</p></div></div>
  <div class="card moss next"><div><span class="eyebrow" style="color:#cfe0d3">${next.k}</span><h2>${next.t}</h2><p class="sub">${next.d}</p></div><div>${next.a}</div></div>
  ${pilotCard(pilot)}
  ${doneN < 5 ? `<div class="card"><div class="row"><h3 style="margin:0">Primeiros passos</h3><span class="spacer"></span><span class="eyebrow">${doneN} de 5</span></div>
    <div class="meter"><i style="width:${doneN * 20}%"></i></div>
    <div class="steps">${checklist.map(([ok, t, href], i) => `<a class="step ${ok ? "done" : ""}" href="${href}"><span class="dot">${ok ? icon("check") : i + 1}</span><span class="t">${t}</span><span class="go">${ok ? "" : icon("arrow")}</span></a>`).join("")}</div></div>` : ""}
  <div class="grid g4" style="margin-bottom:16px">
    <div class="kpi"><span class="eyebrow">Enviadas</span><div class="v" data-count="${s.applied}">${s.applied}</div><div class="h">${s.appliedThisWeek} nos últimos 7 dias</div></div>
    <div class="kpi"><span class="eyebrow">Responderam</span><div class="v"><span data-count="${s.responseRate}">${s.responseRate}</span><small style="font-size:22px">%</small></div><div class="h">${s.responded} de ${s.applied}${s.avgDaysToResponse ? ` · em ~${s.avgDaysToResponse} dias` : ""}</div></div>
    <div class="kpi"><span class="eyebrow">Entrevistas</span><div class="v" data-count="${s.interviews}">${s.interviews}</div><div class="h">${s.offers ? `${s.offers} oferta${s.offers > 1 ? "s" : ""} 🎉` : `${s.interviewRate}% das enviadas`}</div></div>
    <div class="kpi"><span class="eyebrow">Prontas para enviar</span><div class="v" data-count="${s.byStatus.ready}">${s.byStatus.ready}</div><div class="h"><a href="#/pipeline">abrir candidaturas →</a></div></div>
  </div>
  ${due.length > 1 ? `<div class="card"><h3>${icon("mail")} Hora do follow-up</h3><p class="small muted" style="margin-top:-4px">Enviadas há ${state.me.followupDays || 7}+ dias sem resposta.</p>
    ${due.slice(0, 5).map((a) => `<div class="row" style="padding:10px 0;border-top:1px solid var(--line)"><span><b>${esc(a.title)}</b> <span class="muted">· ${esc(a.company || "")} · enviada ${ago(a.applied_at)}</span></span><span class="spacer"></span><a class="btn sm" href="#/pipeline/${a.id}">Escrever follow-up</a></div>`).join("")}</div>` : ""}
  <div class="grid g2">
    <div class="card"><h3>Candidaturas por semana</h3>
      ${s.applied ? `<div class="bars">${weeks.map((w) => `<div class="b ${w.now ? "now" : ""} ${w.n ? "" : "zero"}" title="Semana de ${w.label}: ${w.n}">${w.n ? `<span>${w.n}</span>` : ""}<i style="height:${(w.n / maxW) * 100}%"></i></div>`).join("")}</div>
      <div class="bars-x">${weeks.map((w) => `<div>${w.label}</div>`).join("")}</div>` : `<p class="muted">O gráfico aparece quando você marcar as primeiras candidaturas como enviadas.</p>`}</div>
    <div class="card funnel"><h3>Do envio à oferta</h3>
      ${funnel.map(([l, n]) => `<div class="fr" title="${l}: ${n}"><span>${l}</span><div class="t"><i style="width:${(n / maxF) * 100}%"></i></div><b>${n}</b></div>`).join("")}
      <p class="tiny muted" style="margin-bottom:0">Sem resposta em ${state.me.ghostDays} dias, a candidatura passa para “Sem resposta” sozinha (${s.byStatus.ghosted} até agora).</p></div>
  </div>
  <details class="card more"><summary><h3 style="margin:0">${icon("chart")} Análises detalhadas</h3></summary>
    <div class="grid g2" style="margin-top:14px">
      <div><h3>Por site de vagas</h3>${s.bySource.length ? `<table><tr><th>Fonte</th><th>Enviadas</th><th>Respostas</th></tr>
        ${s.bySource.map((r) => `<tr><td>${esc(sourceLabel(r.source))}</td><td>${r.applied}</td><td>${Math.round((r.responded / r.applied) * 100)}%</td></tr>`).join("")}</table>` : `<p class="muted">Aparece depois das primeiras candidaturas enviadas.</p>`}</div>
      <div><h3>Encaixe × resposta</h3>${s.scoreBands.length ? `<table><tr><th>Encaixe</th><th>Enviadas</th><th>Respostas</th></tr>
        ${s.scoreBands.map((r) => `<tr><td>${esc(r.band)}</td><td>${r.applied}</td><td>${Math.round((r.responded / r.applied) * 100)}%</td></tr>`).join("")}</table>
        <p class="tiny muted">Vale mais enviar para menos vagas com encaixe alto?</p>` : `<p class="muted">Aparece depois das primeiras candidaturas enviadas.</p>`}</div></div>
    <div class="row" style="margin-top:10px">${Object.entries(s.byStatus).filter(([k]) => k !== "draft").map(([k, n]) => `<span class="tag"><span class="sdot" style="background:${STATUS_COLOR[k]}"></span>${STATUS[k]}: <b>${n}</b></span>`).join("")}</div></details>`);
  refreshBadge(apps);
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
        <label class="choice rec"><span class="ic">${icon("upload", "lg")}</span><b>Enviar meu CV</b><span>PDF ou .txt. Toque aqui ou arraste o arquivo. Lemos e preenchemos para você.</span><input type="file" id="wfile" accept=".pdf,.txt,application/pdf,text/plain" hidden></label>
        <button class="choice" id="wpaste"><span class="ic">${icon("paste", "lg")}</span><b>Colar o texto do CV</b><span>Copie do Word ou Google Docs e cole aqui.</span></button>
        <button class="choice" id="wzero"><span class="ic">${icon("edit", "lg")}</span><b>Começar do zero</b><span>Sem CV? Sem problema: respondemos juntos.</span></button>
        <button class="choice" id="wsample"><span class="ic">${icon("eye", "lg")}</span><b>Só quero ver como funciona</b><span>Usamos um perfil de exemplo (dá para trocar depois).</span></button>
      </div><div id="wpastebox" hidden><textarea id="wtext" rows="10" placeholder="Cole aqui o texto completo do seu CV…"></textarea>
        <div class="row" style="margin-top:12px"><button class="btn primary lg" id="wimport">Ler meu CV ${icon("arrow")}</button></div></div></div>`;
    const done = async (r) => { state.profile = r.profile; await saveProfile(); toast(r.mode === "ai" ? "CV lido pela IA ✓" : "CV lido ✓ Confira o perfil depois"); location.hash = "#/start/2"; };
    const wpick = (f) => busy($("#wfile").closest(".choice").querySelector("b"), async () => done(await importFile(f)));
    $("#wfile").onchange = () => wpick($("#wfile").files[0]);
    dropFile($(".wizard"), wpick, $("#wfile").closest(".choice"));
    $("#wpaste").onclick = () => { $("#wpastebox").hidden = false; $("#wtext").focus(); };
    $("#wimport").onclick = (e) => busy(e.target, async () => done(await api("/api/profile/import", { method: "POST", body: { text: $("#wtext").value } })));
    $("#wzero").onclick = () => (location.hash = "#/start/2");
    $("#wsample").onclick = (e) => busy(e.currentTarget.querySelector("b"), async () => { await loadSample(false); location.hash = "#/start/3"; });
    return;
  }
  if (step === "2") {
    const roles = new Set(p.targetRoles || []), places = new Set(p.ireland?.counties || []);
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
        <div class="row" style="margin-top:26px"><a class="btn ghost" href="#/start">${icon("back")} Voltar</a><span class="spacer"></span><button class="btn primary lg">Continuar ${icon("arrow")}</button></div></form></div>`;
    draw();
    app.onclick = (e) => {
      const r = e.target.closest("[data-role]"), pl = e.target.closest("[data-place]");
      if (r) { roles.has(r.dataset.role) ? roles.delete(r.dataset.role) : roles.add(r.dataset.role); draw(); }
      if (pl) { places.has(pl.dataset.place) ? places.delete(pl.dataset.place) : places.add(pl.dataset.place); draw(); }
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
        p.targetRoles = [...roles];
        await saveProfile(); app.onclick = null;
        if (LOCAL) state.me = await api("/api/me");
        location.hash = "#/start/3";
      });
    };
    return;
  }
  const st = strength(p);
  const role = p.targetRoles?.[0] || p.personal?.headline || "";
  app.innerHTML = `<div class="wizard">${top}${prog}<span class="eyebrow">Passo 3 de 3</span><h1>Tudo pronto${firstName() ? `, ${firstName()}` : ""}. Vamos às vagas.</h1>
    <div class="card" style="margin-top:22px"><div class="strength"><div class="big">${st.score}%</div><div><b>Seu perfil está ${st.score >= 70 ? "ótimo" : st.score >= 40 ? "bom para começar" : "no começo"}.</b>
      <p class="muted small" style="margin:4px 0 0">Quanto mais completo, melhores os CVs. Dá para completar a qualquer momento em <i>Meu perfil</i>.</p>
      ${st.tips.length ? `<ul class="tips">${st.tips.slice(0, 3).map((t) => `<li>${icon("plus")}<a href="#/profile/${t.tab}">${t.text}</a></li>`).join("")}</ul>` : ""}</div></div></div>
    <label class="choice pilot-opt"><input type="checkbox" id="wpilot" checked><span>${icon("plane", "lg")}</span><div><b>Ligar o piloto automático</b><p class="muted small" style="margin:2px 0 0">Todo dia ele busca ${role ? `vagas de <b>${esc(role)}</b>` : "vagas para você"} e deixa CV + carta prontos para as melhores. Dá para desligar quando quiser.</p></div></label>
    <div class="row" style="margin-top:22px"><button class="btn primary lg" id="wgo">${icon("search")} Buscar vagas${role ? ` de ${esc(role)}` : ""}</button><a class="btn lg" href="#/profile">Completar meu perfil</a></div></div>`;
  localStorage.setItem(onboardKey(), "1");
  $("#wgo").onclick = (e) => busy(e.target, async () => {
    if ($("#wpilot").checked && (p.targetRoles?.length || role)) await api("/api/autopilot", { method: "PUT", body: { enabled: true, roles: p.targetRoles?.length ? p.targetRoles.slice(0, 3) : [role] } }).catch(() => {});
    state.autoSearch = role || "customer service"; location.hash = "#/search";
  });
}

// Arrastar e soltar um arquivo em qualquer ponto da área; destaca o alvo enquanto arrasta.
function dropFile(area, onFile, target = area) {
  if (!area) return;
  let depth = 0;
  const has = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
  area.addEventListener("dragenter", (e) => { if (!has(e)) return; e.preventDefault(); depth++; target.classList.add("dropping"); });
  area.addEventListener("dragover", (e) => { if (has(e)) e.preventDefault(); });
  area.addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; target.classList.remove("dropping"); } });
  area.addEventListener("drop", (e) => { if (!has(e)) return; e.preventDefault(); depth = 0; target.classList.remove("dropping"); const f = e.dataTransfer.files[0]; if (f) onFile(f); });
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
  toast("Perfil de exemplo carregado ✓");
  return true;
}

// ---------- perfil (salva sozinho) ----------
const getPath = (o, p) => p.split(".").reduce((a, k) => a?.[k], o);
function setPath(o, p, v) { const ks = p.split("."); const last = ks.pop(); ks.reduce((a, k) => (a[k] ??= /^\d+$/.test(k) ? [] : {}), o)[last] = v; }
const field = (label, path, type = "text", ph = "", hint = "") => `<div><label>${label}${hint ? ` <span class="opt">${hint}</span>` : ""}</label>${type === "textarea"
  ? `<textarea data-bind="${path}" placeholder="${esc(ph)}">${esc(getPath(state.profile, path) || "")}</textarea>`
  : `<input type="${type}" data-bind="${path}" value="${esc(getPath(state.profile, path) || "")}" placeholder="${esc(ph)}">`}</div>`;
const lines = (label, path, ph = "", hint = "") => `<div><label>${label}${hint ? ` <span class="opt">${hint}</span>` : ""}</label><textarea data-lines="${path}" rows="4" placeholder="${esc(ph)}">${esc((getPath(state.profile, path) || []).join("\n"))}</textarea></div>`;
const chips = (label, path, ph, objKey = null, hint = "") => `<div><label>${label}${hint ? ` <span class="opt">${hint}</span>` : ""}</label><div class="chips" data-chips="${path}" data-key="${objKey || ""}">
  ${(getPath(state.profile, path) || []).map((v, i) => `<span>${esc(objKey ? v[objKey] : v)}<button type="button" data-rm="${i}" aria-label="Remover">×</button></span>`).join("")}
  <input placeholder="${esc(ph)}" enterkeyhint="done"></div></div>`;

let saveT = null;
function markSaved(s) { const el = $("#saved"); if (el) { el.className = "saved" + (s === "ok" ? " on" : ""); el.innerHTML = s === "ok" ? `${icon("check")} Salvo` : s === "err" ? "Não salvou — verifique a conexão" : "Salvando…"; } }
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
  const tabs = [["base", "Dados e Irlanda"], ["exp", `Experiências (${p.experience.length})`], ["bank", `Fora do CV (${p.knowledgeBank.length})`], ["edu", "Formação"], ["review", "Nota do CV"], ["answers", `Respostas (${ANS_KEYS.filter((k) => answersOf(p)[k] !== undefined && answersOf(p)[k] !== "").length}/${ANS_KEYS.length})`], ["import", "Importar CV"]];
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
    ${field("Resumo profissional", "summary", "textarea", "3–4 linhas: quem você é, sua experiência principal e o que busca. Em inglês.", "(o StampWise adapta para cada vaga)")}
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
    ${ansForm()}
    <p class="tiny muted" style="margin-top:18px">Sempre automáticos: perguntas de diversidade (gênero, etnia, deficiência…) = “prefiro não informar”; receber novidades ou marketing da empresa = “não”.</p>`;
  if (tab === "import") body = `<p style="margin-top:0">${state.me.aiEnabled ? "A IA lê seu CV e preenche o perfil inteiro." : "Lemos seu CV e preenchemos contato, resumo, experiências, formação e idiomas; depois é só revisar."} O que você já preencheu não é apagado.</p>
    <div class="row" style="margin-bottom:14px"><label class="btn primary" style="margin:0">${icon("upload")} Enviar CV (PDF ou .txt)<input type="file" id="cvfile" accept=".pdf,.txt,application/pdf,text/plain" hidden></label>
      <span class="muted small">ou arraste o arquivo para esta página, ou cole o texto abaixo</span><span class="spacer"></span><button class="btn" id="sample">${icon("eye")} Usar perfil de exemplo</button></div>
    <textarea id="cvtext" rows="12" placeholder="Cole aqui o texto do CV…"></textarea><div class="row" style="margin-top:12px"><button class="btn primary" id="doimport">Ler texto e preencher perfil</button></div>`;

  layout("profile", `<div class="pagehead"><div><span class="eyebrow">Meu perfil</span><h1 style="margin-top:6px">Tudo o que você sabe, num lugar só.</h1>
      <p class="sub">A base de todos os seus currículos. Salva sozinho enquanto você escreve.</p></div>
    <div class="row"><span id="saved" class="saved on">${icon("check")} Salvo</span><button class="btn sm" id="saveprof">Salvar agora</button></div></div>
  <div class="card"><div class="strength"><div class="big">${st.score}%</div><div><div class="row"><b>Força do perfil</b><span class="spacer"></span><span class="tiny muted">${st.score >= 80 ? "Excelente" : st.score >= 60 ? "Bom" : "Pode melhorar"}</span></div>
    <div class="meter"><i style="width:${st.score}%"></i></div>
    ${st.tips.length ? `<ul class="tips">${st.tips.slice(0, 3).map((t) => `<li>${icon("plus")}<a href="#/profile/${t.tab}">${t.text}</a></li>`).join("")}</ul>` : `<p class="small muted" style="margin:0">Perfil completo. Seus CVs vão sair ótimos.</p>`}</div></div></div>
  <div class="tabs">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? "on" : ""}">${l}</button>`).join("")}</div><div class="card" id="pform">${body}</div>`);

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
    if (rm !== undefined) { getPath(p, b.closest("[data-chips]").dataset.chips).splice(+rm, 1); queueSave(); viewProfile(tab); }
    if (del && confirm("Remover este item?")) { const ks = del.split("."); const i = +ks.pop(); getPath(p, ks.join(".")).splice(i, 1); queueSave(); viewProfile(tab); }
    if (add) {
      const blank = { experience: { role: "", company: "", location: "", start: "", end: "", bullets: [], hidden: [], tech: [] }, education: { degree: "", school: "", start: "", end: "" }, projects: { name: "", link: "", description: "", tech: [] }, knowledgeBank: { text: "", tags: [] } }[add];
      p[add].push(blank); queueSave(); viewProfile(tab).then(() => { const reps = $$("#pform .repeat"); reps[reps.length - 1]?.scrollIntoView({ behavior: "smooth", block: "center" }); reps[reps.length - 1]?.querySelector("input, textarea")?.focus(); });
    }
  });
  $$("[data-tab]").forEach((b) => (b.onclick = async () => { await flushSave(); history.replaceState(null, "", `#/profile/${b.dataset.tab}`); viewProfile(b.dataset.tab); }));
  if (rev) form.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-fix], [data-fixall], [data-choice], [data-prompt]"); if (!b) return;
    const { E } = state.review;
    if (b.dataset.fixall !== undefined) state.profile = E.applyFixes(p, rev.autofixes);
    else if (b.dataset.fix) state.profile = E.applyFixes(p, [rev.autofixes.find((f) => f.id === b.dataset.fix)]);
    else if (b.dataset.choice) { const f = rev.findings[+b.dataset.f]; setPath(p, f.path, b.dataset.choice); }
    else if (b.dataset.prompt) {
      const pr = rev.prompts[+b.dataset.prompt];
      if (b.dataset.yes === "1") { if (pr.add.to === "certifications") (p.certifications ||= []).push(pr.add.text_en); else (p.knowledgeBank ||= []).push({ text: pr.add.text_en, tags: pr.add.tags || [] }); }
      else (p.declined ||= []).push(pr.term);
    }
    await saveProfile(); toast("Perfil atualizado ✓"); viewProfile("review");
  });
  $("#saveprof").onclick = (e) => busy(e.target, async () => { clearTimeout(saveT); saveT = null; await saveProfile(); markSaved("ok"); toast("Perfil salvo ✓"); });
  const imported = async (r) => { state.profile = r.profile; await saveProfile(); toast(r.mode === "ai" ? "CV lido pela IA ✓ Revise as abas" : "CV lido ✓ Revise e complete as abas"); history.replaceState(null, "", "#/profile"); viewProfile("base"); };
  if ($("#doimport")) $("#doimport").onclick = (e) => busy(e.target, async () => imported(await api("/api/profile/import", { method: "POST", body: { text: $("#cvtext").value } })));
  if ($("#sample")) $("#sample").onclick = async () => { if (await loadSample()) { history.replaceState(null, "", "#/profile"); viewProfile("base"); } };
  const file = $("#cvfile");
  if (file) {
    const pick = (f) => busy(file.parentElement, async () => imported(await importFile(f)));
    file.onchange = () => pick(file.files[0]);
    dropFile($("main") || app, pick, file.parentElement);
  }
}

// ---------- vagas ----------
function jobList(jobs, { selectable = true, kind = "job" } = {}) {
  return jobs.map((j) => `<div class="job" data-id="${j.id}">
      ${selectable && !j.application ? `<input type="checkbox" data-sel="${j.id}" ${state.selected.has(j.id) ? "checked" : ""} aria-label="Selecionar ${esc(j.title)}">` : `<span class="nosel"></span>`}
      ${ring(j.match_score)}
      <div style="min-width:0"><div class="t" data-open="${j.id}">${esc(j.title)}</div>
        <div class="c">${esc(j.company || "Empresa não informada")}${j.location ? ` · ${esc(j.location)}` : ""}${j.salary ? ` · ${esc(j.salary)}` : ""}</div>
        <div><span class="fit ${fitClass(j.match_score || 0)}">${fitWord(j.match_score || 0)}</span> ${j.source === "demo" ? `<span class="tag demo">exemplo</span>` : ""}<span class="muted tiny">· ${esc(sourceLabel(j.source))}${j.posted_at ? " · " + ago(j.posted_at) : ""}</span></div>
        <div>${visaTag(j.visa_sponsorship)}${j.remote ? `<span class="tag moss">remoto/híbrido</span>` : ""}${(j.match_data?.keywords_matched || []).slice(0, 4).map((k) => `<span class="tag ok">${esc(k)}</span>`).join("")}</div></div>
      <div class="actions">
        <button class="btn sm" data-open="${j.id}">Detalhes</button>
        ${j.application ? `<a class="btn sm" href="#/pipeline/${j.application.id}"><span class="sdot" style="background:${STATUS_COLOR[j.application.status]}"></span>${STATUS[j.application.status]}</a>` : `<button class="btn sm primary" data-prep="${j.id}">${icon("sparkle")} ${kind === "freelance" ? "Proposta" : "Preparar CV"}</button>`}
      </div></div>`).join("");
}
function bindJobList(root, refresh) {
  root.addEventListener("change", (e) => { const id = +e.target.dataset.sel; if (id) { e.target.checked ? state.selected.add(id) : state.selected.delete(id); updateBatchBar(); } });
  root.addEventListener("click", async (e) => {
    const open = e.target.closest("[data-open]"); if (open) return openJob(+open.dataset.open);
    const b = e.target.closest("button[data-prep]");
    if (b) await busy(b, async () => { const a = await api(`/api/jobs/${b.dataset.prep}/prepare`, { method: "POST" }); await refreshMe(); toast("CV e carta prontos ✓"); openApplication(a.id); refresh?.(); });
  });
}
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
  $("#batchn").textContent = state.selected.size;
}
const batchBar = () => `<div class="batch" id="batchbar" hidden><b><span id="batchn">0</span> selecionada(s)</b><span class="spacer"></span><button class="btn sm" id="batchclear">Limpar</button><button class="btn sm gold" id="batchgo">${icon("sparkle")} Preparar CV + carta para todas</button></div>`;
function bindBatch(after) {
  $("#batchclear").onclick = () => { state.selected.clear(); $$("[data-sel]").forEach((c) => (c.checked = false)); updateBatchBar(); };
  $("#batchgo").onclick = (e) => busy(e.target, async () => {
    const r = await api("/api/jobs/prepare-batch", { method: "POST", body: { ids: [...state.selected] } });
    const ok = r.filter((x) => x.ok).length, up = r.some((x) => x.upgrade);
    await refreshMe();
    toast(ok ? `${ok} candidatura(s) pronta(s). Veja em Candidaturas → “Pronta para enviar”.` : "Nenhuma candidatura preparada.", !ok);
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
      <div><span class="fit ${fitClass(j.match_score || 0)}">${fitWord(j.match_score || 0)}</span> ${visaTag(j.visa_sponsorship)}</div></div></div>
    ${m.summary ? `<div class="callout" style="margin-top:16px">${icon("target")}<div>${esc(m.summary)}</div></div>` : ""}
    <div class="grid g2" style="margin-top:8px"><div><label>A vaga pede e você tem</label>${(m.keywords_matched || []).map((k) => `<span class="tag ok">${esc(k)}</span>`).join("") || "<span class='muted'>—</span>"}</div>
      <div><label>A vaga pede e não achamos no seu perfil</label>${(m.keywords_missing || []).map((k) => `<span class="tag miss">${esc(k)}</span>`).join("") || "<span class='muted'>—</span>"}
      ${(m.keywords_missing || []).length ? `<p class="tiny muted" style="margin:6px 0 0">Se você tem alguma dessas, adicione no <a href="#/profile">perfil</a> antes de preparar o CV.</p>` : ""}</div></div>
    <label>Descrição da vaga</label><pre class="desc">${esc(j.description)}</pre>
    <div class="row" style="margin-top:18px">${j.url ? `<a class="btn" href="${esc(j.url)}" target="_blank" rel="noopener">${icon("external")} Ver anúncio</a>` : ""}
      ${state.me.aiEnabled ? `<button class="btn" id="ana">${icon("target")} Análise com IA</button>` : ""}<button class="btn ghost danger" id="deljob">${icon("trash")} Excluir</button><span class="spacer"></span>
      ${j.application ? `<button class="btn primary" id="goapp">Abrir candidatura ${icon("arrow")}</button>` : `<button class="btn" id="track" title="Para vagas em que você já se candidatou por fora">${icon("check")} Já me candidatei</button>
        <button class="btn ${locked ? "gold" : "primary"}" id="prep">${icon(locked ? "lock" : "sparkle")} Preparar ${j.kind === "freelance" ? "proposta" : "CV + carta"}${locked ? " (Pro)" : ""}</button>`}</div>`);
  if ($("#ana")) $("#ana").onclick = (e) => busy(e.target, async () => { await api(`/api/jobs/${id}/analyze`, { method: "POST" }); openJob(id); });
  $("#deljob").onclick = async () => { if (confirm("Excluir esta vaga?")) { await api(`/api/jobs/${id}`, { method: "DELETE" }); closeModal(); } };
  if ($("#goapp")) $("#goapp").onclick = () => openApplication(j.application.id);
  if ($("#track")) $("#track").onclick = (e) => busy(e.target, async () => { const a = await api(`/api/jobs/${id}/track`, { method: "POST" }); toast("Registrada como enviada ✓"); openApplication(a.id); });
  if ($("#prep")) $("#prep").onclick = (e) => busy(e.target, async () => { const a = await api(`/api/jobs/${id}/prepare`, { method: "POST" }); await refreshMe(); openApplication(a.id); });
}

// Avaliação do CV (src/review.js): nota, pontos fortes, o que ajustar (com correção em 1 clique) e o que o mercado pede.
const SEV = [["blocker", "Impede o envio", "danger"], ["high", "Importante", "warn"], ["medium", "Vale ajustar", ""], ["low", "Detalhe", ""], ["info", "Dica", ""]];
function reviewHtml(r) {
  const tone = r.score >= 85 ? "ok" : r.score >= 70 ? "gold" : r.score >= 50 ? "" : "no";
  return `<div class="strength"><div class="big">${Math.round(r.score)}</div><div style="flex:1"><div class="row"><b>Nota do seu CV</b><span class="tag ${tone}">${esc(r.grade_pt)}</span><span class="spacer"></span><span class="tiny muted">O CV que o StampWise monta com o seu perfil: <b>${Math.round(r.generated_score)}</b>/100</span></div>
      <div class="revbars">${r.categories.map((c) => `<div class="rb"><span>${esc(c.label_pt)}</span><div class="meter"><i style="width:${(c.score / c.max) * 100}%"></i></div><b>${Math.round(c.score)}/${c.max}</b></div>`).join("")}</div></div></div>
    ${r.strengths.length ? `<h3 style="margin:22px 0 6px">Pontos fortes</h3><ul class="tips">${r.strengths.map((x) => `<li>${icon("check")}<span>${esc(x)}</span></li>`).join("")}</ul>` : ""}
    ${r.autofixes.length ? `<div class="callout" style="margin-top:18px">${icon("sparkle")}<div style="flex:1"><b>${r.autofixes.length} ajuste${r.autofixes.length > 1 ? "s" : ""} automático${r.autofixes.length > 1 ? "s" : ""}</b> (inglês, verbos, datas, formato). Confira abaixo ou aplique todos.</div><button class="btn sm primary" data-fixall>${icon("check")} Corrigir tudo</button></div>` : ""}
    ${SEV.map(([sev, label, cls]) => { const fs = r.findings.map((f, i) => ({ f, i })).filter(({ f }) => f.severity === sev); if (!fs.length) return "";
      return `<h3 style="margin:22px 0 6px">${label} <span class="muted small">(${fs.length})</span></h3>${fs.map(({ f, i }) => `<div class="repeat ${cls}"><b>${esc(f.title_pt)}</b>${f.detail_pt ? `<p class="small muted" style="margin:4px 0">${esc(f.detail_pt)}</p>` : ""}<p class="small" style="margin:4px 0">${esc(f.fix_pt)}</p>
        ${f.excerpt ? `<p class="small" style="margin:6px 0">${f.suggestion ? `<s class="muted">${esc(f.excerpt)}</s> → <b>${esc(f.suggestion)}</b>` : `<span class="muted">“${esc(f.excerpt)}”</span>`}</p>` : ""}
        <div class="row" style="gap:6px">${f.autofix ? `<button class="btn sm" data-fix="${esc(f.autofix.id)}">${icon("check")} Aplicar</button>` : ""}${(f.choices || []).map((c) => `<button class="btn sm" data-choice="${esc(c)}" data-f="${i}">${esc(c)}</button>`).join("")}${f.path && !f.autofix && !f.choices?.length ? `<a class="small" href="#/profile/${/^experience/.test(f.path) ? "exp" : /^education|^projects/.test(f.path) ? "edu" : "base"}">Editar</a>` : ""}</div></div>`).join("")}`; }).join("")}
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
  return { name: p.name || "", email: p.email && !/@example\./.test(p.email) ? p.email : (state.me?.email || ""), phone: p.phone || "", location: p.location || "",
    linkedin: p.linkedin || "", github: p.github || "", website: p.website || "", visa: pr.ireland?.visaStatus || "", experience: [{ company: e.company || "", role: e.role || "" }] };
}
function extSync() { if (EXT.on && state.me && state.profile) extPost({ type: "profile", profile: extProfile() }); }
const capturedDone = new Set(JSON.parse(sessionStorage.getItem("sw-captured") || "[]"));
async function importCaptured(job) {
  if (!job?.id || capturedDone.has(job.id)) return;
  if (!state.me) { sessionStorage.setItem("sw-capture-wait", JSON.stringify(job)); return; }
  capturedDone.add(job.id); sessionStorage.setItem("sw-captured", JSON.stringify([...capturedDone]));
  try {
    const saved = await api("/api/jobs", { method: "POST", body: { source: "extension", external_id: job.url || job.id, title: job.title, company: job.company || "",
      location: job.location || "", description: job.description, url: job.url || "", apply_email: job.apply_email || "", remote: !!job.remote, posted_at: job.posted_at || null } });
    extPost({ type: "captured-ok", id: job.id });
    toast(`Vaga capturada ✓ ${job.title}`);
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
  if (d.type === "hello") { EXT.queue = !!d.queue; if (!EXT.on) { EXT.on = true; EXT.version = d.version; extSync(); extPost({ type: "ready" }); } }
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
  ]],
];
const ANS_KEYS = ANS.flatMap(([, f]) => f.map((x) => x[0]));
// Chave de "necessidade" (NEED_LABEL) → campos do painel.
const NEED_FIELDS = { work: ["work_auth", "sponsor_now", "sponsor_future"], salary: ["salary_year", "salary_hour"], start_date: ["notice"] };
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
  state.sources = await api("/api/sources");
  const srcs = state.sources.filter((s) => s.kind === kind);
  const isF = kind === "freelance";
  const last = state.lastSearch[kind];
  const roles = (state.profile?.targetRoles || []).slice(0, 6);
  const q = state.autoSearch || state.lastQuery?.[kind] || roles[0] || "";
  layout(isF ? "freelance" : "search", `<div class="pagehead"><div><span class="eyebrow">${isF ? "Freelance" : "Buscar vagas"}</span>
      <h1 style="margin-top:6px">${isF ? "Projetos freelance remotos." : "Ache vagas que combinam com você."}</h1>
      <p class="sub">${isF ? "Encontre projetos e gere uma proposta a partir do seu perfil." : "Procuramos em vários sites de uma vez e mostramos primeiro as de melhor encaixe."}</p></div>
    ${isF ? "" : `<div class="row">${LOCAL ? "" : `<button type="button" class="btn" id="addlink">${icon("link")} Colar link</button>`}<button type="button" class="btn" id="addman">${icon("paste")} Colar vaga</button></div>`}</div>
  <form id="sf"><div class="searchbox"><div class="f">${icon("search")}<input name="keywords" required value="${esc(q)}" placeholder="${isF ? "Ex.: wordpress, logo, tradução" : "Cargo ou palavra-chave, ex.: barista"}" aria-label="O que você procura"></div>
    ${isF ? "" : `<div class="f">${icon("globe")}<input name="location" placeholder="Cidade ou Ireland" value="${esc(state.lastLoc || state.profile?.ireland?.counties?.[0] || "")}" aria-label="Onde"></div>`}
    <button class="btn primary lg">Buscar</button></div>
    ${roles.length && !isF ? `<div class="chiprow"><span class="tiny muted">Suas vagas:</span>${roles.map((r) => `<button type="button" class="chipbtn" data-q="${esc(r)}">${esc(r)}</button>`).join("")}</div>` : ""}
    <details class="more"><summary>${icon("filter")} Sites pesquisados (${srcs.filter((s) => s.enabled).length})</summary>
      <div class="row" style="margin-top:10px">${srcs.map((s) => `<label class="check"><input type="checkbox" name="src" value="${s.id}" ${s.enabled ? "checked" : "disabled"}> ${esc(s.label)}${s.enabled ? "" : " <span class='muted tiny'>(não configurado)</span>"}</label>`).join("")}</div></details></form>
  ${isF ? `<div class="callout" style="margin-top:16px">${icon("bulb")}<div>SideShift, Upwork e Fiverr não deixam buscar de fora. Copie o anúncio e use <b>Colar vaga</b> em <a href="#/jobs">Vagas salvas</a>, marcando “é freelance”.</div></div>` : ""}
  <div id="errs" style="margin-top:14px"></div>${batchBar()}
  <div id="results">${last.length ? `<div class="jobs">${jobList(last, { kind })}</div>` : empty("search", "Faça uma busca", isF ? "Digite o tipo de projeto que você faz." : "Digite o cargo que você procura. Dica: em inglês (ex.: customer service, barista, retail).")}</div>`);

  const rerender = () => { const l = state.lastSearch[kind]; $("#results").innerHTML = l.length ? `${!isF ? `<p class="small muted" style="margin:0 0 10px">Marque várias vagas para preparar todas de uma vez${isFree() ? " (no plano grátis, até o limite de candidaturas completas)" : ""}.</p>` : ""}<div class="jobs">${jobList(l, { kind })}</div>` : empty("search", "Nada encontrado", "Tente outra palavra (em inglês funciona melhor) ou outra cidade."); };
  bindJobList($("#results"), async () => { state.lastSearch[kind] = await refreshList(state.lastSearch[kind], kind); rerender(); });
  bindBatch(async () => { state.lastSearch[kind] = await refreshList(state.lastSearch[kind], kind); rerender(); updateBatchBar(); });
  const run = (btn) => {
    const fd = new FormData($("#sf"));
    state.lastQuery = { ...(state.lastQuery || {}), [kind]: fd.get("keywords") }; state.lastLoc = fd.get("location") || "";
    return busy(btn, async () => {
      const r = await api("/api/search", { method: "POST", body: { keywords: fd.get("keywords"), location: fd.get("location") || "", kind, sources: fd.getAll("src") } });
      state.lastSearch[kind] = r.jobs;
      $("#errs").innerHTML = r.errors.map((x) => `<div class="callout warn">${icon("bulb")}<div>${esc(x)}</div></div>`).join("");
      rerender(); toast(`${r.jobs.length} vaga(s) encontrada(s)`);
    });
  };
  $("#sf").onsubmit = (e) => { e.preventDefault(); run(e.submitter || $("#sf .btn.primary")); };
  $$("[data-q]").forEach((b) => (b.onclick = () => { $("[name=keywords]").value = b.dataset.q; run($("#sf .btn.primary")); }));
  if (!isF) { if ($("#addlink")) $("#addlink").onclick = addByLink; $("#addman").onclick = () => addManual("job"); }
  if (state.autoSearch) { state.autoSearch = null; run($("#sf .btn.primary")); }
}
async function refreshList(list, kind) {
  const all = await api(`/api/jobs?kind=${kind}`);
  const byId = new Map(all.map((j) => [j.id, j]));
  return list.map((j) => byId.get(j.id) || j);
}
function addByLink() {
  openModal(`<span class="eyebrow">Adicionar vaga</span><h2 style="margin:6px 0 4px">Colar o link da vaga</h2><p class="sub">Funciona com a maioria dos sites: IrishJobs, Jobs.ie, Indeed, LinkedIn, Publicjobs, Greenhouse, Lever, Workday… Se algum bloquear, use “Colar vaga”.</p>
    <input id="lurl" type="url" placeholder="https://…" autofocus><div class="row" style="margin-top:14px"><span class="spacer"></span><button class="btn primary" id="lgo">Buscar vaga</button></div>`, { narrow: true });
  $("#lgo").onclick = (e) => busy(e.target, async () => { const j = await api("/api/jobs", { method: "POST", body: { url: $("#lurl").value.trim() } }); toast("Vaga adicionada ✓"); openJob(j.id); });
}
function addManual(kind, { track = false } = {}) {
  openModal(`<span class="eyebrow">${track ? "Registrar candidatura" : "Adicionar vaga"}</span><h2 style="margin:6px 0 4px">${track ? "Uma candidatura que você já enviou" : kind === "freelance" ? "Colar projeto freelance" : "Colar uma vaga"}</h2>
    <p class="sub">${track ? "Para acompanhar no quadro e no painel as candidaturas feitas por fora. Grátis e sem limite." : "Copie o anúncio do site e cole aqui. A descrição completa ajuda a fazer o CV certo."}</p>
    <div class="grid g2"><div><label>Cargo</label><input id="mt" placeholder="Ex.: Barista"></div><div><label>Empresa</label><input id="mc"></div>
    <div><label>Local</label><input id="ml" placeholder="Dublin / Remote"></div><div><label>Link <span class="opt">(opcional)</span></label><input id="mu"></div></div>
    ${track ? "" : `<label class="check" style="margin-top:14px"><input type="checkbox" id="mf" ${kind === "freelance" ? "checked" : ""}> É freelance (SideShift, Upwork, Fiverr…)</label>`}
    <label>Descrição ${track ? `<span class="opt">(opcional)</span>` : ""}</label><textarea id="md" rows="${track ? 4 : 9}" placeholder="Cole o texto do anúncio"></textarea>
    <div class="row" style="margin-top:14px"><span class="spacer"></span><button class="btn primary" id="mgo">${track ? "Registrar como enviada" : "Salvar vaga"}</button></div>`);
  $("#mgo").onclick = (e) => busy(e.target, async () => {
    if (!$("#mt").value.trim()) throw new Error("Informe o cargo");
    const j = await api("/api/jobs", { method: "POST", body: { title: $("#mt").value, company: $("#mc").value, location: $("#ml").value, url: $("#mu").value, description: $("#md").value || (track ? `${$("#mt").value} at ${$("#mc").value}` : ""), kind: $("#mf")?.checked ? "freelance" : "job" } });
    if (track) { const a = await api(`/api/jobs/${j.id}/track`, { method: "POST" }); toast("Candidatura registrada ✓"); openApplication(a.id); }
    else { toast("Vaga salva ✓"); openJob(j.id); }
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
  const jobs = await api(`/api/jobs?kind=${kind}`);
  const f = state.jobFilter ||= { min: 0, onlyNew: true, visa: false, q: "" };
  const shown = jobs.filter((j) => (j.match_score || 0) >= f.min && (!f.onlyNew || !j.application) && (!f.visa || j.visa_sponsorship !== 0)
    && (!f.q || `${j.title} ${j.company}`.toLowerCase().includes(f.q.toLowerCase())));
  layout("jobs", `<div class="pagehead"><div><span class="eyebrow">Vagas salvas</span><h1 style="margin-top:6px">${jobs.length} vaga${jobs.length === 1 ? "" : "s"} guardadas</h1>
      <p class="sub">Todas as vagas das suas buscas ficam aqui. Escolha as melhores e prepare o CV.</p></div>
    <div class="row">${LOCAL ? "" : `<button class="btn" id="addlink">${icon("link")} Colar link</button>`}<button class="btn" id="addman">${icon("paste")} Colar vaga</button></div></div>
  ${jobs.length ? `<div class="card row" id="filters" style="padding:12px 14px"><div style="flex:2;min-width:180px"><input id="fq" placeholder="Filtrar por cargo ou empresa" value="${esc(f.q)}"></div>
    <label class="check">Encaixe mínimo <select id="fmin" style="width:auto;padding:6px 10px">${[0, 40, 60, 70, 80].map((v) => `<option value="${v}" ${f.min == v ? "selected" : ""}>${v}%</option>`).join("")}</select></label>
    <label class="check"><input type="checkbox" id="fnew" ${f.onlyNew ? "checked" : ""}> Só as que ainda não preparei</label>
    <label class="check"><input type="checkbox" id="fvisa" ${f.visa ? "checked" : ""}> Esconder as que exigem permissão de trabalho</label></div>` : ""}
  ${batchBar()}<div id="results">${shown.length ? `<div class="jobs">${jobList(shown)}</div>` : jobs.length ? empty("filter", "Nenhuma vaga com esses filtros", "Mude os filtros acima para ver mais.") : empty("bookmark", "Nenhuma vaga ainda", "Faça uma busca ou cole uma vaga que você viu em algum site.", `<a class="btn primary" href="#/search">${icon("search")} Buscar vagas</a>`)}</div>`);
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
  const sent = apps.filter((a) => a.applied_at).length;
  layout("pipeline", `<div class="pagehead"><div><span class="eyebrow">Candidaturas</span><h1 style="margin-top:6px">${sent} enviada${sent === 1 ? "" : "s"}, ${apps.filter((a) => ["screening", "interview", "offer"].includes(a.status)).length} em andamento.</h1>
      <p class="sub">Toque numa candidatura para ver o CV, a carta e o histórico. No computador, arraste os cartões entre as colunas.</p></div>
    <div class="row"><button class="btn" id="addtrack">${icon("plus")} Registrar candidatura feita por fora</button></div></div>
  ${of("ready").length ? `<div class="callout gold">${icon("send")}<div>Você tem <b>${of("ready").length}</b> pronta${of("ready").length > 1 ? "s" : ""} para enviar. Abra, baixe o CV, envie no site da vaga e marque como enviada.</div></div>` : ""}
  ${apps.length ? `<div class="kanban">${KANBAN.map((s) => `<div class="col ${of(s).length ? "" : "empty-col"}" data-col="${s}"><h4><span class="sdot" style="background:${STATUS_COLOR[s]}"></span>${STATUS[s]}<span class="n">${of(s).length}</span></h4>
    ${of(s).map((a) => `<div class="kcard" draggable="true" data-app="${a.id}" tabindex="0" role="button" aria-label="${esc(`${a.title || ""}${a.company ? " · " + a.company : ""}: abrir candidatura`)}">
      <div class="t">${esc(a.title)}</div><div class="c">${esc(a.company || "")}</div>
      <div class="meta">${a.kind === "freelance" ? `<span class="tag">freela</span>` : ""}${a.match_score != null ? `<span>${a.match_score}% encaixe</span>·` : ""}<span>${a.applied_at ? "enviada " + ago(a.applied_at) : "atualizada " + ago(a.updated_at)}</span></div>
      ${a.followup_due ? `<span class="tag signal" style="margin-top:8px">${icon("mail")} hora do follow-up</span>` : ""}</div>`).join("") || `<div class="hintdrop">Arraste para cá</div>`}</div>`).join("")}</div>`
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
  const letter = L || { subject: "", body: "" };
  const mailto = j.apply_email && L ? `mailto:${j.apply_email}?subject=${encodeURIComponent(letter.subject)}&body=${encodeURIComponent(letter.body)}` : "";
  const step = (n, title, inner, done = false) => `<div class="s ${done ? "done" : ""}"><span class="k">PASSO ${n}</span><b>${title}</b>${inner}</div>`;
  const emailed = a.events.find((ev) => ev.type === "emailed");
  const sendBox = emailed ? `<div class="callout ok sendbox">${icon("mail")}<div><b>Enviada por e-mail${a.sent_to ? ` para ${esc(a.sent_to)}` : ""}</b> ${ago(emailed.created_at)}, com o CV em PDF anexado e a carta no corpo. As respostas chegam no seu e-mail.</div></div>`
    : a.send?.ok ? `<div class="callout gold sendbox">${icon("mail")}<div><b>Esta vaga aceita candidatura por e-mail.</b> A gente envia por você para <b>${esc(a.send.to)}</b>: carta no corpo e CV em PDF anexado, com respostas direto no seu e-mail.
        <div style="margin-top:10px"><button class="btn primary" id="sendnow">${icon("mail")} Enviar agora</button></div></div></div>`
    : a.send && ["profile", "cap", "dup", "bademail"].includes(a.send.code) && !a.applied_at ? `<div class="callout sendbox">${icon("bulb")}<div>${esc(a.send.reason)}${a.send.code === "profile" ? ` <a href="#/profile">Abrir perfil</a>` : ""}</div></div>` : "";
  openModal(`<div class="mhead">${ring(j.match_score, 58)}<div style="flex:1;min-width:0"><h2>${esc(j.title)}</h2><p class="muted" style="margin:4px 0 0">${esc(j.company || "")}${j.location ? " · " + esc(j.location) : ""}</p></div></div>
    <div class="row" style="margin-top:14px"><label class="check" style="font-weight:600">Situação:</label><select id="st" style="width:auto;padding:7px 12px">${Object.entries(STATUS).filter(([k]) => k !== "draft").map(([k, l]) => `<option value="${k}" ${a.status === k ? "selected" : ""}>${l}</option>`).join("")}</select>
      ${a.applied_at ? `<span class="tag ok">${icon("check")} enviada ${ago(a.applied_at)}</span>` : ""}</div>
    ${a.applied_at && !["hired", "withdrawn"].includes(a.status) ? `<div class="resp-quick"><span class="tiny muted">A empresa respondeu?</span>${[["rejected", "Não passei", "x"], ["screening", "Entraram em contato", "mail"], ["interview", "Entrevista", "calendar"], ["offer", "Oferta", "star"], ["hired", "Contratado!", "check"]].filter(([k]) => k !== a.status).map(([k, l, ic]) => `<button class="btn sm ${k === "hired" ? "gold" : "ghost"}" data-resp="${k}">${icon(ic)} ${l}</button>`).join("")}</div>` : ""}
  ${sendBox}
  ${tracked ? `<div class="callout" style="margin-top:16px">${icon("bulb")}<div>Candidatura registrada para acompanhar. Quer um CV e uma carta sob medida para ela também?<div style="margin-top:10px"><button class="btn primary sm" id="prepnow">${icon("sparkle")} Criar CV + carta</button></div></div></div>`
    : `<div class="howto">
      ${isF ? step(1, "Copie a proposta", `<button class="btn sm" id="copyl">${icon("copy")} Copiar</button>`)
        : step(1, "Baixe o CV em PDF", LOCAL ? `<div class="row" style="gap:6px"><button class="btn sm" id="cvpdf">${icon("file")} Baixar PDF</button><a class="btn sm ghost" href="${docUrl(a.id, "cv")}" target="_blank">Ver</a></div>`
          : `<div class="row" style="gap:6px"><a class="btn sm" href="/cv/${a.id}.pdf?dl=1" download>${icon("file")} Baixar PDF</a><a class="btn sm ghost" href="${docUrl(a.id, "cv")}" target="_blank">Ver</a></div>`)}
      ${isF ? step(2, "Abra o projeto", j.url ? `<a class="btn sm" href="${esc(j.url)}" target="_blank" rel="noopener">${icon("external")} Abrir</a>` : `<span class="tiny muted">Na plataforma onde você viu</span>`)
        : step(2, "Copie a carta", `<div class="row" style="gap:6px"><button class="btn sm" id="copyl">${icon("copy")} Copiar</button><a class="btn sm ghost" href="${docUrl(a.id, "letter")}" target="_blank">PDF</a></div>`)}
      ${step(3, a.send?.ok || emailed ? "Ou envie você mesmo" : "Envie no site da vaga", EXT.on && j.url && !isF && !mailto ? `<button class="btn sm primary" id="extfill">${icon("sparkle")} Abrir e preencher</button>` : mailto ? `<a class="btn sm" href="${mailto}">${icon("mail")} Enviar por e-mail</a>` : j.url && !isF ? `<a class="btn sm" href="${esc(j.url)}" target="_blank" rel="noopener">${icon("external")} Abrir vaga</a>` : `<span class="tiny muted">${isF ? "Cole a proposta e envie" : "Pelo site onde você viu a vaga"}</span>`)}
      ${step(4, "Marque como enviada", a.applied_at ? `<span class="tag ok">${icon("check")} Feito</span>` : `<button class="btn sm primary" id="markap">${icon("check")} Marquei como enviada</button>`, Boolean(a.applied_at))}
    </div>`}
  ${a.applied_at && !isF ? `<div class="card ${a.followup_due ? "gold" : "flat"}" style="padding:14px 16px"><div class="row"><div style="flex:1;min-width:200px"><b>${icon("mail")} Follow-up</b><div class="small muted">${a.followup_due ? "Já passou uma semana sem resposta: é a hora certa de mandar um e-mail curto." : "Se não responderem em uma semana, mande um e-mail curto. A gente escreve para você."}</div></div>
      <button class="btn ${a.followup_due ? "primary" : ""}" id="fu">${icon("edit")} Escrever follow-up</button></div><div id="fubox"></div></div>` : ""}
  ${cv ? `<div class="tabs"><button class="on" data-t="cv">CV desta vaga</button><button data-t="letter">Carta</button><button data-t="prep">${icon("mic")} Entrevista</button><button data-t="hist">Histórico e notas</button></div>`
    : `<div class="tabs">${L ? `<button class="on" data-t="letter">${isF ? "Proposta" : "Carta"}</button>` : ""}<button data-t="hist" ${L ? "" : 'class="on"'}>Histórico e notas</button>${tracked && !isF ? `<button data-t="prep">${icon("mic")} Entrevista</button>` : ""}</div>`}
  <div id="tabbody"></div>
  <div class="row" style="margin-top:18px;border-top:1px solid var(--line);padding-top:16px"><button class="btn ghost danger" id="delapp">${icon("trash")} Excluir</button><span class="spacer"></span>${L ? `<button class="btn" id="regen">${icon("refresh")} Gerar de novo</button><button class="btn primary" id="saveapp">Salvar alterações</button>` : `<button class="btn primary" id="saveapp">Salvar notas</button>`}</div>`);

  const draft = { cv: cv ? structuredClone(cv) : null, letter: { ...letter }, notes: a.notes || "" };
  if ($("#cvpdf")) $("#cvpdf").onclick = () => {
    const blob = new Blob([cvPdfBytes(draft.cv, state.profile || {})], { type: "application/pdf" });
    const u = URL.createObjectURL(blob), link = Object.assign(document.createElement("a"), { href: u, download: pdfName(state.profile?.personal?.name, "CV") });
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
  };
  if ($("#extfill")) $("#extfill").onclick = (e) => busy(e.target, async () => {
    // Abre já (evita o bloqueio de pop-up); a extensão espera os arquivos chegarem e preenche sozinha.
    window.open(j.url, "_blank");
    extSync();
    const files = await applicationFiles(a, draft.cv, draft.letter);
    extPost({ type: "apply", data: { url: j.url, title: j.title, company: j.company || "", letter: draft.letter.body, letterSubject: draft.letter.subject, ...files } });
    toast("Abrimos a vaga: a extensão preenche e anexa. Confira e clique em Enviar.");
  });
  const tabs = {
    cv: () => `${a.ai_mode === "heuristic" ? `<div class="callout">${icon("bulb")}<div>Montamos este CV escolhendo e reorganizando os pontos do seu perfil que mais combinam com a vaga. Você pode editar tudo abaixo antes de baixar.</div></div>` : ""}
      ${cv.advice?.length ? `<div class="callout gold">${icon("target")}<div>${cv.advice.map(esc).join("<br>")}</div></div>` : ""}
      <div class="grid g2"><div><label>Palavras da vaga que estão no CV</label>${cv.keywords_matched.map((k) => `<span class="tag ok">${esc(k)}</span>`).join("") || "—"}</div>
      <div><label>A vaga pede e não está no CV</label>${cv.keywords_missing.map((k) => `<span class="tag miss">${esc(k)}</span>`).join("") || "—"}<p class="tiny muted" style="margin:4px 0 0">Não inventamos nada. Se você tem, adicione no perfil e gere de novo.</p></div></div>
      <label>Título</label><input data-cv="headline" value="${esc(draft.cv.headline)}">
      <label>Resumo</label><textarea data-cv="summary" rows="4">${esc(draft.cv.summary)}</textarea>
      <label>Competências <span class="opt">(separadas por vírgula)</span></label><input data-cv="skills" value="${esc(draft.cv.skills.join(", "))}">
      ${draft.cv.experience.map((e, i) => `<label>${esc(e.role)} — ${esc(e.company)} <span class="opt">(um ponto por linha)</span></label><textarea data-exp="${i}" rows="5">${esc(e.bullets.join("\n"))}</textarea>`).join("")}`,
    prep: () => a.prep ? prepHtml(a.prep) : `<div class="callout">${icon("mic")}<div>Veja as perguntas mais prováveis desta entrevista e como responder com <b>exemplos reais do seu perfil</b> (método STAR: Situação, Tarefa, Ação, Resultado).</div></div><button class="btn primary" id="genprep">${icon("mic")} Preparar para a entrevista</button>`,
    letter: () => `<label>Assunto</label><input data-l="subject" value="${esc(draft.letter.subject)}"><label>Texto</label><textarea data-l="body" rows="16">${esc(draft.letter.body)}</textarea>`,
    hist: () => `<label>Notas <span class="opt">(nome do recrutador, salário combinado, perguntas da entrevista…)</span></label><textarea id="notes" rows="5">${esc(draft.notes)}</textarea>
      <label>Linha do tempo</label><div class="timeline">${a.events.map((ev) => `<div><span class="muted">${esc(fmtDate(ev.created_at))}</span> — ${esc(eventText(ev))}</div>`).join("") || "<div>—</div>"}</div>
      ${j.description ? `<label>Descrição da vaga</label><pre class="desc">${esc(j.description)}</pre>` : ""}`,
  };
  const show = (t) => {
    $$("#modal-body .tabs button").forEach((b) => b.classList.toggle("on", b.dataset.t === t)); $("#tabbody").innerHTML = tabs[t]();
    const gen = $("#genprep");
    if (gen) gen.onclick = () => busy(gen, async () => { a.prep = await api(`/api/applications/${id}/interview-prep`, { method: "POST" }); show("prep"); });
  };
  show($("#modal-body .tabs button.on")?.dataset.t || "hist");
  $$("#modal-body .tabs button").forEach((b) => (b.onclick = () => show(b.dataset.t)));
  $("#tabbody").addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset.cv) draft.cv[t.dataset.cv] = t.dataset.cv === "skills" ? t.value.split(",").map((s) => s.trim()).filter(Boolean) : t.value;
    if (t.dataset.exp) draft.cv.experience[+t.dataset.exp].bullets = t.value.split("\n").map((s) => s.trim()).filter(Boolean);
    if (t.dataset.l) draft.letter[t.dataset.l] = t.value;
    if (t.id === "notes") draft.notes = t.value;
  });
  const save = (extra = {}) => api(`/api/applications/${id}`, { method: "PATCH", body: { notes: draft.notes, ...(L ? { cover_letter: draft.letter } : {}), ...(draft.cv ? { cv_data: draft.cv } : {}), ...extra } });
  $("#saveapp").onclick = (e) => busy(e.target, async () => { await save(); toast("Salvo ✓"); });
  const setStatus = async (st) => {
    try {
      await save({ status: st });
      toast(st === "hired" ? "Contratado! Parabéns 🎉" : st === "offer" ? "Oferta! Parabéns 🎉" : st === "rejected" ? "Registrado. Cada “não” deixa o próximo CV melhor." : `Situação: ${STATUS[st]}`);
      if (["offer", "hired", "interview"].includes(st)) confetti();
      openApplication(id);
    } catch (x) { fail(x); }
  };
  $("#st").onchange = (e) => setStatus(e.target.value);
  $$("[data-resp]").forEach((b) => (b.onclick = () => setStatus(b.dataset.resp)));
  if ($("#markap")) $("#markap").onclick = (e) => busy(e.target, async () => { await save({ status: "applied" }); toast("Enviada ✓ Agora é acompanhar"); openApplication(id); });
  if ($("#sendnow")) $("#sendnow").onclick = (e) => busy(e.target, async () => {
    if (!confirm(`Enviar a candidatura para ${a.send.to} agora?`)) return;
    await save(); await api(`/api/applications/${id}/send`, { method: "POST" });
    toast("Enviada por e-mail ✓ As respostas chegam no seu e-mail"); openApplication(id);
  });
  if ($("#copyl")) $("#copyl").onclick = async () => { try { await navigator.clipboard.writeText(draft.letter.body); toast("Carta copiada ✓ Cole no site da vaga"); } catch { toast("Não deu para copiar. Selecione o texto na aba Carta.", true); } };
  if ($("#regen")) $("#regen").onclick = (e) => { if (confirm("Gerar de novo substitui as edições feitas aqui. Continuar?")) busy(e.target, async () => { await api(`/api/jobs/${j.id}/prepare`, { method: "POST" }); toast("Gerado de novo ✓"); openApplication(id); }); };
  if ($("#prepnow")) $("#prepnow").onclick = (e) => busy(e.target, async () => { await api(`/api/jobs/${j.id}/prepare`, { method: "POST" }); await refreshMe(); toast("CV e carta prontos ✓"); openApplication(id); });
  $("#delapp").onclick = async () => { if (confirm("Excluir esta candidatura? (a vaga continua salva)")) { await api(`/api/applications/${id}`, { method: "DELETE" }); closeModal(); } };
  if ($("#fu")) $("#fu").onclick = (e) => busy(e.target, async () => {
    const f = await api(`/api/applications/${id}/followup`, { method: "POST" });
    const to = j.apply_email ? `mailto:${j.apply_email}?subject=${encodeURIComponent(f.subject)}&body=${encodeURIComponent(f.body)}` : "";
    $("#fubox").innerHTML = `<label>Assunto</label><input id="fus" value="${esc(f.subject)}"><label>E-mail <span class="opt">(responda o e-mail da candidatura ou envie ao recrutador)</span></label><textarea id="fub" rows="9">${esc(f.body)}</textarea>
      <div class="row" style="margin-top:10px"><button class="btn" id="fucopy">${icon("copy")} Copiar</button>${to ? `<a class="btn" href="${to}">${icon("mail")} Abrir no e-mail</a>` : ""}<span class="spacer"></span><button class="btn primary" id="fusent">${icon("check")} Marquei que enviei</button></div>`;
    $("#fucopy").onclick = async () => { await navigator.clipboard.writeText(`${$("#fus").value}\n\n${$("#fub").value}`).catch(() => {}); toast("Copiado ✓"); };
    $("#fusent").onclick = (ev) => busy(ev.target, async () => { await api(`/api/applications/${id}/followup`, { method: "POST", body: { sent: true } }); toast("Follow-up registrado ✓"); openApplication(id); });
  });
}
function eventText(ev) {
  if (ev.type === "status" && /→/.test(ev.detail || "")) { const [from, to] = ev.detail.split("→").map((s) => s.trim()); if (STATUS[to]) return `${STATUS[from] || from} → ${STATUS[to]}`; }
  return ev.detail || ev.type;
}
function prepHtml(p) {
  return `<div class="row" style="margin-bottom:12px"><span class="muted small">${p.mode === "ai" ? "Feito pela IA a partir do seu perfil" : "Feito a partir das palavras da vaga e do seu perfil"}</span><span class="spacer"></span><button class="btn sm" id="genprep">${icon("refresh")} Gerar de novo</button></div>
    ${p.questions.map((q, i) => `<div class="qa"><b>${i + 1}. ${esc(q.question)}</b><div class="why">${esc(q.why)}</div><div>${esc(q.answer_tips)}</div></div>`).join("")}
    <h3 style="margin-top:18px">Perguntas para você fazer no final</h3><ul>${p.questions_to_ask.map((q) => `<li>${esc(q)}</li>`).join("")}</ul>
    ${p.tips?.length ? `<div class="callout gold">${icon("bulb")}<div>${p.tips.map(esc).join("<br>")}</div></div>` : ""}`;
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
      toast(r.confirmed ? "Alerta criado ✓" : "Enviamos um link de confirmação para o seu e-mail");
      reload();
    });
  };
  $$("[data-delalert]").forEach((b) => (b.onclick = () => busy(b, async () => { await api(`/api/alerts/${b.dataset.delalert}`, { method: "DELETE" }); toast("Alerta apagado"); reload(); })));
  const rv = $("#reverify");
  if (rv) rv.onclick = () => busy(rv, async () => { await api("/api/auth/resend-verify", { method: "POST" }); toast("Link enviado. Veja sua caixa de entrada (e o spam)."); });
}

// ---------- conta / meus dados ----------
async function viewAccount() {
  if (LOCAL) {
    layout("account", `<div class="pagehead"><div><span class="eyebrow">Meus dados</span><h1 style="margin-top:6px">Seus dados ficam neste navegador.</h1>
        <p class="sub">Nada vai para servidor nenhum. Faça um backup de vez em quando — e use-o para levar tudo para outro computador.</p></div></div>
      ${billing() ? `<div class="card gold"><h3>${icon("star")} Plano grátis</h3><p style="margin-top:0">${plan().creditsLeft} de ${plan().freeCredits} candidaturas completas restantes.</p><button class="btn primary" data-upgrade>Conhecer o Pro</button></div>` : ""}
      ${await alertsCard()}
      <div class="card"><h3>${icon("download")} Backup</h3><p class="muted" style="margin-top:0">Um arquivo com o perfil, as vagas e as candidaturas.</p>
        <div class="row"><button class="btn primary" id="bexp">${icon("download")} Baixar backup</button><label class="btn" style="margin:0">${icon("upload")} Restaurar backup<input type="file" id="bimp" accept=".json,application/json" hidden></label></div></div>
      <div class="card"><h3>${icon("trash")} Apagar conta</h3><p class="muted" style="margin-top:0">Remove a conta ${esc(state.me.email || "")}, o perfil, as vagas e as candidaturas deste navegador. Não dá para desfazer, a não ser com um backup.</p><button class="btn danger" id="wipe">Apagar conta e dados</button></div>`);
    $("#bexp").onclick = () => download(`stampwise-backup-${new Date().toISOString().slice(0, 10)}.json`, local.exportData());
    $("#bimp").onchange = async (e) => {
      try { local.importData(await e.target.files[0].text()); state.profile = await api("/api/profile"); state.me = await api("/api/me"); toast("Backup restaurado ✓"); location.hash = "#/dashboard"; }
      catch (x) { fail(x); }
    };
    wireAlerts(viewAccount);
    $("#wipe").onclick = async () => { if (confirm("Apagar sua conta e TODOS os dados dela deste navegador? Não dá para desfazer.")) { local.wipe(); localStorage.removeItem(onboardKey()); state.me = null; state.profile = null; toast("Conta e dados apagados"); goAuth("register"); } };
    return;
  }
  const [me, gs] = await Promise.all([api("/api/me"), api("/api/stats").catch(() => null)]);
  state.me = me;
  const p = me.plan;
  if (location.hash.endsWith("/confirmado")) { history.replaceState(null, "", "#/account"); toast("E-mail confirmado ✓"); }
  const alerts = await alertsCard();
  const src = { stripe: "pago pelo Stripe", invite: "código de acesso", manual: "liberado pelo suporte", legacy: "conta antiga", admin: "administrador", open: "acesso livre" }[p.source] || "";
  layout("account", `<div class="pagehead"><div><span class="eyebrow">Conta</span><h1 style="margin-top:6px">${esc(me.name)}</h1><p class="sub">${esc(me.email)}</p></div></div>
    ${me.billing ? `<div class="card ${p.tier === "pro" ? "" : "gold"}"><div class="row"><h3 style="margin:0">Seu plano</h3><span class="spacer"></span>${p.tier === "pro" ? `<span class="pro-badge">${icon("star")} Pro</span>` : `<span class="free-badge">Grátis</span>`}</div>
      ${p.tier === "pro" ? (p.passUntil
          ? `<p style="margin-bottom:6px">Passe ativo até <b>${fmtDay(p.passUntil)}</b>, ${daysLeft(p.passUntil)} dia${daysLeft(p.passUntil) === 1 ? "" : "s"} restante${daysLeft(p.passUntil) === 1 ? "" : "s"}. Sem renovação automática: depois volta ao grátis, sem perder nada.</p>
             <div class="row"><button class="btn sm" data-upgrade>${icon("star")} Somar mais dias</button>${cfg().contactEmail ? `<a class="btn sm ghost" href="mailto:${esc(cfg().contactEmail)}?subject=${encodeURIComponent("Reembolso do passe StampWise")}&body=${encodeURIComponent(`E-mail da conta: ${me.email}\nMotivo (opcional): `)}">Pedir reembolso</a>` : ""}<a class="btn sm ghost" href="terms.html#5" target="_blank">Regras de reembolso</a></div>`
          : `<p style="margin-bottom:0">Pro ativo${src ? ` (${src})` : ""}. Candidaturas completas ilimitadas.</p>${p.source === "stripe" ? `<p class="small muted" style="margin-bottom:0">Assinatura antiga: para cancelar, use o link do recibo do Stripe${cfg().contactEmail ? ` ou escreva para ${esc(cfg().contactEmail)}` : ""}.</p>` : ""}`)
        : `${p.expiredAt ? `<p class="small muted" style="margin:0 0 6px">Seu passe terminou em ${fmtDay(p.expiredAt)}. Tudo o que você fez continua aqui.</p>` : ""}<p>${p.creditsLeft} de ${p.freeCredits} candidaturas completas grátis restantes. Perfil, busca e quadro continuam grátis para sempre.</p><button class="btn primary" data-upgrade>${icon("star")} Ver passes — ${esc(price())}</button>`}</div>` : ""}
    ${me.billing && p.tier === "pro" && gs ? guaranteeCard(gs) : ""}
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
    busy(e.submitter, async () => { await api("/api/account/password", { method: "POST", body }); e.target.reset(); toast("Senha alterada ✓"); }); };
  $("#impl").onchange = (e) => busy(e.target.parentElement, async () => {
    const data = JSON.parse(await e.target.files[0].text());
    const r = await api("/api/account/import-local", { method: "POST", body: { data } });
    state.profile = await api("/api/profile");
    toast(`Importado ✓ ${r.applications} candidatura(s), ${r.jobs} vaga(s)${r.profile ? " e o perfil" : ""}`);
  });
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
    ${d.pendingEntitlements.length ? `<div class="card"><h3>Pagaram ou foram liberados, mas ainda sem conta</h3>${d.pendingEntitlements.map((e) => `<div>${esc(e.email)} — ${esc(e.status)} (${esc(e.source)})</div>`).join("")}</div>` : ""}`);
  $("#grantf").onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => { const fd = new FormData(e.target); await api("/api/admin/grant", { method: "POST", body: { email: fd.get("email"), days: +fd.get("days") } }); toast("Pro liberado ✓"); viewAdmin(); }); };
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

// ---------- ajuda ----------
async function viewHelp() {
  state.sources = await api("/api/sources");
  const faq = [
    ["Por onde eu começo?", "Monte o perfil (envie o CV ou responda as perguntas), busque vagas e clique em “Preparar CV” nas que tiverem melhor encaixe. Depois abra a candidatura e siga os 4 passos."],
    ["O que é o “encaixe”?", "Uma nota de 0 a 100 que compara as palavras da vaga com o seu perfil. Acima de 70 é ótimo. Quanto mais completo o perfil, mais precisa a nota."],
    ["O CV inventa coisas?", "Não. Ele só usa o que você contou no perfil. O que a vaga pede e você não tem aparece como “faltando”, para você decidir."],
    ["Por que o StampWise não envia sozinho?", "LinkedIn, Indeed e a maioria dos sites proíbem robôs que se candidatam: contas são suspensas e recrutadores ignoram candidaturas em massa. Fazemos todo o trabalho e o último clique é seu."],
    ["Como baixo o CV em PDF?", "Abra a candidatura → Passo 1 “Baixar PDF”. O PDF tem texto de verdade, lido sem problema pelos sistemas de recrutamento (ATS)."],
    ["O que a extensão faz?", "Nos sites de candidatura (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Workday e outros), ela preenche nome, contato, LinkedIn, cidade e a carta, e anexa o CV e a carta em PDF daquela vaga. Perguntas que só você pode responder (salário, data de início, diversidade) ficam em branco e destacadas. Ela nunca clica em Enviar. No LinkedIn, Indeed, IrishJobs e outros, o botão “Capturar vaga” traz a vaga para o StampWise."],
    ["Já me candidatei por fora. Posso acompanhar aqui?", "Sim: em Candidaturas → “Registrar candidatura feita por fora”, ou abra uma vaga salva e clique em “Já me candidatei”. É grátis e sem limite."],
    ["O que é follow-up?", "Um e-mail curto para o recrutador perguntando sobre a vaga, uma semana depois de enviar. Aumenta a chance de resposta. O StampWise avisa a hora e escreve o texto."],
  ];
  layout("help", `<div class="pagehead"><div><span class="eyebrow">Ajuda</span><h1 style="margin-top:6px">Como tirar o máximo do StampWise.</h1></div></div>
  <div class="card" id="extensao"><div class="row"><h3 style="margin:0">${icon("sparkle")} Extensão para Chrome e Edge</h3><span class="spacer"></span>${EXT.on ? `<span class="tag ok">${icon("check")} instalada</span>` : ""}</div>
    <p class="muted">Envia sozinho as candidaturas do Modo Turbo (formulários Greenhouse), numa janela separada, com as suas respostas prontas. Em outros sites, preenche o formulário para você conferir e enviar. E captura vagas do LinkedIn, Indeed e IrishJobs.</p>
    ${EXT.on ? `<p class="small" style="margin:0">Tudo certo. Abra uma candidatura e use <b>Abrir e preencher</b> no passo 3.</p>`
      : SITE.extensionStoreUrl ? `<a class="btn primary" href="${esc(SITE.extensionStoreUrl)}" target="_blank" rel="noopener">${icon("download")} Instalar da Chrome Web Store</a>`
      : `<ol class="small" style="margin:0 0 12px;padding-left:20px"><li>Baixe o arquivo e descompacte (clique com o botão direito → Extrair tudo).</li><li>No Chrome, abra <b>chrome://extensions</b> e ligue o <b>Modo do desenvolvedor</b> (canto superior direito).</li><li>Clique em <b>Carregar sem compactação</b> e escolha a pasta descompactada.</li><li>Volte aqui e recarregue a página.</li></ol>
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
  ${cfg().contactEmail || SITE.contactEmail ? `<div class="card"><h3>${icon("mail")} Fale com a gente</h3><p style="margin:0">Escreva para <a href="mailto:${esc(cfg().contactEmail || SITE.contactEmail)}">${esc(cfg().contactEmail || SITE.contactEmail)}</a>.</p></div>` : ""}`);
}

// ---------- roteador ----------
async function route() {
  if (!state.me) return;
  extSync();
  const wait = sessionStorage.getItem("sw-capture-wait");
  if (wait) { sessionStorage.removeItem("sw-capture-wait"); importCaptured(JSON.parse(wait)); }
  const [, view = "dashboard", arg] = location.hash.split("/");
  $("#sheet")?.classList.remove("open");
  try {
    if (view === "dashboard") await viewDashboard();
    else if (view === "start") await viewStart(arg || "1");
    else if (view === "profile") await viewProfile(arg || "base", true);
    else if (view === "search") await viewSearch("job");
    else if (view === "freelance") await viewSearch("freelance");
    else if (view === "jobs") await viewJobs();
    else if (view === "pipeline") await viewPipeline(arg);
    else if (view === "turbo") await viewTurbo(arg);
    else if (view === "help") await viewHelp();
    else if (view === "account") await viewAccount();
    else if (view === "admin" && state.me.isAdmin) await viewAdmin();
    else location.hash = "#/dashboard";
    if (view !== "start") app.onclick = null;
  } catch (e) { if (state.me) fail(e); }
}
window.addEventListener("hashchange", async () => {
  if (!state.me) { const m = authFromHash(); return m ? showAuth(m) : renderLanding(); }
  if (authFromHash()) return history.replaceState(null, "", "#/dashboard"), route();
  $("#modal").hidden = true; document.body.style.overflow = "";
  await flushSave(); // não perde o que foi digitado no perfil
  route(); window.scrollTo(0, 0);
});

const onboardKey = () => `jp-onboarded:${state.me?.email || ""}`;
async function boot() {
  app.classList.remove("prerendered"); // a cópia pronta da página inicial (para buscadores) sai de cena aqui
  const wanted = authFromHash();
  if (LOCAL) {
    state.config = { priceLabel: SITE.priceLabel, contactEmail: SITE.contactEmail, freeCredits: SITE.freeCredits ?? 3 };
    if (!local.signedIn()) {
      if (wanted) return showAuth(wanted);
      if (!localStorage.getItem("jp-started") && (!location.hash || location.hash === "#/")) return renderLanding();
      return goAuth(local.hasAccounts() ? "login" : "register");
    }
    state.me = await api("/api/me"); state.profile = await api("/api/profile");
  } else {
    state.config ??= await fetch("/api/config").then((r) => r.json()).catch(() => ({}));
    try { state.me = await api("/api/me?soft"); } catch { state.me = null; }
    if (!state.me) return wanted ? showAuth(wanted) : renderLanding();
    state.profile = await api("/api/profile");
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
boot();

// ---------- Modo Turbo: envio em 1 clique de verdade ----------
// Só entram as vagas que o StampWise envia sozinho, sem abrir site nem criar conta:
//  - formulário Greenhouse: a extensão preenche com o perfil e as respostas prontas, confere e envia;
//  - vaga que pede CV por e-mail: o servidor envia (na versão com servidor).
// O resto fica de fora, com o motivo. Nada é inventado: pergunta sem resposta pronta = a vaga espera você.
const turbo = { jobs: [], sel: new Set(), apps: [], min: 40, batch: [] };
const TSTEPS = ["Achar vagas", "Escolher", "Gerar CVs", "Enviar"];
function turboSteps(n) {
  return `<ol class="tsteps">${TSTEPS.map((t, i) => `<li class="${i + 1 < n ? "done" : i + 1 === n ? "on" : ""}"><span>${i + 1 < n ? icon("check") : i + 1}</span>${t}</li>`).join("")}</ol>`;
}
const normTitle = (s) => String(s || "").toLowerCase().replace(/\(.*?\)|[-–|,].*$/g, "").replace(/\b(senior|junior|sr|jr|ii|iii|i)\b/g, "").replace(/\s+/g, " ").trim();
const companyKey = (s) => String(s || "").toLowerCase().replace(/\b(inc|ltd|limited|plc|group|ireland)\b|[^a-z0-9]/g, "");
async function viewTurbo(arg) {
  if (!state.profile) state.profile = await api("/api/profile");
  layout("turbo", `<div class="pagehead"><div><span class="eyebrow">${icon("bolt")} Modo Turbo</span><h1 style="margin-top:6px">Envio em 1 clique. De verdade.</h1>
      <p class="sub">Só entram as vagas que o StampWise envia sozinho: o formulário é preenchido com o seu perfil e as suas respostas prontas, com um CV e uma carta para cada vaga, sem abrir site nem criar conta.</p></div>
      <div class="row"><a class="btn" href="#/turbo/envios">${icon("clock")} Envios${qWaiting().length ? ` <span class="tag gold">${qWaiting().length}</span>` : ""}</a></div></div>
    <div class="turbo card" id="turbo"></div>`);
  if (arg === "fila") return turboQueue(null);
  if (arg === "envios") return turboLive();
  turboAnalyze();
}
function turboAnalyze() {
  const roles = (state.profile?.targetRoles || []).slice(0, 5);
  $("#turbo").innerHTML = `${turboSteps(1)}
    <form id="tf" class="tform">
      <div><label>Cargos <span class="opt">(até 5, separados por vírgula)</span></label><input name="roles" value="${esc(roles.join(", "))}" placeholder="Ex.: Customer Service, Data Analyst, Barista" required>
        <div class="chips" style="margin-top:8px">${ROLE_SUGGESTIONS.slice(0, 7).map((r) => `<button type="button" class="chip-add" data-r="${esc(r)}">+ ${esc(r)}</button>`).join("")}</div></div>
      <div class="row tf-row"><div style="flex:1;min-width:160px"><label>Onde</label><select name="location">${PLACES.map((p) => `<option>${p}</option>`).join("")}<option value="">Toda a Irlanda</option></select></div>
        <div style="flex:2;min-width:220px"><label>Encaixe mínimo: <b id="tmv">40%</b></label><input type="range" name="min" min="0" max="90" step="5" value="40"></div></div>
      <button class="btn primary lg" id="tgo">${icon("search")} Achar vagas de envio em 1 clique</button>
      <p class="tiny muted" style="margin:0">Hoje o envio automático funciona nas vagas com formulário Greenhouse (pela extensão)${LOCAL ? "" : " e nas que pedem o CV por e-mail"}. As outras aparecem separadas, com o motivo.</p>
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
      const [res, apps, info] = await Promise.all([
        Promise.allSettled(roles.map((keywords) => api("/api/search", { method: "POST", body: { keywords, location } }))),
        api("/api/applications").catch(() => []),
        (LOCAL ? local.feedInfo() : api("/api/feed-info")).catch(() => null),
      ]);
      const byId = new Map(), warn = new Set();
      res.forEach((r) => (r.status === "fulfilled" ? (r.value.jobs || []).forEach((j) => byId.set(j.id, j)) : warn.add(r.reason?.message || "Uma das buscas falhou.")));
      res.forEach((r) => r.status === "fulfilled" && (r.value.errors || []).filter((e) => !/^Nenhuma vaga/.test(e)).forEach((e) => warn.add(e)));
      turbo.warn = [...warn];
      turbo.autoOn = info?.auto?.greenhouse !== false;
      // Proteção do seu nome: nunca a mesma vaga, nem o mesmo cargo na mesma empresa em 90 dias; no máximo 2 por empresa em 30 dias.
      const sent = apps.filter((a) => a.applied_at || !["draft", "ready"].includes(a.status));
      const since = (a, d) => a.applied_at && Date.now() - toDate(a.applied_at) < d * 864e5;
      turbo.recentTitle = new Set(sent.filter((a) => since(a, 90)).map((a) => companyKey(a.company) + "|" + normTitle(a.title)));
      turbo.perCompany = {};
      for (const a of sent.filter((x) => since(x, 30))) turbo.perCompany[companyKey(a.company)] = (turbo.perCompany[companyKey(a.company)] || 0) + 1;
      turbo.jobs = [...byId.values()].sort((a, b) => (b.match_score || 0) - (a.match_score || 0));
      turbo.min = min;
      turboSelectDefault();
      turboPick();
    });
  };
}
function laneJob(j) {
  const A = answersOf(), ap = j.apply || {};
  if (j.application && !["draft", "ready"].includes(j.application.status)) return { lane: "done", why: "Você já se candidatou" };
  if (turbo.recentTitle?.has(companyKey(j.company) + "|" + normTitle(j.title))) return { lane: "done", why: "Você já se candidatou a este cargo nesta empresa (últimos 90 dias)" };
  if (!LOCAL && j.apply_email) return { lane: "ready", via: "email" };
  if (ap.mm) return { lane: "out", why: "Pede alguém de fora da Irlanda ou outro idioma" };
  if (ap.oc !== "form" || ap.ats !== "greenhouse") {
    return { lane: "out", why: ap.ats === "lever" ? "O site da vaga exige captcha" : ap.ats === "greenhouse" ? "Pergunta própria da empresa que só você pode responder" : ap.ats ? "Formulário que o StampWise ainda não envia sozinho" : j.apply_email ? "Pede o CV por e-mail (envio automático só na versão com servidor)" : "Candidatura no site da empresa, com cadastro" };
  }
  if (turbo.autoOn === false) return { lane: "out", why: "Envio automático pausado pelo StampWise (manutenção)" };
  const needs = (ap.need || []).filter((k) => !OC.hasAnswer(k, A));
  if (needs.length) return { lane: "needs", needs };
  if (!EXT.on || !EXT.queue) return { lane: "ext", via: "form" };
  return { lane: "ready", via: "form" };
}
function turboSelectDefault() {
  const per = { ...(turbo.perCompany || {}) };
  turbo.sel = new Set();
  for (const j of turbo.jobs) {
    if (laneJob(j).lane !== "ready" || (j.match_score || 0) < turbo.min) continue;
    const c = companyKey(j.company);
    if ((per[c] || 0) >= 2) continue;
    per[c] = (per[c] || 0) + 1; turbo.sel.add(j.id);
  }
}
function turboPick() {
  const J = turbo.jobs.map((j) => ({ j, l: laneJob(j) }));
  const ready = J.filter((x) => x.l.lane === "ready"), needs = J.filter((x) => x.l.lane === "needs"), ext = J.filter((x) => x.l.lane === "ext"), out = J.filter((x) => ["out", "done"].includes(x.l.lane));
  const byNeed = {};
  needs.forEach((x) => x.l.needs.forEach((k) => (byNeed[k] = (byNeed[k] || 0) + 1)));
  const perSel = (j) => [...turbo.sel].map((id) => turbo.jobs.find((x) => x.id === id)).filter((x) => companyKey(x?.company) === companyKey(j.company)).length + (turbo.perCompany?.[companyKey(j.company)] || 0);
  const row = ({ j, l }) => {
    const on = turbo.sel.has(j.id), capped = !on && perSel(j) >= 2;
    return `<label class="trow ${capped ? "dim" : ""}"><input type="checkbox" data-j="${j.id}" ${on ? "checked" : ""} ${capped ? "disabled" : ""}>${ring(j.match_score, 40)}
      <span class="tt"><b>${esc(j.title)}</b><small>${esc(j.company || "")}${j.location ? " · " + esc(j.location) : ""}</small></span>
      ${capped ? `<span class="tag">2 por empresa/mês</span>` : l.via === "email" ? `<span class="tag ok">${icon("mail")} por e-mail</span>` : `<span class="tag ok">${icon("bolt")} formulário</span>`}</label>`;
  };
  $("#turbo").innerHTML = `${turboSteps(2)}${(turbo.warn || []).map((x) => `<div class="callout warn" style="margin-bottom:12px">${icon("bulb")}<div>${esc(x)}</div></div>`).join("")}
    <div class="tstat"><div><b data-count="${J.length}">${J.length}</b><span>vagas encontradas</span></div><div class="hl"><b data-count="${ready.length}">${ready.length}</b><span>saem em 1 clique</span></div><div><b data-count="${needs.length}">${needs.length}</b><span>faltam respostas suas</span></div></div>
    ${ext.length ? `<div class="callout gold" style="margin:12px 0">${icon("sparkle")}<div><b>${ext.length} vaga${ext.length > 1 ? "s" : ""} sai${ext.length > 1 ? "em" : ""} em 1 clique com a extensão.</b> ${EXT.on ? "Atualize a extensão do StampWise para a versão nova (envio automático)." : "Instale a extensão do StampWise (2 minutos) e volte aqui."} <a href="#/help">Como instalar</a></div></div>` : ""}
    ${Object.keys(byNeed).length ? `<div class="tneeds"><h3 style="margin:14px 0 6px">Responda uma vez e libere mais vagas</h3>
      ${Object.entries(byNeed).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<div class="row tneed"><span style="flex:1"><b>${esc(OC.NEED_LABEL[k] || k)}</b> <span class="muted small">libera ${n} vaga${n > 1 ? "s" : ""}</span></span><button class="btn sm" data-ans-need="${k}">Responder</button></div>`).join("")}
      ${Object.keys(byNeed).length > 1 ? `<div class="row" style="margin-top:6px"><button class="btn sm primary" data-ans-need="${Object.keys(byNeed).join(",")}">${icon("check")} Responder tudo e liberar ${needs.length}</button></div>` : ""}</div>` : ""}
    <h3 style="margin:18px 0 6px">Prontas para enviar</h3>
    <div class="row tbar"><button class="btn sm" id="tall">${icon("check")} Marcar compatíveis</button><button class="btn sm ghost" id="tnone">Desmarcar todas</button><span class="spacer"></span><span class="muted small"><b id="tn">${turbo.sel.size}</b> selecionadas</span></div>
    <div class="tlist">${ready.map(row).join("") || `<p class="muted small" style="padding:10px 2px">${needs.length ? "Responda as perguntas acima para liberar vagas." : ext.length ? "Instale a extensão para liberar as vagas de formulário." : "Nenhuma vaga de envio em 1 clique nesta busca. Tente outros cargos ou toda a Irlanda."}</p>`}</div>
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
  $("#tgen").onclick = () => turboGenerate();
  sync();
}
// Modal com só as perguntas que faltam; salvar libera as vagas na hora.
function answerModal(keys) {
  const list = String(keys).split(",").filter(Boolean);
  openModal(`<h2>Respostas prontas</h2><p class="muted small">Você responde uma vez; o StampWise usa em todos os formulários que perguntarem isso. Dá para mudar quando quiser em Meu perfil › Respostas prontas.</p>
    <form id="ansf">${ansForm(list)}<div class="row end" style="margin-top:14px"><button class="btn primary">${icon("check")} Salvar e liberar vagas</button></div></form>`, { refresh: false });
  $("#ansf").onsubmit = async (e) => {
    e.preventDefault();
    readAns($("#ansf"));
    await busy(e.submitter, async () => { await saveProfile(); closeModal(); toast("Respostas salvas ✓"); turboSelectDefault(); if ($("#turbo")) turboPick(); });
  };
}
async function turboGenerate() {
  const list = turbo.jobs.filter((j) => turbo.sel.has(j.id));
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
        c.querySelector(".tc-doc").innerHTML = `<span class="tiny">${kw} palavra${kw === 1 ? "" : "s"}-chave da vaga no CV</span>`;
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
// Prepara o envio de uma candidatura: lê o formulário ao vivo e monta as respostas.
async function formItem(a) {
  const m = String(a.job?.external_id || "").match(/^gh-(.+)-(\d+)$/);
  if (!m) return { error: "Não achamos o formulário desta vaga." };
  const [, board, jid] = m;
  const r = await fetch(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board)}/jobs/${jid}?questions=true`).catch(() => null);
  if (!r?.ok) return { error: r?.status === 404 ? "A vaga saiu do ar." : "Não conseguimos ler o formulário agora." };
  const spec = OC.ghSpec(await r.json(), { board, id: jid });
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
  if (hasPortuguese(JSON.stringify(a.cv_data || {})) || hasPortuguese(L.body)) return { error: "O CV ou a carta tem texto em português. Revise antes de enviar.", fix: true };
  const gate = E.qualityGate({ profile, job: a.job, cv: a.cv_data, letter: L, answers: res.fills.filter((f) => f.src === "cv" || f.src === "saved").map((f) => ({ label: f.l, required: true, answer: String(f.v) })) });
  // Local diferente do que você procura vira aviso: foi você que escolheu a vaga.
  const stop = gate.blockers.filter((b) => b.code !== "location");
  if (stop.length) return { error: stop.map((b) => b.pt).join(" "), fix: true };
  const files = await applicationFiles(a, a.cv_data, L);
  return { item: { id: String(a.id), key: `gh:${board}:${jid}`, url: spec.url, title: a.job?.title || "", company: a.job?.company || "", fills: res.fills, files } };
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
      const r = await formItem(a);
      if (r.item) { items.push(r.item); set("ok", `${icon("check")} respostas prontas`); }
      else if (r.missing) { held[a.id] = r.missing; set("q", `${icon("bulb")} falta resposta`, `<button class="btn sm" data-texts="${a.id}">Responder ${r.missing.length}</button>`); }
      else set("err", r.error, r.fix ? `<a class="btn sm" href="#/pipeline/${a.id}">Revisar</a>` : "");
    } catch (e) { set("err", "não deu", `<span class="tiny">${esc(e.message || "")}</span>`); }
  }
  turbo.held = held;
  $("#turbo").onclick = (e) => { const b = e.target.closest("[data-texts]"); if (b) textsModal(+b.dataset.texts); };
  if (items.length) {
    try {
      const r = await extQ("q-add", { items, cap: qCap(), auto: qAuto() });
      for (const x of r?.refused || []) { const c = $(`[data-a="${x.id}"]`); if (c) { c.className = "tcard err"; c.querySelector(".tc-st").textContent = x.why === "already_sent" ? "já enviada antes" : "já está na fila"; } }
    } catch (e) { return fail(e); }
    toast(`${items.length} candidatura${items.length > 1 ? "s" : ""} na fila de envio ✓`);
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
    <form id="txf">${texts.map((m, i) => `<div style="margin-bottom:12px"><label>${esc(m.l)}</label><textarea rows="3" data-tx="${i}" required>${esc(m.draft || "")}</textarea>${m.draft ? `<span class="tiny muted">Rascunho feito com o seu perfil. Confira e ajuste.</span>` : ""}</div>`).join("")}${keys.length ? ansForm(keys) : ""}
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
      closeModal(); toast("Na fila de envio ✓");
      history.replaceState(null, "", "#/turbo/envios"); turboLive();
    });
  };
}

// ---------- acompanhamento ao vivo (a fila mora na extensão) ----------
const Q_ST = { queued: ["na fila", "clock", "wait"], opening: ["abrindo o formulário…", "clock", "gen"], filling: ["preenchendo…", "sparkle", "gen"], review: ["confira e clique em Submit", "eye", "q"],
  armed: ["enviando…", "send", "gen"], submitting: ["enviando…", "send", "gen"], sent: ["enviada", "check", "sent"], needs_you: ["1 passo seu", "bulb", "q"], needs_code: ["código do e-mail", "mail", "q"],
  unconfirmed: ["não confirmada", "bulb", "q"], skipped: ["pulada", "x", "wait"], failed: ["não deu", "x", "err"] };
const Q_WHY = { form_changed: "O formulário tem pergunta que não conhecemos", captcha: "O site pediu um captcha", no_form: "Não achamos o formulário (a vaga pode ter fechado)", closed: "A aba foi fechada",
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
  if (!EXT.on) { box.innerHTML = empty("sparkle", "A fila de envio mora na extensão", "Instale a extensão do StampWise para enviar candidaturas sozinho e acompanhar aqui.", `<a class="btn primary" href="#/help">Instalar a extensão</a>`); return; }
  const q = EXT.q || { items: [] };
  const items = [...q.items].sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 60);
  const n = (st) => items.filter((x) => st.includes(x.st)).length;
  const card = (x) => {
    const [t, ic, cls] = Q_ST[x.st] || [x.st, "clock", "wait"];
    const why = x.why ? `<span class="tiny">${esc(Q_WHY[x.why] || x.why)}${x.missing?.length ? `: ${esc(x.missing.slice(0, 2).join("; "))}` : x.detail ? `: ${esc(x.detail.slice(0, 120))}` : ""}</span>` : "";
    const acts = x.st === "sent" ? (x.proof?.url ? `<a class="tiny" href="${esc(x.proof.url)}" target="_blank" rel="noopener" title="${esc(x.proof.text || "")}">${icon("check")} ver confirmação</a>` : x.byUser ? `<span class="tiny">marcada por você</span>` : "")
      : x.st === "needs_code" ? `<form class="row qcode" data-code="${esc(x.id)}" style="gap:6px"><input name="c" placeholder="Código do e-mail" autocomplete="one-time-code" style="max-width:150px" required><button class="btn sm primary">Enviar</button></form>`
      : ["needs_you", "unconfirmed", "review"].includes(x.st) ? `<div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn sm" data-qshow="${esc(x.id)}">${icon("external")} Mostrar</button><button class="btn sm ghost" data-qdone="${esc(x.id)}">Já enviei</button>${!x.submittedAt && x.st === "needs_you" ? `<button class="btn sm ghost" data-qretry="${esc(x.id)}">Tentar de novo</button>` : ""}<button class="btn sm ghost" data-qskip="${esc(x.id)}">Pular</button></div>` : "";
    return `<div class="tcard ${cls}"><div class="tc-top"><span class="tc-st">${icon(ic)} ${t}</span></div><b>${esc(x.title)}</b><small>${esc(x.company)}</small><div class="tc-doc">${why}${acts}</div></div>`;
  };
  box.innerHTML = `${turboSteps(4)}
    <div class="tstat"><div class="hl"><b>${n(["sent"])}</b><span>enviadas</span></div><div><b>${n(["queued", "opening", "filling", "armed", "submitting"])}</b><span>na fila</span></div><div><b>${qWaiting().length}</b><span>esperando você</span></div></div>
    <div class="row tbar"><span class="muted small">Hoje: ${q.sentToday || 0} de ${q.cap || qCap()} envios · ${q.reviewed >= 3 ? (q.auto ? "envio automático ligado" : "você confere cada envio") : `faltam ${3 - (q.reviewed || 0)} conferidas por você antes do automático`}</span><span class="spacer"></span>
      ${q.paused ? `<button class="btn sm primary" id="qpause" data-p="0">${icon("send")} Continuar</button>` : `<button class="btn sm" id="qpause" data-p="1">Pausar</button>`}</div>
    ${items.length ? `<div class="tgrid">${items.map(card).join("")}</div>` : empty("bolt", "Nada na fila", "Escolha vagas no Modo Turbo e clique em Gerar CVs e enviar.", `<a class="btn primary" href="#/turbo">${icon("bolt")} Começar</a>`)}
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
    busy(f.querySelector("button"), async () => { const r = await extQ("q-code", { id: f.dataset.code, code: f.c.value.trim() }); if (!r?.ok) throw new Error(r?.error || "Não achamos os campos do código na página. Use Mostrar e cole lá."); toast("Código enviado ✓"); });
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
      $("#turbo").innerHTML = `<div class="tdone">${icon("check", "lg")}<h2>Fila concluída!</h2><p class="muted">${did} candidatura${did === 1 ? "" : "s"} enviada${did === 1 ? "" : "s"} agora${turbo.sent.length ? ` + ${turbo.sent.length} por e-mail` : ""}. Agora é acompanhar: a gente avisa a hora do follow-up.</p><a class="btn primary lg" href="#/pipeline">Ver candidaturas ${icon("arrow")}</a></div>`;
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
      try { await navigator.clipboard.writeText(L.body || ""); toast("Carta copiada ✓ Cole no site da vaga"); } catch { /* sem permissão de cópia */ }
      if (j.url) window.open(j.url, "_blank", "noopener");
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
