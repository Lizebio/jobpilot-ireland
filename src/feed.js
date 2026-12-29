// Feed de vagas reais na Irlanda, montado a partir das APIs públicas oficiais dos sistemas
// de recrutamento das empresas (Greenhouse, Lever, Ashby, SmartRecruiters, Workable). São APIs feitas
// para divulgar vagas: não precisam de chave e não violam termos de uso.
//
// Puro (sem dependências): roda no robô diário do GitHub (scripts/fetch-jobs.mjs), no servidor
// e no navegador (busca na versão GitHub Pages).

// [plataforma, identificador, nome exibido]. Conferidas em 22/12/2026: todas com vagas na Irlanda.
export const COMPANIES = [
  // Varejo, alimentação, hotelaria, logística, indústria, segurança
  ["smartrecruiters", "Aramark", "Aramark"], ["smartrecruiters", "Primark", "Primark / Penneys"],
  ["smartrecruiters", "AbbVie", "AbbVie"], ["smartrecruiters", "JYSK", "JYSK"], ["smartrecruiters", "Securitas", "Securitas"],
  ["smartrecruiters", "MotelOne", "Motel One"], ["smartrecruiters", "HMGroup", "H&M"], ["smartrecruiters", "Version1", "Version 1"],
  // Atendimento, vendas, operações e tecnologia
  ["greenhouse", "stripe", "Stripe"], ["greenhouse", "mongodb", "MongoDB"], ["greenhouse", "intercom", "Intercom"],
  ["greenhouse", "toast", "Toast"], ["greenhouse", "datadog", "Datadog"], ["greenhouse", "sumup", "SumUp"],
  ["greenhouse", "okta", "Okta"], ["greenhouse", "elastic", "Elastic"], ["greenhouse", "twilio", "Twilio"],
  ["greenhouse", "gitlab", "GitLab"], ["greenhouse", "tines", "Tines"], ["greenhouse", "pinterest", "Pinterest"],
  ["greenhouse", "monzo", "Monzo"], ["greenhouse", "squarespace", "Squarespace"], ["greenhouse", "flipdish", "Flipdish"],
  ["greenhouse", "hellofresh", "HelloFresh"], ["greenhouse", "dropbox", "Dropbox"], ["greenhouse", "coinbase", "Coinbase"],
  ["greenhouse", "airbnb", "Airbnb"], ["greenhouse", "qualtrics", "Qualtrics"], ["greenhouse", "asana", "Asana"],
  ["greenhouse", "greenhouse", "Greenhouse"], ["greenhouse", "reddit", "Reddit"], ["greenhouse", "databricks", "Databricks"],
  ["greenhouse", "nearform", "NearForm"], ["greenhouse", "hubspotjobs", "HubSpot"], ["greenhouse", "esw", "ESW"],
  ["greenhouse", "figma", "Figma"], ["greenhouse", "contentful", "Contentful"], ["greenhouse", "lyft", "Lyft"],
  ["greenhouse", "newrelic", "New Relic"],
  ["ashby", "notion", "Notion"], ["ashby", "n8n", "n8n"], ["ashby", "openai", "OpenAI"], ["ashby", "perplexity", "Perplexity"],
  ["ashby", "vanta", "Vanta"], ["ashby", "elevenlabs", "ElevenLabs"], ["ashby", "wayflyer", "Wayflyer"],
  ["ashby", "workhuman", "Workhuman"], ["ashby", "oyster", "Oyster"], ["ashby", "docker", "Docker"],
  ["ashby", "synthesia", "Synthesia"], ["ashby", "clickhouse", "ClickHouse"],
  ["lever", "matchgroup", "Match Group"], ["lever", "rws", "RWS"],
];

