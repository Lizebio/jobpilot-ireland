// Páginas para buscadores no navegador (build do GitHub Pages com o feed de teste das personas):
// abrem sem JavaScript e sem erro de CSP, cabem no celular, todos os links internos existem, o sitemap só tem
// páginas indexáveis, a página inicial mostra os links (também depois que o app redesenha), e o "Preparar meu CV"
// leva ao app com a busca preenchida (e sai da URL).
// Uso: node test/e2e/seo.mjs [pasta para screenshots]
import fs from "node:fs";
import path from "node:path";
import { startStatic, openBrowser, reporter, cleanup, FIX } from "./lib.mjs";

const shots = process.argv[2];
const R = reporter("Páginas de vagas e Guia (crescimento)");
const site = await startStatic(path.join(FIX, "personas-feed"));
const { ctx, close } = await openBrowser({ device: "Pixel 7" });
const errors = [];
await ctx.addInitScript(() => document.addEventListener("securitypolicyviolation", (e) => console.error(`CSP-VIOLATION ${e.violatedDirective} ${e.blockedURI}`)));
const watch = (pg) => { pg.on("console", (m) => { if (m.type() === "error") errors.push(`${pg.url()} :: ${m.text().slice(0, 160)}`); }); pg.on("pageerror", (e) => errors.push(`${pg.url()} :: ${e.message}`)); };
try {
  const pg = await ctx.newPage(); watch(pg);
  R.section("sitemap e robots");
  const sm = await (await fetch(site.url + "sitemap.xml")).text();
  const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  R.check(locs.some((l) => l.endsWith("/guia/")) && locs.some((l) => l.endsWith("/vagas/")), `sitemap com o Guia e o índice de vagas (${locs.length} endereços)`, "crescimento");
  for (const l of locs.filter((x) => /\/vagas\/.+\.html$/.test(x))) {
    const h = await (await fetch(site.url + l.split("/jobpilot-ireland/")[1])).text();
    if (/noindex/.test(h)) R.check(false, `${l} está no sitemap mas é noindex`, "crescimento");
  }
  R.check(/Sitemap: /.test(await (await fetch(site.url + "robots.txt")).text()), "robots.txt aponta o sitemap", "crescimento");

  R.section("páginas no celular, sem JavaScript");
  const pages = ["vagas/", "vagas/barista.html", "vagas/loja-varejo-cork.html", "vagas/stamp-2.html", "vagas/cork.html", "vagas/seguranca.html", "guia/"];
  const seen = new Set();
  for (const p of pages) {
    const res = await pg.goto(site.url + p);
    R.check(res.ok(), `${p} abre`, "crescimento");
    const info = await pg.evaluate(() => ({
      h1: document.querySelector("h1")?.textContent || "", over: document.documentElement.scrollWidth - innerWidth,
      scripts: document.querySelectorAll("script:not([type='application/ld+json'])").length, links: [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")),
      small: [...document.querySelectorAll("a.sp-btn, .sp-job-act a")].filter((a) => a.getBoundingClientRect().height < 40).length,
      font: getComputedStyle(document.body).fontFamily,
    }));
    R.check(info.h1.length > 5 && info.scripts === 0, `${p}: título "${info.h1}" e nenhum script`, "crescimento");
    R.check(info.over <= 0, `${p}: sem rolagem para o lado (sobra ${info.over}px)`, "crescimento");
    R.check(info.small === 0, `${p}: botões com pelo menos 40px de altura (${info.small} menores)`, "crescimento");
    info.links.filter((h) => !/^(https?:|#|mailto:)/.test(h)).forEach((h) => seen.add(new URL(h, site.url + p).href.split("?")[0].split("#")[0]));
    if (shots) await pg.screenshot({ path: path.join(shots, `seo-${p.replace(/\W+/g, "_")}.png`), fullPage: false });
  }
  const bad = [];
  for (const u of seen) { const r = await fetch(u); if (!r.ok) bad.push(`${u} ${r.status}`); }
  R.check(!bad.length, `links internos existem (${seen.size} conferidos)${bad.length ? `: ${bad.slice(0, 4).join(", ")}` : ""}`, "crescimento");

  R.section("página inicial e app");
  await pg.goto(site.url); await pg.waitForSelector(".hero");
  await pg.waitForFunction(() => !document.querySelector("#app.prerendered"));
  const lp = await pg.evaluate(() => ({ n: document.querySelectorAll("#app .lp-links a[href^='vagas/']").length, holes: document.querySelectorAll("#app [data-seo-links]").length }));
  R.check(lp.n >= 20 && lp.holes === 0, `depois que o app redesenha, a página inicial mantém ${lp.n} links de vagas`, "crescimento");
  await pg.goto(site.url + "vagas/barista-cork.html");
  const href = await pg.getAttribute(".sp-cta a.sp-btn.primary", "href");
  R.check(/^\.\.\/\?busca=barista&onde=Cork$/.test(href), `CTA leva ao app com a busca (${href})`, "crescimento");
  // Com perfil pronto: abre a busca já preenchida e a URL fica limpa.
  await pg.goto(site.url); await pg.waitForSelector(".hero");
  await pg.evaluate(async () => {
    const L = await import("./local-api.js"); L.startGuest();
    const { SAMPLE_PROFILE } = await import("./sample-profile.js");
    await L.localApi("/api/profile", { method: "PUT", body: SAMPLE_PROFILE });
    localStorage.setItem("jp-started", "1");
  });
  await pg.goto(site.url + "?busca=barista&onde=Cork");
  const ok = await pg.waitForFunction(() => location.hash === "#/search" && document.querySelector("#sf input[name=keywords]")?.value === "barista" && document.querySelector("#sf input[name=location]")?.value === "Cork", null, { timeout: 15000 }).then(() => true, () => false);
  R.check(ok, `com perfil pronto, ?busca=&onde= abre a busca preenchida${ok ? "" : ` (${await pg.evaluate(() => `${location.hash} ${document.querySelector("#sf input[name=keywords]")?.value} ${document.querySelector("#sf input[name=location]")?.value}`)})`}`, "crescimento");
  R.check(!(await pg.evaluate(() => location.search)), "a busca sai da URL", "crescimento");

  const csp = errors.filter((e) => /CSP-VIOLATION|Content Security Policy/i.test(e));
  R.check(!csp.length, `sem violação de CSP${csp.length ? `: ${csp.slice(0, 3).join(" | ")}` : ""}`, "crescimento");
  const other = errors.filter((e) => !csp.includes(e) && !/ERR_PROXY|ERR_TUNNEL|net::|Failed to load resource/.test(e));
  R.check(!other.length, `sem erro no console${other.length ? `: ${other.slice(0, 3).join(" | ")}` : ""}`, "crescimento");
} finally { await close(); site.close(); cleanup(); }
process.exit(R.done());
