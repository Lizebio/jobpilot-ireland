// Busca as vagas reais na Irlanda (src/feed.js) e grava o feed estático:
//   <saída>/index.json   índice leve para a busca (título, empresa, local, área, trecho)
//   <saída>/d-0..15.json descrição completa, carregada só quando a vaga é aberta
//   <saída>/f-0..15.json formulário guardado das vagas Workable que saem em 1 clique (o app não lê o do Workable ao vivo)
// Empresas: a lista fixa de src/feed.js + scripts/boards-ie.json (boards conferidos com vaga na Irlanda).
// Uso: node scripts/fetch-jobs.mjs _site/feed
// Roda todo dia no workflow do GitHub Pages. Se a busca falhar, mantém o feed anterior (--keep).
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { buildFeed, splitFeed, addForms, COMPANIES, PLATFORMS, inIreland } from "../src/feed.js";
import { SOURCES, probeCandidates } from "../src/providers/catalog.js";
import { getText } from "../src/providers/util.js";
import { ghSpec, wkSpec, classifySpec } from "../src/oneclick.js";
import { extractSalary } from "../src/salary.js";
import { packJob } from "../src/jobpack.js";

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
// smartrecruiters e ashby: modo assistido (a extensão preenche, a pessoa clica em Enviar). Não é "1 clique".
const AUTO = { greenhouse: true, workable: true, smartrecruiters: true, ashby: true };
const boards = JSON.parse(await readFile(new URL("./boards-ie.json", import.meta.url), "utf8")).boards;
const seen = new Set(COMPANIES.map(([p, s]) => `${p}:${s.toLowerCase()}`));
const companies = [...COMPANIES, ...boards.filter(([p, s]) => !seen.has(`${p}:${s.toLowerCase()}`) && seen.add(`${p}:${s.toLowerCase()}`))];

// Fontes novas (só leitura de feeds públicos de divulgação): Recruitee, Personio, Teamtailor, Pinpoint, Breezy.
// Registradas aqui e não em src/feed.js: o navegador copia src/feed.js sozinho e não tem src/providers/.
Object.assign(PLATFORMS, SOURCES);
// Empregadores candidatos (hotelaria, varejo, limpeza, cuidados): a sonda tenta os feeds públicos de cada um.
// 404 ou nenhuma vaga na Irlanda = fica de fora. As vagas ainda passam pelo filtro de local do buildFeed.
try {
  const cand = JSON.parse(await readFile(new URL("./sources-candidates.json", import.meta.url), "utf8")).candidates || [];
  const pr = await probeCandidates(cand, { get, getText, inScope: (j) => inIreland(j.location), concurrency: 3, gapMs: 150 });
  let added = 0;
  for (const f of pr.found) { const k = `${f.platform}:${f.slug.toLowerCase()}`; if (!seen.has(k)) { seen.add(k); companies.push([f.platform, f.slug, f.name]); added++; } }
  console.log(`Candidatos: ${cand.length} empregadores, ${pr.tried} tentativas, ${added} com vagas na Irlanda${pr.found.length ? ": " + pr.found.map((f) => `${f.name} (${f.platform}, ${f.ie})`).join(", ") : ""}`);
} catch (e) { console.log("  ! candidatos: " + e.message); }

const t0 = Date.now();
const feed = await buildFeed(get, { companies, log: (m) => console.log("  " + m) });
await addForms(feed, get, { ghSpec, wkSpec, classifySpec, log: (m) => console.log("  " + m) });
// Salário só quando o anúncio diz (src/salary.js) e a leitura da vaga pronta para o celular (src/jobpack.js, campo "a").
let withPay = 0;
for (const j of feed.jobs) { const s = !j.salary && extractSalary(j.description || ""); if (s) j.salary = s.text; if (j.salary) withPay++; j.a = packJob(j); }
console.log(`Salário no anúncio: ${withPay} vagas`);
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
