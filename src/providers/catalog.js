// Catálogo dos feeds públicos novos e a sonda que descobre quais empregadores irlandeses usam cada um.
// A sonda só lê os feeds de divulgação de vagas (os mesmos que os sites de carreira usam). Não abre formulário,
// não faz login e não envia nada. Roda no GitHub Actions, que tem internet aberta: scripts/probe-sources.mjs.
import { recruitee } from "./recruitee.js";
import { personio } from "./personio.js";
import { teamtailor } from "./teamtailor.js";
import { pinpoint } from "./pinpoint.js";
import { breezy } from "./breezy.js";
import { slugOk } from "./util.js";

export const SOURCES = { recruitee, personio, teamtailor, pinpoint, breezy };

// Subdomínios prováveis a partir do nome: "Press Up Group" -> pressupgroup, press-up-group, pressup.
export function slugVariants(name = "", extra = []) {
  const base = String(name).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/['’.]/g, "");
  const words = base.split(/[^a-z0-9]+/).filter(Boolean);
  const core = words.filter((w) => !["the", "and", "ltd", "limited", "group", "ireland", "irl", "plc", "co"].includes(w));
  const out = [...extra, words.join(""), words.join("-"), core.join(""), core.join("-")];
  return [...new Set(out.map((s) => String(s).toLowerCase()).filter((s) => { try { return slugOk(s) === s; } catch { return false; } }))];
}

// candidates: [[nome, área, [subdomínios extras]], ...]. inScope(job) -> vaga conta (Irlanda ou remoto na Europa).
// Devolve { found, tried, errors }. "found" é para revisão humana: um subdomínio adivinhado pode ser de outra empresa.
export async function probeCandidates(candidates, { get, getText, inScope, sources = SOURCES, min = 1, concurrency = 3, gapMs = 0, log = () => {} } = {}) {
  const tasks = [];
  for (const [name, area, extra = []] of candidates) {
    for (const [pid, src] of Object.entries(sources)) tasks.push({ name, area, pid, src, slugs: slugVariants(name, extra) });
  }
  const found = [], errors = [];
  let tried = 0, i = 0;
  const work = async () => {
    while (i < tasks.length) {
      const t = tasks[i++];
      for (const slug of t.slugs) {
        tried++;
        let jobs;
        try { jobs = await t.src.list(get, slug, t.name, { getText, details: false }); }
        catch (e) { if (e.cause?.code !== "ENOTFOUND" && !/\b(404|410|403|301|302)\b|não é|inválido/.test(String(e.message))) errors.push(`${t.pid}:${slug} ${e.message}`); jobs = null; }
        if (gapMs) await new Promise((ok) => setTimeout(ok, gapMs));
        if (!jobs?.length) continue;
        const ie = jobs.filter(inScope);
        log(`${t.pid}:${slug} ${jobs.length} vagas, ${ie.length} na Irlanda`);
        if (ie.length >= min) {
          found.push({ platform: t.pid, slug, name: t.name, area: t.area, ie: ie.length, total: jobs.length, part: ie.filter((j) => j.hours === "part").length, sample: ie.slice(0, 4).map((j) => `${j.title} (${j.location})`) });
          break; // achou esta empresa nesta plataforma: não tenta outros subdomínios
        }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, tasks.length)) }, work));
  found.sort((a, b) => b.ie - a.ie);
  return { found, tried, errors };
}
