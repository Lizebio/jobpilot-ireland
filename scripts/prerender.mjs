// Coloca a página inicial já pronta dentro do index.html da versão estática, para quem lê sem JavaScript
// (Google, prévias de link, assistentes de IA), e acrescenta os dados estruturados (organização, site e FAQ).
// O app continua o mesmo: ao carregar, ele redesenha a página por cima.
// Uso: node scripts/prerender.mjs <pasta do site> [endereço público]
import { readFile, writeFile, mkdir } from "node:fs/promises";
import vm from "node:vm";

const [dir = "_site", base = "https://lizebio.github.io/jobpilot-ireland/"] = process.argv.slice(2);
const { landingHtml, fillFeedNumbers, canSell } = await import(new URL("../public/landing.js", import.meta.url));

// Lê a configuração pública do site (site-config.js) do mesmo jeito que o navegador.
const ctx = { window: {} };
vm.runInNewContext(await readFile(`${dir}/site-config.js`, "utf8"), ctx);
const site = ctx.window.JOBPILOT_SITE || {};

let meta = null;
try { meta = JSON.parse(await readFile(`${dir}/feed/meta.json`, "utf8")); } catch { /* sem feed no build local */ }

const sell = canSell({ local: true, appUrl: site.appUrl, contactEmail: site.contactEmail, legalName: site.legalName });
const { seoPages, guiaPage, landingLinksHtml } = await import(new URL("./seo-pages.mjs", import.meta.url));
const links = landingLinksHtml();
const html = fillFeedNumbers(landingHtml({ firefoxAddonUrl: site.firefoxAddonUrl || "", price: site.priceLabel, freeCredits: site.freeCredits ?? 3, local: true, appUrl: site.appUrl, contactEmail: site.contactEmail, legalName: site.legalName, passes: site.passes }), meta);

const text = (s) => s.replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const faq = [...html.matchAll(/<details[^>]*><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
  .map(([, q, a]) => ({ "@type": "Question", name: text(q), acceptedAnswer: { "@type": "Answer", text: text(a) } }));
if (faq.length < 5) throw new Error(`FAQ não encontrado na página (${faq.length})`);

const ld = [
  { "@context": "https://schema.org", "@type": "WebSite", name: "StampWise", url: base, inLanguage: "pt-BR" },
  { "@context": "https://schema.org", "@type": "SoftwareApplication", name: "StampWise", url: base, applicationCategory: "BusinessApplication",
    operatingSystem: "Web", inLanguage: "pt-BR", description: "Vagas reais na Irlanda e um CV no padrão irlandês para cada uma, em português.",
    offers: { "@type": "Offer", price: "0", priceCurrency: "EUR", description: sell ? "Grátis para começar" : "Grátis durante o lançamento" } },
  { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq },
];

const file = `${dir}/index.html`;
let page = await readFile(file, "utf8");
const slot = '<div id="app"><div class="loading">carregando…</div></div>';
if (!page.includes(slot)) throw new Error("index.html sem o espaço do app");
if (!html.includes("<div data-seo-links hidden></div>")) throw new Error("landing sem o lugar dos links das páginas de vagas");
page = page.replace(slot, `<div id="app" class="prerendered">${html.replace("<div data-seo-links hidden></div>", links)}</div>`);
// O app redesenha a página inicial: o <template> devolve os mesmos links sem mais JavaScript (public/app.js, renderLanding).
page = page.replace("</body>", `<template id="seo-links">${links}</template>\n</body>`);
// Pré-carrega todos os módulos da abertura de uma vez (sem isso o navegador descobre um nível por vez).
const { moduleGraph, preloadTags } = await import(new URL("../src/swbuild.js", import.meta.url));
const mods = await moduleGraph("app.js", (f) => readFile(`${dir}/${f}`, "utf8"));
if (mods.length && !page.includes('rel="modulepreload"')) page = page.replace("</head>", `  ${preloadTags(["app.js", ...mods])}\n</head>`);
page = page.replace("</head>", `  <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>\n</head>`);
await writeFile(file, page);

// Páginas de vagas por área e cidade (com o feed do dia) e o Guia, em HTML pronto (scripts/seo-pages.mjs).
let jobs = [];
try { jobs = JSON.parse(await readFile(`${dir}/feed/index.json`, "utf8")).jobs || []; } catch { /* sem feed no build local: só o Guia */ }
const extra = [...(jobs.length ? seoPages(jobs, { base, meta }) : []), guiaPage({ base })];
for (const p of extra) { await mkdir(`${dir}/${p.path.replace(/\/[^/]*$/, "")}`, { recursive: true }); await writeFile(`${dir}/${p.path}`, p.html); }
const indexed = extra.filter((p) => p.index).map((p) => p.path.replace(/index\.html$/, ""));

await writeFile(`${dir}/robots.txt`, `User-agent: *\nAllow: /\n\nSitemap: ${base}sitemap.xml\n`);
const today = new Date().toISOString().slice(0, 10);
await writeFile(`${dir}/sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${["", ...indexed, "privacy.html", "terms.html"].map((p) => `  <url><loc>${base}${p}</loc><lastmod>${today}</lastmod></url>`).join("\n")}
</urlset>
`);
console.log(`Página inicial pré-renderizada (${(html.length / 1024).toFixed(0)} KB, ${faq.length} perguntas no FAQ${meta?.count ? `, ${meta.count} vagas` : ""}, ${sell ? "com preços" : "grátis no lançamento"}).`);
console.log(`Páginas para buscadores: ${extra.length} (${indexed.length} no sitemap, ${extra.length - indexed.length} com poucas vagas hoje, sem indexar).`);
