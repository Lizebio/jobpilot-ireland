// Motor da busca no aparelho: carrega o índice do feed, busca (src/search-core.js), baixa só as descrições
// necessárias e calcula o encaixe com o perfil. Roda dentro do worker (search-worker.js) e, se o navegador
// não tiver worker de módulo, na própria página (search.js).
import { buildIndex, search, addDescription, isOneClick } from "./search-core.js";
import { shardOf, SHARDS } from "./feed.js";
import { heuristicMatch } from "./heuristic.js";
import { indexProfile } from "./jobtext.js";

export function createEngine(base) {
  let ix = null, feed = null, loading = null, latest = 0;
  const shards = new Map(), scoreCache = new Map();
  let profKey = "", P = null;

  async function load() {
    if (ix) return;
    loading ||= fetch(new URL("feed/index.json", base), { cache: "no-cache" })
      .then((r) => { if (!r.ok) throw new Error("feed indisponível"); return r.json(); })
      .then((d) => { feed = d; ix = buildIndex(d.jobs || []); })
      .finally(() => { loading = null; });
    await loading;
  }
  // Fatia de descrições. A versão do feed vai na URL: o service worker guarda cada versão sem prazo.
  function shard(n) {
    if (!shards.has(n)) {
      const p = fetch(new URL(`feed/d-${n}.json?v=${encodeURIComponent(feed?.updated_at || "")}`, base))
        .then((r) => (r.ok ? r.json() : null)).catch(() => null)
        .then((d) => { if (!d) shards.delete(n); else for (const [id, text] of Object.entries(d)) addDescription(ix, id, text); return d; });
      shards.set(n, p);
    }
    return shards.get(n);
  }
  // id → descrição completa (null quando não deu para baixar, por exemplo sem internet).
  async function describe(jobs) {
    const need = [...new Set(jobs.map((j) => shardOf(j.id)))];
    const got = new Map(await Promise.all(need.map(async (n) => [n, await shard(n)])));
    return new Map(jobs.map((j) => [j.id, got.get(shardOf(j.id))?.[j.id] ?? null]));
  }
  // Depois da primeira busca, baixa as outras descrições aos poucos (uma por vez), para a busca e o CV
  // funcionarem sem internet em qualquer vaga. Não baixa com economia de dados ligada nem em rede móvel lenta.
  let prefetching = false, allDone = false;
  const okToPrefetch = () => { const c = self.navigator?.connection; return !c?.saveData && c?.type !== "cellular" && !/(^|-)(2g|3g)$/.test(c?.effectiveType || ""); };
  async function downloadAll(force = false) {
    if (prefetching || !feed || allDone || (!force && !okToPrefetch())) return allDone ? SHARDS : 0;
    prefetching = true;
    let n = 0;
    try { for (let i = 0; i < SHARDS; i++) { if (await shard(i)) n++; } allDone = n === SHARDS; } finally { prefetching = false; }
    return n;
  }
  function setProfile(profile) {
    const key = profile ? JSON.stringify(profile) : "";
    if (key !== profKey) { profKey = key; P = profile ? indexProfile(profile) : null; scoreCache.clear(); }
  }
  function match(profile, j, description) {
    const k = `${j.id}|${description ? 1 : 0}`;
    if (!scoreCache.has(k)) scoreCache.set(k, heuristicMatch(profile, { ...j, description: description || j.snippet || "" }, { P }));
    return scoreCache.get(k);
  }
  const card = (j, m) => ({
    fid: j.id, title: j.title, company: j.company, location: j.location, url: j.url, posted_at: j.posted_at || null,
    sector: j.sector, remote: !!j.remote, oneclick: isOneClick(j), snippet: j.snippet || "", score: m ? Math.round(m.match_score) : null,
  });

  // msg: { op, id, q, opts, profile }. reply(dados) pode ser chamado duas vezes na busca rápida (resultado, depois as notas).
  async function handle(msg, reply) {
    if (msg.op === "reset") { ix = null; feed = null; allDone = false; shards.clear(); scoreCache.clear(); return reply({ ok: true }); }
    await load();
    if (msg.op === "download-all") return reply({ shards: await downloadAll(true) });
    if (!prefetching && !allDone) setTimeout(() => downloadAll().catch(() => {}), 4000).unref?.();
    if (msg.op === "prefetch") { const j = ix.docs.find((d) => d.j.id === msg.fid)?.j; if (j) await shard(shardOf(j.id)); return reply({ ok: true }); }
    if (msg.op === "info") return reply({ count: feed.count, companies: feed.companies, updated_at: feed.updated_at, oneclick: feed.oneclick || 0, auto: feed.auto || null });
    if (msg.op === "job") {
      const j = ix.docs.find((d) => d.j.id === msg.fid)?.j;
      if (!j) return reply({ job: null });
      const description = (await describe([j])).get(j.id);
      return reply({ job: { ...j, description: description ?? (j.snippet || ""), desc_partial: description == null } });
    }
    setProfile(msg.profile || null);
    const r = search(ix, msg.q, msg.opts || {});
    const base = { total: r.total, titleHits: r.titleHits, corrected: r.corrected, wide: r.wide, facets: r.facets, updated_at: feed.updated_at };
    if (msg.op === "full") {
      // Busca completa (a rota /api/search): descrições e encaixe de cada vaga, numa resposta só.
      const jobs = r.items.map((x) => x.j), hits = new Set(r.items.filter((x) => x.hit).map((x) => x.j.id)), desc = await describe(jobs);
      return reply({ ...base, jobs: jobs.map((j) => {
        const d = desc.get(j.id), m = msg.profile ? match(msg.profile, j, d) : null;
        return { ...j, description: d ?? (j.snippet || ""), desc_partial: d == null, match: m, title_hit: hits.has(j.id) };
      }) });
    }
    // Busca rápida (enquanto digita): responde já; as notas vêm depois, sem travar a tela.
    const id = (latest = msg.id);
    const cached = (j) => (msg.profile ? scoreCache.get(`${j.id}|1`) || null : null);
    reply({ ...base, jobs: r.items.map(({ j }) => card(j, cached(j))) });
    if (!msg.scores) return;
    const scores = {};
    const todo = msg.profile ? r.items.map((x) => x.j).filter((j) => !cached(j)) : [];
    const desc = todo.length ? await describe(todo) : new Map();
    for (const j of todo) {
      await new Promise((ok) => setTimeout(ok)); // deixa passar uma busca nova que chegou
      if (id !== latest) break; // a pessoa já digitou outra coisa
      scores[j.id] = Math.round(match(msg.profile, j, desc.get(j.id)).match_score);
    }
    reply({ scores }); // sempre responde, para a página não ficar esperando
  }
  return { handle };
}
