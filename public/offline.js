// Offline e atualização do app (os dois modos: GitHub Pages e servidor).
// - registra o service worker (sw.js, na mesma pasta: o escopo fica certo em /jobpilot-ireland/ e em /)
// - versão nova: avisa (onUpdate) e só troca quando a pessoa toca em "Atualizar"; ao abrir o app,
//   antes de qualquer toque, troca sozinha (assim ninguém fica preso numa versão velha)
// - conexão: avisa quando cai e quando volta (onNetwork), com a data das vagas guardadas
// - feed do dia: avisa quantas vagas novas chegaram (onFeed)
// Sem os ganchos do app, mostra uma faixa simples no rodapé.
const SW_URL = new URL("./sw.js", import.meta.url);
const FEED_META = new URL("./feed/meta.json", import.meta.url);
const supported = typeof navigator !== "undefined" && "serviceWorker" in navigator && (location.protocol === "https:" || ["localhost", "127.0.0.1"].includes(location.hostname));

let handlers = {}, reg = null, started = false, reloading = false, touched = false, notified = null, stale = false, ctl = null;
const opened = Date.now();

export function initOffline(h = {}) {
  handlers = { ...handlers, ...h };
  hideBar();
  start();
  if (!navigator.onLine) network(false);
  if (reg?.waiting && navigator.serviceWorker.controller) waiting(reg.waiting);
  return { apply, check: () => reg?.update().catch(() => {}) };
}

