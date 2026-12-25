// Service worker do StampWise: o app abre na hora e funciona sem internet.
// - Shell (HTML, JS, CSS, fontes): guardado inteiro a cada versão (VERSION vem do build), sempre do cache.
//   Versão nova só entra quando a pessoa toca em "Atualizar" (ou ao abrir o app), nunca no meio do uso,
//   e nunca mistura arquivos de duas versões.
// - feed/index.json e market.json: mostra o que tem e atualiza por trás (avisa o app quando chega vaga nova).
// - feed/meta.json: rede primeiro (traz a chave que pausa o envio automático).
// - feed/d-N.json?v=… e feed/f-N.json?v=…: descrições e formulários guardados, por versão do feed.
// - /api/* e outros domínios (Greenhouse etc.): nunca passam por aqui.
// - POST ./share-target ("Compartilhar" do Android, manifest share_target): guarda o arquivo no Cache
//   "stampwise-inbox" (o app lê com share.js › takeInbox) e manda para ./?inbox=1#/start.
// - Aviso de vagas novas (Android/Chrome com o app instalado e a pessoa tendo ligado em Ajuda › App no celular):
//   no periodicsync, conta as vagas novas que batem com os cargos e lugares guardados em "stampwise-watch"
//   (public/feed-watch.js) e mostra UMA notificação local + número no ícone. Sem servidor de push.
// O escopo é a pasta do sw.js: /jobpilot-ireland/ no GitHub Pages e / no servidor.
try { importScripts("feed-watch.js"); } catch { /* sem o arquivo: só não avisa */ }
const VERSION = "dev";
const PRECACHE = [];

const SHELL = `stampwise-shell-${VERSION}`, FEED = "stampwise-feed", RUNTIME = "stampwise-runtime", INBOX = "stampwise-inbox", WATCH = "stampwise-watch";
const SCOPE = new URL(self.registration.scope);
const abs = (p) => new URL(p, SCOPE).href;
const PRE = new Set(PRECACHE.map(abs));
const INDEX = abs("index.html");
const INBOX_KEY = abs("inbox/item"); // o mesmo endereço que public/share.js usa
const WATCH_KEY = abs("watch/spec"); // o mesmo de public/offline.js › syncWatch
const MAX_SHARE = 20 * 1024 * 1024;

self.addEventListener("install", (e) => {
  // cache: "no-cache" confere cada arquivo no servidor (o Pages guarda 10 min no cache HTTP): nada de versão velha
  // misturada, e o que não mudou volta como 304, sem baixar de novo.
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE.map((p) => new Request(abs(p), { cache: "no-cache" })))));
});
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("stampwise-shell-") && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
    // O leitor de PDF NÃO é baixado aqui: quem decide é o app (app.js › warmReader, só com rede boa), e o download
    // dele já passa por aqui (cacheFirst de vendor/). Baixar também no activate fazia o pdf.js descer 2 vezes.
    await keepReader();
  })());
});
self.addEventListener("message", (e) => {
  if (e.data?.type === "SKIP_WAITING") self.skipWaiting();
  if (e.data?.type === "VERSION") e.source?.postMessage({ type: "version", version: VERSION });
  if (e.data?.type === "KEEP_READER") e.waitUntil(keepReader());
});