const IE = /\b(ireland|irlanda|éire|dublin|cork|galway|limerick|waterford|kilkenny|athlone|sligo|dundalk|drogheda|wexford|kildare|meath|wicklow|letterkenny|ennis|tralee|naas|swords|navan|carlow|mullingar|shannon|tullamore|portlaoise|castlebar|clonmel|bray|maynooth|leixlip|blanchardstown|sandyford|tallaght|donegal|kerry|killarney|mayo|offaly|laois|louth|cavan|monaghan|roscommon|westmeath|longford|leitrim|tipperary|nenagh|clonee|co\.? clare|county clare)\b|,\s*ie\b/i;
const IE_CODE = /\bIE\b|\bIRL\b/;
// Irlanda do Norte é Reino Unido: o direito de trabalhar é outro (Stamp irlandês não vale lá).
const NI = /\b(northern ireland|n\.? ?ireland|belfast|derry|londonderry|newry|lisburn|antrim|armagh|banbridge|newtownabbey|craigavon|portadown|omagh|enniskillen|coleraine|ballymena|carrickfergus|dungannon|strabane|larne|magherafelt|cookstown|limavady|downpatrick|county down|co\.? down|county tyrone|co\.? tyrone|county fermanagh)\b/gi;
// Dublin (Ohio, Califórnia, Geórgia…), Waterford (Michigan), Cork… nos Estados Unidos.
const US = /,\s*(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)\b(?!\.)|\bUS-[A-Z]{2}\b/;
const US_WORD = /\b(ohio|california|georgia|virginia|pennsylvania|texas|michigan|maryland|new hampshire|new jersey|connecticut|maine|indiana|florida|illinois|tennessee|massachusetts|minnesota|missouri|ontario|canada|united states|usa|u\.s\.a?\.?)(?![a-z])/i;
// Cada pedaço do local conta sozinho ("Dublin, Ireland / Belfast, UK" tem vaga em Dublin).
export const inIreland = (loc = "") => String(loc).split(/\s*(?:[;|\/\n•]|\bor\b)\s*/i).some((seg) => {
  if (!seg || US.test(seg) || US_WORD.test(seg)) return false;
  const rest = seg.replace(NI, " ");
  return IE.test(rest) || IE_CODE.test(rest);
});

