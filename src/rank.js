// Ordem das vagas: o encaixe continua sendo a nota (e o portão de 60%). Aqui só muda a ORDEM:
// vaga nova sobe um pouco, vaga perto de casa sobe, vaga muito antiga desce, e o que a pessoa
// ensinou ("Não quero", salvar, enviar) ajusta no máximo 8 pontos, sempre com o motivo escrito.
// Puro e sem DOM: Node, navegador e worker. Contrato em agents5/rank-contract.md.
import { countiesOf, NEAR } from "./places.js";
import { SECTOR_LABEL } from "./feed.js";
import { titlePhrases } from "./search-core.js";

export const NEW_DAYS = 3;
export const PREF_MAX = 8;
const HARD = new Set(["language", "licence", "visa", "off_field", "stamp2_hours"]);
const DAY = 864e5;

export const ageDays = (j, now = Date.now()) => {
  const t = Date.parse(j?.posted_at || "");
  return Number.isFinite(t) ? Math.max(0, (now - t) / DAY) : null;
};
export const isNew = (j, now = Date.now()) => { const a = ageDays(j, now); return a != null && a <= NEW_DAYS; };
export const companyKey = (s) => String(s || "").toLowerCase().replace(/\s*\(.*\)\s*/g, " ").replace(/\b(inc|ltd|limited|plc|group|ireland|dac|uc)\b|[^a-z0-9]/g, "");
const scoreOf = (j) => j.match_score ?? j.score ?? 0;
const blockersOf = (j) => j.match_data?.blockers || j.match?.blockers || j.blockers || [];
const famOf = (j) => j.match_data?.family || j.match?.family || j.family || null;

// Condados da pessoa: os escolhidos no perfil e a cidade onde mora. "Remote" vira um aviso à parte.
export function homeOf(profile) {
  const chosen = (profile?.ireland?.counties || []).filter(Boolean);
  const home = new Set(), near = new Set();
  for (const c of chosen) for (const x of countiesOf(c)) if (x !== "*") home.add(x);
  for (const x of countiesOf(profile?.personal?.location || "")) if (x !== "*") home.add(x);
  for (const h of home) for (const n of NEAR[h] || []) if (!home.has(n)) near.add(n);
  return { home, near, remote: chosen.some((c) => /remote|remoto/i.test(c)) };
}
const placeOf = (j) => { const cs = countiesOf(j.location || ""); return { cs, remote: !!j.remote || /remote/i.test(j.location || "") || cs.has("*") }; };

// ---------- Preferências aprendidas (o armazenamento fica em public/prefs.js) ----------
// prefs = { v: 1, f: { "sector:retail": [salvou, nãoQuero], ... }, names: { chave: rótulo }, hide: { id: data } }
export function featuresOf(j) {
  const out = [];
  if (j.sector && j.sector !== "other") out.push([`sector:${j.sector}`, `da área ${SECTOR_LABEL[j.sector] || j.sector}`]);
  const fam = famOf(j);
  if (fam) out.push([`fam:${fam}`, "de cargos parecidos"]);
  const co = companyKey(j.company);
  if (co) out.push([`co:${co}`, `da ${String(j.company).replace(/\s*\(.*\)\s*/, "").trim()}`]);
  const { cs, remote } = placeOf(j);
  const c = [...cs].find((x) => x !== "*");
  if (c) out.push([`city:${c}`, `em ${c}`]); else if (remote) out.push(["city:remote", "remotas"]);
  return out;
}
// Que parte da vaga o motivo do "Não quero" atinge.
const REASON = { cidade: ["city:"], area: ["sector:", "fam:"], empresa: ["co:"] };
export function recordSignal(prefs, j, signal, reason = "") {
  const p = prefs && prefs.v === 1 ? prefs : { v: 1, f: {}, names: {}, hide: {} };
  const keys = signal === "down" ? REASON[reason] : null;
  if (signal === "down" && !keys) return p; // "outro motivo": só esconde a vaga, não aprende nada
  for (const [k, label] of featuresOf(j)) {
    if (keys && !keys.some((x) => k.startsWith(x))) continue;
    const c = (p.f[k] ||= [0, 0]);
    c[signal === "up" ? 0 : 1]++;
    p.names[k] = label;
  }
  return p;
}
const WEIGHT = { co: 6, fam: 5, city: 5, sector: 4 };
const pl = (n, a, b) => `${n} ${n === 1 ? a : b}`;
// Ajuste de −8 a +8 e a frase do porquê. Só conta o que tem 2 sinais ou mais (um clique solto não muda nada).
export function prefDelta(j, prefs) {
  if (!prefs?.f) return { delta: 0, why: "" };
  let sum = 0, best = null;
  for (const [k] of featuresOf(j)) {
    const c = prefs.f[k]; if (!c) continue;
    const [up, down] = c, n = up + down;
    if (n < 2) continue;
    const part = WEIGHT[k.split(":")[0]] * ((up - down) / (n + 1));
    sum += part;
    if (part && (!best || Math.abs(part) > Math.abs(best.part))) best = { part, up, down, label: prefs.names?.[k] || "" };
  }
  const delta = Math.round(Math.max(-PREF_MAX, Math.min(PREF_MAX, sum)));
  if (!delta || !best) return { delta: 0, why: "" };
  const why = delta > 0 ? `Subiu porque você salvou ou enviou ${pl(best.up, "vaga", "vagas")} ${best.label}.`
    : `Desceu porque você marcou "Não quero" em ${pl(best.down, "vaga", "vagas")} ${best.label}.`;
  return { delta, why };
}

