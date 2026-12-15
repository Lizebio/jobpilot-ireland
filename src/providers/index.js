// Fontes de vagas. Cada provider: { id, label, kind, enabled(), search({keywords, location}) -> Job[] }
// Job = { source, external_id, title, company, location, url, apply_email, description, salary, remote, posted_at }
//
// Por que não "raspar o LinkedIn"? Os termos de uso do LinkedIn/Indeed proíbem scraping e
// candidatura automatizada, e contas são banidas por isso. Aqui usamos APIs oficiais/públicas e,
// para qualquer site (LinkedIn, IrishJobs, Jobs.ie, Indeed, Workday, Greenhouse...), a importação
// por link: o próprio usuário cola a URL e lemos o JobPosting (schema.org) da página.

const UA = "JobPilotIE/1.0 (+job search assistant)";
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
    const data = await getJSON(`https://ie.jooble.org/api/${process.env.JOOBLE_API_KEY}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ keywords, location: location || "Ireland", page: 1 }),
    });
    return (data.jobs || []).map((j) => ({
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

// Remotive: vagas remotas (API pública). Filtra as que aceitam Irlanda/Europa/worldwide.
const remotive = {
  id: "remotive", label: "Remotive (remoto Europa/Worldwide)", kind: "job",
  enabled: () => true,
  async search({ keywords }) {
    const data = await getJSON(`https://remotive.com/api/remote-jobs?search=${encodeURIComponent(keywords)}&limit=50`);
    return (data.jobs || [])
      .filter((j) => /ireland|europe|emea|worldwide|anywhere|uk|eu\b/i.test(j.candidate_required_location || "worldwide"))
      .map((j) => ({
        source: "remotive", external_id: String(j.id), title: j.title, company: j.company_name,
        location: `Remote (${j.candidate_required_location})`, url: j.url, description: strip(j.description),
        salary: j.salary || null, remote: true, posted_at: j.publication_date,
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
const demo = {
  id: "demo", label: "Vagas de exemplo (demo)", kind: "job",
  enabled: () => process.env.DEMO_JOBS !== "0",
  async search({ keywords }) {
    const k = keywords || "Software";
    const base = [
      ["Customer Support Specialist (Portuguese speaker)", "Fintech Dublin Ltd", "Dublin 2", "€32,000 - €36,000", "We are hiring a Portuguese-speaking Customer Support Specialist. Requirements: fluent English and Portuguese, Zendesk, CRM experience, excellent communication. Must have the right to work in Ireland (Stamp 4 or EU)."],
      [`${k} Developer`, "Cork Tech Solutions", "Cork (Hybrid)", "€55,000 - €70,000", `Join our team as a ${k} Developer. You will build REST APIs with Node.js and TypeScript, React front-end, PostgreSQL, Docker and AWS. Agile/Scrum. Visa sponsorship available via Critical Skills Employment Permit for the right candidate.`],
      ["Data Analyst", "Galway Medtech", "Galway", "€45,000", "Data Analyst with SQL, Python (pandas), Power BI and Excel. Stakeholder management and clear communication. Experience in healthcare a plus."],
      ["Barista / Front of House", "Grafton Coffee Co.", "Dublin 2", "€14.50/hour", "Experienced barista, food safety (HACCP), customer service, flexible hours. Students on Stamp 2 welcome (20h/week)."],
      ["Warehouse Operative", "Logistics Ireland", "Dublin 15", "€15/hour", "Warehouse picking/packing, manual handling certificate, forklift licence an advantage. Shift work."],
    ];
    return base.map(([title, company, location, salary, description], i) => ({
      source: "demo", external_id: `demo-${norm(k)}-${i}`, title, company, location, salary, description,
      url: "", remote: isRemote(location), posted_at: new Date(Date.now() - i * 86400000).toISOString(),
    }));
  },
};
const norm = (s) => s.toLowerCase().replace(/\W+/g, "-");

export const providers = [jooble, careerjet, remotive, freelancer, demo];

// ---------- Importar vaga por URL (qualquer site) ----------
export async function importFromUrl(url) {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new Error("URL inválida");
  if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[)/.test(u.hostname)) throw new Error("Endereço não permitido");
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 " + UA, Accept: "text/html" }, signal: AbortSignal.timeout(15000), redirect: "follow" });
  if (!res.ok) throw new Error(`O site respondeu ${res.status}. Cole a descrição manualmente.`);
  const html = (await res.text()).slice(0, 3_000_000);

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