const ENT = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', ndash: "–", mdash: "—", hellip: "…", euro: "€", pound: "£", bull: "•" };
export const strip = (html = "") =>
  String(html).replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|li|div|h\d|tr)>/gi, "\n").replace(/<li[^>]*>/gi, "• ").replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, e) => ENT[e.toLowerCase()] ?? m)
    .replace(/[ \t\u00a0]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
const decode = (s = "") => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

// ---------- Leitura de cada plataforma ----------
export const PLATFORMS = {
  greenhouse: {
    list: async (get, s, name) => (await get(`https://boards-api.greenhouse.io/v1/boards/${s}/jobs?content=true`)).jobs?.map((j) => ({
      id: `gh-${s}-${j.id}`, title: j.title, company: name, location: j.location?.name || "", url: j.absolute_url,
      description: strip(decode(j.content || "")), posted_at: j.first_published || j.updated_at || null, ats: "greenhouse", // updated_at muda a cada edição: a vaga de 2 anos parecia nova
    })) || [],
  },
  lever: {
    list: async (get, s, name) => {
      const d = await get(`https://api.lever.co/v0/postings/${s}?mode=json`);
      return (Array.isArray(d) ? d : []).map((j) => ({
        id: `lv-${s}-${j.id}`, title: j.text, company: name,
        location: [j.categories?.location, ...(j.categories?.allLocations || [])].filter(Boolean).join(" / "), url: j.hostedUrl,
        description: [j.descriptionPlain, ...(j.lists || []).map((l) => `${l.text}\n${strip(l.content)}`), j.additionalPlain].filter(Boolean).join("\n\n"),
        remote: j.workplaceType === "remote", posted_at: j.createdAt ? new Date(j.createdAt).toISOString() : null, ats: "lever",
      }));
    },
  },
  ashby: {
    list: async (get, s, name) => (await get(`https://api.ashbyhq.com/posting-api/job-board/${s}`)).jobs?.map((j) => ({
      id: `ab-${s}-${j.id}`, title: j.title, company: name,
      location: [j.location, ...(j.secondaryLocations || []).map((x) => x.location)].filter(Boolean).join(" / "), url: j.jobUrl || j.applyUrl,
      description: j.descriptionPlain || strip(j.descriptionHtml || ""), remote: !!j.isRemote, posted_at: j.publishedAt || null, ats: "ashby",
    })) || [],
  },
  workable: {
    // Widget público (o mesmo que os sites das empresas usam para listar vagas). Só vagas com local na Irlanda.
    list: async (get, s, name) => {
      const d = await get(`https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(s)}?details=true`);
      return (d?.jobs || []).filter((j) => j.shortcode).map((j) => {
        const locs = [[j.city, j.state, j.country].filter(Boolean).join(", "), ...(j.locations || []).filter((l) => !l.hidden).map((l) => [l.city, l.region, l.country].filter(Boolean).join(", "))];
        return {
          id: `wk-${s}-${j.shortcode}`, title: j.title, company: name || d.name || s, location: [...new Set(locs.filter(Boolean))].join(" / "),
          url: `https://apply.workable.com/${s}/j/${j.shortcode}/`, description: strip(decode(j.description || "")),
          remote: !!j.telecommuting, posted_at: j.published_on || j.created_at || null, ats: "workable",
        };
      });
    },
  },
  smartrecruiters: {
    // A lista não traz a descrição: busca o detalhe de cada vaga na Irlanda (só no robô diário).
    list: async (get, s, name, { details = true, pool = (fns) => Promise.all(fns.map((f) => f())) } = {}) => {
      const items = [];
      for (let offset = 0; offset < 1000; offset += 100) {
        const d = await get(`https://api.smartrecruiters.com/v1/companies/${s}/postings?country=ie&limit=100&offset=${offset}`);
        items.push(...(d.content || []));
        if (!d.content?.length || items.length >= (d.totalFound || 0)) break;
      }
      const loc = (j) => [j.location?.city, j.location?.region, "Ireland"].filter(Boolean).join(", ");
      return pool(items.map((j) => async () => {
        let description = "", url = `https://jobs.smartrecruiters.com/${s}/${j.id}`;
        if (details) {
          try {
            const d = await get(`https://api.smartrecruiters.com/v1/companies/${s}/postings/${j.id}`);
            const sec = d.jobAd?.sections || {};
            description = ["jobDescription", "qualifications", "additionalInformation", "companyDescription"]
              .map((k) => sec[k]?.text ? `${sec[k].title || ""}\n${strip(sec[k].text)}` : "").filter(Boolean).join("\n\n");
            url = d.postingUrl || url;
          } catch { /* sem detalhe: fica o título e o link */ }
        }
        return {
          id: `sr-${s}-${j.id}`, title: j.name, company: srEmployer(j, name), location: loc(j), url, description,
          remote: !!j.location?.remote, posted_at: j.releasedDate || null, ats: "smartrecruiters",
        };
      }));
    },
  },
};

// Nome de quem contrata no SmartRecruiters: a conta pode ser um grupo (Relais & Châteaux, WSH, Accor) e o hotel
// ou a marca vem num campo próprio. "Cashel Palace" na carta, não "Relais & Châteaux".
const GENERIC_BRAND = /^(ireland|irl|roi|uk|uk ?& ?ireland|northern[- ]?europe|europe|emea|global|international|corporate|head office)$/i;
export function srEmployer(j = {}, name = "") {
  const cf = j.customField || [];
  const clean = (v) => {
    v = String(v || "").replace(/\^\d+$/, "").replace(/\s+(IRL|ROI|IE|Ireland)$/i, "").trim();
    if (v.length < 2 || GENERIC_BRAND.test(v)) return null;
    return v === v.toUpperCase() && v.length > 4 ? v.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (m) => m.toUpperCase()) : v;
  };
  const hotel = clean(cf.find((f) => /^hotel\b/i.test(f.fieldLabel || ""))?.valueLabel);
  const brand = clean(cf.find((f) => /^brands?$/i.test(f.fieldLabel || ""))?.valueLabel);
  const pick = hotel || brand;
  // A marca é a própria conta ("Primark" em "Primark / Penneys"): fica o nome que já usamos.
  return !pick || String(name).toLowerCase().includes(pick.toLowerCase()) ? name || j.company?.name || "" : pick;
}