function start() {
  if (started) return;
  started = true;
  addEventListener("online", () => network(true));
  addEventListener("offline", () => network(false));
  for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, () => { touched = true; }, { once: true, capture: true });
  if (!supported) return;
  navigator.serviceWorker.addEventListener("message", (e) => {
    // Toque na notificação de vagas novas com o app aberto: o sw.js pede a tela, sem recarregar.
    if (e.data?.type === "open" && /^#\/[\w-]+$/.test(e.data.hash || "")) location.hash = e.data.hash;
    if (e.data?.type === "feed-updated") (handlers.onFeed || defaultFeed)({ count: e.data.count, added: e.data.added || 0, updated_at: e.data.updated_at });
  });
  ctl = navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloading) return location.reload();
    const was = ctl; ctl = navigator.serviceWorker.controller;
    if (!was) return; // 1ª instalação: esta página já é da versão que acabou de entrar
    // Outra aba ativou a versão nova: esta ficou com o código velho. Se abrir outra tela, baixaria uma tela nova
    // presa ao app.js velho (telas em módulos desde a rodada 5). Recarrega na próxima troca de tela, ou já, se escondida.
    stale = true;
    const typing = document.activeElement?.matches?.("input, textarea, select, [contenteditable]");
    if (document.hidden && !typing) return reloadNow();
    addEventListener("hashchange", () => reloadNow(), { once: true });
    (handlers.onUpdate || defaultUpdate)(reloadNow);
  });
  navigator.serviceWorker.register(SW_URL).then((r) => {
    reg = r;
    if (r.waiting && navigator.serviceWorker.controller) waiting(r.waiting);
    r.addEventListener("updatefound", () => {
      const w = r.installing;
      w?.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) waiting(w); });
    });
    // Procura versão nova quando a pessoa volta ao app e a cada hora.
    document.addEventListener("visibilitychange", () => { if (!document.hidden) r.update().catch(() => {}); });
    setInterval(() => r.update().catch(() => {}), 60 * 60 * 1000);
    navigator.serviceWorker.ready.then(periodicFeed).catch(() => {});
  }).catch(() => { /* sem service worker: o app funciona como site comum */ });
}
// Feed do dia por trás (sw.js › periodicsync), onde existe: Chrome/Edge com o app instalado.
// O navegador decide quando roda (pelo uso do app); sem permissão ou sem suporte, nada muda.
export async function periodicFeed(r = reg) {
  try {
    if (!r?.periodicSync) return false;
    const s = await navigator.permissions.query({ name: "periodic-background-sync" });
    if (s.state !== "granted") return false;
    await r.periodicSync.register("feed", { minInterval: 12 * 60 * 60 * 1000 });
    return true;
  } catch { return false; }
}
// ---------- aviso de vagas novas (notificação local, sem servidor de push) ----------
// Só onde o navegador checa o feed por trás com o app fechado (periodicSync: Chrome e Edge, app instalado). No iPhone
// não existe: lá o aviso não é oferecido. Ligar pede a permissão de notificação, sempre a partir de um toque.
const NOTIFY_KEY = "sw-notify";
const WATCH_URL = new URL("./watch/spec", import.meta.url).href; // o mesmo de sw.js › WATCH_KEY
const lsGet = (k) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
const lsSet = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* sem acesso */ } };
// { ok, why }: why = "ios" | "browser" | "denied" | "". ok = dá para ligar aqui.
export function notifySupport(env = {}) {
  const nav = env.nav ?? globalThis.navigator, N = "Notification" in env ? env.Notification : globalThis.Notification;
  const ios = /iPhone|iPad|iPod/.test(nav?.userAgent || "");
  const periodic = "periodic" in env ? env.periodic : Boolean(globalThis.ServiceWorkerRegistration?.prototype && "periodicSync" in ServiceWorkerRegistration.prototype);
  // Todo navegador do iPhone é WebKit: sem checagem por trás (e o Web Push do iOS precisa de servidor).
  if (ios || !N || !periodic || !nav?.serviceWorker) return { ok: false, why: ios ? "ios" : "browser" };
  if (N.permission === "denied") return { ok: false, why: "denied" };
  return { ok: true, why: "" };
}
export const notifyOn = () => lsGet(NOTIFY_KEY) === "1" && globalThis.Notification?.permission === "granted";
// Liga: permissão de notificação (do toque) + checagem por trás. "on" | "on-wait" (falta o navegador liberar a
// checagem por trás: acontece depois de instalar e usar) | "denied" | "unsupported".
export async function enableNotify() {
  if (!notifySupport().ok) return notifySupport().why === "denied" ? "denied" : "unsupported";
  let perm = "default";
  try { perm = await Notification.requestPermission(); } catch { /* navegador antigo */ }
  if (perm !== "granted") return perm === "denied" ? "denied" : "dismissed";
  lsSet(NOTIFY_KEY, "1");
  const r = reg || (await navigator.serviceWorker.ready.catch(() => null));
  return (await periodicFeed(r)) ? "on" : "on-wait";
}
export async function disableNotify() {
  lsSet(NOTIFY_KEY, "");
  await syncWatch(null);
}
// O que o sw.js compara com as vagas novas: cargos, cidades/condados da pessoa e quanto já espera por ela (base do
// número no ícone). Nada do CV, nome ou contato. Sem aviso ligado, apaga.
export async function syncWatch(w) {
  try {
    if (!globalThis.caches) return false;
    const c = await caches.open("stampwise-watch");
    if (!w || !notifyOn()) { await c.delete(WATCH_URL); return false; }
    const old = await c.match(WATCH_URL).then((r) => r?.json()).catch(() => null);
    const spec = { on: true, roles: (w.roles || []).filter(Boolean).slice(0, 8), towns: (w.towns || []).slice(0, 200), base: Math.max(0, Number(w.base) || 0), seen: old?.seen || [], at: new Date().toISOString() };
    await c.put(WATCH_URL, new Response(JSON.stringify(spec), { headers: { "Content-Type": "application/json" } }));
    return true;
  } catch { return false; }
}

