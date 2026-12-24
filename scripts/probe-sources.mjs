// Sonda dos feeds públicos novos (Recruitee, Personio, Teamtailor, Pinpoint, Breezy) para empregadores irlandeses.
// Roda no GitHub Actions (internet aberta). Só lê os feeds de divulgação de vagas: sem login, sem formulário, sem envio.
// Uso: node scripts/probe-sources.mjs <saída> [candidatos.json] [mínimo de vagas na Irlanda]
// Grava <saída>/sources-found.json com as linhas prontas para scripts/boards-ie.json. Revise antes de copiar:
// um subdomínio adivinhado pode ser de outra empresa com o mesmo nome (confira "sample").
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { probeCandidates } from "../src/providers/catalog.js";
import { getText, UA } from "../src/providers/util.js";
import { inIreland, remoteEurope } from "../src/feed.js";

const out = process.argv[2] || "probe-out";
const file = process.argv[3] || new URL("./sources-candidates.json", import.meta.url);
const min = Number(process.argv[4] || 3);
const { candidates } = JSON.parse(await readFile(file, "utf8"));

async function get(url) {
  const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": UA }, redirect: "manual", signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
const text = (url) => getText(url, { tries: 1, timeoutMs: 20000 });

const t0 = Date.now();
const res = await probeCandidates(candidates, { get, getText: text, inScope: (j) => inIreland(j.location) || remoteEurope(j.location), min, concurrency: 3, gapMs: 250, log: (m) => console.log("  " + m) });
await mkdir(out, { recursive: true });
const lines = res.found.map((f) => [f.platform, f.slug, f.name]);
await writeFile(`${out}/sources-found.json`, JSON.stringify({ probed_at: new Date().toISOString(), min, tried: res.tried, found: res.found, boards: lines, errors: res.errors }, null, 1));
console.log(`\n${res.tried} feeds tentados em ${((Date.now() - t0) / 1000).toFixed(0)}s; ${res.found.length} empregadores com ${min}+ vagas na Irlanda:`);
for (const f of res.found) console.log(`  ${f.platform}:${f.slug} ${f.name} [${f.area}] ${f.ie} na Irlanda (${f.part} meio período) ex.: ${f.sample[0] || ""}`);
if (res.errors.length) console.log(`Erros (${res.errors.length}):\n  ` + res.errors.slice(0, 20).join("\n  "));
