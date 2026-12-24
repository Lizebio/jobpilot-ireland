// Páginas para buscadores (scripts/seo-pages.mjs): vagas reais por área e cidade e o Guia, sem JavaScript.
// Honestidade: só números do feed, sem JobPosting, página rala fica fora do Google. Segurança: o feed é de terceiros.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { seoPages, guiaPage, landingLinksHtml, MIN_INDEX, MAX_LIST, shortLoc } from "../scripts/seo-pages.mjs";
import { AREAS, CITIES, inArea } from "../scripts/seo-areas.mjs";
import { landingHtml } from "../public/landing.js";
import { shellFiles } from "../src/swbuild.js";

const BASE = "https://example.ie/sw/";
const META = { updated_at: "2026-12-24T12:55:54.664Z", count: 9, companies: 4 };
const job = (o) => ({ id: Math.random().toString(36).slice(2), company: "Bean Co", location: "Dublin, County Dublin, Ireland", url: "https://boards.greenhouse.io/bean/jobs/1", posted_at: "2026-12-20T10:00:00Z", sector: "hospitality", ...o });
const baristas = (n, extra = {}) => Array.from({ length: n }, (_, i) => job({ title: `Barista ${i + 1}`, posted_at: `2026-12-${String(10 + i).padStart(2, "0")}T10:00:00Z`, ...extra }));
const page = (pages, path) => pages.find((p) => p.path === path);