// Monta o que o syncWatch guarda, com a mesma regra do "Novas de hoje" (public/hoje.js): cargos da tela Pronto
// (autopilot), senão os do perfil; lugares = condados da pessoa (app.js › homePlaces) e as cidades de cada um.
export async function watchFrom({ profile = {}, autopilot = null, places = [], base = 0 } = {}) {
  let roles = autopilot?.roles?.length ? autopilot.roles : null;
  if (!roles) roles = (await import("./prefs.js").catch(() => null))?.planRoles?.(profile) || profile.targetRoles || [];
  const PL = places.length ? await import("./places.js").catch(() => null) : null;
  const mine = new Set(places);
  const towns = PL?.TOWN ? Object.entries(PL.TOWN).filter(([, c]) => mine.has(c)).map(([t]) => t) : places.map((p) => String(p).toLowerCase());
  return { roles: roles.slice(0, 5), towns, base };
}

// Convite para instalar (Chrome/Edge, onde o navegador oferece o botão): só para quem já voltou outro dia, uma vez,
// e uma segunda 14 dias depois. No iPhone quem convida é public/persist.js (aviso dos 7 dias, com o passo a passo).
export function installNudge({ installed: inst, canPrompt, inApp = false, days = 0, shown = 0, lastShown = 0, now = Date.now() }) {
  if (inst || inApp || !canPrompt || days < 2 || shown >= 2) return false;
  return !shown || now - lastShown >= 14 * 864e5;
}
// Liga o convite: ui = { toast(text, err, { action, onAction }) }. Chame depois do boot, com a pessoa dentro do app.
export function nudgeInstall(ui) {
  const days = countVisit();
  const check = () => {
    if (ui.busy?.()) return false; // outro aviso na tela: tenta na próxima abertura
    let st = {};
    try { st = JSON.parse(lsGet("sw-install-nudge") || "{}"); } catch { /* recomeça */ }
    if (!installNudge({ installed: installed(), canPrompt: canInstall(), days, shown: st.n || 0, lastShown: st.at || 0 })) return false;
    lsSet("sw-install-nudge", JSON.stringify({ n: (st.n || 0) + 1, at: Date.now() }));
    ui.toast("Instale o StampWise: abre como app, funciona sem internet e mostra no ícone o que espera você.", false, { action: "Instalar", onAction: async () => {
      if ((await promptInstall()) === "accepted") ui.toast("Pronto: o StampWise está na sua tela inicial.");
    } });
    return true;
  };
  if (!check() && !canInstall()) addEventListener("sw-installable", () => setTimeout(check, 4000), { once: true });
}
// Dias diferentes em que a pessoa abriu o app (até 30), para o convite não aparecer na primeira visita.
export function countVisit(now = Date.now()) {
  const today = new Date(now).toISOString().slice(0, 10);
  let v = {};
  try { v = JSON.parse(lsGet("sw-visits") || "{}"); } catch { /* corrompido: recomeça */ }
  if (v.last !== today) { v = { last: today, days: Math.min(30, (v.days || 0) + 1) }; lsSet("sw-visits", JSON.stringify(v)); }
  return v.days;
}

// Instalar o app: o boot.js guarda o evento beforeinstallprompt (Chrome/Edge no Android e no PC).
export const installed = () => Boolean(globalThis.matchMedia?.("(display-mode: standalone)")?.matches) || navigator.standalone === true;
export const canInstall = () => Boolean(globalThis.__swInstall) && !installed();
export const iosManual = () => /iPhone|iPad|iPod/.test(navigator.userAgent) && !installed();
export async function promptInstall() {
  const e = globalThis.__swInstall;
  if (!e) return "unavailable";
  globalThis.__swInstall = null;
  try { await e.prompt(); return (await e.userChoice)?.outcome || "dismissed"; } catch { return "dismissed"; }
}

