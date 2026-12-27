// Leitura de vagas e de perfis, sem IA e sem dependências (servidor e navegador).
// - analyzeJob: separa o anúncio em seções (requisitos, tarefas, desejáveis, institucional) e extrai competências com peso.
// - indexProfile: o que o perfil prova (cada competência com a frase de onde veio).
// - normaliseBullet, lintText, verifyClaims: ajustes seguros de texto, clichês e checagem de que nada foi inventado.
import {
  TAXONOMY, TERM, FAMILIES, JOB_HEADINGS, LANGS, VERBS, PAST_TO_PRESENT, NOUNISH, RESULT_WORDS, CLICHES, FALSE_FRIENDS, UNCOUNTABLE,
  MISSPELL, UK, UK_CONTEXT, LANG_CASE, PT_MONTHS, PT_TITLES, AI_STYLE, AI_TAIL, LANG_PT, PT_EN, isPortuguese,
} from "./lexicon.js";

export const lower = (s) => String(s ?? "").toLowerCase();
const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\/#]/g, "\\$&");
export const words = (s) => String(s || "").split(/\s+/).filter(Boolean);
// Mistura final (fmix32): sem ela, "% n" dependia só do fim da string e quase toda carta caía na mesma variante.
export function hashStr(s) {
  let h = 7;
  for (const c of String(s)) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0;
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return h >>> 0;
}

// ---------- Visto ----------
export function detectVisa(text) {
  const t = lower(text);
  if (/(no|not|unable to|cannot|can't|do not|don't|won't|does not|doesn't) (currently )?(offer|provide|support)?( (visa|work permit|employment permit|visa, employment permit or work permit))? ?sponsor/.test(t)
    || /sponsorship (is )?(not |un)available/.test(t)
    || /must (already )?(have|hold|be eligible|possess)[^.]{0,40}(right|permission|eligib|entitle|authori[sz]ed|permit)[^.]{0,20}work/.test(t)
    || /(must|need to|required to) be (legally )?(eligible|entitled|authori[sz]ed) to work/.test(t)
    || /(valid|full) (right|permission|eligibility) to work in (ireland|the eu|the eea|europe)/.test(t)
    || /(stamp 4|eu\/eea (citizen|passport))[^.]{0,20}(required|only|essential)/.test(t)) return 0;
  if (/(visa|work permit|employment permit) sponsorship (is )?(available|provided|offered|possible)|will sponsor|happy to sponsor|can sponsor|critical skills employment permit|work permit (support|provided|sponsorship)|relocation and visa support|sponsors immigration/.test(t)) return 1;
  return null;
}

// ---------- Competências num texto ----------
// Devolve Map(id → { n, surface, at }) com as competências da taxonomia achadas no texto.
export function findTerms(text, { exclude = [] } = {}) {
  const s = String(text || ""), out = new Map();
  if (!s.trim()) return out;
  const ex = exclude.map(lower).filter(Boolean);
  for (const t of TAXONOMY) {
    t.re.lastIndex = 0;
    let m;
    while ((m = t.re.exec(s))) {
      const surf = lower(m[0]);
      const win = s.slice(Math.max(0, m.index - 60), m.index + m[0].length + 60);
      if (t.guard && t.guard.test(win)) continue;
      if (t.near && !t.near.test(win.replace(m[0], " "))) continue;
      if (ex.some((e) => e === surf || e.split(/\s+/).includes(surf))) continue;
      const cur = out.get(t.id);
      if (cur) cur.n++; else out.set(t.id, { n: 1, surface: m[0], at: m.index });
    }
  }
  return out;
}

// ---------- Título ----------
const PLACE = /\b(ireland|dublin( \d+)?|cork|galway|limerick|waterford|kilkenny|athlone|sligo|dundalk|drogheda|wexford|kildare|meath|wicklow|letterkenny|ennis|tralee|naas|swords|navan|carlow|mullingar|shannon|tullamore|portlaoise|castlebar|clonmel|bray|maynooth|leixlip|blanchardstown|sandyford|tallaght|london|emea|uk|europe|eu|remote|hybrid|on-?site|monkstown|dunboyne|kilmacanogue|liffey valley|eastgate|sallynoggin|ennis road|nordics|dach|benelux|uki|mea|cee|italy|france|germany|spain|medit)\b/i;
export function cleanTitle(title, company = "") {
  let t = String(title || "").replace(/\s+/g, " ").trim();
  // "39hr Full Time Sales Assistant" → "Sales Assistant": horas e jornada vão para A.hours, não para o cargo.
  t = t.replace(/^\d+(\.\d+)?\s*(hrs?|hours?|h)\b\.?\s*/i, "").replace(/^(full|part)[- ]time\s+(?=[A-Z])/i, "");
  // Segmento igual ao nome da empresa ("Stock Assistant, Kurt Geiger" na Kurt Geiger) não é cargo nem equipe.
  const coKey = String(company || "").toLowerCase().replace(/\s*\b(ltd|limited|plc|inc|group|ireland)\b\.?/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  if (coKey) t = t.split(/\s*,\s*/).filter((x, i) => i === 0 || x.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() !== coKey).join(", ");
  t = t.replace(/\((?:[^)]*\b(speaking|speaker|fluency|fluent|english|french|german|dutch|italian|spanish|polish|swedish|remote|hybrid|ftc|contract|maternity|temporary|part[- ]time|full[- ]time|m\/f|f\/m|m\/w|h\/f)\b[^)]*)\)/gi, " ");
  t = t.replace(/\b\d+\s*(month|mth)s?\s*(ftc|fixed[- ]term( contract)?|contract)\b/gi, " ").replace(/\b(ftc|fixed[- ]term contract|temporary|maternity cover)\b/gi, " ");
  const parts = t.split(/(\s+[-–—|]\s+|,\s+(?=[A-Z]))/);
  let keep = parts[0];
  for (let i = 1; i < parts.length; i += 2) {
    const x = (parts[i + 1] || "").trim();
    if (!x || PLACE.test(x) || /\d+\s*h(ours|rs)?\b|\/\s*week|per week|part[- ]time|full[- ]time|\bftc\b|speaking|english|german|french|dutch|italian|spanish|polish/i.test(x)) continue;
    keep += (/,/.test(parts[i]) ? ", " : " - ") + x;
  }
  t = keep.replace(/(\w)\s*\/\s+(?=\w)|(\w)\s+\/\s*(?=\w)/g, "$1$2 / ").replace(/\s+(\d|I{1,3}|IV)$/, "").replace(/\s+/g, " ").replace(/[-–,\s]+$/, "").trim();
  if (t === t.toUpperCase() && /[A-Z]{3}/.test(t)) t = t.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\b(Qa|It|Hr|Ui|Ux|Gpos|Pos|Foh|Boh|Hca|Csm|Ap|Ar|Hgv|Psa|Sme|Emea|Uki|Ie|Uk|Eu|Pa|Ea|Cnc|Hse|Qhse|Ehs|Gm|Ceo|Cfo|Cto|Coo|Vp)\b/g, (w) => w.toUpperCase());
  return t.replace(/^\w/, (c) => c.toUpperCase());
}
export function familyOf(title) {
  const t = String(title || "");
  for (const [id, re] of FAMILIES) if (re.test(t)) return id;
  return null;
}
export function titleSim(a, b) {
  if (!a || !b) return 0.15;
  if (a === b) return 1;
  const fa = FAMILIES.find(([id]) => id === a);
  return fa && fa[2].includes(b) ? 0.6 : 0.15;
}