// ---------- Limpeza: o que não é vaga para quem mora na Irlanda ----------
// Remoto só vale se todos os pedaços do local forem remoto/região (Europa, EMEA, mundo) ou Reino Unido.
// "India / Remote - Europe" (vaga na Índia que também aceita remoto) fica de fora.
const REGION_SEG = /\b(remote|emea|europe|european union|eu|worldwide|anywhere|global)\b/i;
export const remoteEurope = (loc = "") => {
  const l = String(loc);
  if (!/\bremote\b.*\b(emea|europe|eu)\b|\b(emea|europe|eu)\b.*\bremote\b/i.test(l)) return false;
  return l.split(/\s*[;|\/\n•]\s*/).filter(Boolean).every((seg) => REGION_SEG.test(seg) || /^(uk|united kingdom|england|scotland|wales)\b/i.test(seg));
};
// Banco de talentos, "mande seu CV": não é uma vaga aberta.
export const TALENT_POOL = /\b(register (your )?(interest|c\.?v\.?)|speculative|expression of interest|talent (pool|community|network)|general application|open application|future opportunit(y|ies)|cv drop)\b/i;
// Outro idioma pedido no título. Português não entra: é a língua de quem usa o StampWise.
const LANGS = "german|french|spanish|italian|dutch|flemish|mandarin|cantonese|chinese|japanese|korean|polish|swedish|danish|norwegian|finnish|nordic|arabic|turkish|hebrew|russian|ukrainian|greek|czech|slovak|hungarian|romanian|bulgarian|croatian|serbian|albanian|slovenian|lithuanian|latvian|estonian|hindi|thai|vietnamese|indonesian|malay|tagalog|belarusian|icelandic";
const OTHER_LANG = new RegExp(`\\b(${LANGS})[ -]?(speaking|speaker|native|fluent|language)|\\b(native|fluent)( in)? (${LANGS})\\b|\\blinguists?\\b|\\b(to|into) (${LANGS})\\b|\\b(${LANGS}) (translator|interpreter|reviewer|linguist|market)\\b|\\b(DACH|Nordics|Benelux)\\b`, "i");
export const otherLanguage = (title = "") => OTHER_LANG.test(title) && !/portuguese|brazil/i.test(title);
export const MAX_AGE_DAYS = 365;

// ---------- Área (para filtros e busca em português) ----------
export const SECTORS = [
  ["hospitality", "Hotelaria e alimentação", /\b(cabin crew|flight attendant|chef|cook|kitchen|porter|barista|caf[eé]|catering|waiter|waitress|bartender|bar staff|front of house|food|restaurant|hotel|housekeep|room attendant|reception(ist)?|night audit|concierge|deli|baker|butcher|pastry|hospitality|events?)/i],
  ["cleaning", "Limpeza", /\b(clean(ing|er)?|janitor|housekeeping|hygiene|domestic)/i],
  ["retail", "Varejo e lojas", /\b(retail|store|shop|sales (assistant|associate|advisor|colleague)|cashier|merchandis|visual|stock|replenish|customer assistant|team member|stylist)/i],
  ["logistics", "Logística e armazém", /\b(warehouse|logistic|operative|picker|packer|forklift|driver|delivery|courier|supply chain|inventory|distribution|transport|fleet|despatch|dispatch)/i],
  ["care", "Saúde e cuidados", /\b(care (assistant|worker)|carer|healthcare|nurse|nursing|clinical|clinician|registrar|psycholog|physiotherap|radiograph|midwi|doctor|\bgp\b|pharma(cist|cy)|medical|dental|therapist|support worker|childcare|creche)/i],
  ["manufacturing", "Indústria e produção", /\b(operator|production|manufactur|technician|maintenance|quality (control|assurance)|process|machin|assembly|plant|validation|packaging|engineer(ing)? technician)/i],
  ["construction", "Construção e obras", /\b(construction|quantity surveyor|surveyor|site (engineer|manager|supervisor)|civil engineer|structural engineer|estimator|labourer|carpenter|electrician|plumber|scaffold|bim\b|mep\b|building services)/i],
  ["security", "Segurança", /\b(security (officer|guard)|security$|guard|steward|patrol)/i],
  ["support", "Atendimento ao cliente", /\b(customer (support|service|success|care|experience|operations)|support (specialist|associate|agent|representative)|contact cent|call cent|client (service|support)|help ?desk|service desk|account (coordinator|associate))/i],
  ["sales", "Vendas", /\b(sales|account (executive|manager)|business development|sdr|bdr|partnerships?)/i],
  ["office", "Escritório e administração", /\b(admin|administrator|administrative|office|assistant|coordinator|secretary|receptionist|data entry|clerk|executive assistant|personal assistant|payroll|hr |human resources|recruit(er|ment)|talent)/i],
  ["finance", "Finanças", /\b(financ|account(ant|ing|s payable|s receivable)|audit|tax|treasury|controller|billing|credit|risk|compliance|analyst)/i],
  ["marketing", "Marketing e design", /\b(marketing|brand|content|social media|seo|design(er)?|copywriter|creative|communications|pr )/i],
  ["tech", "Tecnologia", /\b(software|developer|engineer|devops|sre|data|cloud|security engineer|it |frontend|backend|full ?stack|qa|test|architect|machine learning|ai |product manager|platform)/i],
  ["management", "Gestão e estratégia", /\b(manager|director|head of|lead\b|leader|strategy|strategist|program(me)? manager|people (partner|consultant)|legal|counsel|interns?\b|internship|operations)/i],
];
export const sectorOf = (title = "") => (SECTORS.find(([, , re]) => re.test(title)) || ["other"])[0];
export const SECTOR_LABEL = Object.fromEntries([...SECTORS.map(([k, l]) => [k, l]), ["other", "Outras"]]);