test("uma página por área, por cidade, área × 4 maiores cidades, remoto, Stamp 2, sem experiência e o índice", () => {
  const pages = seoPages(baristas(6), { base: BASE, meta: META });
  const want = AREAS.length + CITIES.length + AREAS.length * 4 + 4;
  assert.equal(pages.length, want);
  assert.equal(new Set(pages.map((p) => p.path)).size, want, "endereços únicos");
  const links = [...landingLinksHtml().matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(links.length, AREAS.length + CITIES.length + 4);
  for (const href of links.filter((h) => h.startsWith("vagas/"))) assert.ok(page(pages, href), `a página inicial linka ${href}, que existe`);
});

test("números só do feed; poucas vagas = noindex; vaga mais recente primeiro; no máximo MAX_LIST", () => {
  const pages = seoPages(baristas(MAX_LIST + 3), { base: BASE, meta: META });
  const b = page(pages, "vagas/barista.html");
  assert.equal(b.count, MAX_LIST + 3);
  assert.ok(b.index);
  assert.match(b.html, new RegExp(`${MAX_LIST + 3} vagas abertas em 24 de dezembro de 2026`));
  assert.equal((b.html.match(/class="sp-job"/g) || []).length, MAX_LIST);
  assert.match(b.html, /Mostrando as 40 mais recentes de 43/);
  assert.ok(b.html.indexOf(`Barista ${MAX_LIST + 3}<`) < b.html.indexOf("Barista 4<"), "mais recente primeiro");
  assert.doesNotMatch(b.html, /noindex/);
  const few = page(seoPages(baristas(MIN_INDEX - 1), { base: BASE, meta: META }), "vagas/barista.html");
  assert.equal(few.index, false);
  assert.match(few.html, /<meta name="robots" content="noindex, follow">/);
  const none = page(pages, "vagas/seguranca.html");
  assert.equal(none.count, 0);
  assert.match(none.html, /Hoje não há vagas de segurança no feed/);
  assert.match(none.html, /noindex/);
});

test("sem JobPosting, sem nota, sem depoimento: só BreadcrumbList", () => {
  for (const p of [...seoPages(baristas(8), { base: BASE, meta: META }), guiaPage({ base: BASE })]) {
    assert.doesNotMatch(p.html, /JobPosting|AggregateRating|Review|ratingValue|depoimento/i, p.path);
    const ld = [...p.html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    assert.deepEqual(ld.map((x) => x["@type"]), ["BreadcrumbList"], p.path);
    assert.ok(ld[0].itemListElement.every((x) => x.item.startsWith(BASE)), p.path);
    assert.doesNotMatch(p.html, /<script(?! type="application\/ld\+json")/, `${p.path}: nenhum script`);
    assert.match(p.html, /script-src|default-src 'none'/, `${p.path}: CSP`);
  }
});

test("o feed é de terceiros: título, empresa, salário e link escapados; só http(s)", () => {
  const evil = job({ title: `Barista <img src=x onerror=alert(1)> "q" </script>`, company: `<script>alert(2)</script>`, salary: `€1 <b>x</b>`, url: "javascript:alert(3)", location: `Dublin <svg onload=alert(4)>` });
  const evil2 = job({ title: "Barista two", url: `https://x.ie/"><script>alert(5)</script>` });
  const pages = seoPages([evil, evil2, ...baristas(5)], { base: BASE, meta: META });
  for (const p of pages) {
    assert.doesNotMatch(p.html, /<img src=x|<script>alert|<svg onload|javascript:|<b>x<\/b>|href="https:\/\/x\.ie\/"/, p.path);
  }
  const b = page(pages, "vagas/barista.html").html;
  assert.match(b, /Barista &lt;img src=x onerror=alert\(1\)&gt; &quot;q&quot;/);
  assert.match(b, /€1 &lt;b&gt;x&lt;\/b&gt;/);
  // JSON-LD não fecha o <script> com texto do feed
  assert.doesNotMatch(b, /<\/script>\s*<\/script>/);
});

test("link para a empresa é nofollow; CTA leva ao app com a busca; WhatsApp sem rastreio", () => {
  const b = page(seoPages(baristas(6), { base: BASE, meta: META }), "vagas/barista-dublin.html").html;
  assert.match(b, /href="https:\/\/boards\.greenhouse\.io\/bean\/jobs\/1" target="_blank" rel="nofollow noopener">Ver na empresa/);
  assert.match(b, /href="\.\.\/\?busca=barista&amp;onde=Dublin">Fazer meu CV para estas vagas/);
  assert.match(b, /href="\.\.\/\?busca=Barista\+1&amp;onde=Dublin">Preparar meu CV/);
  const wa = b.match(/href="(https:\/\/wa\.me\/\?text=[^"]+)"/)[1];
  const text = decodeURIComponent(wa.split("text=")[1]);
  assert.match(text, /^Vagas de barista, café e catering em Dublin, atualizadas todo dia, com CV em inglês grátis: https:\/\/example\.ie\/sw\/vagas\/barista-dublin\.html$/);
  assert.doesNotMatch(wa, /utm_|ref=|fbclid/);
  assert.match(b, /<link rel="canonical" href="https:\/\/example\.ie\/sw\/vagas\/barista-dublin\.html">/);
  assert.match(b, /<meta property="og:image" content="https:\/\/example\.ie\/sw\/og\.png">/);
});

test("Stamp 2: meio período marcado; o resto pede para conferir as horas; regra e dica do dia do Guia", () => {
  const list = [job({ title: "Barista (part-time)" }), job({ title: "Kitchen Porter", snippet: "No experience required, full training provided." }), job({ title: "Senior Software Engineer", sector: "tech" })];
  const s = page(seoPages(list, { base: BASE, meta: META, now: new Date("2026-03-10T10:00:00Z") }), "vagas/stamp-2.html");
  assert.equal(s.count, 2);
  assert.match(s.html, /Barista \(part-time\)[\s\S]*?<span>Meio período<\/span>/);
  assert.match(s.html, /Kitchen Porter[\s\S]*?<span>Confira as horas<\/span>/);
  assert.doesNotMatch(s.html, /Senior Software Engineer/);
  assert.match(s.html, /Stamp 2 nas aulas: até 20 horas por semana/);
  assert.match(s.html, /irishimmigration\.ie/);
});

test("área pelo título: gerente de tecnologia não vira hotelaria; motorista de software não vira armazém", () => {
  const a = (slug) => AREAS.find((x) => x.slug === slug);
  assert.equal(inArea(a("garcom-bar"), { title: "Senior Manager, Partner Service Delivery", sector: "hospitality" }), false);
  assert.equal(inArea(a("armazem-motorista"), { title: "Device Driver Engineer" }), false);
  assert.equal(inArea(a("armazem-motorista"), { title: "Van Driver / Warehouse Operative" }), true);
  assert.equal(inArea(a("limpeza"), { title: "Kitchen Porter" }), false);
  assert.equal(inArea(a("kitchen-porter"), { title: "Kitchen Porter" }), true);
  assert.equal(inArea(a("seguranca"), { title: "Group Chief Information Security Officer" }), false);
  assert.equal(shortLoc("Dublin, Ireland (HQ)"), "Dublin");
  assert.equal(shortLoc("Europe / Netherlands / Ireland"), "Irlanda");
});

test("Guia estático: todas as seções com fonte oficial e aviso de que não é orientação jurídica", () => {
  const g = guiaPage({ base: BASE, now: new Date("2026-12-24T10:00:00Z") });
  assert.equal(g.path, "guia/index.html");
  for (const id of ["stamps", "comecar", "salario", "direitos", "morar"]) assert.match(g.html, new RegExp(`id="${id}"`));
  assert.match(g.html, /Não é orientação jurídica nem de imigração/);
  assert.match(g.html, /Férias do Stamp 2: até 40 horas por semana/);
  assert.ok((g.html.match(/Fonte: <a href="https:\/\//g) || []).length >= 15);
});

test("página inicial: lugar dos links só na versão do navegador (no servidor as páginas não existem)", () => {
  assert.match(landingHtml({ local: true }), /<div data-seo-links hidden><\/div>[\s\S]*class="final"/);
  assert.doesNotMatch(landingHtml({ local: false }), /data-seo-links/);
  assert.match(landingLinksHtml(), /href="vagas\/barista\.html"[\s\S]*href="vagas\/remoto\.html"[\s\S]*href="guia\/"/);
  const app = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
  assert.match(app, /\$\("#seo-links"\)[^\n]*\[data-seo-links\][^\n]*replaceWith/);
});

test("o service worker não guarda as páginas do dia (não mudam a versão do app)", () => {
  assert.deepEqual(shellFiles(["index.html", "vagas/barista.html", "vagas/index.html", "guia/index.html", "seo.css", "app.js"]), ["app.js", "index.html"]);
});

test("prerender: sitemap com as páginas indexáveis e o Guia", () => {
  const src = readFileSync(new URL("../scripts/prerender.mjs", import.meta.url), "utf8");
  assert.match(src, /seoPages\(jobs/);
  assert.match(src, /\["", \.\.\.indexed, "privacy\.html", "terms\.html"\]/);
});

test("og.png: 1200×630, menos de 150 KB, texto que não envelhece, e todas as páginas apontam para ele", () => {
  const png = readFileSync(new URL("../public/og.png", import.meta.url));
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
  assert.ok(png.length < 150 * 1024, `og.png com ${(png.length / 1024).toFixed(0)} KB`);
  const gen = readFileSync(new URL("../scripts/og-image.mjs", import.meta.url), "utf8");
  const body = gen.slice(gen.indexOf("<body>"), gen.indexOf("</body>"));
  assert.match(body, /Um CV sob medida para <em>cada vaga<\/em> na Irlanda/);
  assert.doesNotMatch(body.replace(/STAMP \d+G?|\d+px|\$\{[^}]*\}/g, ""), /\d{2,}|[Dd]ezenas|[Cc]entenas|[Mm]ilhares|[Ee]nviada/, "sem número do dia nem 'enviada'");
  const idx = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(idx, /<meta property="og:image" content="https:\/\/[^"]+\/og\.png">/);
  assert.match(idx, /<meta property="og:image:width" content="1200">[\s\S]*<meta property="og:image:height" content="630">/);
  for (const p of [...seoPages(baristas(6), { base: BASE, meta: META }), guiaPage({ base: BASE })]) assert.match(p.html, /og:image" content="https:\/\/example\.ie\/sw\/og\.png"[\s\S]*og:image:alt/, p.path);
});