// ---------- Seções do anúncio ----------
function headingOf(line) {
  const l = line.trim();
  if (l.length > 70 || l.length < 3 || /^[•·▪●◦*\-–]/.test(l) || /\.$/.test(l)) return null;
  const t = l.toLowerCase().replace(/[:?!]+$/, "").replace(/\s+/g, " ").trim();
  for (const [k, re] of JOB_HEADINGS) if (re.test(t)) return k;
  const marked = /[:?]$/.test(l) || (l === l.toUpperCase() && /[A-Z]{3}/.test(l));
  if (!marked || words(l).length > 9) return null;
  if (/offer|benefit|perk|reward|why (join|work)|what you('|’)ll get|equal|privacy|diversity|about (us|the company)|who we are|company|culture|policies|salary|compensation/.test(t)) return "boiler";
  if (/plus|bonus|nice|prefer|desir|advantage/.test(t)) return "nice";
  if (/bring|need|looking for|require|qualif|profile|you are|about you|skills|must|essential|ideal|who thrives|you have|experience/.test(t)) return "req";
  if (/\bdo\b|doing|role|responsib|day in|job will|duties|achieve|impact|opportunity|success looks|will you/.test(t)) return "resp";
  return null;
}
export function segmentJob(text) {
  const out = { intro: [], req: [], resp: [], nice: [], boiler: [] };
  let cur = "intro", headings = 0;
  for (const raw of String(text || "").split(/\n+/)) {
    const l = raw.replace(/\s+/g, " ").trim();
    if (!l) continue;
    const h = headingOf(l);
    if (h) { cur = h; headings++; continue; }
    let k = cur;
    if (k !== "boiler" && /\b(a plus|an advantage|advantageous|desirable|nice to have|bonus|preferred|would be (great|helpful|beneficial))\b/i.test(l)) k = "nice";
    if (/equal opportunit|regardless of|privacy (policy|notice)|reasonable accommodation|we process (your )?(personal )?data|pension|bike to work|cycle to work|employee assistance|staff discount|% discount|health insurance|life assurance|fair chance|arrest and conviction/i.test(l)) k = "boiler";
    out[k].push(l);
  }
  return Object.assign(out, { headings });
}

// ---------- Idiomas, anos, horas ----------
const LRE = `(${LANGS.join("|")})`;
export function requiredLanguages(title, lines = []) {
  const out = new Map();
  const add = (l, req, src) => { l = lower(l); if (l === "english") return; const c = out.get(l); if (!c || req > c.req) out.set(l, { lang: l, req, src }); };
  const t = lower(title);
  for (const m of t.matchAll(new RegExp(`${LRE}[- ]?(speaking|speaker|fluency|fluent)|\\(${LRE}\\)|-\\s*${LRE}\\s*($|-)`, "g"))) add(m[1] || m[3] || m[4], 2, title);
  if (/\bdach\b/.test(t)) add("german", 2, title);
  if (/\bbenelux\b/.test(t)) add("dutch", 2, title);
  if (/\bnordics?\b/.test(t)) out.set("anyOf:nordic", { anyOf: ["swedish", "norwegian", "danish", "finnish"], req: 2, src: title });
  for (const item of lines) {
    const text = typeof item === "string" ? item : item.text, section = typeof item === "string" ? "req" : item.section;
    const s = lower(text);
    if (!/\b(fluen\w*|native|proficien\w*|business[- ]level|written and (spoken|verbal)|spoken and written|speak(ing|er)?s?|language)\b/.test(s)) continue;
    const langs = [...new Set([...s.matchAll(new RegExp(`\\b${LRE}\\b`, "g"))].map((m) => m[1]).filter((l) => l !== "english"))];
    if (!langs.length) continue;
    const nice = section === "nice" || /advantag|a plus|desirable|bonus|nice to have|preferred|would be (great|helpful)|is beneficial/.test(s);
    if (/\bor\b/.test(s) && langs.length > 1) { out.set("anyOf:" + langs.join("|"), { anyOf: langs, req: nice ? 1 : 2, src: text }); continue; }
    langs.forEach((l) => add(l, nice ? 1 : 2, text));
  }
  return [...out.values()];
}
const NUMW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
export function yearsRequired(lines) {
  let best = null, ctx = null;
  for (const l of lines) {
    const s = lower(l).replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\b(?=\s*\+?\s*(\(\d+\)\s*)?years?)/g, (w) => String(NUMW[w]));
    const m = s.match(/(\d{1,2})\s*\+?\s*(?:-|–|to)?\s*(\d{1,2})?\s*\+?\s*years?('|’)?\s*(?:of\s+)?((?:[\w/&-]+\s+){0,6}?)(experience|in|working|as)\b(.{0,60})/);
    if (!m || /founded|history|\bago\b|years? old|\bage\b|(company|business) (is|was|has|with)|over the (last|past)/.test(s)) continue;
    const n = Number(m[1]);
    if (n > 0 && n <= 15 && (best === null || n < best)) { best = n; ctx = (m[4] + m[5] + m[6]).replace(/[.;,].*$/, "").trim(); }
  }
  return { min: best, ctx };
}
export function hoursOf(text) {
  const t = lower(text);
  const m = t.match(/\b(\d{1,2})\s*(?:h|hrs|hours)\s*(?:\/|per|a)\s*week|\b(\d{1,2})\s*h\/week|\b(\d{1,2})[- ]hours?[- ](?:per[- ])?week/);
  // "30hr Sales Assistant", "(24 hrs)", "16 Hours Contract": horas da semana escritas sem "per week" (QA-13).
  const m2 = m ? null : t.match(/\((\d{1,2})\s?hrs?\)|\b(\d{1,2})\s?hrs?\b(?!\s*(?:service|support|gym|operation|shift|days?|notice|cover|clock|a day|per day))|\b(\d{1,2})\s?hours?\s+contract/);
  const n2 = m2 ? Number(m2[1] || m2[2] || m2[3]) : null;
  const n = m ? Number(m[1] || m[2] || m[3]) : n2 >= 4 && n2 <= 45 && (m2[1] || ![12, 24].includes(n2)) ? n2 : null;
  const part = (n && n < 30) || /part[- ]?time|\bweekend (staff|work)|casual|\brelief\b/.test(t);
  const full = (n && n >= 35) || /full[- ]?time|permanent full|\b(3[5-9]|40) ?(h|hrs|hours)\b/.test(t);
  return { kind: part && !(full && !n) ? "part_time" : full ? "full_time" : "unknown", perWeek: n };
}

// ---------- Análise da vaga ----------
const SECW = { title: 1.2, req: 1.0, resp: 0.6, nice: 0.35, intro: 0.2, boiler: 0 };
const cache = new Map();
// Licenças e registros que a vaga exige e que não se aprendem no primeiro dia.
// job: o que a vaga pede; prof: o que no perfil prova que a pessoa tem. Só conta fora de "desirable/advantage".
export const LICENCES = [
  { id: "hgv", pt: "carteira de caminhão (C/C1/CE)", title: /driver|motorista/i, job: /\b(hgv|lgv|c\+e|class\s*c[12]?e?|cat(egory)?\.?\s*c[12]?e?|c[12]?\s*(\/|or|and)\s*c[12]?e?\s*(valid\s*)?licen|c[12]?e?\s+licen|rigid|artic(ulated)?)\b/i, prof: /\b(hgv|lgv|c\+e|class\s*c|cat(egory)?\.?\s*c|c1?e?\s+licen|rigid|truck driv|lorry driv|caminh[aã]o|cnh\s*(c|d|e)\b)/i },
  { id: "pcv", pt: "carteira de ônibus (D/D1)", title: /driver|motorista/i, job: /\b(pcv|cat(egory)?\.?\s*d1?\b|d1?\s+licen|bus licen)/i, prof: /\b(pcv|cat(egory)?\.?\s*d|d1?\s+licen|bus driv|[ôo]nibus|cnh\s*(d|e)\b)/i },
  { id: "forklift", pt: "licença de empilhadeira", job: /forklift\s*(licen[cs]e|ticket|cert)|rtitb|(counterbalance|reach truck|vna)\s*(licen|ticket|cert)/i, prof: /forklift|empilhadeira|reach truck|counterbalance|rtitb/i },
  { id: "psa", pt: "licença PSA (segurança)", job: /\bpsa\s*(licen|card|registered|accredited|approved)|private security authority|licensed by the psa/i, prof: /\bpsa\b/i },
  { id: "safepass", pt: "Safe Pass", job: /safe\s*pass/i, prof: /safe\s*pass/i },
  { id: "nmbi", pt: "registro no NMBI (enfermagem)", job: /\bnmbi\b|nursing and midwifery board/i, prof: /\bnmbi\b|nursing and midwifery board/i },
  { id: "coru", pt: "registro no CORU", job: /\bcoru\b/i, prof: /\bcoru\b/i },
  { id: "driving", pt: "carteira de motorista", job: /\b(full|clean|valid|current)\s+(irish\s+|eu\s+|manual\s+)?(driving|driver'?s)\s+licen[cs]e|driving licen[cs]e (is )?(essential|required|a must)|must (hold|have) a (full |clean |valid )*(driving|driver'?s) licen/i, prof: /driv(ing|er'?s) licen|carteira de motorista|\bcnh\b|habilita[cç][aã]o|own (car|transport)|\bdriver\b/i },
];
const OPTIONAL = /desirable|advantage|advantageous|nice to have|preferred|preferable|a plus|bonus|ideally|would be great|not (essential|required|necessary)|no .{0,20}required|or willing(ness)? to (obtain|get)|working towards/i;
export function requiredLicences(title, sections) {
  const lines = [String(title || ""), ...(sections?.req || []), ...(sections?.resp || []), ...(sections?.intro || [])];
  const out = [];
  for (const L of LICENCES) {
    if (L.title && !L.title.test(title || "")) continue;
    if (lines.some((l) => L.job.test(l) && !OPTIONAL.test(l))) out.push({ id: L.id, pt: L.pt });
  }
  return out;
}
export function missingLicences(A, profile) {
  const p = profile || {};
  const txt = JSON.stringify([p.summary, p.skills, p.certifications, p.experience, p.additional, p.knowledgeBank, p.education, p.licences]);
  return (A?.licences || []).filter((l) => !LICENCES.find((x) => x.id === l.id).prof.test(txt));
}

export function analyzeJob(job) {
  const key = `${job?.id || ""}|${job?.title}|${job?.company}|${job?.location || ""}|${!!job?.remote}|${(job?.description || "").length}|${(job?.description || "").slice(0, 200)}`;
  if (cache.has(key)) return cache.get(key);
  const title = String(job?.title || ""), company = String(job?.company || "").replace(/\s*\(.*\)\s*/, " ").trim();
  const desc = String(job?.description || "");
  const sections = segmentJob(desc);
  const w = { ...SECW, intro: sections.headings ? SECW.intro : 1.0 };
  // A própria empresa (e a dona dela) não é competência: "Fin, now part of Salesforce" não pede Salesforce.
  const exclude = [company, ...company.split(/[\s/&]+/).filter((x) => x.length > 2)];
  const parent = desc.slice(0, 400).match(/(?:now part of|part of|acquired by|owned by|a division of)\s+([A-Z][\w&.-]+)/);
  if (parent) exclude.push(parent[1]);
  const terms = new Map();
  const note = (id, sec, line, n = 1) => {
    const t = TERM[id], soft = t.kind === "soft" ? 0.3 : 1, sw = w[sec] * soft;
    const cur = terms.get(id) || { id, label: t.label, phrase: t.phrase, kind: t.kind, base: 0, weight: 0, hits: 0, required: false, where: new Set(), line: "" };
    if (sw > cur.base) { cur.base = sw; cur.line = line; }
    if (sw > 0) cur.hits += n;
    cur.weight = cur.base ? Math.min(1.5 * soft, cur.base + 0.1 * Math.max(0, cur.hits - 1)) : 0;
    if (sw > 0 && (sec === "req" || sec === "title" || (sec !== "nice" && /\b(must|required|essential|minimum)\b/i.test(line)))) cur.required = true;
    cur.where.add(sec);
    terms.set(id, cur);
  };
  const ct = cleanTitle(title, company);
  for (const [id, h] of findTerms(ct, { exclude })) if (TERM[id].kind !== "lang") note(id, "title", title, h.n);
  for (const sec of ["req", "resp", "nice", "intro", "boiler"]) for (const line of sections[sec]) {
    for (const [id, h] of findTerms(line, { exclude })) if (TERM[id].kind !== "lang") note(id, sec, line, h.n);
  }
  const live = [...terms.values()].filter((t) => t.weight > 0).map((t) => ({ ...t, where: [...t.where] })).sort((a, b) => b.weight - a.weight);
  const nonBoiler = ["req", "resp", "nice", "intro"].flatMap((sec) => sections[sec].map((text) => ({ text, section: sec })));
  const yr = yearsRequired([...sections.req, ...sections.resp, ...sections.intro, ...sections.nice]);
  const A = {
    title, cleanTitle: ct, company, family: familyOf(ct) || familyOf(title),
    sections, hasHeadings: sections.headings > 0, terms: live,
    languages: requiredLanguages(title, nonBoiler),
    yearsMin: yr.min, yearsContext: yr.ctx,
    seniority: /\b(head of|director|principal|lead\b|leader)/i.test(title) ? "lead" : /\bsenior|sr\.?\b|\biii\b/i.test(title) ? "senior" : /junior|graduate|entry|intern|trainee|apprentice/i.test(title) ? "junior" : "mid",
    hours: hoursOf(`${title}\n${desc}`), visa: detectVisa(desc),
    studentsOk: /students?( on stamp 2)?( are)? welcome|stamp 2 (students )?welcome|suit(able|s) (for )?students/i.test(desc),
    location: String(job?.location || ""), remote: !!job?.remote || /remote/i.test(job?.location || ""),
    licences: requiredLicences(title, sections),
    responsibilities: sections.resp.map((l) => l.replace(/^[•·▪●◦*\-–]\s*/, "").trim()).filter((l) => l.length > 15).slice(0, 12),
  };
  if (cache.size > 300) cache.clear();
  cache.set(key, A);
  return A;
}

// ---------- Datas ----------
const MONTHS = { jan: 1, feb: 2, fev: 2, mar: 3, apr: 4, abr: 4, may: 5, mai: 5, jun: 6, jul: 7, aug: 8, ago: 8, sep: 9, set: 9, oct: 10, out: 10, nov: 11, dec: 12, dez: 12 };
export function parseMonth(s) {
  const t = lower(s).trim();
  if (!t) return null;
  if (/^(present|current|now|today|atual|atualmente|presente|hoje|o momento|até o momento|ongoing)$/.test(t)) return "present";
  let m = t.match(/^([a-zç]{3,})\.?\s+(\d{4})$/);
  if (m && MONTHS[m[1].slice(0, 3)]) return { y: +m[2], m: MONTHS[m[1].slice(0, 3)] };
  m = t.match(/^(\d{1,2})[/.-](\d{4})$/);
  if (m && +m[1] >= 1 && +m[1] <= 12) return { y: +m[2], m: +m[1] };
  m = t.match(/^(\d{4})$/);
  if (m) return { y: +m[1], m: null };
  m = t.match(/(\d{4})/);
  return m ? { y: +m[1], m: null } : null;
}
export function fixDateText(s) {
  const t = String(s || "").trim();
  if (/^(atual|atualmente|presente|hoje|o momento|até o momento|current|now|today)$/i.test(t)) return "Present";
  return t.replace(/^([a-zç]{3,})\.?(\s+\d{4})$/i, (all, mo, y) => {
    const k = mo.slice(0, 3).toLowerCase();
    return ["fev", "abr", "mai", "ago", "set", "out", "dez"].includes(k) ? PT_MONTHS[k] + y : all;
  });
}
const monthIndex = (d, end) => (d === "present" ? null : d ? d.y * 12 + ((d.m ?? (end ? 12 : 1)) - 1) : null);
export function roleSpan(e, today = new Date()) {
  const s = parseMonth(e.start), en = parseMonth(e.end || (e.start ? "present" : ""));
  const now = today.getFullYear() * 12 + today.getMonth();
  const a = s && s !== "present" ? (s.m ? monthIndex(s) : s.y * 12 + 5) : null;
  const b = en === "present" || (!e.end && s) ? now : en ? (en.m ? monthIndex(en) : en.y * 12 + 5) : null;
  return { a, b, current: en === "present" || (!e.end && !!s), exact: a !== null && b !== null && b >= a, endedMonthsAgo: b === null ? null : Math.max(0, now - b) };
}

// ---------- Perfil ----------
const TEXT = (x) => (typeof x === "string" ? x : x?.name || x?.text || "");
export function indexProfile(profile, { today = new Date() } = {}) {
  const p = profile || {};
  const terms = new Map(), numbers = new Set(), orgs = new Set();
  const corpusParts = [];
  const add = (text, path, kind, strength, role, recency = 1) => {
    const s = String(text || "").trim();
    if (!s) return;
    corpusParts.push(s);
    for (const n of s.match(/\d[\d,.]*/g) || []) numbers.add(n.replace(/[,.]$/, "").replace(/,/g, ""));
    for (const [id] of findTerms(s)) {
      const list = terms.get(id) || [];
      list.push({ path, text: s, kind, strength, role, recency });
      terms.set(id, list);
    }
  };
  const roles = (p.experience || []).map((e, i) => {
    const sp = roleSpan(e, today);
    const rec = sp.current || (sp.endedMonthsAgo !== null && sp.endedMonthsAgo < 36) ? 1 : sp.endedMonthsAgo !== null && sp.endedMonthsAgo < 72 ? 0.8 : sp.endedMonthsAgo === null ? 0.9 : 0.6;
    return { i, fam: familyOf(e.role) || familyOf(`${e.role} ${e.company}`), ...sp, recency: rec };
  });
  (p.experience || []).forEach((e, i) => {
    const r = roles[i].recency;
    if (e.company) orgs.add(lower(String(e.company).replace(/\s*\(.*\)/, "")).trim());
    add(`${e.role || ""} at ${e.company || ""}`, `experience.${i}.role`, "role", 0.9, i, r);
    (e.bullets || []).forEach((b, k) => add(b, `experience.${i}.bullets.${k}`, "bullet", 1, i, r));
    (e.hidden || []).forEach((b, k) => add(b, `experience.${i}.hidden.${k}`, "hidden", 1, i, r));
    if ((e.tech || []).length) add(e.tech.join(", "), `experience.${i}.tech`, "tech", 0.8, i, r);
    if (e.location) corpusParts.push(e.location);
    for (const d of [e.start, e.end]) for (const n of String(d || "").match(/\d+/g) || []) numbers.add(n);
  });
  (p.skills || []).forEach((s, k) => add(TEXT(s), `skills.${k}`, "skill", 0.6));
  (p.knowledgeBank || []).forEach((b, k) => { add(b.text, `knowledgeBank.${k}.text`, "bank", 0.9); if ((b.tags || []).length) add(b.tags.join(", "), `knowledgeBank.${k}.tags`, "bank", 0.85); });
  (p.projects || []).forEach((pr, k) => { add(`${pr.name || ""}: ${pr.description || ""} ${(pr.tech || []).join(", ")}`, `projects.${k}`, "project", 1); if (pr.name) orgs.add(lower(pr.name)); });
  (p.certifications || []).forEach((c, k) => { add(TEXT(c), `certifications.${k}`, "cert", 1); });
  (p.education || []).forEach((e, k) => { add(`${e.degree || ""} ${e.school || ""}`, `education.${k}`, "edu", 0.7); if (e.school) orgs.add(lower(e.school)); for (const n of `${e.start} ${e.end}`.match(/\d+/g) || []) numbers.add(n); });
  if (p.summary) add(p.summary, "summary", "summary", 0.5);
  if (p.personal?.headline) add(p.personal.headline, "personal.headline", "summary", 0.5);
  const languages = (p.languages || []).map((l) => {
    const name = typeof l === "string" ? l.replace(/\s*\(.*$/, "") : l.name || "", level = typeof l === "string" ? (l.match(/\((.*)\)/)?.[1] || "") : l.level || "";
    const lv = lower(level);
    const fluent = /native|nativ[oa]|mother tongue|materna|bilíngue|bilingue|fluent|fluente|\bc2\b|\bc1\b|proficient|bilingual|advanced|avançad|ielts ?(7|8|9)|toefl ?(1[01]\d)/.test(lv);
    const professional = fluent || /\bb2\b|upper[- ]intermediate|working proficiency|professional/.test(lv);
    return { name, level, fluent, professional, known: !!lv.trim() };
  });
  for (const l of languages) {
    corpusParts.push(`${l.name} ${l.level}`);
    for (const n of String(l.level).match(/\d[\d.]*/g) || []) numbers.add(n.replace(/\.$/, ""));
    const en = LANG_PT[lower(l.name).trim()] || l.name;
    if (en !== l.name) corpusParts.push(lower(en));
    const id = `lang_${lower(en).trim()}`;
    if (TERM[id]) terms.set(id, [...(terms.get(id) || []), { path: "languages", text: `${l.name} ${l.level}`, kind: "lang", strength: l.professional ? 1 : 0.4, recency: 1 }]);
  }
  const families = new Map();
  for (const r of (p.targetRoles || [])) { const f = familyOf(r); if (f) families.set(f, Math.max(families.get(f) || 0, 1)); }
  roles.forEach((r) => { if (r.fam) families.set(r.fam, Math.max(families.get(r.fam) || 0, r.recency >= 1 ? 1 : 0.7)); });
  const corpus = lower(corpusParts.join(" \n "));
  return { terms, roles, languages, families, numbers, orgs, corpus };
}
export function evidenceOf(P, id) {
  const list = P.terms.get(id) || [];
  let best = null, s = 0;
  for (const e of list) { const v = e.strength * (e.recency ?? 1); if (v > s) { s = v; best = e; } }
  return { has: Math.min(1, s), best, list };
}
export function yearsIn(P, { fam = null, fams = null, termId = null, strict = false } = {}) {
  const spans = [];
  let exact = true;
  for (const r of P.roles) {
    let w = 0;
    if (fam) w = r.fam === fam ? 1 : !strict && titleSim(fam, r.fam) >= 0.6 ? 0.5 : 0;
    if (termId && (P.terms.get(termId) || []).some((e) => e.role === r.i && (e.kind === "bullet" || e.kind === "hidden" || e.kind === "role" || e.kind === "tech"))) w = Math.max(w, 1);
    if (fams && fams.includes(r.fam)) w = 1;
    if (!fam && !fams && !termId) w = 1;
    if (!w) continue;
    if (!r.exact) { exact = false; continue; }
    spans.push([r.a, r.b, w]);
  }
  // Une períodos que se sobrepõem (peso maior vence no trecho comum).
  const months = new Map();
  for (const [a, b, w] of spans) for (let m = a; m <= b; m++) months.set(m, Math.max(months.get(m) || 0, w));
  const total = [...months.values()].reduce((x, y) => x + y, 0);
  return { years: Math.round((total / 12) * 10) / 10, exact: exact && spans.length > 0 };
}

// Anos numa área ampla (a mesma conta em todas as versões do CV): atendimento, mão na massa, análise, tecnologia, escritório.
export const AREA = { cs: "client", support: "client", sales: "client", retail: "client", hosp_front: "client", security: "client", office: "office", hr: "office", legal: "office",
  kitchen: "hands", cleaning: "hands", logistics: "hands", construction: "hands", care: "care", childcare: "care", data: "analytic", ops: "analytic", finance: "analytic", marketing: "office", tech: "tech" };
export const AREA_NOUN = { client: "customer-facing roles", office: "office and administration roles", hands: "hands-on roles", care: "care roles", analytic: "data and operations roles", tech: "software roles" };
const FAM_AREA_NOUN = { kitchen: "professional kitchens", logistics: "warehouse and logistics roles", cleaning: "cleaning and housekeeping roles", construction: "construction roles", hosp_front: "hospitality roles", retail: "retail roles" };
export function careerYears(P, fam) {
  const area = AREA[fam] || null;
  const fams = area ? Object.keys(AREA).filter((f) => AREA[f] === area) : null;
  const inArea = fams ? yearsIn(P, { fams }) : { years: 0, exact: false };
  const total = yearsIn(P, {});
  // "hands-on roles" é vago: se toda a experiência da área é de uma família só, diz qual.
  const mine = area ? [...(P.families?.keys?.() || [])].filter((f) => AREA[f] === area) : [];
  const noun = mine.length === 1 && FAM_AREA_NOUN[mine[0]] ? FAM_AREA_NOUN[mine[0]] : area ? AREA_NOUN[area] : "";
  return { area, noun, years: inArea.exact ? Math.floor(inArea.years) : 0, total: total.exact ? Math.floor(total.years) : 0 };
}

// ---------- Ajustes seguros de texto ----------
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const keepCase = (from, to) => (/^[A-Z]/.test(from) ? cap(to) : to);
export function fixWords(text) {
  let t = String(text || "");
  const changes = [];
  const swap = (re, to, kind) => {
    t = t.replace(re, (m, ...rest) => {
      const rep = typeof to === "function" ? to(m, ...rest) : keepCase(m, to);
      if (rep !== m) changes.push({ kind, from: m, to: rep });
      return rep;
    });
  };
  for (const [w, r] of Object.entries(MISSPELL)) swap(new RegExp(`\\b${w}\\b`, "gi"), r, "spelling");
  for (const [w, r] of Object.entries(UNCOUNTABLE)) swap(new RegExp(`\\b${w}\\b`, "gi"), r, "grammar");
  for (const [re, rep, , auto] of FALSE_FRIENDS) if (auto && rep) swap(new RegExp(re.source, "gi"), typeof rep === "function" ? (m) => keepCase(m, rep(m)) : rep, "false_friend");
  for (const [w, r] of Object.entries(UK)) {
    if (UK_CONTEXT[w] && !UK_CONTEXT[w].test(t)) continue;
    // Nomes próprios e de produto ("Program Manager" em título de vaga americana, "Resume.io") ficam.
    swap(new RegExp(`(?<![\\w.])${w}(?![\\w.])`, "gi"), (m) => (UK_CONTEXT[w] || /^[a-z]/.test(m) || !/^[A-Z][a-z]/.test(m) || /^[A-Z]/.test(m) ? keepCase(m, r) : m), "uk_spelling");
  }
  swap(/\b(driving|forklift|full|clean) license\b/gi, (m) => m.replace(/license/i, "licence"), "uk_spelling");
  swap(/\b(training|graduate|loyalty|apprenticeship|exchange|volunteer|development) program(s?)\b/gi, (m) => m.replace(/program/i, "programme"), "uk_spelling");
  swap(new RegExp(`\\b(${LANG_CASE.join("|")})\\b`, "g"), (m) => cap(m), "capitalisation");
  return { text: t, changes };
}
function gerundBase(w) {
  const g = lower(w);
  if (!g.endsWith("ing") || g.length < 5) return null;
  const st = g.slice(0, -3);
  for (const c of [st, st + "e", st.replace(/(.)\1$/, "$1")]) if (VERBS[c]) return c;
  return null;
}
// Ajusta um item de experiência sem acrescentar fato: verbo no começo, tempo verbal, grafia, falsos cognatos.
export function normaliseBullet(text, { current = false } = {}) {
  const changed = [];
  let t = String(text || "").replace(/^[•·▪●◦*\-–]\s*/, "").replace(/\s+/g, " ").trim();
  const verbForm = (base) => (current ? base : VERBS[base]);
  let m = t.match(/^(?:i was |was |i am |am )?(?:responsible for|in charge of)\s+(\w+ing)\b\s*/i);
  if (m && gerundBase(m[1])) { t = cap(verbForm(gerundBase(m[1]))) + " " + t.slice(m[0].length); changed.push("weak_opener"); }
  m = t.match(/^(duties|tasks|responsibilities)( included| include)?:\s*/i) || t.match(/^(duties|tasks|responsibilities) (included|include|were|involved)\s+(?=\w+ing\b)/i);
  if (m) { t = t.slice(m[0].length); changed.push("weak_opener"); }
  // "Responsible for a team of 5" → "Supervised a team of 5"; "Responsible for customer service" → "Handled customer service".
  // Mesmo fato, com verbo no começo (o que o recrutador lê primeiro). Sem número ou resultado novo.
  m = t.match(/^(?:i was |was |i am |am )?(?:responsible for|in charge of)\s+(?=(?:a |the |my )?(?:team|crew|group|staff) of\b)/i);
  if (m) { t = cap(current ? "supervise" : "supervised") + " " + t.slice(m[0].length); changed.push("weak_opener"); }
  m = t.match(/^(?:i was |was |i am |am )?(?:responsible for|in charge of)\s+(?=(?:the |all |daily |weekly )?[a-z]+(?:\s|$))(?!\w+ing\b)/i);
  if (m) { t = cap(current ? "handle" : "handled") + " " + t.slice(m[0].length); changed.push("weak_opener"); }
  m = t.match(/^i\s+(\w+)/i);
  if (m && (VERBS[lower(m[1])] || PAST_TO_PRESENT[lower(m[1])])) { t = t.replace(/^i\s+/i, ""); changed.push("pronoun"); }
  m = t.match(/^(\w+ing)\b/);
  if (m && gerundBase(m[1])) { t = cap(verbForm(gerundBase(m[1]))) + t.slice(m[1].length); changed.push("gerund"); }
  m = t.match(/^(\w+)(\s+(\S+))?/);
  if (!current && m) {
    const v = lower(m[1]), next = lower(m[3] || "");
    if (VERBS[v] && VERBS[v] !== v && !PAST_TO_PRESENT[v]) {
      const clear = !NOUNISH.has(v) || /^(the|a|an|my|our|all|new|\d|\d+\+?|customers?|clients?|staff|team|teams|over|up|more|daily|weekly|stock|orders|deliveries|calls|payments|reports?|data|accounts?|projects?|it|them|and)$/.test(next);
      if (clear && !/^(of|for|to|-|–|is|was)$/.test(next)) { t = cap(VERBS[v]) + t.slice(m[1].length); changed.push("tense"); }
    }
  }
  // "Opened and closing the store" / "Made coffees and serving customers": o segundo verbo acompanha o primeiro.
  if (changed.some((c) => c === "gerund" || c === "weak_opener")) {
    // Vírgula só em lista ("A, B and C"); ", cutting costs by 30%" é consequência e fica como está.
    t = t.replace(/(,| and| or)\s+(\w+ing)\b/g, (x, sep, g, at, all) => {
      const b = gerundBase(g);
      if (!b || (sep === "," && !/\b(and|or) \w+(ing|ed)\b/.test(all.slice(at + x.length)))) return x;
      return `${sep} ${current ? b : VERBS[b]}`;
    });
  }
  const fw = fixWords(t);
  if (fw.changes.length) { t = fw.text; changed.push(...new Set(fw.changes.map((c) => c.kind))); }
  if (/^[a-z]/.test(t)) { t = cap(t); changed.push("capital"); }
  if (/[^.]\.$/.test(t) && !/\b(etc|ltd|inc|co)\.$/i.test(t)) { t = t.slice(0, -1); changed.push("period"); }
  return { text: t, changed };
}
export const startsWithVerb = (t) => {
  const w = lower(String(t).match(/^[A-Za-z]+/)?.[0] || "");
  return VERBS[w] ? "present" : PAST_TO_PRESENT[w] ? "past" : /^(set up|carried out|followed up|took over|looked after)\b/i.test(t) ? "past" : null;
};
export const hasNumber = (t) => /\d/.test(t) || /\b(two|three|four|five|six|seven|eight|nine|ten|dozens?|hundreds?|thousands?)\b/i.test(t);
export const hasResult = (t) => RESULT_WORDS.test(t);

// ---------- Texto limpo (sem marcas invisíveis nem travessão) ----------
// Espaços especiais, caracteres invisíveis, aspas curvas e travessão longo viram o equivalente simples.
export function normaliseText(text, { dash = true } = {}) {
  let t = String(text ?? "");
  t = t.replace(/[\u00a0\u2007\u202f\u2009\u200a\u2002\u2003]/g, " ").replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/g, "");
  t = t.replace(/[\u2018\u2019\u201b\u2032]/g, "'").replace(/[\u201c\u201d\u201f\u2033]/g, '"').replace(/\u2026/g, "...");
  if (dash) {
    // "A — B" e "A—B" em frase: vírgula. Faixas "2019 – 2021" ficam como estão.
    t = t.replace(/\s*\u2014\s*/g, ", ").replace(/(\D)\s+[\u2013-]{1,2}\s+(?=\D)/g, (m, a) => `${a}, `);
  }
  return t.replace(/,\s*,/g, ",").replace(/[ \t]{2,}/g, " ").replace(/\s+([,.;:])/g, "$1").replace(/^[,\s]+/, "").trim();
}

// Marcas de texto de IA num trecho: [{ excerpt, severity, kind, to? }]. "to" existe quando a troca é segura.
export function aiStyle(text) {
  const s = String(text || ""), out = [];
  for (const [re, sev, rep] of AI_STYLE) {
    re.lastIndex = 0;
    const m = re.exec(s);
    if (!m) continue;
    const to = rep == null ? undefined : typeof rep === "function" ? rep(m[0]) : rep;
    out.push({ excerpt: m[0].trim(), severity: sev, kind: "ai", ...(to !== undefined ? { to: keepCase(m[0], to) } : {}) });
  }
  for (const [re, sev] of CLICHES) { const m = s.match(re); if (m) out.push({ excerpt: m[0].trim(), severity: sev, kind: "cliche" }); }
  if (/\u2014/.test(s)) out.push({ excerpt: "—", severity: "high", kind: "dash", to: ", " });
  AI_TAIL.lastIndex = 0;
  const tails = s.match(AI_TAIL) || [];
  if (tails.length) out.push({ excerpt: tails[0].replace(/^,\s*/, ""), severity: tails.length > 1 ? "high" : "med", kind: "tail" });
  return out;
}
// Aplica só as trocas seguras de aiStyle (verbo pomposo → simples, adjetivo vazio sai, travessão → vírgula).
export function humanise(text) {
  let t = String(text || "");
  const changes = [];
  for (const [re, , rep] of AI_STYLE) {
    if (rep == null) continue;
    re.lastIndex = 0;
    t = t.replace(re, (m) => { const to = keepCase(m, typeof rep === "function" ? rep(m) : rep); if (to !== m) changes.push({ from: m.trim(), to: to.trim() }); return to; });
  }
  if (/\u2014/.test(t)) { changes.push({ from: "—", to: "," }); t = t.replace(/\s*\u2014\s*/g, ", "); }
  // Artigo depois de apagar um adjetivo ("a seamless experience" → "an experience").
  t = t.replace(/\b(a|A) (?=[aeiouAEIOU](?!u[a-z]|ni|se|ser|sual|tili|ro\b|n?e\b))/g, (m, a) => `${a === "A" ? "An" : "an"} `).replace(/\b(an|An) (?=[b-df-hj-np-tv-zB-DF-HJ-NP-TV-Z])(?!hour|honest|heir|MSc|SQL|SME|SEO|FAQ|NHS)/g, (m, a) => `${a === "An" ? "A" : "a"} `);
  t = t.replace(/[ \t]{2,}/g, " ").replace(/\s+([,.;:])/g, "$1").replace(/^\s*[a-z]/, (c) => c.toUpperCase()).trim();
  return { text: t, changes };
}

// ---------- Revisão de texto (clichês, IA, falsos cognatos) ----------
export function lintText(text, { kind = "cv", path, job } = {}) {
  const s = String(text || ""), out = [];
  const f = (id, severity, title_pt, excerpt, fix_pt, extra = {}) => out.push({ id, category: "english", severity, title_pt, detail_pt: "", path, excerpt, fix_pt, ...extra });
  for (const [re, sev, hint] of CLICHES) {
    const m = s.match(re);
    if (!m) continue;
    const severity = kind === "cv" ? (sev === "high" ? "medium" : sev === "med" ? "low" : "info") : sev === "high" ? "high" : sev === "med" ? "medium" : "low";
    f("eng.cliche", severity, "Frase pronta / cara de texto de IA", m[0].trim(), hint ? `Troque por um fato concreto (${hint}).` : "Corte ou troque por um fato concreto do seu trabalho.");
  }
  for (const h of aiStyle(s)) {
    if (h.kind === "cliche") continue;
    if (h.kind === "dash") { f("eng.ai_tell", kind === "cv" ? "medium" : "high", "Travessão longo (—): marca típica de texto de IA", "—", "Use vírgula ou ponto final."); continue; }
    const severity = kind === "cv" ? (h.severity === "high" ? "medium" : h.severity === "med" ? "low" : "info") : h.severity === "high" ? "high" : h.severity === "med" ? "medium" : "low";
    f("eng.ai_style", severity, h.kind === "tail" ? "Frase que termina em “…, ensuring/driving…” (ritmo de texto de IA)" : "Expressão típica de texto de IA", h.excerpt, h.to !== undefined ? `Troque por “${h.to.trim() || "(apagar)"}”.` : "Diga com palavras simples o que você fez e o resultado.", h.to !== undefined ? { to: h.to } : {});
  }
  for (const [re, , expl, auto] of FALSE_FRIENDS) {
    const m = s.match(re);
    if (m && !auto) f("eng.false_friend", "medium", "Falso cognato", m[0], expl);
  }
  if (kind !== "cv") {
    if (/!/.test(s)) f("eng.ai_tell", "medium", "Ponto de exclamação em carta formal", "!", "Use ponto final.");
    const sents = s.split(/(?<=[.?!])\s+/).map((x) => words(x).length).filter((n) => n > 2);
    if (sents.length >= 5) {
      const mean = sents.reduce((a, b) => a + b, 0) / sents.length;
      let run = 0, maxRun = 0;
      for (const n of sents) { run = Math.abs(n - mean) < 3 ? run + 1 : 0; maxRun = Math.max(maxRun, run); }
      if (maxRun >= 4) f("eng.ai_tell", "medium", "Frases todas do mesmo tamanho (ritmo de robô)", "", "Misture frases curtas e longas.");
    }
    if ((s.match(/\b\w+, \w+,? and \w+\b/g) || []).length >= 3) f("eng.ai_tell", "medium", "Muitas listas de três", "", "Corte para dois itens ou dê um exemplo.");
  }
  if (kind === "letter") {
    const n = words(s).length;
    if (n < 80 || n > 300) f("letter.length", n > 300 ? "high" : "medium", `Carta com ${n} palavras`, "", "O ideal é entre 150 e 230 palavras.");
    if (!/^dear\b/i.test(s.trim())) f("letter.salutation", "medium", "Sem saudação", "", "Comece com “Dear Hiring Manager,”.");
    if (job?.description && ngramOverlap(s, job.description, 9)) f("letter.copy", "high", "Trecho copiado do anúncio", "", "Reescreva com suas palavras.");
  }
  for (const sentence of s.split(/(?<=[.?!])\s+|\n+/)) if (sentence.length > 20 && isPortuguese(sentence)) { f("eng.pt", kind === "cv" ? "blocker" : "high", "Texto em português", sentence.slice(0, 160), "Escreva em inglês (o CV e a carta vão para empresas na Irlanda)."); break; }
  return out;
}
export function ngramOverlap(a, b, n = 8) {
  const ta = lower(a).match(/[a-z0-9']+/g) || [], tb = lower(b).match(/[a-z0-9']+/g) || [];
  if (ta.length < n || tb.length < n) return false;
  const set = new Set();
  for (let i = 0; i + n <= tb.length; i++) set.add(tb.slice(i, i + n).join(" "));
  for (let i = 0; i + n <= ta.length; i++) if (set.has(ta.slice(i, i + n).join(" "))) return true;
  return false;
}

// ---------- Nada inventado ----------
const COMMON_CAPS = new Set(("i dear kind regards hiring manager thank thanks the a an at in on of for and to with my our your as from by stamp ireland irish eu eea english portuguese " +
  "spanish french german italian dutch present january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec " +
  "monday tuesday wednesday thursday friday saturday sunday cv it hr ceo uk dublin cork galway limerick").split(" "));
// Cargos do perfil em português e as traduções que o app pode usar no lugar deles (não contam como cargo inventado).
function roleTranslations(profile) {
  return (profile?.experience || []).flatMap((e) => {
    const r = String(e.role || "").trim();
    return [...(isPortuguese(r) ? PT_TITLES.find(([re]) => re.test(r))?.[1] || [] : []), enRole(r) || ""];
  }).filter(Boolean).map(lower);
}
export function verifyClaims(output, profile, { job = null, allowNumbers = [], P = null } = {}) {
  P = P || indexProfile(profile);
  const issues = [];
  const texts = [];
  if (typeof output === "string") texts.push(...output.split(/(?<=[.?!])\s+|\n+/).map((x) => ({ s: x, me: /\b(i|i'm|i've|i'd|my|me)\b/i.test(x) })));
  else if (output) {
    if (output.summary) texts.push(...String(output.summary).split(/(?<=[.?!])\s+/).map((s) => ({ s, me: true })));
    for (const e of output.experience || []) for (const b of e.bullets || []) texts.push({ s: b, me: true });
    for (const a of output.additional || []) texts.push({ s: a.text, me: true });
  }
  const jobText = lower(`${job?.title || ""} ${job?.company || ""} ${job?.description || ""}`);
  const allowed = new Set(allowNumbers.map(String));
  let totalYears = null;
  for (const { s, me } of texts) {
    if (!me) continue;
    // Números que são parte de nomes (Stamp 1G, B2, C1) ou da linha fixa de autorização de trabalho não são “fatos”.
    // Distrito postal ("Dublin 2", "D02", "Dublin 6W") também não é fato.
    const sn = s.replace(/\bstamp\s*\d+[a-z]?\b/gi, " ").replace(/up to (20|40) hours/gi, " ").replace(/\b(dublin|cork)\s+\d{1,2}w?\b|\bD\d{2}\b/gi, " ");
    for (const raw of sn.match(/(?<![A-Za-z\d])\d[\d,.]*/g) || []) { // "p99" é nome de métrica, não o número 9
      const n = raw.replace(/[,.]$/, "").replace(/,/g, "");
      // “N years' experience”: vale se o perfil tem pelo menos N anos somados.
      if (new RegExp(`(^|\\D)${escRe(n)}\\+?\\s*years?`).test(sn) && Number(n) <= (totalYears ??= yearsIn(P, {}).years) + 0.5) continue;
      if (P.numbers.has(n) || allowed.has(n) || lower(job?.title || "").includes(n) || (!/^(19|20)\d\d$/.test(n) && jobText && new RegExp(`(^|\\D)${escRe(n)}(\\D|$)`).test(jobText) && /\b(role|you|your|this|the job|hours a week)\b/i.test(s))) continue;
      if (/^(19|20)\d\d$/.test(n) && P.corpus.includes(n)) continue;
      issues.push({ kind: "number", token: raw, sentence: s });
    }
    const found = findTerms(s);
    const termWords = lower([...found].map(([id, f]) => `${TERM[id].label} ${f.surface || ""}`).join(" "));
    for (const [id] of found) {
      const t = TERM[id];
      if (t.kind === "soft") continue;
      // Área que os próprios cargos provam ("5 years in hospitality roles" para barista e garçom) não é competência inventada.
      if (t.kind === "domain" && (t.fams || []).some((f) => P.families.has(f) && P.roles.some((r) => r.fam === f))) continue;
      if (!P.terms.has(id) && !/\b(role|you|your|the ad|this job|position)\b/i.test(s)) issues.push({ kind: t.kind === "lang" ? "language" : "skill", token: t.label, sentence: s });
    }
    const caps = s.match(/(?<=\S\s+)[A-Z][\w&.'-]*(\s+[A-Z][\w&.'-]*)*/g) || [];
    // Cargo em português traduzido ("Auxiliar de cozinha" → "Kitchen Assistant") e nomes do anúncio sem vírgula ("Brown Thomas, Cork" → "Brown Thomas Cork").
    const ptRoles = roleTranslations(profile).join(" | ");
    const jobFlat = jobText.replace(/[,()]/g, " ").replace(/\s+/g, " ");
    for (const c of caps) {
      const k = lower(c).replace(/['’](m|s|d|ll|ve|re|t)$/, "").replace(/[.'’-]+$/, "").trim();
      if (!k || /^i('|’)/.test(lower(c)) || termWords.includes(k) || COMMON_CAPS.has(k) || k.split(/\s+/).every((w) => COMMON_CAPS.has(w)) || P.corpus.includes(k) || jobText.includes(k) || (k.length > 3 && jobFlat.includes(k)) || (ptRoles && ptRoles.includes(k)) || TAXONOMY.some((t) => lower(t.label) === k)) continue;
      issues.push({ kind: "org", token: c.replace(/[.'’-]+$/, ""), sentence: s });
    }
    const asRole = s.match(/\bwork(?:ed)? as (?:a |an )?([A-Za-z][\w &/-]+?)(?= at\b| in\b|[,.]|$)/i);
    const okRole = (x) => P.corpus.includes(x) || roleTranslations(profile).includes(x);
    if (asRole && !okRole(lower(asRole[1]).trim())) issues.push({ kind: "title", token: asRole[1], sentence: s });
  }
  return { ok: issues.length === 0, issues };
}

// Cargo em português → equivalente irlandês (o mais próximo da família da vaga). null se não conhecemos.
// Cargo em português montado por partes: "Analista de MIS Pleno" → "Mid-Level MIS Analyst", "Assistente Administrativo" →
// "Administrative Assistant". Só devolve se TODAS as palavras tiverem tradução conhecida; senão, null (nada de chute).
const ROLE_HEAD = { analista: "Analyst", assistente: "Assistant", auxiliar: "Assistant", coordenador: "Coordinator", coordenadora: "Coordinator", gerente: "Manager",
  supervisor: "Supervisor", supervisora: "Supervisor", desenvolvedor: "Developer", desenvolvedora: "Developer", programador: "Developer", programadora: "Developer",
  engenheiro: "Engineer", engenheira: "Engineer", "técnico": "Technician", "técnica": "Technician", tecnico: "Technician", tecnica: "Technician", operador: "Operator", operadora: "Operator",
  consultor: "Consultant", consultora: "Consultant", especialista: "Specialist", diretor: "Director", diretora: "Director", "estagiário": "Intern", "estagiária": "Intern", estagiario: "Intern", estagiaria: "Intern",
  "líder": "Lead", lider: "Lead", agente: "Agent", representante: "Representative", designer: "Designer", cientista: "Scientist", arquiteto: "Architect", arquiteta: "Architect", professor: "Teacher", professora: "Teacher" };
const ROLE_LEVEL = { "júnior": "Junior", junior: "Junior", jr: "Junior", pleno: "Mid-Level", "sênior": "Senior", senior: "Senior", sr: "Senior", trainee: "Trainee", chefe: "Head" };
const ROLE_FIELD = { dados: "Data", mis: "MIS", bi: "BI", sistemas: "Systems", sistema: "Systems", ti: "IT", "informática": "IT", informatica: "IT", software: "Software", suporte: "Support",
  "suporte técnico": "Technical Support", marketing: "Marketing", vendas: "Sales", comercial: "Sales", rh: "HR", "recursos humanos": "HR", financeiro: "Finance", "finanças": "Finance", financas: "Finance",
  "contábil": "Accounting", contabil: "Accounting", "logística": "Logistics", logistica: "Logistics", qualidade: "Quality", projetos: "Project", projeto: "Project", compras: "Purchasing",
  "operações": "Operations", operacoes: "Operations", atendimento: "Customer Service", "atendimento ao cliente": "Customer Service", "negócios": "Business", negocios: "Business",
  produto: "Product", produtos: "Product", processos: "Process", "banco de dados": "Database", redes: "Network", infraestrutura: "Infrastructure", testes: "Test", qa: "QA",
  "front-end": "Front-End", frontend: "Front-End", "back-end": "Back-End", backend: "Back-End", "full stack": "Full Stack", "full-stack": "Full Stack", web: "Web", mobile: "Mobile", dev: "Developer",
  "relatórios": "Reporting", relatorios: "Reporting", planejamento: "Planning", estoque: "Stock", "manutenção": "Maintenance", manutencao: "Maintenance", "produção": "Production", producao: "Production",
  "segurança": "Security", seguranca: "Security", "segurança da informação": "Information Security", "conteúdo": "Content", conteudo: "Content", "mídias sociais": "Social Media", "e-commerce": "E-commerce", ecommerce: "E-commerce" };
const ROLE_ADJ = { administrativo: "Administrative", administrativa: "Administrative", financeiro: "Finance", financeira: "Finance", comercial: "Sales", "contábil": "Accounting", contabil: "Accounting",
  "técnico": "Technical", "técnica": "Technical", "jurídico": "Legal", juridico: "Legal", "logístico": "Logistics", operacional: "Operations", "de dados": "Data" };
export function composeRole(role) {
  const r = String(role || "").trim().replace(/\s+/g, " ");
  const lw = lower(r);
  const head = lw.split(" ")[0];
  if (!ROLE_HEAD[head]) return null;
  let rest = lw.slice(head.length).trim(), level = "", adj = "", field = "";
  // Nível no fim ou logo depois do cargo: "Analista Pleno de Dados", "Analista de Dados Sênior", "Analista Jr."
  const lv = (t) => { const m = t.match(/(?:^|\s)(júnior|junior|jr\.?|pleno|sênior|senior|sr\.?|trainee)(?=\s|$)/); return m; };
  const m1 = lv(rest);
  if (m1) { level = ROLE_LEVEL[m1[1].replace(/\.$/, "")]; rest = (rest.slice(0, m1.index) + " " + rest.slice(m1.index + m1[0].length)).replace(/\s+/g, " ").trim(); }
  const a = rest.split(" ")[0];
  if (ROLE_ADJ[a]) { adj = ROLE_ADJ[a]; rest = rest.slice(a.length).trim(); }
  if (rest) {
    const f = rest.replace(/^(de|em|do|da|dos|das|no|na)\s+/, "").replace(/^(de|em|do|da|dos|das)\s+/, "").trim();
    const parts = f.split(/\s+(?:e|&)\s+/);
    const tr = parts.map((x) => ROLE_FIELD[x] || x.split(" ").map((w) => ROLE_FIELD[w] || (/^[A-Z0-9]{2,5}$/.test(role.split(/\s+/).find((o) => lower(o) === w) || "") ? w.toUpperCase() : null)).reduce((acc, w) => (acc === null || w === null ? null : `${acc} ${w}`.trim()), ""));
    if (tr.some((x) => !x)) return null;
    field = tr.join(" & ");
  }
  return [level, adj, field, ROLE_HEAD[head]].filter(Boolean).join(" ").replace(/\b(\w+) \1\b/g, "$1");
}
export function enRole(role, fam = null) {
  const r = String(role || "").trim();
  if (!r) return null;
  if (!isPortuguese(r) && !ROLE_HEAD[lower(r).split(/\s+/)[0]]) return null;
  const composed = composeRole(r);
  const opts = PT_TITLES.find(([re]) => re.test(r))?.[1];
  // Tradução por partes guarda a área ("Analista de Dados" → "Data Analyst"); a lista só ganha quando sabe mais ("Auxiliar de Cozinha").
  if (composed && (!opts || composed.split(" ").length > Math.min(...opts.map((o) => o.split(" ").length)))) return composed;
  if (!opts) return null;
  return fam ? [...opts].sort((a, b) => titleSim(fam, familyOf(b)) - titleSim(fam, familyOf(a)))[0] : opts[0];
}

// ---------- Tamanho estimado do CV ----------
export function estimatePages(cv) {
  const L = (s, per = 98) => Math.max(1, Math.ceil(String(s || "").length / per));
  let lines = 6;
  if (cv.summary) lines += 2.5 + L(cv.summary, 105);
  if (cv.skills?.length) lines += 2.5 + L(cv.skills.join("  ·  "), 105);
  if (cv.experience?.length) lines += 2.5;
  for (const e of cv.experience || []) lines += 2.6 + (e.bullets || []).reduce((n, b) => n + L(b, 92) + 0.15, 0);
  if (cv.additional?.length) lines += 2.5 + cv.additional.reduce((n, a) => n + L(a.text, 92), 0);
  if (cv.projects?.length) lines += 2.5 + cv.projects.reduce((n, p) => n + 1 + L(p.description), 0);
  if (cv.education?.length) lines += 2.5 + cv.education.length * 1.1;
  if (cv.certifications?.length) lines += 2.5 + cv.certifications.length;
  if (cv.languages?.length) lines += 3.5;
  return Math.round((lines / 54) * 100) / 100;
}

// ---------- Palavras do mercado (feed/market.json) ----------
export function buildMarket(jobs, { top = 30 } = {}) {
  const fams = {};
  for (const j of jobs) {
    const A = analyzeJob(j);
    if (!A.family) continue;
    const f = (fams[A.family] ||= { n: 0, df: {} });
    f.n++;
    for (const t of A.terms) if (t.weight >= 0.6 && t.kind !== "lang") f.df[t.id] = (f.df[t.id] || 0) + 1;
  }
  const families = {};
  for (const [k, f] of Object.entries(fams)) {
    if (f.n < 5) continue;
    families[k] = { n: f.n, terms: Object.entries(f.df).map(([id, c]) => ({ id, label: TERM[id].label, df: Math.round((c / f.n) * 100) / 100 }))
      .filter((t) => t.df >= 0.08).sort((a, b) => b.df - a.df).slice(0, top) };
  }
  return { updated_at: new Date().toISOString(), families };
}

// ---------- Rascunho em inglês de bullets em português ----------
// Puro e determinístico: troca palavra por palavra pelo PT_EN. Números, nomes próprios e termos já em inglês ficam como estão.
// O que não conhece volta entre colchetes ("[vitrinista]") para a pessoa completar. Nunca entra no CV sem a pessoa aceitar.
const PT_EN_RE = PT_EN.map(([pt, en]) => [new RegExp(`^(?:${pt})(?=$|[\\s,.;:!?)])`, "i"), en]);
const KEEP_EN = new Set(["dashboard", "dashboards", "kpi", "kpis", "etl", "power", "bi", "excel", "sql", "python", "crm", "erp", "sap", "espresso", "cappuccino", "latte", "art", "delivery", "check-in", "check-out", "online", "software", "marketing", "design", "e-commerce", "pizza", "sushi",
  "pub", "bar", "hotel", "hostel", "menu", "barista", "chef", "sous", "self-service", "drive-thru", "fast-food", "food", "service", "kpi", "kpis", "crm", "erp", "sap", "excel", "word", "office"]);
const plural = (w) => (/(s|sh|ch|x)$/.test(w) ? `${w}es` : /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : /f$/.test(w) ? `${w.slice(0, -1)}ves` : w === "child" ? "children" : `${w}s`);
export function draftEnglish(pt) {
  const src = String(pt || "").normalize("NFC").replace(/^[\s•·▪●◦*\-–]+/, "").trim();
  let rest = src.replace(/\b(\d{1,3})((?:\.\d{3})+)\b/g, (m, a, b) => a + b.replace(/\./g, ",")).replace(/\b(\d+),(\d{1,2})\b/g, "$1.$2").replace(/\b(\d+)\s+mil\b/gi, "$1,000");
  const out = [], unknown = [];
  let known = 0, total = 0, first = true;
  while (rest.length) {
    const sp = rest.match(/^[\s]+/);
    if (sp) { rest = rest.slice(sp[0].length); continue; }
    const pun = rest.match(/^[,.;:!?()]+/);
    if (pun) { out.push(pun[0]); rest = rest.slice(pun[0].length); continue; }
    const num = rest.match(/^(R\$\s?|€\s?|£\s?)?\d[\d,.]*(%|k\b)?/);
    if (num) { out.push(num[0]); rest = rest.slice(num[0].length); known++; total++; first = false; continue; }
    let hit = null;
    for (const [re, en] of PT_EN_RE) { const m = rest.match(re); if (m) { hit = [m[0], en, m]; break; } }
    if (hit) {
      let [m, en, mm] = hit;
      if (en.startsWith("~")) en = /s$/i.test(m) ? plural(en.slice(1)) : en.slice(1);
      en = en.replace(/\$(\d)/g, (_, k) => (mm[+k] || "").toLowerCase());
      // "organização da vitrine" → "organised the window display"
      if (/ d(a|o|as|os)$/i.test(m) && !/(the|of)$/.test(en)) en += " the";
      out.push(en); rest = rest.slice(m.length); known++; total++; first = false; continue;
    }
    const w = rest.match(/^[^\s,.;:!?()]+/)[0];
    rest = rest.slice(w.length); total++;
    // Nome próprio ou sigla (não no começo), termo técnico em inglês, palavra com dígito: copia.
    if ((!first && /^[A-Z0-9]/.test(w)) || /^[A-Z]{2,}/.test(w) || KEEP_EN.has(w.toLowerCase()) || VERBS[w.toLowerCase()] || PAST_TO_PRESENT[w.toLowerCase()]) { out.push(w); known++; }
    else { out.push(`[${w}]`); unknown.push(w); }
    first = false;
  }
  let en = out.filter(Boolean).join(" ").replace(/\s+([,.;:!?)])/g, "$1").replace(/\(\s+/g, "(").replace(/\b(the|a) the\b/g, "the").replace(/\bthe the\b/g, "the").replace(/\s+%/g, "%").replace(/\b(of|track of) the incoming\b/gi, "$1 incoming").replace(/\band of the\b/g, "and the").replace(/\b(increased|reduced|improved|cut|grew) the (sales|costs?|waiting time|errors?|complaints?|turnover|revenue)\b/gi, "$1 $2").replace(/[.;]+$/, "").trim();
  en = en.charAt(0).toUpperCase() + en.slice(1);
  const confidence = total ? Math.round((known / total) * 100) / 100 : 0;
  return { pt: src, en: confidence >= 0.5 && en ? en : null, confidence, unknown };
}
// Um rascunho por bullet em português do perfil (experiência). Não muda o perfil.
export function draftEnglishBullets(profile) {
  const out = [];
  (profile?.experience || []).forEach((e, i) => {
    for (const kind of ["bullets", "achievements"]) (e?.[kind] || []).forEach((b, k) => {
      const t = typeof b === "string" ? b : b?.text || "";
      if (!t || !isPortuguese(t)) return;
      out.push({ path: `experience.${i}.${kind}.${k}`, role: e.role || "", company: e.company || "", ...draftEnglish(t) });
    });
  });
  return out;
}
// Grava só o que a pessoa aceitou: [{ path, en }]. Texto vazio, ainda em português ou com "[...]" é ignorado.
export function applyDrafts(profile, accepted = []) {
  const p = JSON.parse(JSON.stringify(profile || {}));
  for (const a of accepted || []) {
    const m = String(a?.path || "").match(/^experience\.(\d+)\.(bullets|achievements)\.(\d+)$/);
    const en = String(a?.en || "").trim();
    if (!m || !en || /\[|\]/.test(en) || isPortuguese(en)) continue;
    const list = p.experience?.[+m[1]]?.[m[2]];
    if (!Array.isArray(list) || list[+m[3]] === undefined) continue;
    list[+m[3]] = typeof list[+m[3]] === "string" ? en : { ...list[+m[3]], text: en };
  }
  return p;
}