// Português (e jeitos comuns de escrever) → termos em inglês usados nos anúncios.
const SYN = [
  [/gar[çc]o[nm]|garçonete|atendente de mesa|waiter|waitress|server/, ["waiter", "waitress", "front of house", "food and beverage", "restaurant", "floor staff"], "hospitality"],
  [/cozinh|kitchen|chef|cook|cozinheir/, ["chef", "commis", "cook", "kitchen", "porter", "catering", "food"], "hospitality"],
  [/barista|caf[eé]|coffee/, ["barista", "cafe", "café", "coffee", "catering assistant"], "hospitality"],
  [/limpez|faxin|clean|housekeep|camareir/, ["cleaning", "cleaner", "housekeeping", "room attendant", "hygiene"], "cleaning"],
  [/armaz[eé]m|estoqu|warehouse|log[ií]stic|empilhadeira|forklift|picking|packing/, ["warehouse", "logistics", "operative", "picker", "packer", "forklift", "stock", "replenishment", "distribution"], "logistics"],
  [/motorista|entregador|driver|delivery|courier/, ["driver", "delivery", "courier"], "logistics"],
  [/atendimento|atendente|customer|suporte|support|call cent|sac/, ["customer", "support", "service", "contact centre", "client", "experience"], "support"],
  [/vend|sales|vendedor|loja|retail|varejo|caixa|cashier/, ["sales", "retail", "store", "shop", "sales assistant", "cashier", "customer assistant"], "retail sales"],
  [/recep[çc]|receptionist|front desk|hotel/, ["receptionist", "front desk", "front office", "hotel", "guest", "concierge", "night audit"], "hospitality office"],
  [/administra|escrit[oó]rio|admin|office|assistente|secret[aá]ri/, ["admin", "administrator", "office", "assistant", "coordinator", "data entry"], "office"],
  [/seguran[çc]|vigilante|security|guard/, ["security", "officer", "guard", "steward"], "security"],
  [/cuidad|enfermag|enfermeir|care|healthcare|nurse|sa[uú]de/, ["care", "carer", "healthcare", "nurse", "support worker"], "care"],
  [/bab[aá]|childcare|creche|nanny/, ["childcare", "creche", "nanny", "early years"], "care"],
  [/f[aá]brica|produ[çc][aã]o|operador|manufactur|production|operator/, ["operator", "production", "manufacturing", "process", "packaging", "technician"], "manufacturing"],
  [/desenvolvedor|programador|developer|software|engineer|engenheir|ti\b|\bit\b/, ["software", "developer", "engineer", "data", "devops", "cloud", "it"], "tech"],
  [/marketing|design|social media|conte[uú]do/, ["marketing", "design", "content", "brand", "social"], "marketing"],
  [/finan[çc]|contab|account|financ|analista/, ["finance", "accountant", "accounts", "analyst", "payroll", "billing"], "finance"],
  [/rh|recursos humanos|recrut|hr\b|recruit|talent/, ["hr", "recruiter", "talent", "people"], "office management"],
];
const lower = (s) => (s || "").toLowerCase();
const tokens = (q) => lower(q).normalize("NFC").split(/[^a-z0-9à-ú+#.]+/).filter((w) => w.length > 1 && !["de", "da", "do", "em", "para", "and", "the", "of", "in", "na", "no"].includes(w));

export function expandQuery(q) {
  const ql = lower(q), terms = new Set(tokens(q)), sectors = new Set();
  for (const [re, add, sec = ""] of SYN) if (re.test(ql)) { add.forEach((t) => terms.add(t)); sec.split(" ").filter(Boolean).forEach((x) => sectors.add(x)); }
  return Object.assign([...terms], { sectors });
}
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Busca no índice: título vale mais; descrição curta e área ajudam; vagas novas sobem.
export function searchFeed(jobs, { keywords = "", location = "", sector = "", limit = 40 } = {}) {
  const terms = expandQuery(keywords);
  const place = lower(location).replace(/ireland|irlanda|county|co\.?/g, "").trim();
  const now = Date.now();
  return jobs
    .filter((j) => !sector || j.sector === sector)
    .filter((j) => !place || place === "remote" ? (!place || j.remote || /remote/i.test(j.location)) : lower(j.location).includes(place) || /remote|anywhere in ireland/i.test(j.location))
    .map((j) => {
      const t = lower(j.title), x = lower(`${j.snippet || ""} ${j.description || ""}`);
      let s = 0;
      // palavra inteira (aceita plural): "server" não casa com "Serverless"
      for (const w of terms) { if (new RegExp(`(^|[^a-z])${esc(w)}(e?s)?([^a-z]|$)`).test(t)) s += 10; else if (x.includes(w)) s += 1; }
      if (s >= 9 && terms.sectors.size) s += terms.sectors.has(j.sector) ? 8 : -7;
      if (!terms.length) s = 1;
      const age = j.posted_at ? (now - new Date(j.posted_at)) / 864e5 : 60;
      return { j, s: s + Math.max(0, 3 - age / 10) * (s > 0 ? 1 : 0) };
    })
    .filter((x) => x.s >= (terms.length ? 9 : 0))
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.j);
}

// ---------- Formulários de candidatura (envio em 1 clique) ----------
// Lê as perguntas de cada vaga Greenhouse pela API pública e marca o que sai em 1 clique.
// Guarda no próprio job: oc ("form" | null), lvl, need (respostas prontas usadas), mm (vaga para quem está fora da Irlanda)
// As perguntas em si o app lê ao vivo na hora de enviar (a API do Greenhouse aceita chamadas do navegador).
// Workable: o formulário (api/v1/jobs/<shortcode>/form) não aceita chamadas do navegador do app, então o robô guarda
// a especificação compacta em feed.forms[id] (vai para as fatias f-<n>.json) e o app usa a do dia.
export async function addForms(feed, get, { concurrency = 6, log = () => {}, ghSpec, classifySpec, wkSpec, wkConcurrency = 2, wkGapMs = 400 } = {}) {
  if (wkSpec) {
    const wk = feed.jobs.filter((j) => j.ats === "workable");
    feed.forms = feed.forms || {};
    let k = 0, wok = 0, wfail = 0;
    await Promise.all(Array.from({ length: wkConcurrency }, async () => {
      while (k < wk.length) {
        const j = wk[k++];
        const m = j.id.match(/^wk-(.+)-([A-Z0-9]+)$/i);
        if (!m) continue;
        try {
          if (wkGapMs) await new Promise((r) => setTimeout(r, wkGapMs));
          const spec = wkSpec(await get(`https://apply.workable.com/api/v1/jobs/${m[2]}/form`), { account: m[1], shortcode: m[2] });
          const c = classifySpec(spec);
          Object.assign(j, { oc: c.mm || j.mm ? null : c.oc, lvl: c.lvl, need: c.need, mm: c.mm || j.mm || undefined });
          if (c.oc) feed.forms[j.id] = spec;
          wok++;
        } catch { wfail++; }
      }
    }));
    log(`formulários Workable lidos: ${wok} (falhas: ${wfail}); 1 clique: ${wk.filter((j) => j.oc).length}`);
  }
  const gh = feed.jobs.filter((j) => j.ats === "greenhouse");
  let i = 0, ok = 0, fail = 0;
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (i < gh.length) {
      const j = gh[i++];
      const m = j.id.match(/^gh-(.+)-(\d+)$/);
      if (!m) continue;
      try {
        const data = await get(`https://boards-api.greenhouse.io/v1/boards/${m[1]}/jobs/${m[2]}?questions=true`);
        const spec = ghSpec(data, { board: m[1], id: m[2] });
        const c = classifySpec(spec);
        Object.assign(j, { oc: c.mm || j.mm ? null : c.oc, lvl: c.lvl, need: c.need, mm: c.mm || j.mm || undefined });
        ok++;
      } catch { fail++; }
    }
  }));
  // SmartRecruiters e Ashby: a extensão preenche pelo perfil e a pessoa confere e clica em Enviar (nunca envia sozinha).
  // Ashby: o mesmo modo (preenchida, a pessoa envia). Não lemos os formulários reais daqui; envio sozinho só depois de um piloto de verdade.
  for (const j of feed.jobs) if ((j.ats === "smartrecruiters" || (j.ats === "ashby" && /^https:\/\/jobs\.ashbyhq\.com\//.test(j.url || ""))) && !j.mm) j.oc ??= "assist";
  for (const j of feed.jobs) if (j.apply_email) j.oc ??= "email";
  log(`formulários lidos: ${ok} (falhas: ${fail}); 1 clique: ${feed.jobs.filter((j) => j.oc).length}`);
  return feed;
}

// ---------- Montagem do feed (robô diário e servidor) ----------
// get(url) -> JSON. Devolve { updated_at, jobs, failures }.
export async function buildFeed(get, { companies = COMPANIES, details = true, concurrency = 8, wkGapMs = 1500, log = () => {}, now = Date.now() } = {}) {
  const pool = async (fns) => {
    const out = new Array(fns.length); let i = 0;
    await Promise.all(Array.from({ length: Math.min(concurrency, fns.length) }, async () => { while (i < fns.length) { const k = i++; out[k] = await fns[k](); } }));
    return out;
  };
  const failures = [], jobs = [];
  const one = async ([p, s, name]) => {
    try {
      const list = (await PLATFORMS[p].list(get, s, name, { details, pool })).filter((j) => inIreland(j.location) || remoteEurope(j.location));
      jobs.push(...list); log(`${p}:${s} ${list.length}`);
    } catch (e) { failures.push(`${name}: ${e.message}`); log(`FALHOU ${p}:${s} ${e.message}`); }
  };
  // O Workable limita chamadas seguidas (HTTP 429): uma empresa de cada vez, com intervalo, em paralelo com as outras plataformas.
  const wk = companies.filter(([p]) => p === "workable");
  await Promise.all([
    pool(companies.filter(([p]) => p !== "workable").map((c) => () => one(c))),
    (async () => { for (const c of wk) { await one(c); if (wkGapMs) await new Promise((r) => setTimeout(r, wkGapMs)); } })(),
  ]);
  const seen = new Set(), dropped = { old: 0, pool: 0, same: 0 };
  const tooOld = (j) => { const t = Date.parse(j.posted_at || ""); return Number.isFinite(t) && now - t > MAX_AGE_DAYS * 864e5; };
  const clean = jobs.filter((j) => j.title && j.url && !seen.has(j.id) && seen.add(j.id))
    .filter((j) => (tooOld(j) ? (dropped.old++, false) : TALENT_POOL.test(j.title) ? (dropped.pool++, false) : true))
    .map((j) => ({
      ...j, title: j.title.trim(), description: (j.description || "").slice(0, 8000), remote: !!j.remote || /remote/i.test(j.location),
      sector: sectorOf(j.title), apply_email: pickApplyEmail(j.description || "", j.url), ...(otherLanguage(j.title) ? { mm: true } : {}),
    }));
  clean.sort((a, b) => String(b.posted_at || "").localeCompare(String(a.posted_at || "")));
  // Repetidas: mesma empresa, cargo e local. Texto igual = a mesma vaga duas vezes (fica uma).
  // Texto diferente = outro posto (ex.: Aramark em vários clientes em Dublin): ficam todas, com "same" = quantas são.
  const groups = new Map(), out = [];
  for (const j of clean) {
    const k = `${j.company}|${j.title}|${j.location}`.toLowerCase().replace(/\s+/g, " ");
    const g = groups.get(k) || []; groups.set(k, g);
    if (g.some((x) => x.description === j.description)) { dropped.same++; continue; }
    g.push(j); out.push(j);
  }
  for (const g of groups.values()) if (g.length > 1) g.forEach((j) => (j.same = g.length));
  log(`limpeza: ${dropped.old} com mais de ${MAX_AGE_DAYS} dias, ${dropped.pool} de banco de talentos, ${dropped.same} repetidas; ${out.filter((j) => j.mm).length} pedem outro idioma`);
  return { updated_at: new Date(now).toISOString(), jobs: out, failures, dropped };
}

// Divide em índice leve (busca) + fatias com a descrição completa (carregadas sob demanda).
export const SHARDS = 16;
export const shardOf = (id) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % SHARDS;
export function splitFeed(feed) {
  const shards = Array.from({ length: SHARDS }, () => ({}));
  // Formulários guardados (Workable): f-<n>.json, na mesma fatia da vaga.
  const forms = Array.from({ length: SHARDS }, () => ({}));
  for (const [id, spec] of Object.entries(feed.forms || {})) forms[shardOf(id)][id] = spec;
  const jobs = feed.jobs.map(({ description, ...j }) => {
    shards[shardOf(j.id)][j.id] = description;
    return { ...j, snippet: description.replace(/\s+/g, " ").slice(0, 320) };
  });
  return { index: { updated_at: feed.updated_at, count: jobs.length, companies: [...new Set(jobs.map((j) => j.company))].length, oneclick: jobs.filter((j) => j.oc === "form").length, assist: jobs.filter((j) => j.oc === "assist").length, email: jobs.filter((j) => j.apply_email && j.oc !== "form").length, jobs }, shards, forms };
}

// ---------- E-mail de candidatura: só quando o anúncio pede o CV por e-mail ----------
const BAD_LOCAL = /^(no-?reply|do-?not-?reply|privacy|data-?protection|dpo|gdpr|candidateprivacy|accommodations?|accessibility|disability|adjustments|reasonable|legal|compliance|security|abuse|support|help|info|press|media|marketing|sales|billing|accounts|invoices?|webmaster|postmaster|admin|ethics|whistle|speakup|complaints?|feedback|talent-?partners|agenc(y|ies)|suppliers?|vendors?|partners?)$/i;
// Também no meio do endereço ("reasonableaccommodationsuki@", "talent.privacy@"): essas caixas não recebem candidatura.
const BAD_ANY = /(accommodat|reasonable|adjustment|accessib|disabilit|privacy|gdpr|dataprotect|data-protect|no-?reply|noreply|whistle|complian|fraud|scam)/i;
const ASK = /(send|email|e-mail|submit|forward|apply|applications?|cvs?|resum[eé]s?|cover letters?)[^.\n]{0,60}$/i;
const AVOID = /(need|needs|require|requires|requiring|assistance|assist|help|support|request|adjustments?|alternative format|privacy|data protection|accommodation|accessibility|adjustment|disabilit|agenc|recruitment agenc|unsolicited|questions about|enquir|inquir|complain|report|fraud|scam|gdpr|personal data)[^.\n]{0,80}$/i;
export function pickApplyEmail(text = "", url = "") {
  const t = String(text);
  for (const m of t.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)) {
    const email = m[0].replace(/[.,;:]+$/, ""), local = email.split("@")[0];
    if (BAD_LOCAL.test(local) || BAD_ANY.test(local)) continue;
    const before = t.slice(Math.max(0, m.index - 140), m.index);
    if (AVOID.test(before)) continue;
    if (!ASK.test(before)) continue; // só se o texto logo antes pedir o envio do CV/candidatura
    if (/\.(png|jpe?g|gif|svg)$/i.test(email)) continue;
    return email.toLowerCase();
  }
  return null;
}