const OFFLINE_HTML = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>StampWise</title>
<style>body{font:16px/1.5 system-ui,sans-serif;background:#f4f1ea;color:#123826;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center}button{font:inherit;padding:10px 18px;border-radius:10px;border:0;background:#123826;color:#fff}@media (prefers-color-scheme:dark){body{background:#0f1512;color:#e8e4da}button{background:#e9b949;color:#123826}}</style></head>
<body><div><h1 style="font-size:22px">Sem internet</h1><p>Abra o StampWise uma vez com internet para usar depois sem ela.</p><button onclick="location.reload()">Tentar de novo</button></div></body></html>`;

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return;
  const rel = url.pathname.slice(SCOPE.pathname.length);
  if (rel === "share-target") return e.respondWith(req.method === "POST" ? receiveShare(req) : Response.redirect(abs("./#/start"), 303));
  if (req.method !== "GET") return;
  if (rel.startsWith("api/")) return;
  const plain = url.origin + url.pathname;

  if (req.mode === "navigate") {
    if (rel === "" || rel === "index.html") return e.respondWith(page(req, INDEX));
    if (PRE.has(plain)) return e.respondWith(page(req, plain));
    return;
  }
  if (rel === "feed/meta.json") return e.respondWith(networkFirst(req, plain));
  // Descrições (d-) e formulários guardados (f-, Workable): por versão do feed (?v=); sem versão, revalida.
  if (/^feed\/[df]-\d+\.json$/.test(rel) && url.searchParams.has("v")) return e.respondWith(shard(req));
  if (rel.startsWith("feed/")) return e.respondWith(staleWhileRevalidate(e, req, plain, rel === "feed/index.json"));
  if (PRE.has(plain)) return e.respondWith(fromShell(req, plain));
  if (rel.startsWith("vendor/")) return e.respondWith(cacheFirst(req, RUNTIME));
});

// "Compartilhar" do Android: um arquivo (o primeiro) ou o texto colado. Fica no Cache até o app ler (24 h).
async function receiveShare(req) {
  const go = (q) => Response.redirect(abs(`./?inbox=${q}#/start`), 303);
  try {
    const form = await req.formData();
    const file = form.getAll("cv").find((f) => typeof f === "object" && f && f.size > 0);
    const field = (k) => (typeof form.get(k) === "string" ? form.get(k).trim() : "");
    const meta = { "X-At": String(Date.now()), "X-Source": "share" };
    const c = await caches.open(INBOX);
    if (file) {
      if (file.size > MAX_SHARE) return go("fail");
      await c.put(INBOX_KEY, new Response(file, { headers: { ...meta, "Content-Type": file.type || "application/octet-stream", "X-Kind": "file", "X-Name": encodeURIComponent(file.name || "cv") } }));
    } else if (field("text") || field("url")) {
      const body = JSON.stringify({ title: field("title"), text: field("text"), url: field("url") });
      await c.put(INBOX_KEY, new Response(body, { headers: { ...meta, "Content-Type": "application/json", "X-Kind": "text" } }));
    } else return go("fail");
    return go("1");
  } catch { return go("fail"); }
}

