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
