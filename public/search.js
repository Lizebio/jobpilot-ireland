// Busca nas vagas do feed, no próprio aparelho: rápida, enquanto a pessoa digita, e sem internet.
// O trabalho pesado roda num worker (search-worker.js). Sem worker de módulo, roda aqui mesmo.
// Só existe no modo navegador (GitHub Pages); no modo servidor a busca continua no servidor.
const BASE = new URL("./", import.meta.url);
export const searchAvailable = () => Boolean(globalThis.JOBPILOT_LOCAL);

let worker = null, engine = null, seq = 0, ready = false;
const pending = new Map(); // id → { resolve, reject, onPart }

function fallback() {
  if (!engine) engine = import("./search-engine.js").then((m) => {
    const eng = m.createEngine(BASE);
    // Sem worker, a primeira vez (firstrun.js) também roda aqui.
    return { handle: async (msg, reply) => {
      if (msg.op !== "firstRun") return eng.handle(msg, reply);
      const [feed, { firstRun }] = await Promise.all([eng.getFeed().catch(() => null), import("./firstrun.js")]);
      reply({ plan: firstRun(msg.profile || {}, feed && msg.auto ? { ...feed, auto: msg.auto } : feed, msg.ctx || {}) });
    } };
  });
  return engine;
}
function deliver(data) {
  const p = pending.get(data.id);
  if (!p) return;
  if (data.error) { pending.delete(data.id); return p.reject(new Error(data.error)); }
  if (data.scores) { if (Object.keys(data.scores).length) p.onScores?.(data.scores); pending.delete(data.id); return; }
  p.resolve(data);
  if (!p.waitScores) pending.delete(data.id);
}
function startWorker() {
  if (worker || typeof Worker === "undefined") return;
  try {
    worker = new Worker(new URL("./search-worker.js", import.meta.url), { type: "module" });
    worker.onmessage = (e) => { if (e.data?.ready) { ready = true; return; } deliver(e.data); };
    worker.onerror = () => {
      // Navegador sem worker de módulo: passa tudo para a página.
      if (ready) return;
      worker = null;
      for (const [id, p] of pending) fallback().then((eng) => eng.handle(p.msg, (d) => deliver({ id, ...d })).catch((err) => deliver({ id, error: err.message })));
    };
  } catch { worker = null; }
}
function call(msg, extra = {}) {
  const id = ++seq;
  msg = { ...msg, id };
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, msg, ...extra });
    startWorker();
    if (worker) worker.postMessage(msg);
    else fallback().then((eng) => eng.handle(msg, (d) => deliver({ id, ...d }))).catch((err) => deliver({ id, error: err.message }));
  });
}
// Perfis com funções ou campos estranhos não passam para o worker: manda só os dados.
const plain = (p) => (p ? JSON.parse(JSON.stringify(p)) : null);

let timer = null, cancelLast = null;
/**
 * Busca enquanto a pessoa digita. Pode chamar a cada tecla: espera 80 ms e cancela a busca anterior
 * (a promessa antiga é rejeitada com { aborted: true }).
 * opts: { location, sector, remote, oneclick, days, limit, profile, onScores(map fid→nota) }
 * → { jobs, total, corrected, wide, facets, updated_at, offline }
 */
export function searchJobs(q, opts = {}) {
  const { profile, onScores, delay = 80, ...filters } = opts;
  cancelLast?.();
  clearTimeout(timer);
  return new Promise((resolve, reject) => {
    let dead = false;
    cancelLast = () => { dead = true; reject(Object.assign(new Error("Busca substituída"), { aborted: true })); };
    timer = setTimeout(async () => {
      try {
        const r = await call({ op: "quick", q, opts: { limit: 40, typing: true, ...filters }, profile: plain(profile), scores: Boolean(profile) },
          { waitScores: Boolean(profile), onScores: (s) => { if (!dead) onScores?.(s); } });
        if (dead) return;
        cancelLast = null;
        resolve({ ...r, offline: typeof navigator !== "undefined" && navigator.onLine === false });
      } catch (e) { if (!dead) reject(e); }
    }, delay);
  });
}
// Busca completa usada pela rota /api/search: vagas com descrição e o encaixe já calculado.
export const searchFull = (keywords, { location = "", profile = null, limit = 40 } = {}) =>
  call({ op: "full", q: keywords, opts: { location, limit }, profile: plain(profile) });
// Uma vaga do feed com a descrição completa (desc_partial = true quando não deu para baixar).
export const feedJob = (fid) => call({ op: "job", fid }).then((r) => r.job);
// Baixa antes a descrição de uma vaga (ao passar o mouse ou tocar no cartão).
export const prefetchJob = (fid) => { call({ op: "prefetch", fid }).catch(() => {}); };
export const searchInfo = () => call({ op: "info" });
// Primeira vez: o plano pronto a partir do CV importado (contrato em src/firstrun.js), no worker: no celular barato
// eram ~0,5 s de tela travada (ler o índice de 2,5 MB e passar pelas 2.779 vagas).
// ctx: { rawText, answers, hints, server, limit, accept: { near } }; auto: chaves de envio automático já normalizadas
// (substitui feed.auto) → FirstRunPlan
export const firstRunPlan = (profile, ctx = {}, auto = null) => call({ op: "firstRun", profile: plain(profile), ctx: plain(ctx), auto: plain(auto) }).then((r) => r.plan);
// "Baixar vagas para usar sem internet": todas as descrições de uma vez (cerca de 1,5 MB). → { shards }
export const downloadAllJobs = () => call({ op: "download-all" });
// Chegou um feed novo: esquece o índice antigo.
export const resetSearch = () => call({ op: "reset" }).catch(() => {});

if (typeof navigator !== "undefined" && navigator.serviceWorker) {
  navigator.serviceWorker.addEventListener("message", (e) => { if (e.data?.type === "feed-updated") resetSearch(); });
}
