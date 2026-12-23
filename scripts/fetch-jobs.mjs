// Busca as vagas reais na Irlanda (src/feed.js) e grava o feed estático:
//   <saída>/index.json   índice leve para a busca (título, empresa, local, área, trecho)
//   <saída>/d-0..15.json descrição completa, carregada só quando a vaga é aberta
//   <saída>/f-0..15.json formulário guardado das vagas Workable que saem em 1 clique (o app não lê o do Workable ao vivo)
// Empresas: a lista fixa de src/feed.js + scripts/boards-ie.json (boards conferidos com vaga na Irlanda).
// Uso: node scripts/fetch-jobs.mjs _site/feed
// Roda todo dia no workflow do GitHub Pages. Se a busca falhar, mantém o feed anterior (--keep).
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { buildFeed, splitFeed, addForms, COMPANIES } from "../src/feed.js";
import { ghSpec, wkSpec, classifySpec } from "../src/oneclick.js";

const out = process.argv[2] || "_site/feed";
const UA = "StampWiseIE/1.0 (job search assistant; +https://lizebio.github.io/jobpilot-ireland/)";
async function get(url, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": UA }, signal: AbortSignal.timeout(25000) });
      if (r.status === 429) { // limite de chamadas: espera o que o site pedir (ou um pouco mais a cada vez)
        const wait = Math.min(60, Number(r.headers.get("retry-after")) || 5 * i) * 1000;
        if (i < tries + 3) { await new Promise((ok) => setTimeout(ok, wait)); continue; }
      }
      if (r.status === 429 || r.status >= 500) throw new Error(`HTTP ${r.status}`);
      if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { final: true });
      return await r.json();
    } catch (e) {
      if (e.final || i >= tries) throw e;
      await new Promise((ok) => setTimeout(ok, 800 * i));
    }
  }
}

// Chave de segurança: false aqui pausa o envio automático daquela plataforma em todos os apps (lido antes de cada envio).
// smartrecruiters: modo assistido (a extensão preenche, a pessoa clica em Enviar). Não é "1 clique".
const AUTO = { greenhouse: true, workable: true, smartrecruiters: true };
const boards = JSON.parse(await readFile(new URL("./boards-ie.json", import.meta.url), "utf8")).boards;
const seen = new Set(COMPANIES.map(([p, s]) => `${p}:${s.toLowerCase()}`));
const companies = [...COMPANIES, ...boards.filter(([p, s]) => !seen.has(`${p}:${s.toLowerCase()}`) && seen.add(`${p}:${s.toLowerCase()}`))];

const t0 = Date.now();
const feed = await buildFeed(get, { companies, log: (m) => console.log("  " + m) });
await addForms(feed, get, { ghSpec, wkSpec, classifySpec, log: (m) => console.log("  " + m) });
const { index, shards, forms } = splitFeed(feed);
index.auto = AUTO;
console.log(`\n${index.count} vagas de ${index.companies} empresas em ${((Date.now() - t0) / 1000).toFixed(0)}s; falhas: ${feed.failures.length}`);
feed.failures.forEach((f) => console.log("  ! " + f));

if (index.count < 50) {
  // Proteção: uma falha geral das APIs não pode publicar um feed vazio.
  const prev = await readFile(`${out}/index.json`, "utf8").catch(() => null);
  if (prev) { console.log("Poucas vagas: mantendo o feed anterior."); process.exit(0); }
  console.error("Poucas vagas: algo falhou nas fontes."); process.exit(1); // o workflow reaproveita o feed publicado
}
await mkdir(out, { recursive: true });
await writeFile(`${out}/index.json`, JSON.stringify(index));
await Promise.all(shards.map((s, i) => writeFile(`${out}/d-${i}.json`, JSON.stringify(s))));
await Promise.all(forms.map((s, i) => writeFile(`${out}/f-${i}.json`, JSON.stringify(s))));
const bySector = index.jobs.reduce((a, j) => ((a[j.sector] = (a[j.sector] || 0) + 1), a), {});
// Resumo pequeno para a página inicial (contador de vagas sem baixar o índice inteiro).
await writeFile(`${out}/meta.json`, JSON.stringify({ updated_at: index.updated_at, count: index.count, companies: index.companies, oneclick: index.oneclick, assist: index.assist, auto: AUTO, sectors: bySector }));
const byAts = index.jobs.reduce((a, j) => { const x = (a[j.ats || "outro"] ||= [0, 0, 0]); x[0]++; if (j.oc === "form") x[1]++; if (j.oc === "assist") x[2]++; return a; }, {});
console.log("Por plataforma [vagas, 1 clique, preenchida]:", JSON.stringify(byAts));
console.log("Por área:", JSON.stringify(bySector));
console.log(`Com e-mail de candidatura: ${index.jobs.filter((j) => j.apply_email).length}`);

// Palavras mais pedidas por tipo de vaga (para a Avaliação do CV comparar com o mercado de verdade).
try {
  const { buildMarket } = await import("../src/jobtext.js");
  const market = buildMarket(feed.jobs || [], { top: 24 });
  await writeFile(`${out}/market.json`, JSON.stringify(market));
  console.log(`market.json: ${Object.keys(market.families).length} famílias`);
} catch (e) { console.log("  ! market.json: " + e.message); }