// ---------- Ordem ----------
export function rankInfo(j, { home = null, prefs = null, now = Date.now() } = {}) {
  const score = scoreOf(j), age = ageDays(j, now), blocked = blockersOf(j).some((b) => HARD.has(b));
  const fresh = age != null && age <= NEW_DAYS;
  const stale = age != null && age > 60;
  let near = null;
  if (home && (home.home.size || home.remote)) {
    const { cs, remote } = placeOf(j);
    near = [...cs].some((c) => home.home.has(c)) ? "home" : [...cs].some((c) => home.near.has(c)) ? "near" : remote ? "remote" : cs.size ? "far" : null;
  }
  const pref = prefDelta(j, prefs);
  let bonus = (fresh ? 4 : age != null && age <= 7 ? 2 : 0)
    + (near === "home" ? 5 : near === "near" ? 2 : near === "remote" ? (home.remote ? 2 : 1) : 0)
    + Math.max(0, pref.delta);
  if (blocked) bonus = 0; // vaga com bloqueio (idioma, licença, visto, outra área) nunca sobe
  const value = score + bonus - (age > 180 ? 6 : stale ? 3 : 0) - (near === "far" ? 3 : 0) + Math.min(0, pref.delta);
  return { value, fresh, near, stale, blocked, pref };
}
// Busca digitada: o título com o cargo pedido vem antes (QA-24); o encaixe ordena dentro de cada grupo.
// titleMatcher(q)(título) → 0 (o título tem o cargo pedido, as mesmas frases da busca: search-core titlePhrases) ou 1.
const fold = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9+#]+/g, " ").trim();
export function titleMatcher(query) {
  const ph = titlePhrases(query).map(fold).filter(Boolean);
  if (!ph.length) return null;
  return (title) => { const t = ` ${fold(title)} `; return ph.some((p) => t.includes(` ${p} `) || t.includes(` ${p}s `) || t.includes(` ${p}es `)) ? 0 : 1; };
}
// Devolve uma cópia ordenada; cada vaga ganha j.rank. No topo (top), no máximo perCompany por empresa.
export function rankJobs(jobs, { profile = null, prefs = null, now = Date.now(), top = 10, perCompany = 2, query = "" } = {}) {
  const home = profile ? homeOf(profile) : null, hit = titleMatcher(query);
  const list = (jobs || []).map((j, i) => ({ j, i, g: hit ? hit(j.title) : 0, r: rankInfo(j, { home, prefs, now }) }));
  list.sort((a, b) => a.g - b.g || b.r.value - a.r.value || scoreOf(b.j) - scoreOf(a.j) || a.i - b.i);
  const head = [], rest = [], per = new Map();
  for (const x of list) {
    const k = companyKey(x.j.company);
    // O limite por empresa não passa uma vaga do cargo buscado para depois das outras.
    if (head.length < top && (!k || (per.get(k) || 0) < perCompany)) { head.push(x); per.set(k, (per.get(k) || 0) + 1); } else rest.push(x);
  }
  const out = [...head, ...rest];
  if (hit) out.sort((a, b) => a.g - b.g);
  return out.map(({ j, r }) => Object.assign(j, { rank: r }));
}

// ---------- "Por que esta vaga", numa linha ----------
const RISK = {
  language: (m) => `pede ${(m.languages_missing || []).join(", ") || "outro idioma"} fluente`,
  licence: (m) => `pede ${(m.licences_missing || []).join(", ") || "uma licença"}`,
  visa: () => "não patrocina visto",
  off_field: () => "é de outra área",
  stamp2_hours: (m) => (m.hours_per_week > 20 ? `pede ${m.hours_per_week}h por semana (Stamp 2: até 20h nas aulas)` : "parece tempo integral (Stamp 2: até 20h nas aulas)"),
  english_level: () => "pede inglês fluente",
};
export function whyLine(j) {
  const m = j.match_data || j.match || null;
  if (!m) return "";
  const pros = [];
  if (m.title_fit >= 0.8) pros.push("mesmo tipo de cargo que você busca");
  const k = (m.keywords_matched || []).length;
  if (k) pros.push(`${pl(k, "competência pedida aparece", "competências pedidas aparecem")} no seu perfil`);
  if (j.rank?.near === "home") pros.push("perto de você");
  if (j.rank?.fresh) pros.push("publicada nos últimos 3 dias");
  const b = (m.blockers || []).find((x) => RISK[x]);
  const risk = b ? RISK[b](m) : m.seniority_gap ? "é para um nível acima do seu"
    : m.years?.need && m.years?.exact && m.years.have < m.years.need ? `pede ${m.years.need}+ anos de experiência` : "";
  const out = (pros.length ? pros.slice(0, 3).join(", ") : "") + (risk ? `${pros.length ? ". " : ""}Atenção: ${risk}` : "");
  return out ? out.charAt(0).toUpperCase() + out.slice(1) + "." : "";
}
