// Verifica as páginas de carreira (Greenhouse/Lever/Ashby): quais respondem e quantas vagas na Irlanda têm.
// Uso: node scripts/check-boards.mjs   (ou EMPLOYER_BOARDS="greenhouse:x,lever:y" node scripts/check-boards.mjs)
import { boardsFromEnv, parsers, inIreland } from "../src/providers/boards.js";

let okCount = 0;
for (const [p, slug] of boardsFromEnv()) {
  try {
    const res = await fetch(parsers[p].url(slug), { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) { console.log(`✗ ${p}:${slug} → HTTP ${res.status}`); continue; }
    const jobs = parsers[p].list(await res.json(), slug);
    const ie = jobs.filter((j) => inIreland(j.location, j.remote));
    okCount++;
    console.log(`✓ ${p}:${slug} → ${jobs.length} vagas, ${ie.length} na Irlanda${ie[0] ? ` (ex.: ${ie[0].title} — ${ie[0].location})` : ""}`);
  } catch (e) { console.log(`✗ ${p}:${slug} → ${e.message}`); }
}
console.log(`\n${okCount} página(s) respondendo.`);
