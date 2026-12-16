// Vagas direto das páginas de carreira das empresas (Greenhouse, Lever, Ashby).
// São APIs públicas feitas para isso: não precisam de chave e não violam termos de uso.
// Só ficam as vagas na Irlanda (ou remotas que aceitam a Irlanda/Europa).
// EMPLOYER_BOARDS troca a lista: "greenhouse:stripe,lever:empresa,ashby:empresa".

// Empresas com escritório na Irlanda que publicam vagas nessas plataformas.
export const DEFAULT_BOARDS = [
  // Conferidas em 16/12/2026 (workflow "Conferir páginas de carreira"): todas com vagas na Irlanda.
  "greenhouse:stripe", "greenhouse:intercom", "greenhouse:mongodb", "greenhouse:toast", "greenhouse:datadog", "greenhouse:elastic",
  "greenhouse:okta", "greenhouse:gitlab", "greenhouse:pinterest", "greenhouse:twilio", "greenhouse:tines", "greenhouse:hubspotjobs",
  "greenhouse:squarespace", "greenhouse:dropbox", "greenhouse:flipdish", "greenhouse:asana", "greenhouse:coinbase", "greenhouse:airbnb", "greenhouse:figma",
  "ashby:notion", "ashby:openai", "ashby:wayflyer", "ashby:vanta", "ashby:supabase", "ashby:workhuman", "ashby:docker",
];

const IE = /\b(ireland|irlanda|dublin|cork|galway|limerick|waterford|kilkenny|athlone|sligo|dundalk|drogheda|wexford|kildare|meath|wicklow|munster|leinster|connacht)\b|,\s*ie\b|\bIRL\b/i;
const EU_REMOTE = /remote.*(emea|europe|eu\b|ireland|uk\s*&\s*ireland|anywhere|worldwide)|(emea|europe).*remote/i;
export const inIreland = (loc = "", remote = false) => IE.test(loc) || (remote && EU_REMOTE.test(loc)) || EU_REMOTE.test(loc);

const decode = (s = "") => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const words = (q) => q.toLowerCase().split(/[^a-z0-9+#.]+/).filter((w) => w.length > 1);
// Casa a busca com o título (todas as palavras) ou, se for uma palavra só, também com a área.
function matches(q, title = "", extra = "") {
  const w = words(q); if (!w.length) return true;
  const t = title.toLowerCase(), e = (title + " " + extra).toLowerCase();
  return w.every((x) => t.includes(x)) || (w.length === 1 && e.includes(w[0]));
}
const pretty = (slug) => slug.replace(/jobs$/, "").replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export const parsers = {
  greenhouse: {
    url: (s) => `https://boards-api.greenhouse.io/v1/boards/${s}/jobs?content=true`,
    list: (d, s) => (d.jobs || []).map((j) => ({
      source: "boards", external_id: `gh:${s}:${j.id}`, title: j.title, company: j.company_name || pretty(s),
      location: j.location?.name || "", url: j.absolute_url, html: decode(j.content || ""),
      extra: (j.departments || []).map((x) => x.name).join(" "), posted_at: j.updated_at || null,
    })),
  },
  lever: {
    url: (s) => `https://api.lever.co/v0/postings/${s}?mode=json`,
    list: (d, s) => (Array.isArray(d) ? d : []).map((j) => ({
      source: "boards", external_id: `lv:${s}:${j.id}`, title: j.text, company: pretty(s),
      location: [j.categories?.location, ...(j.categories?.allLocations || [])].filter(Boolean).join(" / "), url: j.hostedUrl,
      text: [j.descriptionPlain, ...(j.lists || []).map((l) => `${l.text}\n${l.content}`), j.additionalPlain].filter(Boolean).join("\n\n"),
      extra: `${j.categories?.team || ""} ${j.categories?.department || ""}`, remote: j.workplaceType === "remote",
      posted_at: j.createdAt ? new Date(j.createdAt).toISOString() : null,
    })),
  },
  ashby: {
    url: (s) => `https://api.ashbyhq.com/posting-api/job-board/${s}`,
    list: (d, s) => (d.jobs || []).map((j) => ({
      source: "boards", external_id: `ab:${s}:${j.id || j.jobUrl}`, title: j.title, company: pretty(s),
      location: [j.location, ...(j.secondaryLocations || []).map((x) => x.location)].filter(Boolean).join(" / "), url: j.jobUrl || j.applyUrl,
      text: j.descriptionPlain || "", html: j.descriptionHtml || "", extra: `${j.department || ""} ${j.team || ""}`, remote: !!j.isRemote,
      posted_at: j.publishedAt || null,
    })),
  },
};

export function boardsFromEnv(env = process.env.EMPLOYER_BOARDS) {
  const raw = env ? env.split(",") : DEFAULT_BOARDS;
  return raw.map((x) => x.trim().split(":")).filter(([p, s]) => parsers[p] && /^[\w.-]+$/.test(s || ""));
}

// Cache de 30 min por empresa: várias buscas seguidas não batem de novo no site.
const cache = new Map();
async function fetchBoard(getJSON, platform, slug) {
  const key = `${platform}:${slug}`, hit = cache.get(key);
  if (hit && Date.now() - hit.at < 30 * 60e3) return hit.jobs;
  const jobs = parsers[platform].list(await getJSON(parsers[platform].url(slug)), slug);
  cache.set(key, { at: Date.now(), jobs });
  return jobs;
}

export function makeBoardsProvider({ getJSON, strip }) {
  return {
    id: "boards", label: "Páginas de carreira de empresas na Irlanda (Stripe, Intercom, Datadog…)", kind: "job",
    enabled: () => process.env.EMPLOYER_BOARDS !== "0",
    async search({ keywords, location }) {
      const boards = boardsFromEnv();
      const res = await Promise.allSettled(boards.map(([p, s]) => fetchBoard(getJSON, p, s)));
      if (res.every((r) => r.status === "rejected")) throw new Error("nenhuma página de carreira respondeu");
      const place = (location || "").toLowerCase().replace(/ireland|irlanda/g, "").trim();
      return res.flatMap((r) => (r.status === "fulfilled" ? r.value : []))
        .filter((j) => inIreland(j.location, j.remote) && matches(keywords, j.title, j.extra))
        .filter((j) => !place || place === "remote" || j.location.toLowerCase().includes(place) || /remote/i.test(j.location))
        .slice(0, 40)
        .map(({ html, text, extra, ...j }) => ({ ...j, description: (text || strip(html || "")).slice(0, 15000), remote: j.remote || /remote/i.test(j.location) }));
    },
  };
}
