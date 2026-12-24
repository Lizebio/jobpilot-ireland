// Páginas estáticas para buscadores e para mandar no WhatsApp: vagas reais do dia por área e cidade
// (vagas/*.html) e o Guia para trabalhar na Irlanda (guia/index.html). Sem JavaScript, sem rastreio.
// Puro: recebe as vagas do feed do dia e devolve os arquivos. Quem grava é o scripts/prerender.mjs.
// Regras: só número que vem do feed; vaga é da empresa (link nofollow para o site dela); sem JobPosting
// (o Google não aceita esse dado estruturado em página que lista várias vagas); em dia de poucas vagas a
// página continua no ar, mas com noindex e fora do sitemap.
import { AREAS, CITIES, COMBO_CITIES, inArea, inCity } from "./seo-areas.mjs";
import { workType } from "../src/worktype.js";
import { GUIA, GUIA_DATA, guiaTip } from "../public/guia.js";
import { logoMark } from "../public/ui.js";

export const MIN_INDEX = 5; // menos que isso é página rala: fica fora do Google
export const MAX_LIST = 40;
const HOURLY = ["barista", "kitchen-porter", "chef-cozinha", "garcom-bar", "limpeza", "armazem-motorista", "loja-varejo"];

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const safeUrl = (u) => (/^https?:\/\/[^\s"'<>]+$/i.test(String(u || "")) ? String(u) : "");
const pl = (n, one, many) => `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;
const DAY = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Dublin" });
const SHORT = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", timeZone: "Europe/Dublin" });
const TIME = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Dublin" });
const day = (d) => DAY.format(d);
const short = (d) => SHORT.format(d).replace(".", "");

// "Dublin, County Dublin, Ireland" → "Dublin"; "Remote / Ireland" → "Irlanda".
export function shortLoc(loc = "") {
  const segs = String(loc).split(/\s*[;|/•]\s*/).filter(Boolean);
  const ie = segs.find((s) => /ireland|irlanda|\bIE\b|dublin|cork|galway|limerick|waterford|kilkenny|sligo|kildare/i.test(s)) || segs[0] || "";
  const out = ie.replace(/\s*\([^)]*\)/g, "").replace(/,?\s*\b(Ireland|IE|IRL)\b\.?$/i, "").replace(/,\s*(County|Co\.?)\s+[A-Za-zÀ-ÿ]+/i, "").replace(/,\s*[A-Z]{2}$/, "").replace(/\s+/g, " ").trim();
  return out && !/^remote$/i.test(out) ? out : "Irlanda";
}

const byDate = (a, b) => String(b.posted_at || "").localeCompare(String(a.posted_at || ""));

function head({ title, desc, url, base, index, crumbs }) {
  const ld = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: crumbs.map(([name, href], i) => ({ "@type": "ListItem", position: i + 1, name, item: base + href })) };
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'none'; form-action 'none'">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(desc)}">
  ${index ? "" : '<meta name="robots" content="noindex, follow">\n  '}<link rel="canonical" href="${esc(url)}">
  <meta name="theme-color" content="#123826">
  <meta name="color-scheme" content="light dark">
  <meta property="og:site_name" content="StampWise">
  <meta property="og:title" content="${esc(title.replace(/ \| StampWise$/, ""))}">
  <meta property="og:description" content="${esc(desc)}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${esc(url)}">
  <meta property="og:locale" content="pt_BR">
  <meta property="og:image" content="${esc(base)}og.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="StampWise: um CV sob medida para cada vaga na Irlanda">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" href="../favicon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="../icon-180.png">
  <link rel="stylesheet" href="../seo.css">
  <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
</head>`;
}

const nav = () => `<header class="sp-nav"><a class="sp-brand" href="../" aria-label="StampWise, página inicial"><span class="sp-mark">${logoMark()}</span><b>Stamp<i>Wise</i></b></a><a class="sp-btn ghost" href="../">Abrir o app</a></header>`;
const crumbNav = (crumbs) => `<nav class="sp-crumbs" aria-label="Você está em"><ol>${crumbs.map(([n, href], i) => (i === crumbs.length - 1 ? `<li aria-current="page">${esc(n)}</li>` : `<li><a href="../${esc(href)}">${esc(n)}</a></li>`)).join("")}</ol></nav>`;
const wa = (text, url) => `<a class="sp-btn wa" href="https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}" target="_blank" rel="noopener">Mandar no WhatsApp</a>`;
const appLink = (q, onde) => `../?${new URLSearchParams({ busca: String(q).slice(0, 80), ...(onde ? { onde } : {}) })}`.replace(/&/g, "&amp;");
const foot = (updated) => `<footer class="sp-foot"><p>As vagas são das empresas e foram lidas nas páginas de carreira delas${updated ? `, na atualização de ${esc(updated)}` : ""}. O StampWise não é agência nem a empresa que contrata: confira tudo no anúncio antes de se candidatar.</p>
  <p><a href="../">StampWise</a> · <a href="../vagas/">Vagas por área e cidade</a> · <a href="../guia/">Guia Irlanda</a> · <a href="../privacy.html">Privacidade</a> · <a href="../terms.html">Termos</a></p></footer>`;
const how = () => `<section class="sp-how" aria-labelledby="sp-how-h"><h2 id="sp-how-h">Como o StampWise ajuda</h2><ul>
  <li><b>Um CV e uma carta em inglês para cada vaga</b>, no padrão irlandês, feitos só com o que você contou. Nada é inventado.</li>
  <li><b>Em português e grátis.</b> Mande o CV que você já tem, em PDF, Word ou foto, ou comece do zero.</li>
  <li><b>Seu CV fica no seu aparelho.</b> Na versão do site, nada é enviado para servidor nenhum.</li>
  <li><b>Envio automático só em parte das vagas</b>, no computador, com a extensão do Chrome. Nas outras, você envia pelo site da empresa.</li></ul></section>`;

function jobItem(j, { onde, tags = [] } = {}) {
  const url = safeUrl(j.url);
  const posted = j.posted_at && !Number.isNaN(Date.parse(j.posted_at)) ? `publicada em ${short(new Date(j.posted_at))}` : "";
  const meta = [esc(j.company), esc(shortLoc(j.location)), posted].filter(Boolean).join(" · ");
  const t = [...tags, ...(j.remote ? ["Remoto"] : [])];
  return `<li class="sp-job"><div class="sp-job-main"><h3>${esc(j.title)}</h3><p class="sp-meta">${meta}</p>${j.salary ? `<p class="sp-pay">${esc(j.salary)}</p>` : ""}${t.length ? `<p class="sp-tags">${t.map((x) => `<span>${esc(x)}</span>`).join("")}</p>` : ""}</div>
    <div class="sp-job-act"><a class="sp-btn sm" href="${appLink(j.title, onde)}">Preparar meu CV</a>${url ? `<a class="sp-link" href="${esc(url)}" target="_blank" rel="nofollow noopener">Ver na empresa</a>` : ""}</div></li>`;
}

function listPage({ path, title, h1, lead, desc, list, base, meta, crumbs, q, onde, tagger, extra = "", related = "", share, empty }) {
  const url = base + path;
  const n = list.length;
  const index = n >= MIN_INDEX;
  const updated = meta?.updated_at ? day(new Date(meta.updated_at)) : "";
  const shown = list.slice(0, MAX_LIST);
  const body = n
    ? `<ol class="sp-jobs">${shown.map((j) => jobItem(j, { onde, tags: tagger ? tagger(j) : [] })).join("")}</ol>${n > shown.length ? `<p class="sp-more">Mostrando as ${shown.length} mais recentes de ${n}. <a href="${appLink(q, onde)}">Veja todas no app</a>, ordenadas pelo encaixe com o seu perfil.</p>` : ""}`
    : `<p class="sp-empty">${empty}</p>`;
  const html = `${head({ title, desc, url, base, index, crumbs })}
<body>
${nav()}
<main class="sp">
  ${crumbNav(crumbs)}
  <h1>${esc(h1)}</h1>
  <p class="sp-lead">${lead}</p>
  <div class="sp-cta"><a class="sp-btn primary" href="${appLink(q, onde)}">Fazer meu CV para estas vagas</a>${wa(share, url)}</div>
  <p class="sp-safe">Grátis e em português. O CV é lido no seu aparelho e não sai dele.</p>
  ${extra}
  <h2 class="sp-h2">${n ? `${pl(n, "vaga aberta", "vagas abertas")}${updated ? ` em ${esc(updated)}` : ""}` : "Vagas abertas"}</h2>
  ${body}
  ${related}
  ${how()}
</main>
${foot(updated)}
</body>
</html>
`;
  return { path, html, index, count: n, title };
}

const relatedBlock = (h, links) => (links.length ? `<section class="sp-related" aria-label="${esc(h)}"><h2 class="sp-h2">${esc(h)}</h2><ul>${links.map(([href, label, n]) => `<li><a href="../${esc(href)}">${esc(label)}</a>${n != null ? ` <span>${n.toLocaleString("pt-BR")}</span>` : ""}</li>`).join("")}</ul></section>` : "");

/** jobs: vagas do feed/index.json; meta: feed/meta.json; base: endereço público com "/" no fim. */
export function seoPages(jobs = [], { base = "https://lizebio.github.io/jobpilot-ireland/", meta = null, now = new Date() } = {}) {
  jobs = [...jobs].filter((j) => j && j.title && j.company).sort(byDate);
  const when = meta?.updated_at ? short(new Date(meta.updated_at)) : "hoje";
  const pages = [];
  const areaJobs = new Map(AREAS.map((a) => [a.slug, jobs.filter((j) => inArea(a, j))]));
  const cityJobs = new Map(CITIES.map((c) => [c.slug, jobs.filter((j) => inCity(c, j))]));
  const remote = jobs.filter((j) => j.remote);
  const root = ["StampWise", ""], hub = ["Vagas", "vagas/"];
  const count = (l) => l.length;

  for (const a of AREAS) {
    const list = areaJobs.get(a.slug);
    const combos = CITIES.slice(0, COMBO_CITIES).map((c) => [c, list.filter((j) => inCity(c, j))]);
    pages.push(listPage({ path: `vagas/${a.slug}.html`, base, meta, list, q: a.q,
      title: `Vagas de ${a.name} na Irlanda | StampWise`, h1: `Vagas de ${a.name} na Irlanda`,
      lead: "Direto das páginas de carreira das empresas, atualizadas todo dia. Para cada vaga, o StampWise prepara um CV e uma carta em inglês. O app é em português e grátis.",
      desc: `${list.length ? pl(list.length, "vaga", "vagas") : "Vagas"} de ${a.name} na Irlanda em ${when}, direto dos sites das empresas. CV e carta em inglês para cada vaga, grátis e em português.`,
      crumbs: [root, hub, [a.name[0].toUpperCase() + a.name.slice(1), `vagas/${a.slug}.html`]],
      share: `Vagas de ${a.name} na Irlanda, atualizadas todo dia, com CV em inglês grátis:`,
      empty: `Hoje não há vagas de ${esc(a.name)} no feed. Ele é atualizado todo dia: volte amanhã ou <a href="../vagas/">veja outras áreas</a>.`,
      related: relatedBlock("Por cidade", combos.filter(([, l]) => l.length >= MIN_INDEX).map(([c, l]) => [`vagas/${a.slug}-${c.slug}.html`, `${a.name[0].toUpperCase() + a.name.slice(1)} em ${c.name}`, l.length])) }));
    for (const [c, l] of combos) {
      pages.push(listPage({ path: `vagas/${a.slug}-${c.slug}.html`, base, meta, list: l, q: a.q, onde: c.name,
        title: `Vagas de ${a.name} em ${c.name} | StampWise`, h1: `Vagas de ${a.name} em ${c.name}`,
        lead: `Em ${c.name} e arredores, direto das páginas de carreira das empresas, atualizadas todo dia. Para cada vaga, o StampWise prepara um CV e uma carta em inglês.`,
        desc: `${l.length ? pl(l.length, "vaga", "vagas") : "Vagas"} de ${a.name} em ${c.name} em ${when}. CV e carta em inglês para cada vaga, grátis e em português.`,
        crumbs: [root, hub, [a.name[0].toUpperCase() + a.name.slice(1), `vagas/${a.slug}.html`], [c.name, `vagas/${a.slug}-${c.slug}.html`]],
        share: `Vagas de ${a.name} em ${c.name}, atualizadas todo dia, com CV em inglês grátis:`,
        empty: `Hoje não há vagas de ${esc(a.name)} em ${esc(c.name)} no feed. <a href="../vagas/${a.slug}.html">Veja as de toda a Irlanda</a>.`,
        related: relatedBlock("Veja também", [[`vagas/${a.slug}.html`, `${a.name[0].toUpperCase() + a.name.slice(1)} em toda a Irlanda`, areaJobs.get(a.slug).length], [`vagas/${c.slug}.html`, `Todas as vagas em ${c.name}`, cityJobs.get(c.slug).length]]) }));
    }
  }
  for (const c of CITIES) {
    const list = cityJobs.get(c.slug);
    const rel = CITIES.indexOf(c) < COMBO_CITIES
      ? AREAS.map((a) => [a, list.filter((j) => inArea(a, j))]).filter(([, l]) => l.length >= MIN_INDEX).map(([a, l]) => [`vagas/${a.slug}-${c.slug}.html`, a.name[0].toUpperCase() + a.name.slice(1), l.length])
      : [];
    pages.push(listPage({ path: `vagas/${c.slug}.html`, base, meta, list, q: "", onde: c.name,
      title: `Vagas em ${c.name}, Irlanda | StampWise`, h1: `Vagas em ${c.name}`,
      lead: `De todas as áreas, em ${c.name} e arredores, direto das páginas de carreira das empresas, atualizadas todo dia.`,
      desc: `${list.length ? pl(list.length, "vaga", "vagas") : "Vagas"} em ${c.name} em ${when}, de todas as áreas. CV e carta em inglês para cada vaga, grátis e em português.`,
      crumbs: [root, hub, [c.name, `vagas/${c.slug}.html`]],
      share: `Vagas em ${c.name}, atualizadas todo dia, com CV em inglês grátis:`,
      empty: `Hoje não há vagas em ${esc(c.name)} no feed. <a href="../vagas/">Veja outras cidades</a>.`,
      related: relatedBlock(`Por área em ${c.name}`, rel) }));
  }
  pages.push(listPage({ path: "vagas/remoto.html", base, meta, list: remote, q: "remote",
    title: "Vagas remotas na Irlanda | StampWise", h1: "Vagas remotas na Irlanda",
    lead: "Vagas que a empresa marca como remotas e que aceitam a Irlanda. Muitas pedem que você more na Irlanda ou na Europa: confira no anúncio.",
    desc: `${remote.length ? pl(remote.length, "vaga remota", "vagas remotas") : "Vagas remotas"} abertas para a Irlanda em ${when}. CV e carta em inglês para cada vaga, grátis e em português.`,
    crumbs: [root, hub, ["Remoto", "vagas/remoto.html"]], share: "Vagas remotas para quem está na Irlanda, com CV em inglês grátis:",
    empty: "Hoje não há vagas remotas no feed." }));

  // Stamp 2: meio período primeiro; depois vagas de entrada em áreas que costumam contratar por hora (com o aviso de conferir).
  const hourly = new Set(HOURLY.flatMap((s) => areaJobs.get(s)));
  const part = jobs.filter((j) => workType(j).part);
  const s2 = [...part, ...jobs.filter((j) => !part.includes(j) && hourly.has(j) && workType(j).entry)];
  const rule = GUIA[0].items.find((x) => x.visa?.includes("stamp2"));
  const tip = guiaTip("stamp2", now);
  pages.push(listPage({ path: "vagas/stamp-2.html", base, meta, list: s2, q: "",
    title: "Vagas para quem tem Stamp 2 na Irlanda | StampWise", h1: "Vagas para quem tem Stamp 2",
    lead: "Vagas de meio período e vagas de entrada em áreas que costumam contratar por hora. As marcadas “Confira as horas” não dizem a carga: pergunte antes de aceitar.",
    desc: `${s2.length ? pl(s2.length, "vaga", "vagas") : "Vagas"} de meio período e de entrada para quem tem Stamp 2 na Irlanda, em ${when}. Regras de horas, CV em inglês grátis e em português.`,
    crumbs: [root, hub, ["Stamp 2", "vagas/stamp-2.html"]], share: "Vagas para quem tem Stamp 2 na Irlanda, com CV em inglês grátis:",
    tagger: (j) => [part.includes(j) ? "Meio período" : "Confira as horas"],
    extra: `<aside class="sp-note"><p><b>${esc(tip.t)}.</b> ${esc(tip.d)}</p><p>${rule.p.map(esc).join(" ")} <a href="${esc(rule.src[1])}" target="_blank" rel="noopener">Fonte: ${esc(rule.src[0])}</a>. <a href="../guia/">Mais no Guia</a>.</p></aside>`,
    empty: "Hoje não há vagas de meio período no feed. Volte amanhã." }));
  const entry = jobs.filter((j) => workType(j).entry);
  pages.push(listPage({ path: "vagas/sem-experiencia.html", base, meta, list: entry, q: "",
    title: "Vagas sem experiência na Irlanda | StampWise", h1: "Vagas sem experiência na Irlanda",
    lead: "Vagas de entrada, trainee e graduate, ou que dizem que dão treinamento. O StampWise só marca quando o anúncio diz.",
    desc: `${entry.length ? pl(entry.length, "vaga", "vagas") : "Vagas"} sem experiência, trainee e graduate na Irlanda em ${when}. CV em inglês grátis, em português.`,
    crumbs: [root, hub, ["Sem experiência", "vagas/sem-experiencia.html"]], share: "Vagas sem experiência na Irlanda, com CV em inglês grátis:",
    tagger: (j) => (workType(j).part ? ["Meio período"] : []), empty: "Hoje não há vagas de entrada no feed." }));

  // Índice: tudo o que existe, com o número do dia. Páginas ralas aparecem sem link para o Google (noindex nelas).
  const byPath = new Map(pages.map((p) => [p.path, p]));
  const linkList = (items) => `<ul class="sp-grid">${items.map(([path, label]) => { const p = byPath.get(path); return `<li><a href="../${esc(path)}">${esc(label)}</a> <span>${p ? p.count.toLocaleString("pt-BR") : ""}</span></li>`; }).join("")}</ul>`;
  const updated = meta?.updated_at ? `${day(new Date(meta.updated_at))}, às ${TIME.format(new Date(meta.updated_at))} (horário de Dublin)` : "";
  const hubUrl = base + "vagas/";
  pages.push({ path: "vagas/index.html", index: jobs.length > 0, count: jobs.length, title: "Vagas na Irlanda por área e cidade | StampWise",
    html: `${head({ title: "Vagas na Irlanda por área e cidade | StampWise", desc: `${jobs.length ? pl(jobs.length, "vaga aberta", "vagas abertas") : "Vagas"} na Irlanda, por área e por cidade, direto dos sites das empresas. CV e carta em inglês para cada uma, grátis e em português.`, url: hubUrl, base, index: jobs.length > 0, crumbs: [root, hub] })}
<body>
${nav()}
<main class="sp">
  ${crumbNav([root, hub])}
  <h1>Vagas na Irlanda por área e cidade</h1>
  <p class="sp-lead">${jobs.length ? `${pl(jobs.length, "vaga aberta", "vagas abertas")} em ${pl(meta?.companies || new Set(jobs.map((j) => j.company)).size, "empresa", "empresas")}` : "As vagas do dia"}, lidas nas páginas de carreira das empresas${updated ? `. Última atualização: ${esc(updated)}` : ""}.</p>
  <div class="sp-cta"><a class="sp-btn primary" href="../">Fazer meu CV grátis</a>${wa("Vagas na Irlanda por área e cidade, atualizadas todo dia, com CV em inglês grátis:", hubUrl)}</div>
  <h2 class="sp-h2">Por área</h2>${linkList(AREAS.map((a) => [`vagas/${a.slug}.html`, a.name[0].toUpperCase() + a.name.slice(1)]))}
  <h2 class="sp-h2">Por cidade</h2>${linkList([...CITIES.map((c) => [`vagas/${c.slug}.html`, c.name]), ["vagas/remoto.html", "Remoto"]])}
  <h2 class="sp-h2">Para começar</h2>${linkList([["vagas/stamp-2.html", "Para quem tem Stamp 2"], ["vagas/sem-experiencia.html", "Sem experiência"]])}
  <p class="sp-more"><a href="../guia/">Guia para trabalhar na Irlanda</a>: stamps, PPS, salário mínimo e direitos, com as fontes oficiais.</p>
  ${how()}
</main>
${foot(meta?.updated_at ? day(new Date(meta.updated_at)) : "")}
</body>
</html>
` });
  return pages;
}

// Bloco da página inicial com os links das páginas (entra no lugar de <div data-seo-links> da landing).
// Fica num <template> do index.html para o app reaproveitar sem carregar mais JavaScript.
const cap = (s) => s[0].toUpperCase() + s.slice(1);
export function landingLinksHtml() {
  const cols = [["Por área", AREAS.map((a) => [`vagas/${a.slug}.html`, cap(a.name)])], ["Por cidade", [...CITIES.map((c) => [`vagas/${c.slug}.html`, c.name]), ["vagas/remoto.html", "Remoto"]]],
    ["Para começar", [["vagas/stamp-2.html", "Vagas para quem tem Stamp 2"], ["vagas/sem-experiencia.html", "Vagas sem experiência"], ["guia/", "Guia para trabalhar na Irlanda"]]]];
  return `<section class="lp-sec lp-links" id="vagas" aria-labelledby="lp-links-h"><span class="eyebrow">Vagas de hoje</span><h2 class="lp-h2" id="lp-links-h">Vagas na Irlanda por área e cidade.</h2>
    <p class="lead">Listas atualizadas todo dia, que abrem sem cadastro. Boas para mandar a um amigo no WhatsApp.</p>
    <div class="lp-links-cols">${cols.map(([h, l]) => `<div><h3>${h}</h3><ul>${l.map(([href, label]) => `<li><a href="${esc(href)}">${esc(label)}</a></li>`).join("")}</ul></div>`).join("")}</div></section>`;
}

/** guia/index.html: o mesmo Guia do app, legível sem JavaScript. */
export function guiaPage({ base = "https://lizebio.github.io/jobpilot-ireland/", now = new Date() } = {}) {
  const url = base + "guia/";
  const title = "Trabalhar na Irlanda: Stamp 2, PPS, salário mínimo e direitos | StampWise";
  const desc = "O básico para trabalhar na Irlanda, em português simples: horas do Stamp 2, PPS number, registro na Revenue, salário mínimo, contrato, férias e aluguel. Sempre com a fonte oficial.";
  const tip = guiaTip("stamp2", now);
  const item = (x) => `<div class="sp-gi"><h3>${esc(x.h)}</h3>${x.p.map((s) => `<p>${esc(s)}</p>`).join("")}<p class="sp-src">Fonte: <a href="${esc(x.src[1])}" target="_blank" rel="noopener">${esc(x.src[0])}</a>${x.yearly ? " · valor que muda: confira na fonte" : ""}</p></div>`;
  const crumbs = [["StampWise", ""], ["Guia Irlanda", "guia/"]];
  return { path: "guia/index.html", index: true, title, html: `${head({ title, desc, url, base, index: true, crumbs })}
<body>
${nav()}
<main class="sp">
  ${crumbNav(crumbs)}
  <h1>Guia para trabalhar na Irlanda</h1>
  <p class="sp-lead">O básico em português simples, sempre com o link da fonte oficial. Não é orientação jurídica nem de imigração: na dúvida, confira na fonte. Texto revisado em ${esc(GUIA_DATA)}.</p>
  <aside class="sp-note"><b>${esc(tip.t)}.</b> ${esc(tip.d)}</aside>
  <nav class="sp-toc" aria-label="Neste guia"><ul>${GUIA.map((s) => `<li><a href="#${esc(s.id)}">${esc(s.t)}</a></li>`).join("")}</ul></nav>
  ${GUIA.map((s) => `<section class="sp-sec" id="${esc(s.id)}"><h2 class="sp-h2">${esc(s.t)}</h2>${s.items.map(item).join("")}</section>`).join("\n  ")}
  <div class="sp-cta"><a class="sp-btn primary" href="../vagas/">Ver vagas por área e cidade</a>${wa("Guia em português para trabalhar na Irlanda (Stamp 2, PPS, salário mínimo), com as fontes oficiais:", url)}</div>
  ${how()}
</main>
${foot("")}
</body>
</html>
` };
}