function waiting(w) {
  if (notified === w) return;
  notified = w;
  // Recém-aberto e sem nenhum toque: troca já (uma vez por aba, para não entrar em laço).
  const key = "sw-boot-update";
  const typing = document.activeElement?.matches?.("input, textarea, select, [contenteditable]");
  if (!touched && !typing && Date.now() - opened < 6000 && !sessionStorage.getItem(key)) { sessionStorage.setItem(key, "1"); return apply(); }
  (handlers.onUpdate || defaultUpdate)(apply);
}
// Esta aba ficou numa versão velha (outra aba atualizou o app)? app.js › screen() recarrega antes de abrir outra tela.
export const isStale = () => stale;
export async function reloadNow() {
  if (reloading) return;
  reloading = true;
  try { await handlers.beforeReload?.(); } catch { /* recarrega mesmo assim */ }
  location.reload();
}
// Grava o que falta, ativa a versão nova e recarrega uma vez.
export async function apply() {
  try { await handlers.beforeReload?.(); } catch { /* recarrega mesmo assim */ }
  const w = reg?.waiting;
  if (!w) return location.reload();
  reloading = true;
  w.postMessage({ type: "SKIP_WAITING" });
  setTimeout(() => location.reload(), 3000); // se o navegador não avisar a troca
}

async function feedDate() {
  try {
    const hit = await caches.match(FEED_META.href);
    const m = hit && (await hit.json());
    return m?.updated_at ? new Date(m.updated_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : null;
  } catch { return null; }
}
async function network(online) {
  const info = { feedDate: online ? null : await feedDate() };
  if (handlers.onNetwork) return handlers.onNetwork(online, info);
  if (online) hideBar();
  else bar(`Sem internet. ${info.feedDate ? `Você vê as vagas de ${info.feedDate}. ` : ""}CV e carta funcionam normalmente.`);
}

// Pede ao navegador para não apagar os dados deste site (chame depois do login ou cadastro).
export async function requestPersist() {
  try { return (await navigator.storage?.persisted?.()) || (await navigator.storage?.persist?.()) || false; } catch { return false; }
}
// Espaço usado: o total do site e o localStorage (onde ficam os dados no modo navegador, limite de uns 5 MB).
export async function storageInfo() {
  let usedKB = null, quotaKB = null, persisted = false;
  try { const e = await navigator.storage?.estimate?.(); if (e) { usedKB = Math.round(e.usage / 1024); quotaKB = Math.round(e.quota / 1024); } } catch { /* sem suporte */ }
  try { persisted = Boolean(await navigator.storage?.persisted?.()); } catch { /* sem suporte */ }
  let chars = 0;
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); chars += k.length + (localStorage.getItem(k) || "").length; } } catch { /* sem acesso */ }
  const localKB = Math.round((chars * 2) / 1024); // o navegador conta 2 bytes por caractere
  const LIMIT_KB = 5 * 1024;
  return { usedKB, quotaKB, percent: usedKB != null && quotaKB ? Math.round((usedKB / quotaKB) * 100) : null, persisted, localKB, localPercent: Math.min(100, Math.round((localKB / LIMIT_KB) * 100)) };
}

// ---------- faixa simples (só quando o app não passou os ganchos) ----------
let barEl = null, barT = null;
function bar(text, action) {
  if (typeof document === "undefined") return;
  if (!barEl) {
    barEl = document.createElement("div");
    barEl.setAttribute("role", "status");
    barEl.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);bottom:calc(84px + env(safe-area-inset-bottom));z-index:9999;display:flex;gap:12px;align-items:center;max-width:calc(100vw - 32px);padding:12px 16px;border-radius:12px;background:#123826;color:#fff;font:14px/1.4 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.18)";
    document.body.append(barEl);
  }
  barEl.textContent = text;
  if (action) {
    const b = document.createElement("button");
    b.textContent = action.label;
    b.style.cssText = "font:inherit;font-weight:600;padding:6px 12px;border:0;border-radius:8px;background:#f4f1ea;color:#123826;cursor:pointer";
    b.onclick = action.run;
    barEl.append(b);
  }
  barEl.hidden = false;
  clearTimeout(barT);
}
function hideBar() { if (barEl) barEl.hidden = true; }
const defaultUpdate = (run) => bar("Nova versão do StampWise.", { label: "Atualizar", run });
function defaultFeed({ added }) {
  if (!added) return;
  bar(`${added === 1 ? "1 vaga nova" : `${added} vagas novas`} no feed de hoje.`);
  barT = setTimeout(hideBar, 5000);
}