// Leitor de PDF baixado pelo app antes deste service worker controlar a página (1ª visita): copia do cache HTTP do
// navegador para o cache do app, sem ir à rede (only-if-cached). Assim o CV abre sem internet depois, com 1 download só.
const READER = ["vendor/unpdf/index.mjs", "vendor/unpdf/pdfjs.mjs"];
async function keepReader() {
  try {
    const c = await caches.open(RUNTIME);
    for (const p of READER) {
      if (await c.match(abs(p))) continue;
      const r = await fetch(abs(p), { cache: "only-if-cached", mode: "same-origin" }).catch(() => null);
      if (r?.ok) await c.put(abs(p), r);
    }
  } catch { /* sem o leitor guardado: baixa quando a pessoa soltar o CV */ }
}
async function fromShell(req, key) {
  const hit = await caches.match(key, { cacheName: SHELL });
  return hit || fetch(req);
}
async function page(req, key) {
  const hit = await caches.match(key, { cacheName: SHELL });
  if (hit) return hit;
  try { return await fetch(req); }
  catch { return new Response(OFFLINE_HTML, { headers: { "Content-Type": "text/html; charset=utf-8" } }); }
}
async function cacheFirst(req, name) {
  const c = await caches.open(name);
  const hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) c.put(req, res.clone());
  return res;
}
async function networkFirst(req, key) {
  const c = await caches.open(FEED);
  try {
    const res = await fetch(req, { signal: AbortSignal.timeout(5000) });
    if (res.ok) await c.put(key, res.clone());
    return res;
  } catch {
    return (await c.match(key)) || new Response("{}", { status: 503, headers: { "Content-Type": "application/json" } });
  }
}
// Descrições: cada versão do feed tem a sua URL (?v=data); a mesma URL nunca muda.
async function shard(req) {
  const c = await caches.open(FEED);
  const hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    await c.put(req, res.clone());
    const path = new URL(req.url).pathname;
    for (const k of await c.keys()) if (new URL(k.url).pathname === path && k.url !== req.url) c.delete(k);
  }
  return res;
}
async function staleWhileRevalidate(e, req, key, isIndex) {
  const c = await caches.open(FEED);
  const hit = await c.match(key);
  const net = fetch(req).then(async (res) => {
    if (res.ok) {
      const old = isIndex && hit ? await hit.clone().json().catch(() => null) : null;
      await c.put(key, res.clone());
      if (isIndex && old) await announce(old, await res.clone().json().catch(() => null));
    }
    return res;
  });
  if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
  return net;
}
// Periodic Background Sync (Chrome/Edge com o app instalado; public/offline.js registra a tag "feed"):
// busca o feed do dia por trás, para o app abrir já com as vagas novas, mesmo sem internet depois.
// Sem push de servidor e sem notificação: só guarda no cache e avisa abas abertas.
self.addEventListener("periodicsync", (e) => { if (e.tag === "feed") e.waitUntil(refreshFeed()); });
async function refreshFeed() {
  if (self.navigator?.connection?.saveData) return;
  const c = await caches.open(FEED);
  for (const rel of ["feed/meta.json", "feed/index.json"]) {
    try {
      const key = abs(rel), hit = rel === "feed/index.json" ? await c.match(key) : null;
      const old = hit ? await hit.json().catch(() => null) : null;
      const res = await fetch(key, { cache: "no-cache" });
      if (!res.ok) continue;
      await c.put(key, res.clone());
      const now = old ? await res.json().catch(() => null) : null;
      if (old) { await announce(old, now); await notifyNew(old, now); }
    } catch { /* sem rede: tenta na próxima */ }
  }
}
// Vagas novas no cargo da pessoa, com o app fechado: uma notificação só (a mesma tag substitui a anterior).
// Com o app aberto na tela, quem avisa é o próprio app (toast). Nunca sem a pessoa ter ligado o aviso.
async function notifyNew(old, now) {
  try {
    const W = self.StampWatch;
    if (!W || self.Notification?.permission !== "granted") return;
    const c = await caches.open(WATCH);
    const hit = await c.match(WATCH_KEY);
    const watch = hit ? await hit.json() : null;
    const list = W.fresh(old, now, watch);
    if (!list.length) return;
    const open = (await self.clients.matchAll({ type: "window" })).some((w) => w.visibilityState === "visible");
    if (!open) {
      const n = W.notice(list);
      await self.registration.showNotification(n.title, { body: n.body, tag: n.tag, renotify: true, lang: "pt-BR",
        icon: abs("icon-192.png"), badge: abs("icons/badge-96.png"), data: { url: abs("./#/hoje") } });
      await self.navigator.setAppBadge?.(Math.min(99, (Number(watch.base) || 0) + list.length)).catch?.(() => {});
    }
    const seen = [...(watch.seen || []), ...list.map((j) => j.id)].slice(-300);
    await c.put(WATCH_KEY, new Response(JSON.stringify({ ...watch, seen, notifiedAt: new Date().toISOString() }), { headers: { "Content-Type": "application/json" } }));
  } catch { /* aviso é extra: nunca quebra a atualização do feed */ }
}
// Toque na notificação: volta para o app aberto (sem recarregar) ou abre um novo, em "Vagas de hoje".
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = e.notification.data?.url || abs("./#/hoje");
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const w = wins.find((x) => x.url.startsWith(SCOPE.href));
    if (w) { w.postMessage({ type: "open", hash: new URL(url).hash }); return w.focus(); }
    return self.clients.openWindow(url);
  })());
});
// Chegou o feed do dia: avisa as abas abertas (o app mostra "N vagas novas").
async function announce(old, now) {
  if (!now?.updated_at || now.updated_at === old.updated_at) return;
  const before = new Set((old.jobs || []).map((j) => j.id));
  const added = (now.jobs || []).filter((j) => !before.has(j.id)).length;
  for (const client of await self.clients.matchAll({ type: "window" })) client.postMessage({ type: "feed-updated", updated_at: now.updated_at, count: now.count, added });
}
