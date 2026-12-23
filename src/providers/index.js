import { demoJobs } from "../heuristic.js";
import { searchFeed, buildFeed, shardOf, pickApplyEmail } from "../feed.js";
import { safeGet } from "../safefetch.js";
// Fontes de vagas. Cada provider: { id, label, kind, enabled(), search({keywords, location}) -> Job[] }
// Job = { source, external_id, title, company, location, url, apply_email, description, salary, remote, posted_at }
//
// Por que não "raspar o LinkedIn"? Os termos de uso do LinkedIn/Indeed proíbem scraping e
// candidatura automatizada, e contas são banidas por isso. Aqui usamos APIs oficiais/públicas e,
// para qualquer site (LinkedIn, IrishJobs, Jobs.ie, Indeed, Workday, Greenhouse...), a importação
// por link: o próprio usuário cola a URL e lemos o JobPosting (schema.org) da página.

const UA = "StampWiseIE/1.0 (+job search assistant)";
const strip = (html = "") =>
  html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|li|div|h\d)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n\n").trim();
export { strip };

async function getJSON(url, opts = {}) {
  const res = await fetch(url, { ...opts, headers: { "User-Agent": UA, Accept: "application/json", ...(opts.headers || {}) }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`${new URL(url).host} respondeu ${res.status}`);
  return res.json();
}

const isRemote = (s) => /remote|remoto|hybrid|work from home|wfh/i.test(s || "");

// Jooble: agregador com cobertura forte na Irlanda (inclui IrishJobs, Jobs.ie etc). Chave grátis em jooble.org/api/about
const jooble = {
  id: "jooble", label: "Jooble Irlanda (agrega IrishJobs, Jobs.ie, etc.)", kind: "job",
  enabled: () => Boolean(process.env.JOOBLE_API_KEY),
  async search({ keywords, location }) {
    const pages = await Promise.allSettled([1, 2, 3].map((page) => getJSON(`https://ie.jooble.org/api/${process.env.JOOBLE_API_KEY}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ keywords, location: location || "Ireland", page }),
    })));
    if (pages.every((p) => p.status === "rejected")) throw pages[0].reason;
    const seen = new Set();
    return pages.flatMap((p) => (p.status === "fulfilled" ? p.value.jobs || [] : [])).filter((j) => !seen.has(j.id) && seen.add(j.id)).map((j) => ({
      source: "jooble", external_id: String(j.id), title: j.title, company: j.company, location: j.location,
      url: j.link, description: strip(j.snippet), salary: j.salary || null, remote: isRemote(`${j.location} ${j.type}`), posted_at: j.updated,
    }));
  },
};

// Adzuna não cobre a Irlanda; Careerjet cobre (locale en_IE). Requer affid de afiliado (grátis).
const careerjet = {
  id: "careerjet", label: "Careerjet Irlanda", kind: "job",
  enabled: () => Boolean(process.env.CAREERJET_AFFID),
  async search({ keywords, location }) {
    const q = new URLSearchParams({
      locale_code: "en_IE", keywords, location: location || "Ireland", affid: process.env.CAREERJET_AFFID,
      user_ip: "127.0.0.1", user_agent: UA, pagesize: "40", sort: "date",
    });
    const data = await getJSON(`http://public.api.careerjet.net/search?${q}`);
    return (data.jobs || []).map((j) => ({
      source: "careerjet", external_id: j.url, title: j.title, company: j.company, location: j.locations,
      url: j.url, description: strip(j.description), salary: j.salary || null, remote: isRemote(j.locations), posted_at: j.date,
    }));
  },
};

// Freelancer.com: endpoint público de projetos ativos.
const freelancer = {
  id: "freelancer", label: "Freelancer.com", kind: "freelance",
  enabled: () => true,
  async search({ keywords }) {
    const q = new URLSearchParams({ query: keywords, limit: "30", full_description: "true", job_details: "true", sort_field: "time_updated" });
    const data = await getJSON(`https://www.freelancer.com/api/projects/0.1/projects/active/?${q}`);
    return (data.result?.projects || []).map((p) => ({
      source: "freelancer", external_id: String(p.id), title: p.title, company: "Freelancer.com client",
      location: "Remote", url: `https://www.freelancer.com/projects/${p.seo_url}`,
      description: strip(p.description || p.preview_description),
      salary: p.budget ? `${p.currency?.code || ""} ${p.budget.minimum ?? ""}-${p.budget.maximum ?? ""} (${p.type})` : null,
      remote: true, posted_at: p.time_submitted ? new Date(p.time_submitted * 1000).toISOString() : null,
    }));
  },
};

// Demo: permite testar o fluxo inteiro sem chaves/rede.
// Desligada por padrão: só liga com DEMO_JOBS=1 (testes e demonstrações), e as vagas aparecem marcadas como exemplo.
const demo = {
  id: "demo", label: "Vagas de exemplo (fictícias)", kind: "job",
  enabled: () => process.env.DEMO_JOBS === "1",
  search: async ({ keywords }) => demoJobs(keywords),
};

// Vagas reais de empresas na Irlanda: o mesmo feed diário publicado com o site (scripts/fetch-jobs.mjs).
// FEED_URL aponta para a pasta do feed; se ela não responder, o servidor monta o feed direto das APIs.
const FEED_URL = () => (process.env.FEED_URL || "https://lizebio.github.io/jobpilot-ireland/feed").replace(/\/$/, "");
let feedCache = null, feedLoading = null;
async function loadFeed(get = getJSON) {
  if (feedCache && Date.now() - feedCache.at < 60 * 60e3) return feedCache;
  feedLoading ||= (async () => {
    try {
      const ix = await get(`${FEED_URL()}/index.json`);
      feedCache = { at: Date.now(), jobs: ix.jobs || [], updated_at: ix.updated_at, oneclick: ix.oneclick || 0, auto: ix.auto || null, shards: new Map(), remote: true };
    } catch {
      const f = await buildFeed(get, { details: false });
      feedCache = { at: Date.now(), jobs: f.jobs, updated_at: f.updated_at, shards: new Map(), remote: false };
    }
    return feedCache;
  })().finally(() => (feedLoading = null));
  return feedLoading;
}
async function withDescriptions(c, list, get = getJSON) {
  if (!c.remote) return list;
  const need = [...new Set(list.map((j) => shardOf(j.id)))].filter((n) => !c.shards.has(n));
  await Promise.all(need.map(async (n) => c.shards.set(n, await get(`${FEED_URL()}/d-${n}.json`).catch(() => ({})))));
  return list.map((j) => ({ ...j, description: c.shards.get(shardOf(j.id))?.[j.id] || j.snippet || "" }));
}
export function makeFeedProvider(get = getJSON) {
  return {
    id: "feed", label: "Vagas reais de empresas na Irlanda (atualizadas todo dia)", kind: "job",
    enabled: () => process.env.FEED !== "0",
    async search({ keywords, location }) {
      const c = await loadFeed(get);
      let list = searchFeed(c.jobs, { keywords, location, limit: 40 });
      if (list.length < 5 && location) list = searchFeed(c.jobs, { keywords, limit: 40 }); // pouca coisa na cidade: toda a Irlanda
      return (await withDescriptions(c, list, get)).map((j) => ({
        source: "feed", external_id: j.id, title: j.title, company: j.company, location: j.location, url: j.url,
        apply_email: j.apply_email || pickApplyEmail(j.description || "", j.url), description: j.description || "",
        remote: !!j.remote, posted_at: j.posted_at || null,
        apply: j.ats ? { ats: j.ats, oc: j.oc || null, lvl: j.lvl || null, need: j.need || [], mm: !!j.mm } : null,
      }));
    },
  };
}
export const feedJobs = async () => (await loadFeed()).jobs;
export const feedInfo = async () => { try { const c = await loadFeed(); return { count: c.jobs.length, updated_at: c.updated_at, oneclick: c.oneclick || 0, auto: c.auto || null }; } catch { return null; } };
const feed = makeFeedProvider();

// JOB_SOURCES: liga só as fontes listadas (ex.: "feed,jooble"). Vazio = todas.
const only = (process.env.JOB_SOURCES || "").split(",").map((x) => x.trim()).filter(Boolean);
export const providers = [feed, jooble, careerjet, freelancer, demo].map((p) =>
  only.length ? { ...p, enabled: () => only.includes(p.id) && p.enabled() } : p);

// ---------- Importar vaga por URL (qualquer site) ----------
const userErr = (m) => Object.assign(new Error(m), { status: 422 });
export async function importFromUrl(url) {
  let u;
  try { u = new URL(url); } catch { throw userErr("URL inválida"); }
  if (!/^https?:$/.test(u.protocol)) throw userErr("URL inválida");
  // safeGet confere o IP de cada salto na hora de conectar (sem rede interna) e corta o corpo em 3 MB.
  const res = await safeGet(url, { headers: { "User-Agent": "Mozilla/5.0 " + UA, Accept: "text/html" }, timeoutMs: 15000, maxBytes: 3_000_000 })
    .catch((e) => { throw userErr(e.code === "EBLOCKED" ? "Endereço não permitido" : "Não consegui abrir esse link. Cole a descrição manualmente."); });
  if (!res.ok) throw userErr(`O site respondeu ${res.status}. Cole a descrição manualmente.`);
  const html = res.text;

  const posting = findJobPosting(html);
  if (posting) {
    const loc = [].concat(posting.jobLocation || []).map((l) => l?.address ? [l.address.addressLocality, l.address.addressRegion, l.address.addressCountry?.name || l.address.addressCountry].filter(Boolean).join(", ") : "").filter(Boolean).join(" / ");
    const sal = posting.baseSalary?.value;
    return {
      source: "link", external_id: url, url,
      title: strip(posting.title || ""), company: posting.hiringOrganization?.name || u.hostname,
      location: loc || (posting.jobLocationType === "TELECOMMUTE" ? "Remote" : ""),
      description: strip(posting.description || ""),
      salary: sal ? `${posting.baseSalary.currency || ""} ${sal.value ?? sal.minValue ?? ""}${sal.maxValue ? "-" + sal.maxValue : ""} ${sal.unitText || ""}`.trim() : null,
      remote: posting.jobLocationType === "TELECOMMUTE" || isRemote(loc), posted_at: posting.datePosted || null,
    };
  }
  const title = strip((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || u.hostname);
  const main = (html.match(/<main[\s\S]*?<\/main>/i) || html.match(/<body[\s\S]*?<\/body>/i) || [html])[0];
  return { source: "link", external_id: url, url, title, company: u.hostname.replace(/^www\./, ""), location: "", description: strip(main).slice(0, 15000), remote: false };
}

function findJobPosting(html) {
  const blocks = [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  for (const b of blocks) {
    try {
      const stack = [JSON.parse(b.trim())];
      while (stack.length) {
        const n = stack.pop();
        if (!n || typeof n !== "object") continue;
        if ([].concat(n["@type"]).includes("JobPosting")) return n;
        stack.push(...(Array.isArray(n) ? n : Object.values(n)));
      }
    } catch { /* JSON-LD inválido: ignora */ }
  }
  return null;
}
