// Service worker do StampWise: o app abre na hora e funciona sem internet.
// - Shell (HTML, JS, CSS, fontes): guardado inteiro a cada versão (VERSION vem do build), sempre do cache.
//   Versão nova só entra quando a pessoa toca em "Atualizar" (ou ao abrir o app), nunca no meio do uso,
//   e nunca mistura arquivos de duas versões.
// - feed/index.json e market.json: mostra o que tem e atualiza por trás (avisa o app quando chega vaga nova).
// - feed/meta.json: rede primeiro (traz a chave que pausa o envio automático).
// - feed/d-N.json?v=… e feed/f-N.json?v=…: descrições e formulários guardados, por versão do feed.
// - /api/* e outros domínios (Greenhouse etc.): nunca passam por aqui.
// O escopo é a pasta do sw.js: /jobpilot-ireland/ no GitHub Pages e / no servidor.
const VERSION = "dev";
const PRECACHE = [];

const SHELL = `stampwise-shell-${VERSION}`, FEED = "stampwise-feed", RUNTIME = "stampwise-runtime";
const SCOPE = new URL(self.registration.scope);
const abs = (p) => new URL(p, SCOPE).href;
const PRE = new Set(PRECACHE.map(abs));
const INDEX = abs("index.html");

self.addEventListener("install", (e) => {
  // cache: "no-cache" confere cada arquivo no servidor (o Pages guarda 10 min no cache HTTP): nada de versão velha
  // misturada, e o que não mudou volta como 304, sem baixar de novo.
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE.map((p) => new Request(abs(p), { cache: "no-cache" })))));
});
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("stampwise-shell-") && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener("message", (e) => {
  if (e.data?.type === "SKIP_WAITING") self.skipWaiting();
  if (e.data?.type === "VERSION") e.source?.postMessage({ type: "version", version: VERSION });
});

const OFFLINE_HTML = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>StampWise</title>
<style>body{font:16px/1.5 system-ui,sans-serif;background:#f4f1ea;color:#123826;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center}button{font:inherit;padding:10px 18px;border-radius:10px;border:0;background:#123826;color:#fff}</style></head>
<body><div><h1 style="font-size:22px">Sem internet</h1><p>Abra o StampWise uma vez com internet para usar depois sem ela.</p><button onclick="location.reload()">Tentar de novo</button></div></body></html>`;

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return;
  const rel = url.pathname.slice(SCOPE.pathname.length);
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
// Chegou o feed do dia: avisa as abas abertas (o app mostra "N vagas novas").
async function announce(old, now) {
  if (!now?.updated_at || now.updated_at === old.updated_at) return;
  const before = new Set((old.jobs || []).map((j) => j.id));
  const added = (now.jobs || []).filter((j) => !before.has(j.id)).length;
  for (const client of await self.clients.matchAll({ type: "window" })) client.postMessage({ type: "feed-updated", updated_at: now.updated_at, count: now.count, added });
}
