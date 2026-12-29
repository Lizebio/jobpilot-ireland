// Lógica sem IA, pura (sem dependências): roda no servidor Node e no navegador (versão GitHub Pages).
// O anúncio é lido por seção (requisitos pesam mais que o texto institucional) e o perfil vira um índice de provas:
// o CV e a carta só usam o que o perfil prova, reorganizado e com ajustes seguros de texto (nada inventado).
import { TERM, FAMILY_NOUN, IMPLIES, PT_TITLES, PT_DEGREES, PT_FIELDS, PT_SKILLS, LANG_PT, LEVEL_PT, VERBS, PAST_TO_PRESENT, isPortuguese } from "./lexicon.js";
import {
  analyzeJob, indexProfile, evidenceOf, findTerms, familyOf, titleSim, yearsIn, normaliseBullet, startsWithVerb, hasNumber, hasResult,
  fixDateText, roleSpan, estimatePages, lintText, verifyClaims, missingLicences, hashStr, lower, words, detectVisa, enRole, composeRole, draftEnglish, fixWords, normaliseText, careerYears, aiStyle,
} from "./jobtext.js";
export { detectVisa } from "./jobtext.js";
import { unpackJob } from "./jobpack.js";

// ---------- Dicionário antigo (usado na importação de CV) ----------
export const SKILL_DICT = [
  "opera pms","fidelio","micros","cloudbeds","mews",
  "javascript","typescript","react","angular","vue","node","node.js","express","next.js","python","django","flask","fastapi",
  "java","spring","kotlin","c#",".net","go","golang","rust","php","laravel","ruby","rails","swift","ios","android","flutter",
  "sql","postgresql","mysql","mongodb","redis","elasticsearch","graphql","rest","api","microservices","kafka","rabbitmq",
  "aws","azure","gcp","docker","kubernetes","terraform","ci/cd","jenkins","github actions","linux","git","devops",
  "machine learning","data analysis","power bi","tableau","excel","pandas","spark","airflow","dbt","snowflake","etl",
  "figma","ux","ui","seo","google analytics","salesforce","hubspot","sap","jira","agile","scrum","kanban",
  "customer service","customer support","sales","account management","b2b","crm","zendesk","bookkeeping","payroll",
  "accounting","sage","xero","quickbooks","project management","prince2","pmp","stakeholder management","leadership",
  "barista","hospitality","food safety","haccp","manual handling","forklift","warehouse","logistics","retail",
  "cleaning","healthcare assistant","qqi","nursing","care","childcare","garda vetting","safe pass","driving licence",
  "english","portuguese","spanish","french","german","italian","communication","teamwork","problem solving",
  "testing","qa","selenium","cypress","jest","security","networking","cisco","itil","service desk","helpdesk",
];
export const norm = (s) => (s || "").toLowerCase();
export const hasTerm = (text, term) => {
  const esc = term.replace(/[.*+?^${}()|[\]\\/#]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`, "i").test(text);
};
export function scoreText(text, terms) {
  const t = norm(text);
  return terms.reduce((n, k) => n + (hasTerm(t, k) ? 1 : 0), 0);
}
const TEXT = (x) => (typeof x === "string" ? x : x?.name || x?.text || "");
const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\/#]/g, "\\$&");
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const lowerFirst = (s) => (s && !/^([A-Z]{2}|I\b|I')/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const list = (xs) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
// Sigla lida letra por letra: "an MIS Assistant", "an HR Officer", "an SEO Specialist"; "a BI Analyst".
const article = (w) => (/^[FHLMNRSX][A-Z]{1,4}\b/.test(w) || /^(hour|honest|heir|mba|msc|sql|seo|faq|nhs)/i.test(w) ? "an" : /^(uni|use|eu|one)/i.test(w) ? "a" : /^[aeio]/i.test(w) ? "an" : "a");
const coName = (c) => String(c || "").replace(/\s*\(([^)]*)\)\s*$/, "").trim();
// "3fe Coffee, Grand Canal Dock" → "3fe Coffee in Grand Canal Dock" (dentro de uma frase; no cabeçalho do emprego fica como a pessoa escreveu).
const coIn = (c) => { const [n, ...r] = coName(c).split(/,\s*/); return r.length && !/\d/.test(r.join("")) ? `${n} in ${r.join(", ")}` : coName(c); };
const PRO_QUAL = /^(acca|cima|aca|cpa|cfa|cipd|aat|ati|cta)\b/i;
const coDescriptor = (c) => (String(c || "").match(/\(([^)]{2,30})\)\s*$/)?.[1] || "").trim();
// "Aramark (Avoca)" → "Avoca"; "Primark / Penneys" → "Primark".
const brand = (c) => { const s = String(c || "").replace(/_global$/i, "").replace(/_/g, " "); const m = s.match(/\(([^)]+)\)\s*$/); return (m ? m[1] : s.split(/\s+\/\s+/)[0]).trim(); };

// Termos da vaga + competências do perfil fora da taxonomia (ex.: "Gainsight") citadas no anúncio.
function jobTerms(profile, A, P) {
  const out = A.terms.map((t) => ({ ...t, has: evidenceOf(P, t.id).has }));
  const W = { req: 1, resp: 0.6, nice: 0.35, intro: A.hasHeadings ? 0.2 : 1 };
  for (const s of profile.skills || []) {
    const name = TEXT(s).trim();
    if (!name || name.length > 40 || findTerms(name).size || isPortuguese(name)) continue;
    const re = new RegExp(`(?<![a-z0-9])${escRe(lower(name))}(?![a-z0-9])`, "i");
    for (const sec of ["req", "resp", "nice", "intro"]) {
      const line = A.sections[sec].find((l) => re.test(l));
      if (line) { out.push({ id: `free:${lower(name)}`, label: name, phrase: name, kind: "tool", weight: W[sec], required: sec === "req", where: [sec], line, has: 0.6 }); break; }
    }
  }
  return out.sort((a, b) => b.weight - a.weight);
}

// ---------- Encaixe ----------
export function heuristicMatch(profile, job, ctx = {}) {
  profile = profile || {};
  // Só o resumo da vaga (sem a descrição completa): as competências achadas valem menos.
  const thin0 = ctx.thin ?? (!job?.description || Boolean(job.snippet && job.description === job.snippet));
  // Sem a descrição, mas com a leitura feita no build do feed (campo "a", src/jobpack.js): vale como descrição completa.
  const packed = !ctx.A && thin0 && job?.a ? unpackJob(job.a, job) : null;
  const A = ctx.A || packed || analyzeJob(job), P = ctx.P || indexProfile(profile);
  const thin = packed ? false : thin0;
  const terms = jobTerms(profile, A, P);
  const den = terms.reduce((n, t) => n + t.weight, 0), num = terms.reduce((n, t) => n + t.weight * t.has, 0);
  const conf = Math.min(thin ? 0.5 : 1, den / 4);
  const coverage = den ? num / den : 0.5;
  const cov = coverage * conf + 0.5 * (1 - conf);
  // Cargo: família do título da vaga x famílias do perfil (cargos-alvo e experiências).
  let title = 0;
  for (const [f, w] of P.families) title = Math.max(title, titleSim(A.family, f) * w);
  if (!A.family || !P.families.size) {
    const roles = [...(profile.targetRoles || []), ...(profile.experience || []).map((e) => e.role)].map(lower);
    // Palavras genéricas ("engineer", "assistant") não provam que o cargo é o mesmo.
    const GENERIC = /^(senior|junior|engineer|engineering|manager|assistant|associate|specialist|operative|officer|executive|lead|staff|principal|consultant|analyst|technician|worker|member|team|general)$/;
    const hit = roles.some((r) => r && r.split(/\s+/).filter((w) => w.length > 3 && !GENERIC.test(w)).some((w) => hasTerm(lower(A.cleanTitle), w)));
    title = Math.max(title, hit ? 0.8 : 0.15);
  }
  const yrs = yearsIn(P, { fam: A.family });
  const yearsFit = A.yearsMin ? Math.max(0, Math.min(1, yrs.years / A.yearsMin)) : 0.8;
  const visa = profile.ireland?.visaStatus;
  // Stamp 2: até 20h por semana nas aulas. Vaga que diz 30h ou 35h passa do limite, mesmo sendo "part-time".
  const over20 = visa === "stamp2" && A.hours.perWeek > 20;
  const stamp2Clash = visa === "stamp2" && ((A.hours.kind === "full_time" && !A.studentsOk) || over20);
  let score = Math.round(100 * (0.5 * cov + 0.3 * title + 0.12 * yearsFit + 0.08 * (stamp2Clash ? 0 : 1)));
  const blockers = [];
  const speaks = (l) => P.languages.some((x) => lower(x.name).trim() === l && x.professional);
  const languages_missing = A.languages.filter((x) => x.req === 2 && !(x.anyOf ? x.anyOf.some(speaks) : speaks(x.lang))).map((x) => (x.anyOf ? x.anyOf.join(" / ") : x.lang));
  if (languages_missing.length) { score = Math.min(score, 20); blockers.push("language"); }
  // Licença ou registro obrigatório que o perfil não mostra (carteira C, empilhadeira, NMBI...).
  const licences_missing = missingLicences(A, profile);
  if (licences_missing.length) { score = Math.min(score, 35); blockers.push("licence"); }
  if ((visa === "needs_sponsorship" || visa === "stamp3") && A.visa === 0) { score = Math.min(score, 15); blockers.push("visa"); }
  if (stamp2Clash) { score -= 12; blockers.push("stamp2_hours"); }
  else if (visa === "stamp2" && A.hours.kind === "part_time") score += 10;
  else if (visa === "stamp2" && A.hours.kind !== "part_time" && !A.studentsOk) score -= 4;
  // Senioridade: vaga sênior/gestão para quem é estudante ou tem pouca experiência.
  const lead = P.terms.has("leadership");
  const totalYears = yearsIn(P, {}).years;
  const managedBefore = (profile.experience || []).some((e) => /manager|head|director|lead|supervisor|gerente|coordenador|coordinator|chefe|encarregad/i.test(e.role || ""));
  const mgrTitle = /\b(manager|head|director|lead|principal)\b/i.test(A.cleanTitle || A.title || "") && !/\b(account|customer success|success|community|social media|office|project|case|store|shift|assistant|duty) manager\b/i.test(A.cleanTitle || A.title || "");
  const student = visa === "stamp2";
  let seniorityGap = false;
  if ((A.seniority === "senior" || A.seniority === "lead") && totalYears < 3 && !lead) { score -= student ? 22 : 15; seniorityGap = true; }
  else if (mgrTitle && !managedBefore && (student || totalYears < 3)) { score -= student ? 25 : 15; seniorityGap = true; }
  // O contrário: vaga de início de carreira (estágio, graduate) para quem já tem 5 anos ou mais.
  const overqualified = totalYears >= 5 && /\b(intern|internship|graduate|early career|entry[- ]level|trainee|apprentice|placement)\b/i.test(A.cleanTitle || A.title || "");
  if (overqualified) score -= 15;
  // Inglês: vaga pede inglês fluente/profissional e o perfil mostra nível intermediário ou básico.
  const eng = P.languages.find((l) => /^(english|inglês|ingles)$/i.test(String(l.name).trim()));
  const weakEnglish = eng && eng.known && !eng.professional;
  const needsEnglish = (A.packed ? A.en : /(fluent|fluency|excellent|strong|native|business|professional|outstanding|superb|advanced|exceptional)[^.\n]{0,40}\benglish\b|\benglish\b[^.\n]{0,25}(fluen|c1|c2|native|proficien)|communication skills/i.test(job?.description || ""))
    || ["cs", "support", "sales", "office", "hr", "legal", "marketing", "tech", "data", "finance"].includes(A.family);
  if (weakEnglish && needsEnglish) { score -= ["cs", "support", "sales", "office", "hr", "legal", "marketing"].includes(A.family) ? 20 : 12; blockers.push("english_level"); }
  // Área diferente do perfil não passa de 50 (e bloqueia o envio automático); um trabalho fora do CV na mesma área conta.
  const bankFit = (profile.knowledgeBank || []).some((k) => { const f = familyOf(k.text || ""); return f && A.family && !/volunt/i.test(k.text) && titleSim(A.family, f) >= 0.6; });
  const otherArea = title < 0.5 && !bankFit;
  if (otherArea) { score = Math.min(score, 50); if (A.family || title < 0.3) blockers.push("off_field"); }
  const exec = /\b(head of|director|vp|vice president|chief)\b/i.test(A.title);
  if (exec && !(profile.experience || []).some((e) => /manager|head|director|lead|supervisor|gerente|coordenador|coordinator/i.test(e.role || ""))) score -= 15;
  const matched = terms.filter((t) => t.has >= 0.5);
  const missing = terms.filter((t) => t.has < 0.5 && t.kind !== "soft" && (t.required || t.weight >= 0.6));
  // Anúncio sem competência reconhecível: nada de "0 de 0 competências". Diz o que fazer.
  const sum = terms.length ? `${matched.length} de ${terms.length} competências que a vaga pede aparecem no seu perfil.`
    : "O anúncio não lista competências que dê para comparar com o seu perfil: leia a descrição para ver o que pedem.";
  const extra = [
    languages_missing.length ? ` A vaga exige ${languages_missing.map(cap).join(", ")} fluente.` : "",
    licences_missing.length ? ` A vaga exige ${licences_missing.map((l) => l.pt).join(", ")}, e isso não aparece no seu perfil.` : "",
    otherArea ? " O cargo é de uma área diferente da sua." : "",
    seniorityGap ? " A vaga é para um nível acima da sua experiência atual." : "",
    overqualified ? " A vaga é de início de carreira e você já tem mais experiência." : "",
    weakEnglish && needsEnglish ? " A vaga pede inglês fluente e seu perfil mostra nível intermediário." : "",
    over20 ? ` A vaga pede ${A.hours.perWeek} horas por semana: com Stamp 2, nas aulas o limite é 20h. Só serve nas férias (jun–set e 15/dez–15/jan).`
      : stamp2Clash ? " A vaga parece ser de tempo integral: com Stamp 2, confirme se aceitam até 20h por semana nas aulas." : "",
    A.yearsMin && yrs.exact && yrs.years < A.yearsMin ? ` Pede ${A.yearsMin}+ anos; seu perfil mostra cerca de ${Math.floor(yrs.years)}.` : "",
  ].join("");
  return {
    match_score: Math.max(0, Math.min(98, score)),
    keywords_matched: matched.slice(0, 12).map((t) => t.label),
    keywords_missing: missing.slice(0, 8).map((t) => t.label),
    visa_sponsorship: A.visa === 1 ? "yes" : A.visa === 0 ? "no" : "unknown",
    seniority: A.seniority === "lead" ? "senior" : A.seniority,
    hours: A.hours.kind, hours_per_week: A.hours.perWeek || null,
    summary: (sum + extra).trim(),
    // Campos novos (opcionais para quem consome)
    family: A.family, title_fit: Math.round(title * 100) / 100, coverage: Math.round(coverage * 100) / 100,
    years: { need: A.yearsMin, have: yrs.years, exact: yrs.exact }, languages_missing, licences_missing: licences_missing.map((l) => l.pt), blockers, seniority_gap: seniorityGap,
    required_missing: missing.filter((t) => t.required).map((t) => t.label),
  };
}

// ---------- CV sob medida ----------
const ACTIVITY = /volunt|community|associa|club|church|igreja|event|projeto|project|charity|ngo|ong\b/i;
// Nível do idioma em português → inglês, palavra por palavra ("intermediário (B1)" → "Intermediate (B1)").
const levelEn = (lv) => {
  const t = String(lv || "").trim();
  if (LEVEL_PT[lower(t)]) return LEVEL_PT[lower(t)];
  return t.split(/(\s+|[(),/])/).map((w) => LEVEL_PT[lower(w)] || w).join("");
};
function cleanLanguages(langs) {
  return (langs || []).map((l) => {
    const name0 = typeof l === "string" ? l.replace(/\s*\(.*$/, "") : l.name || "", level0 = typeof l === "string" ? (l.match(/\((.*)\)/)?.[1] || "") : l.level || "";
    const name = LANG_PT[lower(name0).trim()] || name0.trim();
    const lv = levelEn(level0);
    return { name: cap(name), level: lv ? cap(lv) : "" };
  }).filter((l) => l.name && !isPortuguese(`${l.name} ${l.level}`));
}
const langLine = (l) => (l.level ? `${l.name} (${l.level.replace(/\s*\(\s*/g, ", ").replace(/\)/g, "")})` : l.name);
// Cargo em português: tradução conhecida; "Atendente / Barista" usa a parte em inglês.
export function roleEn(role, fam) {
  const r = String(role || "").trim();
  if (!r || (!isPortuguese(r) && !composeRole(r))) return null;
  const parts = r.split(/\s*[/|,&]\s*|\s+e\s+/).map((x) => x.trim()).filter(Boolean);
  const enPart = parts.length > 1 && parts.find((x) => !isPortuguese(x) && familyOf(x));
  if (enPart) return enPart;
  const direct = enRole(r, fam);
  if (direct) return direct;
  for (const x of parts) { const t = enRole(x, fam); if (t) return t; }
  return parts.find((x) => !isPortuguese(x) && x.length > 2) || null;
}
// Formação em português com equivalente conhecido ("Ensino Médio completo" → "Secondary school…").
export function degreeEn(d) {
  let t = String(d || "").trim();
  // "Bachelor's degree in Accounting (Ciências Contábeis)": o nome original entre parênteses não apaga o curso.
  const gloss = t.match(/^(.+?)\s*\(([^()]+)\)$/);
  if (gloss && !isPortuguese(gloss[1]) && isPortuguese(gloss[2])) return gloss[1].trim();
  if (!isPortuguese(t)) return t;
  const hit = PT_DEGREES.find(([re]) => re.test(t));
  if (!hit) return null;
  let rest = t.replace(hit[0], "").replace(/\b(completo|completa|incompleto|cursando)\b/gi, "").replace(/^\s*(de|em)\s+/i, "").trim();
  rest = PT_FIELDS[lower(rest).replace(/[.,;]+$/, "")] || rest;
  const out = /in$/.test(hit[1]) ? (rest && !isPortuguese(rest) ? `${hit[1]} ${rest}` : hit[1].replace(/\s+in$/, "")) : hit[1];
  return isPortuguese(out) ? null : out;
}
const SMALL = new Set(["and", "or", "of", "for", "with", "to", "in", "on", "the", "a", "an", "&"]);
const titleCase = (s) => (/[A-Z].*\s[a-z]/.test(s) && !/[A-Z]{2}/.test(s.split(/\s+/).slice(1).join(" ")) ? s.split(/\s+/).map((w, i) => (i && SMALL.has(lower(w)) ? lower(w) : w.charAt(0).toUpperCase() + w.slice(1))).join(" ") : s);
const GER = { run: "running", plan: "planning", set: "setting", cut: "cutting", ship: "shipping", map: "mapping", log: "logging", win: "winning", model: "modelling", label: "labelling", begin: "beginning", travel: "travelling", cancel: "cancelling", sit: "sitting" };
const gerund = (b) => GER[b] || (/ie$/.test(b) ? b.slice(0, -2) + "ying" : /[^aeiouy]e$/.test(b) && !/(ee|ye|oe)$/.test(b) ? b.slice(0, -1) + "ing" : b + "ing");
const baseOf = (w) => { const x = lower(w); return VERBS[x] ? x : PAST_TO_PRESENT[x] || null; };
// "Led onboarding for 12 accounts" → "leading onboarding for 12 accounts".
function gerundClause(text) {
  const m = String(text || "").match(/^([A-Za-z]+)\b(.*)$/);
  const b = m && baseOf(m[1]);
  if (!b) return null;
  return `${gerund(b)}${m[2].replace(/\band ([a-z]+)\b/, (all, v) => (VERBS[v] || PAST_TO_PRESENT[v] ? `and ${gerund(baseOf(v))}` : all))}`;
}
// Item do perfil → oração para carta/resumo: sem ";", sem abreviação de painel ("60+ tickets/day" → "60+ tickets a day").
function proseClause(text) {
  let t = normaliseText(String(text || "")).replace(/\.$/, "").replace(/^(promoted|appointed|selected|hired|awarded|recognised|recognized|nominated|chosen|invited)\b/i, (m) => `was ${lower(m)}`);
  const [a, ...rest] = t.split(/\s*;\s*/);
  t = a;
  if (rest.length && startsWithVerb(rest[0])) t += `, and ${lowerFirst(rest[0])}`;
  else if (rest.length && /^(adopted|used|now used|rolled out)\b/i.test(rest[0])) t += `, and it was ${lowerFirst(rest[0])}`;
  return t.replace(/~\s*/g, "about ").replace(/\/(day|week|month|hour|year)\b/g, " a $1").replace(/\be-mail\b/gi, "email").replace(/\s+/g, " ").trim();
}
// Perfil por tipo de vaga: ordem das seções, tamanho e número de competências.
const ARCH_OF = { hosp_front: "hands", kitchen: "hands", cleaning: "hands", logistics: "hands", retail: "hands", security: "hands", construction: "hands", care: "care", childcare: "care",
  cs: "client", support: "client", sales: "client", data: "analytic", finance: "analytic", ops: "analytic", tech: "tech", office: "office", hr: "office", legal: "office", marketing: "office" };
const ARCH_CFG = {
  hands: { pages: 1.1, skills: 8, best: 4, other: 3, order: ["summary", "skills", "certifications", "experience", "additional", "languages", "education", "projects"] },
  care: { pages: 2, skills: 8, best: 5, other: 3, order: ["summary", "certifications", "skills", "experience", "additional", "education", "languages", "projects"] },
  client: { pages: 2, skills: 12, best: 6, other: 4, order: ["summary", "skills", "experience", "additional", "projects", "education", "certifications", "languages"] },
  analytic: { pages: 2, skills: 12, best: 6, other: 4, order: ["summary", "skills", "experience", "projects", "education", "certifications", "additional", "languages"] },
  tech: { pages: 2, skills: 14, best: 6, other: 4, order: ["summary", "skills", "experience", "projects", "education", "certifications", "additional", "languages"] },
  office: { pages: 2, skills: 10, best: 5, other: 3, order: ["summary", "skills", "experience", "education", "certifications", "additional", "projects", "languages"] },
};
const MASTER_ORDER = ["summary", "skills", "experience", "projects", "additional", "education", "certifications", "languages"];
const personKey = (p) => lower(p?.personal?.email || p?.personal?.name || "");
// Layout fixo por pessoa (3 opções, todas de uma coluna e com títulos padrão).
export const cvLayout = (profile) => ({ variant: hashStr(personKey(profile) || "x") % 3 });

export function heuristicTailor(profile, job, ctx = {}) {
  const p = profile || {};
  const P = ctx.P || indexProfile(p);
  const A = job ? ctx.A || analyzeJob(job) : null;
  const m = A ? heuristicMatch(p, job, { A, P }) : null;
  const terms = A ? jobTerms(p, A, P) : [];
  const weight = new Map(terms.map((t) => [t.id, t.weight]));
  const free = terms.filter((t) => t.id.startsWith("free:"));
  const blockers = new Set(), advice = [], changes = [];
  const seed = hashStr(`${personKey(p)}|${job?.external_id || job?.id || job?.title || ""}`);
  const rel = (text) => {
    if (!A) return 0;
    let r = 0;
    for (const [id] of findTerms(text)) r += weight.get(id) || 0;
    for (const f of free) if (lower(text).includes(lower(f.label))) r += f.weight;
    return r;
  };
  const ptFound = [];
  const fams = [...P.families.entries()].sort((a, b) => b[1] - a[1]);
  const jobFam = A?.family || null;
  const fam = jobFam && [...P.families.keys()].some((f) => titleSim(jobFam, f) >= 0.6) ? ([...P.families.keys()].includes(jobFam) ? jobFam : fams.find(([f]) => titleSim(jobFam, f) >= 0.6)[0]) : fams[0]?.[0] || null;
  const arch = ARCH_OF[jobFam || fam] || "client";
  const cfg = A ? ARCH_CFG[arch] : { pages: 2, skills: 16, best: 4, other: 4, order: MASTER_ORDER };

  // Experiências em ordem cronológica inversa (quando todas têm data).
  const exp0 = (p.experience || []).map((e, i) => ({ e, i, span: roleSpan(e) }));
  const sorted = exp0.every((x) => x.span.b !== null) ? [...exp0].sort((x, y) => y.span.b - x.span.b || (y.span.a ?? 0) - (x.span.a ?? 0)) : exp0;
  const pools = sorted.map(({ e, i, span }) => {
    const current = span.current;
    const pool = [];
    const take = (b, kind, k) => {
      let n = normaliseBullet(normaliseText(b), { current });
      if (!n.text) return;
      if (isPortuguese(n.text)) {
        // Item em português: entra traduzido se o tradutor conhece TODAS as palavras (sem chute, sem fato novo).
        // Se não, fica fora deste CV, sem travar nada: o CV sai todo em inglês do mesmo jeito.
        const d = draftEnglish(typeof b === "string" ? b : b?.text || "");
        const n2 = d.en && d.confidence >= 1 && !d.unknown.length && !/\[/.test(d.en) ? normaliseBullet(normaliseText(d.en), { current }) : null;
        if (!n2?.text || isPortuguese(n2.text)) { ptFound.push(`experience.${i}.${kind}.${k}`); return; }
        changes.push({ kind: "auto_translated", from: n.text, to: n2.text, path: `experience.${i}.${kind}.${k}` });
        n = n2;
      }
      if (n.changed.length) changes.push({ path: `experience.${i}.${kind}.${k}`, kinds: n.changed });
      const ids = [...findTerms(n.text).keys()].filter((id) => weight.has(id));
      const frees = free.filter((f) => lower(n.text).includes(lower(f.label))).map((f) => f.id);
      const base = 0.35 * (hasNumber(n.text) ? 1 : 0) + 0.2 * (startsWithVerb(n.text) ? 1 : 0) + 0.15 * (hasResult(n.text) ? 1 : 0) - 0.2 * (words(n.text).length > 32 ? 1 : 0) + (kind === "bullets" ? 0.05 : 0);
      pool.push({ text: n.text, kind, k, ids: [...ids, ...frees], base, r: rel(n.text) });
    };
    (e.bullets || []).forEach((b, k) => take(b, "bullets", k));
    if (A) (e.hidden || []).forEach((b, k) => take(b, "hidden", k));
    return { e, i, span, pool: A ? pool.filter((x) => x.kind === "bullets" || x.r > 0) : pool };
  });
  const recent = pools.filter((x) => x.span.current || (x.span.endedMonthsAgo ?? 0) < 36 || x.span.b === null);
  const top3 = (x) => [...x.pool].sort((a, b) => b.r - a.r).slice(0, 3).reduce((n, y) => n + y.r, 0);
  const best = A ? [...recent].sort((x, y) => top3(y) - top3(x))[0] : pools[0];
  // Seleção por cobertura: cada item vale pelo que a vaga pede e ainda não apareceu.
  const covered = new Set();
  const wOf = (id) => weight.get(id) ?? free.find((f) => f.id === id)?.weight ?? 0;
  const pick = (pool, n) => {
    if (!A) return pool.slice(0, n);
    const left = pool.map((y, idx) => ({ ...y, idx })), out = [];
    while (out.length < n && left.length) {
      let bi = 0, bv = -Infinity;
      left.forEach((c, k) => {
        const v = c.ids.reduce((s, id) => s + wOf(id) * (covered.has(id) ? 0.35 : 1), 0) + c.base;
        if (v > bv + 1e-9 || (Math.abs(v - bv) < 1e-9 && c.idx < left[bi].idx)) { bv = v; bi = k; }
      });
      const c = left.splice(bi, 1)[0];
      c.ids.forEach((id) => covered.add(id));
      out.push(c);
    }
    return out;
  };
  const order = A ? [best, ...pools.filter((x) => x !== best)] : pools;
  const chosen = new Map();
  for (const x of order) {
    if (!x) continue;
    const old = (x.span.endedMonthsAgo ?? 0) > 120;
    const sim = A ? titleSim(A.family, familyOf(x.e.role)) : 1;
    const n = !A ? 4 : x === best ? cfg.best : old ? 1 : sim >= 1 ? cfg.other : sim >= 0.6 ? Math.max(2, cfg.other - 1) : 2;
    chosen.set(x, pick(x.pool, n).map((y) => y.text));
  }
  // Muitos empregos: fica o que é recente (até 15 anos) ou da área, no máximo 8 (10 sem vaga). O resto sai deste CV.
  const maxRoles = A ? 8 : 10;
  const keepPool = pools.filter((x, k) => k < 3 || (x.span.endedMonthsAgo ?? 0) <= 180 || (A && titleSim(A.family, familyOf(x.e.role)) >= 1 && (x.span.endedMonthsAgo ?? 0) <= 240)).slice(0, maxRoles);
  const dropped = pools.length - keepPool.length;
  if (dropped > 0) advice.push(`${dropped} ${dropped > 1 ? "empregos antigos ficaram" : "emprego antigo ficou"} fora deste CV para caber em ${cfg.pages > 1.5 ? "2 páginas" : "1 página"}.`);
  const experience = keepPool.map((x) => {
    let role = normaliseText(String(x.e.role || "").trim(), { dash: false });
    const to = roleEn(role, A?.family);
    if (to) { changes.push({ kind: "title_translated", from: role, to, path: `experience.${x.i}.role` }); role = to; }
    else if (role && isPortuguese(role)) ptFound.push(`experience.${x.i}.role`);
    return {
      company: normaliseText(x.e.company || "", { dash: false }), role, location: x.e.location || "", start: fixDateText(x.e.start || ""), end: fixDateText(x.e.end || "") || (x.e.start ? "Present" : ""),
      bullets: chosen.get(x) || [],
    };
  });

  // Carreira de outra área, mas um trabalho fora do CV é da área da vaga (ex.: barista para vaga de cozinha): o CV começa por ele.
  const sideCV = A && ["hands", "care"].includes(arch) ? sideJobFor(p, A.family) : null;
  const sideLeadCV = !!sideCV && titleSim(A.family, sideCV.fam) > Math.max(0, ...(p.experience || []).map((e) => titleSim(A.family, familyOf(roleEn(e.role, A.family) || e.role))));
  // Fora do CV: voluntariado e trabalhos avulsos que combinam com a vaga viram seção própria, nunca entram num emprego.
  const bankFam = (k) => familyOf(k.text);
  const additional = A ? (p.knowledgeBank || []).filter((k) => k.text && !isPortuguese(k.text) && (ACTIVITY.test(k.text) || bankFam(k)))
    .map((k) => ({ k, r: rel(`${k.text} ${(k.tags || []).join(", ")}`) + (A.family && bankFam(k) && titleSim(A.family, bankFam(k)) >= 0.6 ? 1 : 0) }))
    .map((x) => (sideLeadCV && x.k === sideCV.k ? { ...x, r: x.r + 100 } : x))
    .filter((x) => x.r > 0).sort((a, b) => b.r - a.r).slice(0, 2)
    .map(({ k }) => {
      if (sideLeadCV && k === sideCV.k) return { title: `${cap(sideCV.role)}${sideCV.part ? " (part-time)" : ""}`, text: `Worked ${sideCV.part || "as " + article(sideCV.role) + " " + sideCV.role}${sideCV.when ? ` during my ${sideCV.when}` : ""}${sideCV.facts.length ? `, including ${list(sideCV.facts)}` : ""}.`, kind: "relevant" };
      return { title: "", text: normaliseBullet(normaliseText(k.text).replace(/\s*\((stamp|visto)[^)]*\)/gi, "")).text, kind: ACTIVITY.test(k.text) && !bankFam(k) ? "volunteer" : "work" };
    }) : [];

  // Competências: o que a vaga pede e o perfil prova, depois o resto que é da mesma área; nada fora da área.
  const own = (p.skills || []).map(TEXT).map((s) => normaliseText(s.trim(), { dash: false })).filter((s) => s && s.length <= 40);
  own.filter(isPortuguese).forEach((s) => ptFound.push(`skills:${s}`));
  const ownEn = own.filter((s) => !isPortuguese(s));
  const ownIds = ownEn.map((s) => [...findTerms(s).keys()]);
  const kindOf = (s, ids) => (ids.length ? TERM[ids[0]].kind : "tool");
  const certIds = new Set((p.certifications || []).flatMap((c) => [...findTerms(TEXT(c)).keys()]));
  const sameField = !A || !A.family || [...P.families.keys()].some((f) => titleSim(A.family, f) >= 1);
  const inAd = (s) => !!A && new RegExp(`(?<![A-Za-z0-9])${escRe(s)}(?![A-Za-z0-9])`, s.length <= 3 ? "" : "i").test(job?.description || "");
  // Competência sem termo conhecido (ex.: "Go" sozinho): entra se o anúncio cita ou se a vaga é da mesma área da pessoa.
  const near = (ids, s = "") => !A || !A.family || (ids.length ? ids.some((id) => (TERM[id]?.fams || []).some((f) => f === A.family || (arch !== "hands" && titleSim(A.family, f) >= 0.6))) || inAd(s) : sameField || inAd(s));
  const skills = [];
  // Mesmo estilo em todas: "stock control" vira "Stock Control", ao lado de "Visual Merchandising".
  const tc = (s) => (s === lower(s) && /[a-z]/.test(s) ? s.split(/\s+/).map((w, i) => (i && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(" ") : titleCase(s));
  const push = (s) => { if (s && !skills.some((x) => lower(x) === lower(s))) skills.push(tc(s)); };
  if (A) for (const t of terms) {
    if (t.has < 0.5 || t.kind === "lang" || (t.kind === "soft" && !t.where.includes("req"))) continue;
    if (t.kind === "cert" && (arch !== "hands" && arch !== "care" || certIds.has(t.id))) continue;
    if (t.id.startsWith("free:")) { push(t.label); continue; }
    const k = ownIds.findIndex((ids) => ids.includes(t.id));
    if (k >= 0) push(ownEn[k]);
    else if ((P.terms.get(t.id) || []).some((e) => ["bullet", "hidden", "bank", "project", "tech"].includes(e.kind)) && !["hospitality", "retail"].includes(t.id)) push(t.label);
  }
  ownEn.forEach((s, k) => { const kd = kindOf(s, ownIds[k]); if (kd !== "soft" && kd !== "lang" && (!A || near(ownIds[k], s) || free.some((f) => lower(f.label) === lower(s)))) push(s); });
  // Vagas de mão na massa: certificados práticos e o que um trabalho fora do CV na mesma área prova (caixa, HACCP…).
  if (A && arch === "hands") {
    (p.certifications || []).map(TEXT).filter((c) => /manual handling|haccp|first aid|safe ?pass|food safety|forklift|psa|garda vett|fire (safety|warden)/i.test(c) && !isPortuguese(c)).forEach((c) => push(c.replace(/\s*\(.*\)$/, "")));
    (p.knowledgeBank || []).filter((k) => k.text && !isPortuguese(k.text) && familyOf(k.text) && titleSim(A.family, familyOf(k.text)) >= 0.6 && !/volunt/i.test(k.text))
      .forEach((k) => [...findTerms(k.text).keys()].filter((id) => TERM[id] && !["soft", "lang"].includes(TERM[id].kind) && !["hospitality", "retail"].includes(id)
        && (titleSim(A.family, familyOf(k.text)) >= 1 || (TERM[id].fams || []).includes(A.family) || weight.has(id))).forEach((id) => push(TERM[id].label)));
  }
  if (A && skills.length < 5 && arch !== "hands") ownEn.forEach((s, k) => { const kd = kindOf(s, ownIds[k]); if (kd !== "soft" && kd !== "lang" && skills.length < 6) push(s); });
  let softLeft = !A ? 3 : arch === "hands" ? Math.max(1, 6 - skills.length) : 1;
  ownEn.forEach((s, k) => { if (kindOf(s, ownIds[k]) === "soft" && softLeft-- > 0) push(s); });
  // Perfil sem lista de competências (comum em cuidado e mão na massa): o que os próprios itens provam e é da área da vaga
  // ("Use hoists and slide sheets" → Moving and handling). Nada que a pessoa não fez.
  if (A && skills.length < 4 && (arch === "care" || arch === "hands")) for (const [id, ev] of P.terms) {
    const t = TERM[id];
    if (skills.length >= 6 || !t || !["domain", "tool"].includes(t.kind) || ["hospitality", "retail"].includes(id) || !(t.fams || []).includes(A.family)) continue;
    if (ev.some((e) => ["bullet", "hidden"].includes(e.kind) && !isPortuguese(e.text))) push(t.label);
  }
  // Uma competência sozinha parece seção inacabada: completa com as do próprio perfil ou some com a seção.
  if (skills.length === 1) ownEn.forEach((s, k) => { const kd = kindOf(s, ownIds[k]); if (kd !== "lang" && skills.length < 4) push(s); });
  // "Forklift" ao lado de "Counterbalance Forklift Licence" é repetição: fica só a forma mais completa.
  for (let i = skills.length - 1; i >= 0; i--) {
    const s = lower(skills[i]);
    if (skills.some((x, j) => j !== i && x.length > skills[i].length && new RegExp(`(?<![a-z0-9])${escRe(s)}(?![a-z0-9])`).test(lower(x)))) skills.splice(i, 1);
  }
  const skillsOut = skills.length < 2 ? [] : skills.slice(0, cfg.skills);

  // Anos: uma conta só por área (a mesma em todas as versões do CV desta pessoa).
  const yrs = careerYears(P, jobFam || fam);
  const engRoles = experience.filter((e) => e.role && !isPortuguese(e.role));
  const closest = A ? [...engRoles].sort((a, b) => titleSim(A.family, familyOf(b.role)) - titleSim(A.family, familyOf(a.role)))[0] : engRoles[0];
  const anchor = closest && (!A || titleSim(A.family, familyOf(closest.role)) >= 0.6) ? closest : engRoles[0];
  const curJob = experience.find((e) => /present/i.test(e.end) && e.role && !isPortuguese(e.role)) || engRoles[0];

  // Título: o da pessoa quando é da mesma área da vaga; senão cargo real + anos + um diferencial.
  const langsAll = cleanLanguages(p.languages);
  const fluent = langsAll.filter((l) => P.languages.find((x) => lower(LANG_PT[lower(x.name)] || x.name) === lower(l.name))?.fluent);
  const langsMatter = !A || /(language|speak|fluen|portuguese|spanish|bilingual|multilingual)/i.test(job?.description || "") || ["support", "cs", "retail", "hosp_front", "sales"].includes(A.family);
  let headline = normaliseText(String(p.personal?.headline || "").trim().replace(/^[•·▪●◦■□➢►✓*–-]+\s*/, ""), { dash: false }); // marcador de lista que veio junto
  if (isPortuguese(headline)) { ptFound.push("personal.headline"); headline = ""; }
  if (A && headline) { const hf = familyOf(headline); if (!hf || !A.family || titleSim(A.family, hf) < 1) headline = ""; }
  if (!headline && sideLeadCV) {
    const noun = `${cap(sideCV.role)}${sideCV.fam === "hosp_front" && !/front/i.test(sideCV.role) ? " and front-of-house" : ""} experience`;
    const shortCerts = [...(/haccp/i.test(sideCV.text) ? ["HACCP"] : []),
      ...(p.certifications || []).map(TEXT).filter((c) => !isPortuguese(c) && !/in progress|cursando/i.test(c) && /manual handling|haccp|first aid|safe ?pass|food safety|forklift|psa/i.test(c)).map((c) => c.replace(/\s*\(.*\)$/, "").replace(/\s+(certificate|certification|training)$/i, ""))];
    const av = /immediate|imediat|^now$/i.test(String(p.ireland?.availableFrom || "")) ? "Available immediately" : "";
    headline = [...new Set([noun, ...shortCerts.slice(0, 2), av].filter(Boolean))].join(" | ");
  }
  if (!headline) {
    const certRel = (p.certifications || []).map(TEXT).filter((c) => !isPortuguese(c) && [...findTerms(c).keys()].some((id) => weight.has(id))).map((c) => c.replace(/\s*\((19|20)\d{2}\)$/, ""));
    const av = String(p.ireland?.availableFrom || "");
    const diff = arch === "hands" && certRel.length ? certRel[0] : langsMatter && fluent.length >= 2 ? `${list(fluent.map((l) => l.name))}` : /immediate|imediat/i.test(av) && arch === "hands" ? "Available immediately" : "";
    const yp = yrs.years >= 2 ? `${yrs.years} years in ${yrs.noun}` : yrs.total >= 2 ? `${yrs.total} years' experience` : "";
    const roleT = anchor?.role || (p.targetRoles || []).find((r) => !isPortuguese(r)) || "";
    const parts = [];
    for (const x of [roleT, yp, diff]) if (x && !parts.some((y) => lower(y).includes(lower(x)) || lower(x).includes(lower(y)))) parts.push(x);
    headline = parts.join(" | ");
  }

  // Resumo: o da pessoa quando está em inglês, é da mesma área e não tem cara de IA; senão, montado só com fatos.
  const allow = [];
  const sumOwn = normaliseText(fixWords(String(p.summary || "").trim()).text);
  let summary = sumOwn;
  const ownOk = sumOwn && !isPortuguese(sumOwn) && words(sumOwn).length >= 20 && words(sumOwn).length <= 110
    && !lintText(sumOwn, { kind: "cv" }).some((f) => f.severity === "medium" || f.severity === "blocker")
    && (!A || (P.families.has(A.family) && ([...findTerms(sumOwn).keys()].some((id) => weight.has(id)) || familyOf(sumOwn) === A.family)));
  if (sumOwn && isPortuguese(sumOwn)) ptFound.push("summary");
  if (!ownOk) {
    const v = (salt, n) => hashStr(`${seed}|${salt}`) % n;
    const N = yrs.years >= 1 ? yrs.years : 0, T = yrs.total;
    if (N) allow.push(N);
    if (T) allow.push(T);
    const descs = [...new Set(pools.filter((x) => !fam || titleSim(fam, familyOf(x.e.role)) >= 0.6).map((x) => coDescriptor(x.e.company)).filter((d) => d && !isPortuguese(d)))].slice(0, 2);
    const R = anchor?.role ? (/[A-Z]{2}/.test(anchor.role) ? anchor.role : cap(anchor.role)) : "";
    const cur = curJob && /present/i.test(curJob.end) ? curJob : null;
    let s1 = "";
    if (R && N >= 1) s1 = [
      `${R} with ${N} year${N > 1 ? "s" : ""} in ${yrs.noun}${descs.length ? `, across ${list(descs)}` : ""}.`,
      cur && coName(cur.company) ? `${N} year${N > 1 ? "s" : ""} in ${yrs.noun}, currently ${article(lower(cur.role))} ${/[A-Z]{2}/.test(cur.role) ? cur.role : lower(cur.role)} at ${coIn(cur.company)}.` : `${R} with ${N} year${N > 1 ? "s" : ""} in ${yrs.noun}.`,
      cur && coName(cur.company) ? `${cap(cur.role)} at ${coIn(cur.company)}, with ${N} year${N > 1 ? "s" : ""} in ${yrs.noun}.` : `${R} with ${N} year${N > 1 ? "s" : ""} in ${yrs.noun}.`,
    ][v("s1", 3)];
    else if (R && T >= 1) s1 = `${R} with ${T} year${T > 1 ? "s" : ""} of work experience${descs.length ? ` in ${list(descs)}` : ""}.`;
    else if (R) {
      // Sem datas (quem começou do zero): diz onde trabalhou, em vez de deixar só o cargo solto.
      const e0 = experience[0], c0 = e0 && coName(e0.company).split(/,\s*/), city0 = e0 && (String(e0.location || "").split(",")[0].trim() || (c0 || []).slice(1).join(", "));
      s1 = descs.length ? `${R} with experience in ${list(descs)}.` : c0?.[0] && !isPortuguese(c0[0].replace(/^restaurante\s+/i, "")) ? `${R} with experience at ${c0[0]}${city0 && !/\d/.test(city0) ? ` in ${city0}` : ""}.` : `${R}.`;
    }
    let s2 = "";
    for (const x of experience) {
      const b = x.bullets.find((b) => hasNumber(b) && startsWithVerb(b) && (!A || rel(b) > 0));
      if (!b) continue;
      const g = gerundClause(proseClause(b)), co = coName(x.company).split(/,\s*/)[0];
      // "Recent" só para o emprego mais novo; um anterior vem como "Earlier". Empresa já citada na 1ª frase não se repete.
      const latest = x === experience[0];
      s2 = g && co && latest && s1.includes(co) ? [`Recent highlights include ${g}.`, `This has included ${g}.`][v("s2r", 2)]
        : g && co ? (latest ? [`Recent work at ${co} includes ${g}.`, `Highlights at ${co} include ${g}.`, `At ${co}, that has meant ${g}.`][v("s2", 3)] : [`Earlier, at ${co}, the work included ${g}.`, `Before that, at ${co}, highlights included ${g}.`][v("s2", 2)])
        : co ? `At ${co}, ${lowerFirst(proseClause(b))}.` : "";
      break;
    }
    // Trabalho de mão na massa sem número: mostra o que a pessoa fazia, sem inventar nada.
    if (!s2 && arch === "hands" && experience[0]) {
      const gs = experience[0].bullets.filter((b) => startsWithVerb(b)).slice(0, 2).map((b) => gerundClause(proseClause(b))).filter(Boolean);
      if (gs.length) s2 = `The work included ${gs.join(", as well as ")}.`;
    }
    const tools = skillsOut.filter((s) => { const ids = [...findTerms(s).keys()]; return ids.length ? TERM[ids[0]].kind === "tool" : !/\s/.test(s) && /[A-Z]/.test(s) && !SOFT_WORD.test(s); }).slice(0, 3);
    const doms = skillsOut.map((s) => [...findTerms(s).keys()][0]).filter((id) => id && ["domain", "cert"].includes(TERM[id].kind) && !["hospitality", "retail", "customer_success"].includes(id)).map((id) => TERM[id].phrase).slice(0, 2);
    const s3 = tools.length >= 2 && arch !== "hands" ? [`Comfortable with ${list(tools)}.`, `Works day to day with ${list(tools)}.`, `Tools: ${list(tools)}.`][v("s3", 3)]
      : doms.length >= 2 ? [`Experience with ${doms.some((d) => / and /.test(d)) ? [...doms].sort((a, b) => / and /.test(a) - / and /.test(b)).join(", as well as ") : list(doms)}.`, `Hands-on experience of ${doms[0]} and ${doms[1]}.`][v("s3b", 2) && arch === "hands" ? 1 : 0] : "";
    const others = langsAll.filter((l) => !fluent.includes(l) && l.level);
    const s4 = langsMatter && fluent.length >= 2 ? `Fluent in ${list(fluent.map((l) => l.name))}${others.length ? `, with some ${list(others.map((l) => `${l.name} (${l.level.replace(/\s*\(\s*/g, ", ").replace(/\)/g, "")})`))}` : ""}.` : "";
    const av = String(p.ireland?.availableFrom || "");
    const s5 = arch === "hands" && /immediate|imediat|^now$/i.test(av) ? "Available to start immediately." : arch === "hands" && p.ireland?.visaStatus === "stamp2" ? "Available up to 20 hours a week during term and full-time in the holidays." : "";
    if (sideLeadCV) {
      // Primeiro o trabalho da área da vaga; depois o emprego atual como prova de constância e cuidado com clientes.
      const a1 = `${cap(`${sideCV.part ? `${sideCV.part} ` : ""}${sideCV.role}`)} experience${sideCV.when ? ` during my ${sideCV.when}` : ""}${sideCV.facts.length ? `, including ${list(sideCV.facts)}` : ""}.`;
      const cj = curJob && /present/i.test(curJob.end) ? curJob : null;
      const cb = cj && cj.bullets.find((b) => hasNumber(b) && startsWithVerb(b));
      const g = cb && gerundClause(proseClause(cb));
      const yc = cj ? careerYears(P, familyOf(cj.role)) : yrs;
      if (yc.years) allow.push(yc.years);
      const a2 = cj && coName(cj.company) ? `Currently ${article(lower(cj.role))} ${/[A-Z]{2}/.test(cj.role) ? cj.role : lower(cj.role)} at ${coName(cj.company)}${yc.years ? ` (${yc.years} year${yc.years > 1 ? "s" : ""} in ${yc.noun})` : ""}${g ? `, ${g}` : ""}.` : "";
      const hc = (p.certifications || []).map(TEXT).filter((c) => !isPortuguese(c) && !/in progress|cursando/i.test(c) && /manual handling|first aid|safe ?pass|forklift|psa/i.test(c));
      const a3 = hc.length ? `${list(hc.map((c) => c.replace(/\s*\((\d{4})\)$/, " training ($1)")))} completed.` : "";
      summary = [a1, a2, a3, s4, s5].filter(Boolean).join(" ");
    } else summary = [s1, s2, s3, s4, s5].filter(Boolean).join(" ");
  }

  const projects = (p.projects || []).filter((pr) => !isPortuguese(pr.description || ""))
    .map((pr, idx) => ({ pr, idx, s: rel(`${pr.name} ${pr.description} ${(pr.tech || []).join(" ")}`) }))
    .filter((x) => !A || arch !== "hands" || x.s > 0)
    .sort((a, b) => b.s - a.s || a.idx - b.idx).slice(0, 3)
    .map(({ pr }) => ({ name: normaliseText(pr.name || "", { dash: false }), description: normaliseText(pr.description || ""), link: pr.link || "" }));
  const education = [];
  (p.education || []).forEach((e, k) => {
    const deg = degreeEn(normaliseText(e.degree || "", { dash: false }));
    if (deg === null) { ptFound.push(`education.${k}.degree`); return; }
    const end = fixDateText(e.end || "");
    const school = normaliseText(e.school || "", { dash: false }).replace(new RegExp(`,?\\s*\\(?${escRe(end || "@@")}\\)?\\s*$`), "").trim();
    if (deg !== e.degree) changes.push({ kind: "degree_translated", from: e.degree, to: deg, path: `education.${k}.degree` });
    education.push({ school, degree: deg, start: fixDateText(e.start || ""), end });
  });
  const certifications = [];
  (p.certifications || []).map(TEXT).forEach((c, k) => { if (!c) return; if (isPortuguese(c)) ptFound.push(`certifications.${k}`); else certifications.push(normaliseText(c, { dash: false })); });
  if (A) certifications.sort((a, b) => rel(b) - rel(a));
  (p.languages || []).forEach((l, k) => { const name = typeof l === "string" ? l : `${l.name} ${l.level || ""}`; if (!cleanLanguages([l]).length && String(name).trim()) ptFound.push(`languages.${k}`); });
  const languages = langsAll.map(langLine);

  const cv = { headline, summary, skills: skillsOut, experience, projects, education, certifications, languages, additional };
  // Tamanho: 1 página para vagas de mão na massa, 2 para as outras. Corta primeiro dos empregos mais antigos.
  const minFor = (e) => (e === experience.find((x) => x.bullets.length) ? 2 : 1);
  // Até 3 anos de carreira: 1 página, como esperam os recrutadores na Irlanda para quem está começando.
  const pageMax = A && (yrs.total || 0) < 3 ? Math.min(cfg.pages, 1.1) : cfg.pages;
  for (let guard = 0; estimatePages(cv) > pageMax && guard < 80; guard++) {
    const victim = [...cv.experience].reverse().find((e) => e.bullets.length > minFor(e));
    if (victim) victim.bullets.pop();
    else if (cv.projects.length) cv.projects.pop();
    else if (cv.additional.length > 1) cv.additional.pop();
    else if (pageMax >= 2 && cv.additional.length) cv.additional.pop();
    else break;
  }
  const order0 = sideLeadCV ? ["summary", "skills", "certifications", "additional", "experience", "languages", "education", "projects"] : cfg.order;
  cv.sections = order0.filter((k) => (k === "summary" ? !!cv.summary : (cv[k] || []).length));
  cv.layout = cvLayout(p);
  cv.archetype = A ? arch : null;

  // Português que ficou fora do CV (o CV que sai está todo em inglês) não vira aviso aqui: só o que o CV imprime conta.
  const ptRoles = ptFound.filter((x) => /\.role$/.test(x));
  cv.pt_left = ptFound.length - ptRoles.length;
  if (ptRoles.length) {
    blockers.add("pt_text");
    const roles = ptRoles.map((x) => p.experience[+x.split(".")[1]]?.role);
    const inCv = roles.length;
    advice.push(inCv ? `Há texto em português no perfil (${ptFound.length} ${ptFound.length > 1 ? "trechos" : "trecho"}). O cargo em português ainda aparece no CV: traduza antes de enviar.`
      : `Há texto em português no perfil (${ptFound.length} ${ptFound.length > 1 ? "trechos" : "trecho"}). Esses trechos ficaram fora deste CV; traduza para eles entrarem.`);
    for (const r of roles) { const opt = PT_TITLES.find(([re]) => re.test(String(r).trim()))?.[1]; if (opt) advice.push(`Cargo “${r}”: em inglês use ${opt.map((o) => `“${o}”`).join(" ou ")}.`); }
  }
  // Perguntas “você tem?” para o que a vaga pede e o perfil só sugere.
  const declined = new Set(p.declined || []);
  const prompts = [];
  if (A) for (const t of terms.filter((t) => t.has < 0.5 && (t.required || t.weight >= 0.6) && IMPLIES[t.id] && !declined.has(t.id))) {
    const hint = (p.experience || []).flatMap((e, i) => [`${e.role} ${e.company}`, ...(e.bullets || []), ...(e.hidden || [])].map((s) => ({ s, i }))).find(({ s }) => IMPLIES[t.id].test(s));
    if (!hint) continue;
    prompts.push({ term: t.id, label: t.label, question_pt: `A vaga pede ${t.label}. Você tem experiência com isso? Vimos no seu perfil: “${hint.s.slice(0, 90)}”.`,
      evidence_hint: hint.s, add: { to: "knowledgeBank", text_en: t.label, tags: [lower(t.label)] } });
  }
  if (m) {
    if (m.languages_missing.length) advice.push(`A vaga exige ${m.languages_missing.map(cap).join(", ")} fluente. Sem isso, a candidatura dificilmente avança.`);
    if (m.blockers.includes("off_field")) advice.push("Esta vaga é de outra área. O CV mostra o que você tem de parecido, mas o envio automático fica bloqueado.");
    if (m.keywords_missing.length) advice.push(`A vaga pede: ${m.keywords_missing.join(", ")}. Se você tem experiência real com isso, toque nela abaixo, em “A vaga pede e não está no CV”: entra no seu perfil e neste CV.`);
    if (!m.keywords_missing.length && !m.languages_missing.length) advice.push("O CV cobre o que a vaga pede. Revise o resumo e baixe o PDF.");
  }
  const check = verifyClaims(cv, p, { job, allowNumbers: allow, P });
  if (!check.ok) blockers.add("claims");
  return {
    ...cvEnglishOnly(cv),
    pt_bullets: ptFound.filter((x) => /^experience\.\d+\.bullets\./.test(x)).length,
    // Só o que ainda sairia em português no CV: cargo sem tradução segura. Ponto em português sem tradução fica fora e
    // não trava nada (o CV sai todo em inglês); o que dá para traduzir com certeza já entra traduzido.
    needs_fix: ptFound.some((x) => /^experience\.\d+\.role$/.test(x)),
    // CV quase vazio (mesma regra do "cv_structure" de src/review.js): sem trabalho, curso, extras, certificados nem
    // projetos, ou empregos sem nenhum item. Também não fica "pronta" até a pessoa completar o perfil (QA-29).
    cv_empty: !["experience", "education", "additional", "certifications", "projects"].some((k) => (cv[k] || []).length)
      || ((cv.experience || []).length > 0 && !cv.experience.some((e) => (e.bullets || []).length)),
    keywords_matched: m?.keywords_matched || [], keywords_missing: m?.keywords_missing || [], match_score: m?.match_score ?? 0,
    advice, coverage: m?.coverage ?? null, prompts, blockers: [...blockers], changes, family: A?.family || fam || null, claims: check.issues,
  };
}

// Frase de direito ao trabalho, verdadeira para cada visto. Sem frase quando não ajuda o candidato.
export function workRightsLine(visa) {
  return {
    eu: "As an EU citizen, I have full permission to work in Ireland and do not need sponsorship.",
    stamp4: "I hold Stamp 4 permission, so I can work in Ireland without restrictions or sponsorship.",
    stamp1g: "I hold Stamp 1G permission, which allows me to work full-time in Ireland without sponsorship.",
    stamp2: "I am a student on Stamp 2, able to work up to 20 hours a week during term and up to 40 hours during holidays.",
    stamp1: "I currently hold a Stamp 1 employment permit.",
  }[visa] || "";
}

// ---------- Carta ----------
// Detalhes do anúncio que só esta vaga tem: unidade/cidade no título, equipe, uma tarefa concreta, produto citado várias vezes.
const PLACE_IN_TITLE = /(dublin|cork|galway|limerick|waterford|kilkenny|wexford|sligo|athlone|drogheda|dundalk|bray|kildare|meath|wicklow|tralee|tullamore|ennis|naas|swords|navan|carlow|mullingar|letterkenny|monkstown|dunboyne|kilmacanogue|sallynoggin|blanchardstown|tallaght|sandyford|liffey|portlaoise|castlebar|clonmel|killarney|maynooth|leixlip|shannon|avoca|beacon|belgard|eastgate|dundrum|grafton)/i;
const CUT = /\s+(following|in line with|in accordance|to ensure|so that|as required|when trained|using|across|ensuring|where|while|including|such as|with a|with special|by|through|via|as per|as directed|as needed|at all times|within)\b|[,;:(]/i;
export function adDetails(job, A) {
  const title = String(job?.title || "");
  const pieces = title.split(/\s+[-–—|]\s+/).slice(1).map((x) => x.trim());
  const okSite = (x) => PLACE_IN_TITLE.test(x) && !/\d+\s*h|week|time|ftc|contract/i.test(x);
  let site = pieces.find(okSite) || "";
  // Loja dentro de loja, separada por vírgulas: "Sales Assistant, Part Time, Brown Thomas, Cork" → "Brown Thomas Cork".
  if (!site) {
    const cs = title.split(/\s*,\s*/).map((x) => x.trim());
    const i = cs.findIndex((x, k) => k > 0 && okSite(x) && x.split(/\s+/).length <= 4);
    if (i > 0) {
      const prev = cs[i - 1], coL = lower(A.company || "");
      const store = i > 1 && /^[A-Z][\w'&.]*( [A-Z][\w'&.]*){0,2}$/.test(prev) && !ROLE_RE.test(prev) && !/time|hours?|ftc|contract/i.test(prev) && lower(prev) !== coL;
      site = store && !PLACE_IN_TITLE.test(prev) ? `${prev} ${cs[i]}` : cs[i];
    }
  }
  const tm = String(A.cleanTitle || "").match(/,\s*([^,]{2,40})$/);
  const team = tm && tm[1].split(/\s+/).length <= 4 && !ROLE_RE.test(tm[1]) && !/speaking|speaker|remote|hybrid|emea|europe|ireland|dublin/i.test(tm[1])
    && !lower(site).includes(lower(tm[1].trim())) && lower(tm[1].trim()) !== lower(A.company || "") ? tm[1].trim() : "";
  const resp = [];
  for (const line of [...(A.responsibilities || []), ...A.sections.req.map((l) => l.replace(/^[•·▪●◦*\-–]\s*/, ""))]) {
    const g = gerundClause(line.replace(/^(you will|you'll|to)\s+/i, "").replace(/^\w/, (c) => c.toUpperCase()));
    if (!g) continue;
    let ph = g.split(CUT)[0].trim();
    const w = ph.split(/\s+/);
    // Só tarefas que terminam naturalmente em até 8 palavras: frase cortada no meio não entra na carta.
    if (w.length > 8) continue;
    for (let g2 = 0; g2 < 4; g2++) ph = ph.replace(/\s+(and|or|of|to|for|the|a|an|in|on|with|at|by|from|our|your|their|any|all)$/i, "");
    if (ph.split(/\s+/).length < 3 || /\b(we|our|us)\b/i.test(ph)) continue;
    ph = ph.replace(/[.!?]+$/, "");
    // "preparing and send…" (segundo verbo sem -ing) e "tracking record" (era substantivo) ficam de fora.
    const andV = ph.match(/\b(and|or) ([a-z]+)\b/)?.[2];
    if (andV && !/ing$/.test(andV) && (VERBS[andV] || PAST_TO_PRESENT[andV] || /(ate|ise|ize|ify)$/.test(andV))) continue;
    if (/^\w+ing (and|or) (?!\w+ing\b)(?!the\b|a\b|an\b)[a-z]+\b/.test(ph) && !/^\w+ing (and|or) [a-z]+ (and|of|for)\b/.test(ph) || /^(tracking record|proving|evidencing)\b/i.test(ph)) continue;
    if (/(ate|ive|ful|ous|ible|able|ent|ant)$/i.test(ph.split(/\s+/).pop()) && !/(estate|climate|candidate|update|equipment|management|department|restaurant|client|event|content|payment|incident|shipment|replenishment|assortment|environment|accident|resident|patient|student|tenant|merchant|consultant|assistant|account)$/i.test(ph)) continue;
    if (aiStyle(ph).length || /[—]/.test(ph) || /^(ensuring|maintaining|adhering|complying|following|being|having|working|providing|performing|carrying|undertaking|assisting with|supporting)\b/i.test(ph)) continue;
    if (/\b(sense|initiative|ability|attitude|willingness|duties|tasks)\b/i.test(ph) || /ing$/.test(ph.split(/\s+/).pop()) && ph.split(/\s+/).length > 2 && !/(training|cleaning|handling|clothing|bedding|signage|packaging|ordering|stocking)$/i.test(ph)) continue;
    resp.push({ phrase: lowerFirst(ph), ids: [...findTerms(ph).keys()] });
    if (resp.length >= 6) break;
  }
  const co = lower(A.company || "");
  const STOP = /^(the|we|you|our|if|as|in|at|for|and|with|this|what|who|how|why|job|about|ireland|dublin|irish|eu|please|key|your|it|to|a|an|of|on|be|are|is|all|day|one|here|ready|together|they|us|join|role|team|experience|skills|strong|excellent|must|will|can|may|equal|description|english|monday|friday|ai|cs|hr|it|uk|emea|ltd|inc|company|board|management|benefits|responsibilities|requirements|qualifications)$/i;
  const cnt = {};
  for (const m of String(job?.description || "").matchAll(/(?<![.!?•]\s|^)\b([A-Z][a-zA-Z0-9+]{1,}(?:\s[A-Z][a-zA-Z0-9+]+){0,1})\b/gm)) {
    const k = m[1];
    if (STOP.test(k.split(" ")[0]) || co.includes(lower(k)) || findTerms(k).size || PLACE_IN_TITLE.test(k)) continue;
    cnt[k] = (cnt[k] || 0) + 1;
  }
  const product = Object.entries(cnt).filter(([, n]) => n >= 4).sort((a, b) => b[1] - a[1])[0]?.[0] || "";
  return { site, team, resp, product };
}

// "Worked as a barista part-time during the MSc (Stamp 2): cash handling, HACCP training" → "worked as a barista part-time during the MSc, which included cash handling and HACCP training".
function bankClause(text) {
  let t = normaliseText(String(text || "")).replace(/\.$/, "").replace(/\s*\((stamp [^)]*|visto[^)]*)\)/gi, "");
  const vol = t.match(/^volunteer(?:ed)? (at|with|for) ([^:]+):\s*(.+)$/i);
  if (vol) return `volunteer ${vol[1].toLowerCase()} ${vol[2]}, where I ${lowerFirst(vol[3])}`;
  const first = t.split(/\s+/)[0] || "";
  if (!(baseOf(first) || /^[A-Z][a-z]+ed$/.test(first))) return "";
  t = t.replace(/:\s*([^.]+)$/, (m, l) => `, which included ${l.replace(/\s*\(([^)]+)\)/, (x, y) => ` (${y.replace(/,\s*/g, ", ")})`).replace(/,\s*([^,()]+)$/, " and $1")}`);
  return lowerFirst(t);
}

// Trabalho fora do CV ("Worked as a barista part-time during the MSc (Stamp 2): cash handling, HACCP training") em partes:
// cargo, meio período, quando, onde e o que fazia. Serve para frases com tempo verbal certo, no CV e na carta.
function parseSide(text) {
  const t = normaliseText(String(text || "")).replace(/\.$/, "").replace(/\s*\((stamp [^)]*|visto[^)]*)\)/gi, "");
  if (/^volunt/i.test(t)) return null;
  const role = t.match(/\b(?:as|como) (?:an? )?([a-z][a-z -]{2,30}?)(?=\s+(?:part[- ]time|full[- ]time|during|while|at|in|for|on)\b|\s*[:,(]|$)/i)?.[1]?.trim();
  if (!role || isPortuguese(role)) return null;
  const part = /part[- ]time/i.test(t) ? "part-time" : "";
  const when = t.match(/\b(?:during|while (?:doing|studying for|completing|studying)) (?:the |my |an? )?([^:,(]+?)(?=\s*[:,(]|$)/i)?.[1]?.trim() || "";
  const at = t.match(/\bat ([A-Z][^:,(]+?)(?=\s*[:,(]| during| while|$)/)?.[1]?.trim() || "";
  const facts = (t.split(/:\s*/)[1] || "").split(/,\s*|\s+and\s+/).map((x) => x.trim()).filter((x) => x && x.length < 40);
  return { role: lower(role), part, when, at, facts, text: t };
}
// Frase no passado, natural: "During my MSc I also worked part-time as a barista, which included cash handling and HACCP training."
function sideSentence(sd, { also = false, v = 0 } = {}) {
  const a = also ? "also " : "", job = `worked${sd.part ? ` ${sd.part}` : ""} as ${article(sd.role)} ${sd.role}${sd.at ? ` at ${sd.at}` : ""}`;
  const inc = sd.facts.length ? `, which included ${list(sd.facts)}` : "";
  if (sd.when && v % 2 === 0) return `During my ${sd.when} I ${a}${job}${inc}.`;
  if (sd.when) return `I ${a}${job} while studying for my ${sd.when}${inc}.`;
  return `I have ${a}${job.replace(/^worked/, "worked")}${inc}.`;
}
// Melhor trabalho fora do CV (não voluntário) da mesma área da vaga.
function sideJobFor(p, fam) {
  if (!fam) return null;
  for (const k of p?.knowledgeBank || []) {
    const f = k.text && !isPortuguese(k.text) ? familyOf(k.text) : null;
    if (!f || titleSim(fam, f) < 0.6) continue;
    const sd = parseSide(k.text);
    if (sd) return { ...sd, fam: f, k, ids: [...findTerms(k.text).keys()] };
  }
  return null;
}

// Partes da carta (também usadas nas respostas de triagem): ponte “a vaga pede X → eu fiz Y”, sempre com fatos do perfil.
// Cada parte tem várias versões; a escolha depende da pessoa e da vaga, então duas pessoas na mesma vaga não mandam a mesma carta.
export function letterParts(profile, job, ctx = {}) {
  const p = profile || {};
  const P = ctx.P || indexProfile(p), A = ctx.A || analyzeJob(job);
  const try_ = ctx.attempt || 0;
  const seed = `${personKey(p)}|${job?.external_id || job?.id || `${job?.title}|${job?.company}`}|${try_}`;
  const pickV = (arr, salt) => arr[hashStr(`${seed}|${salt}`) % arr.length];
  // Fecho e motivo não mudam entre tentativas: senão a busca por tamanho escolhia sempre a versão mais longa.
  const pick0 = (arr, salt) => arr[hashStr(`${personKey(p)}|${job?.external_id || job?.id || `${job?.title}|${job?.company}`}|${salt}`) % arr.length];
  const D = ctx.D || adDetails(job, A);
  let co = normaliseText(brand(job?.company) || ""), title = normaliseText(A.cleanTitle || job?.title || "");
  let core = D.team ? title.replace(new RegExp(`,\\s*${escRe(D.team)}$`), "") : title;
  // Título com pedaços de anúncio ("Chef de Partie, Queen Anne Room, Fulltime, Cashel Palace Hotel"): fica só o cargo.
  // Um hotel/restaurante citado no título é o empregador de verdade (a conta do ATS costuma ser o grupo).
  const segs = core.split(/\s*,\s*/);
  if (segs.length > 1 && familyOf(segs[0])) {
    const venue = segs.slice(1).find((x) => /\b(hotel|resort|lodge|castle|inn|restaurant|bistro|brasserie)\b/i.test(x) && !lower(co).includes(lower(x)));
    if (venue) co = venue;
    core = segs[0];
  }
  // O local já vai em "where"; o nome da empresa colado no cargo ("Stock Manager Kurt Geiger") sai.
  if (D.site) core = core.replace(new RegExp(`\\s*(?:[-–|,]\\s*)${escRe(D.site)}$`, "i"), "");
  if (co) core = core.replace(new RegExp(`\\s+${escRe(co)}$`, "i"), "") || core;
  // Meio período dito no título ou no anúncio entra na abertura: mostra que a pessoa leu o anúncio e quer essa jornada.
  if (A.hours?.kind === "part_time" && !/part[- ]time/i.test(core)) core = `part-time ${core}`;
  const exp = p.experience || [];
  const spans = exp.map((e) => roleSpan(e));
  const latestIdx = exp.length ? spans.map((s, i) => [s, i]).sort((a, b) => (b[0].b ?? -1) - (a[0].b ?? -1))[0][1] : -1;
  const roleTxt = (r) => (/[A-Z]{2}/.test(r) ? r : lower(r));
  const roleOf = (i) => { const e = exp[i] || {}; return roleEn(e.role, A.family) || (isPortuguese(e.role || "") ? "" : e.role) || ""; };
  const where = `${D.team ? ` on the ${D.team} team` : ""}${co ? ` at ${co}` : ""}${D.site && !lower(co).includes(lower(D.site)) ? ` ${/\b(street|road|st)$/i.test(D.site) ? "on" : "in"} ${D.site.replace(/^avoca\s+/i, "")}` : ""}`;
  const opener = pickV([
    `I'd like to apply for the ${core} role${where}.`,
    `I'm applying for the ${core} position${where}.`,
    `Please consider me for the ${core} role${where}.`,
    `I saw the ${core} vacancy${where} and would like to be considered.`,
    `I'm writing about the ${core} job${where}.`,
    `This is my application for the ${core} role${where}.`,
    `I'd like to be considered for the ${core} position${where}.`,
  ], "open");
  let intro = "";
  if (latestIdx >= 0) {
    const e = exp[latestIdx], s = spans[latestIdx];
    const d = coDescriptor(e.company), city = String(e.location || "").split(",")[0].trim(), c = coName(e.company);
    const er = roleOf(latestIdx);
    if (er && !isPortuguese(er)) {
      const r = roleTxt(er.trim());
      const [cN, cPlace] = [c.split(/,\s*/)[0], c.split(/,\s*/).slice(1).join(", ")];
      const where0 = city && !isPortuguese(city) ? city : cPlace && !/\d/.test(cPlace) ? cPlace : "";
      const at = `${cN ? ` at ${where0 && cPlace ? cN : c}` : ""}${d && !isPortuguese(d) ? `, ${article(d)} ${d} company` : ""}${where0 ? ` in ${where0}` : ""}`;
      const yrsHere = s.exact ? Math.floor((s.b - s.a) / 12) : 0;
      intro = s.current ? pickV([
        `I currently work as ${article(r)} ${r}${at}.`,
        `At the moment I'm ${article(r)} ${r}${at}.`,
        yrsHere >= 2 ? `For the past ${yrsHere} years I've worked as ${article(r)} ${r}${at}.` : `I'm currently ${article(r)} ${r}${at}.`,
        `I work as ${article(r)} ${r}${at}.`,
      ], "intro")
        : pickV([
          `Most recently I worked as ${article(r)} ${r}${at}${e.start ? ` (${String(e.start).match(/\d{4}/)?.[0] || e.start} to ${String(e.end).match(/\d{4}/)?.[0] || e.end})` : ""}.`,
          `My most recent job was as ${article(r)} ${r}${at}.`,
          `Until ${String(e.end).match(/\d{4}/)?.[0] || "recently"}, I worked as ${article(r)} ${r}${at}.`,
        ], "intro");
    }
  }
  // O emprego mais novo é de outra área, mas um anterior é da área da vaga: a carta começa pelo que conta
  // (vendedora que virou barista, candidata a vendas, abre com os anos de vendas).
  const fitOf = (i) => (A.family ? titleSim(A.family, familyOf(roleOf(i))) : 0);
  const fitIdx = latestIdx >= 0 && fitOf(latestIdx) < 1
    ? spans.map((s, i) => [s, i]).filter(([, i]) => i !== latestIdx && fitOf(i) >= 1 && coName(exp[i].company) && !isPortuguese(roleOf(i))).sort((x, y) => (y[0].b ?? -1) - (x[0].b ?? -1))[0]?.[1]
    : undefined;
  if (fitIdx !== undefined && intro) {
    const e = exp[latestIdx], e2 = exp[fitIdx], s2 = spans[fitIdx];
    const r = roleTxt(roleOf(latestIdx)), r2 = roleTxt(roleOf(fitIdx)), c = coName(e.company), c2 = coName(e2.company);
    let city2 = String(e2.location || "").split(",")[0].trim(), city1 = String(e.location || "").split(",")[0].trim();
    let c2x = c2;
    if (!city2 && /,/.test(c2) && !/\d/.test(c2.split(/,\s*/).slice(1).join(""))) [c2x, city2] = [c2.split(/,\s*/)[0], c2.split(/,\s*/).slice(1).join(", ")];
    const y2 = s2.exact ? Math.max(1, Math.round((s2.b - s2.a) / 12)) : 0;
    const dur = y2 ? (y2 === 1 ? "a year" : `${y2} years`) : "time";
    const at2 = `${c2x}${city2 && !isPortuguese(city2) ? ` in ${city2}` : ""}`;
    const now = spans[latestIdx].current;
    intro = pickV([
      `I spent ${dur} as ${article(r2)} ${r2} at ${at2}, and ${now ? "I currently work" : "most recently worked"} as ${article(r)} ${r}${c ? ` at ${c}` : ""}${city1 && !isPortuguese(city1) && city1 !== city2 ? ` in ${city1}` : ""}.`,
      `I worked as ${article(r2)} ${r2} at ${at2}${y2 ? ` for ${dur}` : ""}. ${now ? "Right now I work" : "More recently, I worked"} as ${article(r)} ${r}${c ? ` at ${c}` : ""}.`,
    ], "introfit");
  }
  // Ponte: o que a vaga mais pede x a melhor prova do perfil (frase começando com verbo).
  const proofs = [], used = new Set();
  const coreW = (t) => t.weight * (t.required ? 1.2 : 1) * (TERM[t.id]?.fams.includes(A.family) ? 1.3 : 1);
  for (const t of A.terms.filter((t) => t.kind !== "soft" && t.kind !== "lang").sort((a, b) => coreW(b) - coreW(a))) {
    if (proofs.length >= 2) break;
    const ev = (P.terms.get(t.id) || []).filter((e) => (e.kind === "bullet" || e.kind === "hidden") && !used.has(e.text) && !isPortuguese(e.text))
      .sort((a, b) => b.recency - a.recency || (hasNumber(b.text) ? 1 : 0) - (hasNumber(a.text) ? 1 : 0));
    for (const e of ev) {
      const cur = spans[e.role]?.current;
      const n = normaliseBullet(normaliseText(e.text), { current: cur }).text;
      if (!startsWithVerb(n)) continue;
      used.add(e.text);
      proofs.push({ term: t, clause: lowerFirst(proseClause(n)), role: e.role, current: cur, ids: [...findTerms(n).keys()] });
      break;
    }
  }
  // Trabalho fora do CV da mesma área da vaga (ex.: barista durante o mestrado) vale como prova para vagas de outra área do CV.
  const bankItem = (p.knowledgeBank || []).find((k) => k.text && !isPortuguese(k.text) && familyOf(k.text) && A.family && titleSim(A.family, familyOf(k.text)) >= 0.6);
  const bankSent = bankItem ? bankClause(bankItem.text) : "";
  const famProof = proofs.some((x) => A.family && titleSim(A.family, familyOf(exp[x.role]?.role)) >= 0.6);
  const bankUsed = !!bankSent && !famProof;
  // Carreira principal de outra área, mas um trabalho fora do CV é da área da vaga: a carta começa por ele.
  const side = sideJobFor(p, A.family);
  const mainSim = Math.max(0, ...exp.map((e, i) => (A.family ? titleSim(A.family, familyOf(roleOf(i))) : 0)));
  const sideLead = !!side && titleSim(A.family, side.fam) > mainSim;
  const sideV = hashStr(`${seed}|side`) % 2;
  // Frase do trabalho fora do CV com o tempo verbal certo (passado para trabalho, presente para voluntariado).
  const bankLine = (also) => (side && bankItem === side.k ? sideSentence(side, { also, v: sideV }) : `${also ? "I also" : "I"} ${bankSent}.`);
  // Depois da 1ª vez, a empresa sem o bairro: "At Penneys", não "At Penneys, Blanchardstown Centre" de novo.
  const atCo = (i) => { const c = coName(exp[i]?.company).split(/,\s*/)[0]; const r = roleOf(i); return c ? `At ${c}` : r ? `As ${article(roleTxt(r))} ${roleTxt(r)}` : "In my last job"; };
  // Detalhe do anúncio: só quando há uma prova que responde a ele, e a prova vem logo depois.
  const a0 = proofs[0];
  const proofIds = sideLead ? side.ids : bankUsed && bankItem ? [...findTerms(bankItem.text).keys()] : a0 ? a0.ids : [];
  const respPick = D.resp.find((r) => r.ids.some((id) => proofIds.includes(id))) || null;
  const detailFirst = !!respPick;
  const detail = respPick ? pickV([`The ad mentions ${respPick.phrase}.`, `I see the job involves ${respPick.phrase}.`, `I noticed the role includes ${respPick.phrase}.`], "detail") : "";
  // Sem detalhe: um motivo honesto (o trabalho atual é da mesma área).
  const latestFit = latestIdx >= 0 && A.family && titleSim(A.family, familyOf(roleOf(latestIdx))) >= 0.6;
  // Só quando é o mesmo cargo de agora (palavra do título em comum), e citando onde.
  // Palavras que não dizem o cargo: "Customer Support Specialist" e "Customer Success Manager" não são o mesmo trabalho.
  const GEN = /^(senior|junior|lead|head|staff|assistant|associate|specialist|officer|executive|manager|team|member|general|operative|worker|expert|engineer|customer|client|service|services|business|operations|account|accounts|of|and|the|for|de|la|le)$/i;
  const sameJob = latestIdx >= 0 && spans[latestIdx].current && words(lower(roleOf(latestIdx))).some((w) => w.length > 2 && !GEN.test(w) && words(lower(core)).includes(w));
  const curCo = latestIdx >= 0 ? coName(exp[latestIdx].company) : "";
  const reason = !detail && !sideLead && latestFit && sameJob && intro ? pick0([`It's the same role, so I'd be up to speed from the first ${["hands", "care"].includes(ARCH_OF[A.family]) ? "shift" : "week"}.`, "I already do this job, so I'd know the basics from day one.", "It's the job I do now, so I would need very little time to settle."], "reason") : "";
  const bridge = [];
  let reliability = "";
  if (sideLead) {
    bridge.push(sideSentence(side, { v: sideV }));
    // O emprego atual vem depois, como prova de constância e cuidado com clientes.
    if (latestIdx >= 0) {
      const e = exp[latestIdx], r = roleTxt(roleOf(latestIdx)), c = coName(e.company), city = String(e.location || "").split(",")[0].trim();
      const b1 = (e.bullets || []).map((x) => normaliseBullet(normaliseText(x), { current: spans[latestIdx].current }).text).find((x) => startsWithVerb(x) && hasNumber(x) && !isPortuguese(x));
      if (r && !isPortuguese(r)) {
        const at = `${c ? ` at ${c}` : ""}${city && !isPortuguese(city) ? ` in ${city}` : ""}`;
        const now = spans[latestIdx].current;
        reliability = now ? pickV([
          `I currently work as ${article(r)} ${r}${at}. It's a different field, but it means looking after customers every day${b1 ? `: I ${lowerFirst(proseClause(b1))}` : ""}.`,
          `My main job is as ${article(r)} ${r}${at}. The work is different, but the focus on customers is the same${b1 ? `, and I ${lowerFirst(proseClause(b1))}` : ""}.`,
        ], "rel") : `Most recently I worked as ${article(r)} ${r}${at}${b1 ? `, where I ${lowerFirst(proseClause(b1))}` : ""}.`;
      }
    }
  } else if (bankUsed) {
    const vol = !(side && bankItem === side.k);
    bridge.push(vol ? pickV([`Outside work, ${lowerFirst(bankLine(false))}`, bankLine(false)], "bank") : bankLine(false));
    if (proofs[0]) bridge.push(`${atCo(proofs[0].role)}, I ${proofs[0].clause}.`);
  } else if (proofs.length && detail) {
    const [a, b] = proofs;
    bridge.push(`${atCo(a.role)}, I ${a.clause}.`);
    if (b) bridge.push(b.role !== a.role ? `${atCo(b.role)}, I ${b.clause}.` : `I also ${b.clause}.`);
  } else if (proofs.length) {
    const [a, b] = proofs;
    const T = a.term.phrase;
    const forms = [
      `You mention ${T} as a key part of the role. ${atCo(a.role)}, I ${a.clause}.`,
      ...(a.current ? [`${cap(T)} ${isAre(T)} a big part of this job, and of mine at ${coName(exp[a.role]?.company) || "my current employer"}: I ${a.clause}.`] : []),
      `The ad asks for ${T}. ${atCo(a.role)}, I ${a.clause}.`,
      `On ${T}: ${lowerFirst(atCo(a.role))}, I ${a.clause}.`,
      `Much of the role is about ${T}. ${atCo(a.role)}, I ${a.clause}.`,
      `${cap(T)} ${/s$/.test(T) && !/ss$/.test(T) ? "come" : "comes"} up a lot in the ad. ${atCo(a.role)}, I ${a.clause}.`,
    ].filter((x) => !(detailFirst && /^The ad /.test(x)));
    // Termo óbvio para a área ("hospitality experience" para chef): não vale anunciar, vai direto à prova.
    if (a.term.kind === "domain" || /experience$/.test(T)) forms.splice(0, forms.length, `${atCo(a.role)}, I ${a.clause}.`);
    bridge.push(pickV(forms, "bridge"));
    if (b) {
      const other = b.role !== a.role;
      // "Earlier" só quando o emprego da segunda prova é mesmo mais antigo; o emprego atual vira "In my current job".
      const older = other && (spans[b.role]?.b ?? -1) < (spans[a.role]?.b ?? -1);
      const bCo = coName(exp[b.role]?.company);
      bridge.push(pickV([
        `I also ${b.clause}${other && bCo ? ` at ${bCo}` : ""}.`,
        other ? `${atCo(b.role)}, I ${b.clause}.` : `Another example: I ${b.clause}.`,
        other ? (older ? `Earlier, ${lowerFirst(atCo(b.role))}, I ${b.clause}.` : b.current && bCo ? `In my current job at ${bCo}, I ${b.clause}.` : `${atCo(b.role)}, I ${b.clause}.`) : `I also ${b.clause}.`,
      ], "bridge2"));
    }
  } else {
    const has = A.terms.filter((t) => t.kind !== "soft" && t.kind !== "lang" && evidenceOf(P, t.id).has >= 0.85).slice(0, 3).map((t) => t.phrase);
    const hs = has.map((x) => x.replace(/\s+experience$/i, "")).filter((x, i, a) => a.indexOf(x) === i);
    // Só quando não há fato com número do emprego atual para mostrar: senão vira frase solta, sem prova.
    const curNum = latestIdx >= 0 && (exp[latestIdx].bullets || []).some((x) => hasNumber(x) && !isPortuguese(x));
    if (hs.length >= 2 && !curNum) bridge.push(pickV([`My background covers ${list(hs)}.`, `I have hands-on experience of ${list(hs)}.`], "nobridge"));
  }
  // Mais contexto, só se a carta ficar curta: o emprego anterior e um trabalho fora do CV que combina com a vaga.
  const extra = [];
  const hands = ["hands", "care"].includes(ARCH_OF[A.family]);
  // Mão na massa com uma prova só (quem começou do zero, sem números): mais um fato do mesmo emprego, sem enfeite.
  if (hands && proofs.length === 1 && !bridge.some((x) => /\bI also\b/.test(x))) {
    const pr = proofs[0], cur = spans[pr.role]?.current;
    const more = (exp[pr.role]?.bullets || []).map((x) => normaliseBullet(normaliseText(x), { current: cur }).text).map((x) => lowerFirst(proseClause(x)))
      .find((c) => c && c !== pr.clause && startsWithVerb(c) && !isPortuguese(c));
    if (more) extra.push(`I also ${more}.`);
  }
  // Certificado que a vaga cita (ou de segurança/higiene para vagas de mão na massa).
  const certs = (p.certifications || []).map(TEXT).filter((c) => c && !isPortuguese(c) && !/in progress|em andamento|cursando/i.test(c));
  const certHit = certs.filter((c) => [...findTerms(c).keys()].some((id) => A.terms.some((t) => t.id === id)) || (hands && /manual handling|haccp|safe ?pass|first aid|food safety|psa|garda vett/i.test(c)));
  // Nome comum em minúscula ("a counterbalance forklift licence"); nome próprio fica (Safe Pass, HACCP, Irish, RTITB).
  const PROPER = /^(safe|pass|haccp|qqi|cpr|bls|hse|hseland|garda|irish|rtitb|psa|sia|acca|fetac|nmbi|coru|eu|uk)$/i;
  const plain = (n) => n.replace(/\b[A-Z][a-z]+\b/g, (w) => (PROPER.test(w) ? w : lower(w)));
  const certPhrase = (c) => {
    const y = c.match(/\s*\((\d{4})\)$/)?.[1], n = c.replace(/\s*\(\d{4}\)$/, "").replace(/,\s*clean$/i, "").trim();
    const clean = /,\s*clean$/i.test(c.replace(/\s*\(\d{4}\)$/, ""));
    if (/^safe ?pass$/i.test(n)) return `a valid Safe Pass card${y ? ` (${y})` : ""}`;
    if (/licen[cs]e|certificate|certification|diploma|award|card|pass\b/i.test(n)) { const t = plain(n).replace(/^(full|valid)\b/i, (w) => lower(w)); return `${/^(a|an|the)\s/i.test(t) ? "" : `${article(t.replace(/^full\s+/, clean ? "full, clean " : "full "))} `}${clean ? t.replace(/^full\s+/, "full, clean ") : t}${y ? ` (${y})` : ""}`; }
    return `${n} training${y ? ` (${y})` : ""}`;
  };
  // Garda vetting é um fato, não um curso: "I was Garda vetted in 2023."
  const vetted = certHit.find((c) => /garda vett/i.test(c));
  const certList = certHit.filter((c) => c !== vetted);
  // Qualificação que o anúncio pede e está na formação (QQI Level 5 para HCA): a recrutadora procura isso primeiro.
  const eduReq = (p.education || []).find((e) => e.degree && !isPortuguese(e.degree) && [...findTerms(e.degree).keys()].some((id) => TERM[id]?.kind === "cert" && A.terms.some((t) => t.id === id)));
  if (eduReq) extra.push(`I hold ${article(eduReq.degree)} ${eduReq.degree.replace(/\s*\([0-9A-Z]{5,8}\)$/, "")}${/\d{4}/.test(eduReq.end || "") ? ` (${String(eduReq.end).match(/\d{4}/)[0]})` : ""}.`);
  if (certList.length) extra.push(pickV([`I hold ${list(certList.map(certPhrase))}.`, `I also have ${list(certList.map(certPhrase))}.`], "cert").replace(/^I hold (?!an? |the )([\w ()–-]+ training)/, "I have $1"));
  if (vetted) extra.push(`I ${/\b(19|20)\d{2}\b/.test(vetted) ? `was Garda vetted in ${vetted.match(/\b(19|20)\d{2}\b/)[0]}` : "am Garda vetted"}.`);
  // O emprego atual, quando ainda não apareceu como prova: mostra ritmo e responsabilidade reais.
  if (latestIdx >= 0 && !proofs.some((x) => x.role === latestIdx) && !reliability) {
    const b1 = (exp[latestIdx].bullets || []).map((x) => normaliseBullet(normaliseText(x), { current: spans[latestIdx].current }).text).find((x) => startsWithVerb(x) && hasNumber(x) && !isPortuguese(x));
    const past = (x) => !!PAST_TO_PRESENT[lower(x.split(/\s+/)[0])];
    // "current" só para emprego que ainda é o atual; o que já terminou vira "In my last role" (nada de dizer que ainda está lá).
    if (b1) extra.push(spans[latestIdx].current
      ? pickV([`In my current job I ${lowerFirst(proseClause(b1))}.`, past(b1) ? `In my current role I ${lowerFirst(proseClause(b1))}.` : `Day to day, I ${lowerFirst(proseClause(b1))}.`, `${atCo(latestIdx)}, I ${lowerFirst(proseClause(b1))}.`], "cur")
      : pickV([`In my last role I ${lowerFirst(proseClause(b1))}.`, `${atCo(latestIdx)}, I ${lowerFirst(proseClause(b1))}.`], "cur"));
    const b2 = b1 && (exp[latestIdx].bullets || []).map((x) => normaliseBullet(normaliseText(x), { current: spans[latestIdx].current }).text).find((x) => x !== b1 && startsWithVerb(x) && hasNumber(x) && !isPortuguese(x) && !proofs.some((pr) => pr.clause === lowerFirst(proseClause(x))));
    if (b2 && !hands) extra.push(`I also ${lowerFirst(proseClause(b2))}.`);
  }
  const prevIdx = spans.map((s, i) => [s, i]).filter(([, i]) => i !== latestIdx).sort((x, y) => (y[0].b ?? -1) - (x[0].b ?? -1))[0]?.[1];
  if (prevIdx !== undefined && latestIdx >= 0) {
    const e2 = exp[prevIdx], s2 = spans[prevIdx], r2 = roleOf(prevIdx);
    let c2 = coName(e2.company), city2 = String(e2.location || "").split(",")[0].trim();
    if (!city2 && /,/.test(c2) && !/\d/.test(c2.split(/,\s*/).slice(1).join(""))) [c2, city2] = [c2.split(/,\s*/)[0], c2.split(/,\s*/).slice(1).join(", ")]; // "Residencial Bem Viver in Campinas"
    const y2 = s2.exact ? Math.max(1, Math.round((s2.b - s2.a) / 12)) : 0;
    const usedRole = proofs.some((x) => x.role === prevIdx);
    const b2 = !usedRole && (e2.bullets || []).map((x) => normaliseBullet(normaliseText(x), { current: false }).text).find((x) => startsWithVerb(x) && hasNumber(x) && !isPortuguese(x));
    if (c2 && r2 && !isPortuguese(r2) && !usedRole && prevIdx !== fitIdx) extra.push(`Before that, I spent ${y2 ? `${y2 === 1 ? "a year" : `${y2} years`}` : "time"} as ${article(roleTxt(r2))} ${roleTxt(r2)} at ${c2}${city2 && !isPortuguese(city2) ? ` in ${city2}` : ""}${b2 ? `, where I ${lowerFirst(proseClause(b2))}` : ""}.`);
  }
  if (bankSent && !bankUsed && !sideLead) extra.push(bankLine(true));
  else if (sideLead && bankItem && bankItem !== side.k) extra.push(`Outside work, ${lowerFirst(bankLine(false))}`);
  // Formação que combina com a vaga (vagas de escritório, análise e tecnologia).
  const eduEn = (p.education || []).map((e) => ({ ...e, degree: degreeEn(e.degree || "") || "" })).filter((e) => e !== eduReq);
  const edu = eduEn.find((e) => e.degree && !isPortuguese(e.degree) && !PRO_QUAL.test(e.degree) && ([...findTerms(`${e.degree}`).keys()].some((id) => A.terms.some((t) => t.id === id)) || (familyOf(e.degree) && titleSim(A.family, familyOf(e.degree)) >= 0.6)))
    || eduEn.find((e) => e.degree && e.school && !isPortuguese(e.degree) && /^(msc|ma|mba|bsc|ba|beng|meng|bachelor|master|phd|higher diploma|hdip)\b/i.test(e.degree));
  // Qualificação profissional (ACCA, CIMA…) em andamento: "I'm part-way through the ACCA (9 of 13 exams passed)", nunca "I completed".
  const pro = eduEn.find((e) => PRO_QUAL.test(e.degree) && (A.family === "finance" || new RegExp(`\\b${e.degree.match(PRO_QUAL)[0]}\\b`, "i").test(job?.description || "")));
  const proLine = pro ? (() => {
    const q = pro.degree.match(PRO_QUAL)[0].toUpperCase(), info = `${pro.degree.replace(PRO_QUAL, "")} ${pro.school || ""}`.replace(/[,;–-]+/g, " ").replace(/\s+/g, " ").trim();
    const prog = /in progress|ongoing|studying|part[- ]qualified|\d+ of \d+|cursando|em andamento/i.test(`${info} ${pro.end || ""}`);
    const detail = info.replace(/\(?\s*(in progress|ongoing)\s*\)?/gi, "").trim();
    return prog ? `I'm part-way through the ${q} qualification${/\d/.test(detail) ? ` (${detail})` : ""}.` : `I'm ${q} qualified.`;
  })() : "";
  // Formato do LinkedIn ("Master of Science - MS, Management") vira o jeito irlandês ("MSc in Management").
  const DEG_SHORT = [[/^master of science\b/i, "MSc"], [/^bachelor of science\b/i, "BSc"], [/^master of arts\b/i, "MA"], [/^bachelor of arts\b/i, "BA"],
    [/^master of business administration\b/i, "MBA"], [/^bachelor of engineering\b/i, "BEng"], [/^master of engineering\b/i, "MEng"], [/^doctor of philosophy\b/i, "PhD"],
    [/^bachelor of commerce\b/i, "BComm"], [/^master of laws\b/i, "LLM"], [/^bachelor of laws\b/i, "LLB"]];
  const degTxt = (d0) => {
    let d = String(d0).trim();
    const hit = DEG_SHORT.find(([re]) => re.test(d));
    if (hit) d = d.replace(hit[0], hit[1]).replace(new RegExp(`^${hit[1]}\\s*[-–]\\s*[A-Z][A-Za-z.]{1,6}\\b`), hit[1]);
    return d.replace(/^((?:Bachelor|Master)['’]?s(?: degree)?|Degree)\s*,\s*/i, "$1 in ").replace(/^(MSc|MA|BSc|BA|MBA|PhD|BEng|MEng|BComm|LLM|LLB|HDip|Higher Diploma|Diploma|Certificate)\s*,?\s+(?!in\b|of\b)/, "$1 in ").replace(/\s*,\s*$/, "");
  };
  if (proLine) extra.push(proLine);
  if (edu && !hands && String(edu.school || "").trim()) extra.push(`I ${/present|current|atual/i.test(edu.end || "") ? "am completing" : "completed"} ${/^(MSc|MA|MBA|MEng|LLM|LLB)\b/.test(degTxt(edu.degree)) ? "an" : article(degTxt(edu.degree))} ${degTxt(edu.degree)} at ${edu.school}${/\d{4}/.test(edu.end || "") ? ` in ${String(edu.end).match(/\d{4}/)[0]}` : ""}.`);
  // Logística: idiomas, direito ao trabalho, horas (Stamp 2), início, onde mora. Só o que é verdade.
  const logistics = [];
  // Idioma estrangeiro fraco (A1/A2, básico, "limited working" do LinkedIn) não entra na carta: não é argumento.
  // O inglês entra sempre, com o nível real.
  const WEAK = /\b(a1|a2|basic|beginner|elementary|limited|básico|basico|iniciante)\b/i;
  const isEng = (l) => /^(english|inglês|ingles)$/i.test(String(l.name).trim());
  // Inglês só aparece com nível de trabalho (fluente, avançado, B2+): "English (intermediate)" não ajuda a candidatura.
  const ENG_OK = /native|fluent|bilingual|full professional|professional working|c1|c2|b2|advanced|proficient|upper/i;
  const langs = cleanLanguages(p.languages).filter((l) => l.level && (isEng(l) ? ENG_OK.test(l.level) : !WEAK.test(l.level)));
  // Rótulos do LinkedIn em inglês natural: "Native or bilingual proficiency" → native; "Full professional" → fluent.
  const fmtLv = (lv) => lower(lv).replace(/\s*proficiency\b/g, "").replace(/^native or bilingual$/, "native").replace(/^full professional$/, "fluent")
    .replace(/\s*\(\s*/g, ", ").replace(/\)/g, "").replace(/\b(ielts|toefl|c1|c2|b1|b2|a1|a2)\b/g, (x) => x.toUpperCase());
  const allStrong = langs.every((l) => /native|fluent|bilingual|full professional|c1|c2|advanced|proficient/i.test(l.level));
  const engPro = P.languages.some((l) => /^(english|inglês|ingles)$/i.test(String(l.name).trim()) && l.professional) || !P.languages.some((l) => /^(english|inglês|ingles)$/i.test(String(l.name).trim()));
  if (langs.length >= 2 && (/(language|speak|fluen|portuguese|spanish|bilingual)/i.test(job?.description || "") || ["support", "cs", "retail", "hosp_front", "sales"].includes(A.family)))
    logistics.push(pickV([
      `I speak ${list(langs.map((l) => `${l.name} (${fmtLv(l.level)})`))}.`,
      ...(engPro && allStrong ? [`Languages are a strength: ${list(langs.map((l) => `${l.name} (${fmtLv(l.level)})`))}.`] : []),
    ], "lang"));
  const visa = p.ireland?.visaStatus;
  const rights = {
    stamp1g: ["I hold Stamp 1G, which lets me work full-time in Ireland without sponsorship", "I'm on Stamp 1G, so I can work full-time here without sponsorship", "My Stamp 1G means I can work full-time without needing sponsorship"],
    stamp4: ["I hold Stamp 4, so I don't need sponsorship", "I'm on Stamp 4 and can work without restrictions or sponsorship"],
    eu: ["As an EU citizen, I can work in Ireland without sponsorship", "I'm an EU citizen, so no sponsorship is needed"],
    stamp1: ["I currently hold a Stamp 1 employment permit"],
    stamp2: ["I'm a student on Stamp 2, so I can work up to 20 hours a week during term and up to 40 hours during holidays"],
  }[visa];
  const parts = [];
  if (visa === "stamp2" && A.hours.kind === "part_time" && A.hours.perWeek && A.hours.perWeek <= 20) parts.push(`I'm a student on Stamp 2, so I can work up to 20 hours a week during term and up to 40 hours during holidays; the ${A.hours.perWeek} hours a week in this role fit within that`);
  else if (rights) parts.push(pickV(rights, "rights"));
  const av = String(p.ireland?.availableFrom || "").trim();
  const start = /immediate|imediat|^now$|agora|right away/i.test(av) ? pickV(["I can start straight away", "I'm free to start immediately", "I could start right away"], "start")
    : av && !/notice|aviso|week|semana|month|m[eê]s/i.test(av) && !isPortuguese(av) ? `I'm available from ${av}` : "";
  const home = String(p.personal?.location || "").replace(/\s*\((home|work|residence|casa|trabalho)\)/gi, "").replace(/,?\s*ireland$/i, "").trim();
  const homeCity = lower(home.split(/[\s,]+/)[0] || "");
  const lives = home && homeCity.length > 2 && lower(A.location).includes(homeCity) ? pickV([`I live in ${home}`, `I'm based in ${home}`], "home") : "";
  // Frases curtas separadas: ritmo de gente, não de bloco gerado.
  const tail = [lives, start].filter(Boolean).map((x) => `${cap(x)}.`);
  const joined = lives && start && hashStr(`${seed}|join`) % 3 === 0 ? [`${cap(lives)} and ${lowerFirst(start)}.`] : tail;
  if (parts.length || joined.length) logistics.push([parts.length ? `${parts[0]}.` : "", ...joined].filter(Boolean).join(" "));
  const trial = ["hosp_front", "kitchen", "retail", "cleaning"].includes(A.family);
  const close = pick0([
    "I'd be glad to talk more about the role. Thank you for your time.",
    "I look forward to hearing from you, and thank you for reading my application.",
    "Thanks for reading. I hope to hear from you, and I'm happy to answer any questions.",
    "I'm happy to come in for a chat whenever it suits you. Thanks for your time.",
    "Many thanks for considering me. I'd be glad to tell you more in an interview.",
    "Please let me know if you need anything else from me. I hope to hear from you.",
    trial ? "I'd be happy to come in for a chat or a trial shift. Thanks for reading." : "I'd welcome the chance to meet and talk it through. Thanks for reading.",
    `I hope to hear from ${co || "you"} soon, and thank you for taking the time to read this.`,
  ], "close");
  const langAny = langs.length >= 2 && !logistics.some((x) => /speak|Languages/.test(x)) ? `I speak ${list(langs.map((l) => `${l.name} (${fmtLv(l.level)})`))}.` : "";
  return { opener, intro: sideLead ? "" : intro, reason, detail, bridge, reliability, extra, logistics, close, title, company: co, proofs, langAny, bankUsed: bankUsed || sideLead, sideLead };
}

const wc = (s) => String(s || "").split(/\s+/).filter(Boolean).length;
const isAre = (t) => (/s$/.test(t) && !/(ss|us|is)$/.test(t) ? "are" : "is");
// Tira as frases em português de um trecho (mesma regra do portão: 4 palavras ou mais, ou mais de 20 letras).
// Palavras que nunca aparecem em uma carta ou CV em inglês (as mesmas do aviso do app, public/app.js › PT_WORDS).
const PT_HINT = /(^|[^\p{L}])(não|você|experiência|trabalho|atendimento|empresa|equipe|também|clientes|vendas|responsável|através|além)(?![\p{L}])/iu;
// Frase que a checagem (src/review.js › qualityGate e src/jobtext.js › lintText) marcaria como português.
const ptSentence = (x) => ((x.length > 20 || wc(x) >= 4) && isPortuguese(x)) || PT_HINT.test(x);
// Última passada na carta pronta: tira toda frase em português com a mesma regra da checagem, para a carta gerada
// nunca travar o envio. Saudação, despedida e nome ficam como estão.
export function letterEnglishOnly(body) {
  const lines = String(body || "").split("\n");
  return lines.map((ln, i) => {
    if (!ln.trim() || i === 0 || /^(kind regards|best regards|yours sincerely|regards),?$/i.test(ln.trim()) || i === lines.length - 1) return ln;
    return ln.split(/(?<=[.!?])\s+/).filter((x) => !ptSentence(x)).join(" ");
  }).join("\n").replace(/\n{3,}/g, "\n\n");
}
// O mesmo no CV de uma vaga: cargo traduzido quando dá, e o que continua em português sai do CV (o perfil não muda).
export function cvEnglishOnly(cv) {
  if (!cv) return cv;
  const c = structuredClone(cv);
  const pt = (x) => Boolean(x) && (isPortuguese(String(x)) || PT_HINT.test(String(x)));
  const keep = (arr) => (arr || []).filter((x) => !pt(typeof x === "string" ? x : x?.text ?? x?.name ?? ""));
  if (c.summary) c.summary = String(c.summary).split(/(?<=[.!?])\s+/).filter((x) => !ptSentence(x)).join(" ").trim();
  if (pt(c.headline)) c.headline = "";
  c.experience = (c.experience || []).map((e) => ({ ...e, role: roleEn(e.role) || e.role, bullets: keep(e.bullets) }));
  if (c.skills) c.skills = keep(c.skills);
  if (c.certifications) c.certifications = keep(c.certifications);
  if (c.additional) c.additional = keep(c.additional);
  if (c.projects) c.projects = c.projects.map((x) => (pt(x?.description) ? { ...x, description: "" } : x));
  if (c.education) c.education = c.education.map((e) => (pt(e?.degree) ? { ...e, degree: degreeEn(e.degree) || "" } : e));
  return c;
}
export function noPt(text) {
  if (!text) return text;
  return String(text).split(/(?<=[.!?])\s+/).filter((x) => !((x.length > 20 || wc(x) >= 4) && isPortuguese(x))).join(" ").trim();
}
export function heuristicLetter(profile, job, ctx = {}) {
  const name = profile?.personal?.name || "";
  const P = ctx.P || indexProfile(profile || {}), A = ctx.A || analyzeJob(job);
  const D = adDetails(job, A);
  const build = (attempt) => {
    const L = letterParts(profile, job, { P, A, D, attempt });
    // Detalhe do anúncio sempre seguido da prova que responde a ele.
    let p1, p2;
    if (L.sideLead) {
      p1 = [L.opener, L.detail, L.bridge[0]];
      p2 = [L.reliability];
    } else {
      p1 = [L.opener, L.intro, L.reason];
      p2 = L.detail ? [L.detail, ...L.bridge] : [...L.bridge];
    }
    // A carta vai em inglês: frase em português (cargo, item ou resposta do perfil escritos em português) fica de fora
    // aqui mesmo, sem ninguém precisar revisar. O que sobra é só o que já está em inglês no perfil.
    const en = (x) => noPt(x);
    p1 = p1.map(en).filter(Boolean); p2 = p2.map(en).filter(Boolean);
    const p3 = [], p4 = L.logistics.map(en).filter(Boolean);
    L.close = en(L.close); L.extra = L.extra.map(en).filter(Boolean); L.langAny = en(L.langAny);
    const body = () => {
      const paras = [p1.join(" "), p2.join(" "), p3.join(" "), [p4.join(" "), L.close].filter(Boolean).join(" ")].filter(Boolean);
      return letterEnglishOnly(`Dear Hiring Manager,\n\n${paras.join("\n\n")}\n\nKind regards,\n${name}`);
    };
    // Entre 150 e 220 palavras: acrescenta contexto real se faltar; corta o que é opcional se sobrar.
    for (const x of L.extra) if (wc(body()) < 160) p3.push(x);
    if (wc(body()) < 150 && L.langAny) p4.unshift(L.langAny);
    while (wc(body()) > 225 && p3.length) p3.pop();
    if (wc(body()) > 225 && p2.length > 1) p2.pop();
    return { L, body: body() };
  };
  // Várias combinações de frases (sempre as mesmas para a mesma pessoa e vaga); fica a primeira sem marca de texto de IA.
  let out = null, best = Infinity;
  for (let attempt = 0; attempt < 8; attempt++) {
    const r = build(attempt);
    const lint = lintText(r.body, { kind: "letter", job });
    const high = lint.filter((f) => f.severity === "high" && f.id !== "letter.length").length;
    const style = lint.filter((f) => f.severity === "medium" && /^eng\.(ai_|cliche)/.test(f.id)).length;
    const claims = verifyClaims(r.body, profile, { job, P, allowNumbers: [A.hours.perWeek].filter(Boolean) });
    const n = wc(r.body);
    const cost = (claims.ok ? 0 : 100) + high * 10 + style * 3 + (n < 150 ? (150 - n) / 10 : n > 220 ? (n - 220) / 10 : 0);
    if (cost < best) { best = cost; out = r; }
    if (cost === 0) break;
  }
  return {
    subject: `Application: ${out.L.title}${name ? ` – ${name}` : ""}`,
    body: out.body,
    meta: { proofs: out.L.proofs.length + (out.L.bankUsed ? 1 : 0), detail: !!(D.site || D.team || out.L.detail), words: wc(out.body) },
  };
}

// Lê um CV em texto (vindo de PDF ou colado) e monta o perfil mestre, sem IA:
// contato no topo, seções por título (inglês e português), cargos com datas, bullets, formação, idiomas.
const SECTION = [
  ["contact", /^(contact|contacts|contato|contatos|contacto|contact (details|information|info)|personal (details|info)|dados pessoais|informa[çc][õo]es pessoais|informa[çc][õo]es de contato)$/],
  ["summary", /^(profile|personal profile|summary|professional summary|about( me| myself)?|personal statement|objective|career objective|resumo( profissional)?|perfil( profissional| pessoal)?|sobre( mim)?|objetivo( profissional)?|apresenta[çc][ãa]o|(career|professional|personal) profile|profile summary|(career|executive) summary|summary of qualifications)$/],
  ["skills", /^((key |core |technical |top )?skills|competencies|core competencies|skills (&|and) (tools|abilities|expertise|competencies)|tools|technologies|tech stack|software|hard skills|soft skills|skills summary|key competencies|(areas of )?expertise|habilidades( técnicas| e competências)?|competências( técnicas)?|competencias( tecnicas)?|conhecimentos( técnicos)?|ferramentas|informática|informatica)$/],
  ["experience", /^((relevant |previous |professional |work |career |employment |industry )*(work |employment )?(experience|employment)( (&|and) (employment|experience|history))?|previous (employment|roles|positions)|employment (experience|background)|career (experience|record)|employment( history)?|work history|career history|professional history|employment record|experience summary|(professional|work) background|jobs|experiências?( profissiona(l|is)| de trabalho)?|experiencias?( profissiona(l|is)| laboral)?|histórico profissional|trajetória profissional|trajetoria profissional|atuação profissional|atuacao profissional)$/],
  ["education", /^(education|qualifications|academic background|education (&|and) (training|qualifications)|academic qualifications|educational background|formação( acadêmica| académica| escolar)?|formacao( academica| escolar)?|educação|escolaridade)$/],
  ["certifications", /^(certifications?|certificates|courses|training|(licen[cs]es|tickets|certificates|certifications|courses)( (&|and) (certifications?|certificates|training|courses|licen[cs]es|tickets))?|training (&|and) (licen[cs]es|certificates|certifications|courses)|driving licen[cs]es?|driver'?s licen[cs]e|carteira de motorista|cnh|certificações|certificacoes|cursos)$/],
  ["languages", /^(languages?|language skills|idiomas|línguas)$/],
  ["projects", /^(projects|personal projects|portfolio|projetos)$/],
  ["other", /^(interests|hobbies|references|volunteering|volunteer experience|achievements|awards|interesses|referências|voluntariado)$/],
];
const SECTION_NS = SECTION.map(([k, re]) => [k, new RegExp(re.source.replace(/ /g, ""), re.flags)]); // títulos com as letras espaçadas
const MONTH = "(?<![a-zà-ú])(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|fev|abr|mai|ago|set|out|dez)[a-zç]*\\.?";
// "Jan '21", "2022-01" (ISO) e as formas de sempre ("Mar 2021", "03/2021", "2021").
const DPART = `(?:${MONTH}\\s*['’]\\d{2}(?!\\d)|(?:19|20)\\d{2}-(?:0[1-9]|1[0-2])(?!\\d)|(?:${MONTH}[\\s/.-]*)?(?:\\d{1,2}[/.])?(?:\\d{1,2}[/.])?(?:19|20)\\d{2})`;
const DEND = `${DPART}|present|current|currently|now|today|ongoing|atual|atualmente|presente|hoje|o momento|até o momento|o presente`;
const DATE_RANGE = new RegExp(`[\\[(]?\\s*(${DPART})\\s*(?:–|-|—|to|até|a|ao)\\s*(${DEND})\\s*[\\])]?`, "i");
// Outras formas de período: "2021/2023", "Since 2021", "Desde 2021", e "2022 –" (aberto, ainda lá).
const RANGE_SLASH = /((?:19|20)\d{2})\s*\/\s*((?:19|20)\d{2})(?!\d)/;
const RANGE_SINCE = new RegExp(`(?<![\\p{L}])(?:since|from|desde|a partir de)\\s+(${DPART})(?!\\s*(?:–|-|—|to|até)\\s*\\S)`, "iu");
const RANGE_OPEN = new RegExp(`(${DPART})\\s*(?:–|-|—)\\s*$`, "i");
function matchRange(l) {
  const m = String(l).match(DATE_RANGE);
  if (m) return m;
  for (const re of [RANGE_SLASH, RANGE_SINCE, RANGE_OPEN]) {
    const x = String(l).match(re);
    if (x) { const out = [x[0], x[1], x[2] || "Present"]; out.index = x.index; return out; }
  }
  return null;
}
const DURATION = /\(\s*(less than a year|\d+\s*(years?|yrs?|months?|mos?|anos?|meses?)[^)]*)\)/gi;
const BULLET = /^[•·▪●◦■□➢►✓*\-–]\s*/;
const PLACES_IE = /(dublin|cork|galway|limerick|waterford|kilkenny|wexford|sligo|athlone|drogheda|dundalk|bray|kildare|meath|wicklow|tralee|ennis|naas|swords|ireland|irlanda|remote|são paulo|sao paulo|rio de janeiro|belo horizonte|curitiba|porto alegre|brasília|salvador|recife|fortaleza|brazil|brasil|lisbon|lisboa|porto|portugal|spain|españa|london|uk\b|united kingdom)/i;
// Palavras que indicam cargo (EN e PT): decidem quem é cargo e quem é empresa num cabeçalho.
// Qualidades pessoais que aparecem em "Skills" sem ser ferramenta: nunca entram em "Comfortable with …".
const SOFT_WORD = /^(leadership|empathy|adaptability|adaptable|punctuality|punctual|multitasking|multi-tasking|reliability|reliable|organi[sz]ation|organi[sz]ed|creativity|creative|resilience|resilient|hardworking|hard-working|teamwork|communication|flexibility|flexible|motivated|proactive|honesty|honest|patience|patient|friendly|dedicated|dedication|initiative|positive|enthusiastic|confident|confidence|problem-solving|negotiation|attention|discipline|disciplined|commitment|responsible|responsibility|empatia|lideran[çc]a|proatividade|comunica[çc][ãa]o|organiza[çc][ãa]o|pontualidade|criatividade|resili[êe]ncia|flexibilidade)$/i;
const ROLE_RE = /(?<![\p{L}\d])(manager|leader|engineer|developer|programmer|assistant|associate|specialist|analyst|consultant|coordinator|officer|executive|representative|agent|advisor|adviser|lead|head|director|intern|trainee|apprentice|barista|chef|cook|porter|waiter|waitress|server|cashier|cleaner|controller|stock controller|dispatcher|operator|mechanic|welder|fitter|installer|surveyor|foreman|bartender|barman|baker|butcher|host|hostess|instructor|trainer|coach|auditor|economist|solicitor|paralegal|pharmacist|physiotherapist|translator|interpreter|photographer|editor|writer|copywriter|marketer|housekeeper|operative|driver|courier|technician|administrator|receptionist|accountant|bookkeeper|designer|teacher|tutor|nurse|carer|supervisor|team member|crew|attendant|clerk|owner|founder|freelancer?|volunteer|scientist|architect|recruiter|planner|buyer|merchandiser|stylist|picker|packer|labourer|electrician|plumber|carpenter|security|steward|nanny|childminder|au pair|atendente|vendedor|vendedora|gerente|analista|assistente|auxiliar|estagi[áa]ri[oa]|coordenador|coordenadora|desenvolvedor|desenvolvedora|programador|engenheir[oa]|professor|professora|recepcionista|caixa|gar[çc]om|gar[çc]onete|cozinheir[oa]|repositor|repositora|motorista|entregador|estoquista|faxineir[oa]|cuidador|cuidadora|bab[áa]|t[ée]cnic[oa]|operador|operadora|supervisor[a]?|diretor[a]?|s[óo]ci[oa]|aut[ôo]nom[oa]|promotor[a]?|consultor[a]?)(?![\p{L}\d])/iu;
const ORG_RE = /(?<![\p{L}\d])(ltd|limited|inc|plc|llc|group|bank|banco|gmbh|s\.?a\.?|ltda|me\b|eireli|caf[ée]|restaurant|restaurante|hotel|store|shop|loja|lojas|supermercado|pagamentos|technologies|technology|solutions|services|university|universidade|college|school|escola|hospital|clinic|cl[íi]nica|company|companhia|associa[çc][ãa]o)(?![\p{L}\d])/iu;
const DEGREE_RE = /(?<![\p{L}\d])(msc|bsc|ba\b|ma\b|mba|phd|bachelor|master|degree|diploma|certificate|course|leaving cert|qqi|fetac|level \d|higher|postgrad|ensino|gradua[çc][ãa]o|bacharel|licenciatura|mestrado|doutorado|p[óo]s|t[ée]cnico|tecn[óo]logo|curso)(?![\p{L}\d])/iu;
const MONTHS3 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// "01/03/2019" ou "03/2019" → "Mar 2019"; "jan/2020" → "Jan 2020"; "Current" → "Present".
function cleanDate(s) {
  const t = String(s || "").trim().replace(/[.\s]+$/, "");
  let iso = t.match(/^((?:19|20)\d{2})-(0[1-9]|1[0-2])$/);
  if (iso) return `${MONTHS3[+iso[2] - 1]} ${iso[1]}`;
  iso = t.match(/^([a-zç]{3,})\.?\s*['’](\d{2})$/i);
  if (iso) return cleanDate(`${iso[1]} ${+iso[2] > 50 ? 19 : 20}${iso[2]}`);
  if (/^(present|current|currently|now|today|ongoing|atual|atualmente|presente|hoje|o momento|até o momento|o presente)$/i.test(t)) return "Present";
  let m = t.match(/^(\d{1,2})[/.](\d{1,2})[/.]((?:19|20)\d{2})$/);
  if (m && +m[2] >= 1 && +m[2] <= 12) return `${MONTHS3[+m[2] - 1]} ${m[3]}`;
  m = t.match(/^(\d{1,2})[/.]((?:19|20)\d{2})$/);
  if (m && +m[1] >= 1 && +m[1] <= 12) return `${MONTHS3[+m[1] - 1]} ${m[2]}`;
  m = t.match(/^([a-zç]{3,})\.?[\s/.-]+((?:19|20)\d{2})$/i);
  if (m) return `${cap(lower(m[1]).slice(0, 3))} ${m[2]}`.replace(/^(Fev|Abr|Mai|Ago|Set|Out|Dez)/, (x) => ({ Fev: "Feb", Abr: "Apr", Mai: "May", Ago: "Aug", Set: "Sep", Out: "Oct", Dez: "Dec" })[x]);
  return t;
}
const LABEL = /^(cargo|fun[çc][ãa]o|posi[çc][ãa]o|position|job title|title|role|empresa|company|employer|empregador|local|location|cidade|per[íi]odo|period|dates?)\s*:\s*/i;
const isPlaceLine = (l) => /^city\s*:/i.test(l) || (!/:/.test(l) && l.length <= 45 && !/\d/.test(l) && PLACES_IE.test(l) && !ROLE_RE.test(l) && !ORG_RE.test(l) && l.split(/\s+/).length <= 6);
const isDuration = (l) => /^(\(?\s*)?(less than a year|\d+\s*(years?|yrs?)(\s+\d+\s*(months?|mos?))?|\d+\s*(months?|mos?))\s*\)?$/i.test(l);
const isNoise = (l) => /^page \d+ of \d+$/i.test(l) || /^-+$/.test(l);
// Linha com cara de título ("Allied Irish Bank", "Kitchen Porter"), não de frase ("Cleaned 3 office floors").
function titleLike(l) {
  if (ROLE_RE.test(l) && l.split(/\s+/).length <= 3 || LABEL.test(l)) return true;
  const w = l.replace(/[^\p{L}\s&'-]/gu, " ").split(/\s+/).filter((x) => x.length > 3 && !/^(and|with|para|from|como|pela|pelo|of|the|de|da|do|das|dos)$/i.test(x));
  return w.length > 0 && w.length <= 7 && w.filter((x) => /^\p{Lu}/u.test(x)).length / w.length >= 0.6;
}
// Linha que pode ser cabeçalho (cargo, empresa): curta, sem ponto final, não começa com verbo de ação.
function headerLike(l) {
  if (!l || BULLET.test(l) || l.length > 95 || /[.;!]$/.test(l) || l.split(/\s+/).length > 12) return false;
  if (LABEL.test(l)) return true;
  if (/^[a-zà-ú]/.test(l) && !ROLE_RE.test(l)) return false;
  const w = lower(l.match(/^[A-Za-zÀ-ú]+/)?.[0] || "");
  if ((VERB_START.has(w)) && !ROLE_RE.test(l) && !ORG_RE.test(l)) return false;
  return true;
}
const VERB_START = new Set(["built", "led", "managed", "developed", "created", "designed", "handled", "resolved", "trained", "improved", "increased", "reduced", "delivered", "implemented",
  "introduced", "maintained", "mentored", "migrated", "worked", "helped", "supported", "served", "prepared", "organised", "organized", "ran", "set", "launched", "wrote", "responsible",
  "manage", "lead", "develop", "build", "handle", "support", "serve", "prepare", "maintain", "work", "help", "coordinated", "processed", "answered", "achieved", "cut", "saved",
  "repunha", "preparava", "atendia", "controlava", "entregas", "abertura", "atendimento", "bati", "vendas", "fazia", "trabalhei", "realizei", "atuei", "responsável"]);
const SCHOOL_RE = /universit|universid|college|school|escola|institut|faculdade|col[ée]gio|academy|academia|senac|senai|fatec|etec/i;
const ACRONYM = /^(QQI|FETAC|ACCA|CIMA|ACA|CPA|CFA|HACCP|IELTS|TOEFL|PMP|ITIL|MBA|MSC|BSC|BENG|MENG|PHD|LLB|LLM|CPR|BLS|PSA|HSE|SPSS|SQL)$/;
// Parte com algo além de nomes de lugar ("DPD Ireland" tem "DPD"; "Dublin, Ireland" não tem).
const nonPlace = (p) => p.split(/,\s*/).some((x) => x.replace(new RegExp(PLACES_IE.source, "gi"), "").replace(/\b(co|county|city|centre|center|state|estado)\b/gi, "").replace(/[^\p{L}]/gu, "").length > 1);
const roleScore = (s) => (ROLE_RE.test(s) || PT_TITLES.some(([re]) => re.test(s.trim())) ? 2 : 0) - (ORG_RE.test(s) ? 1 : 0);
// Cabeçalho de 1 a 3 linhas → { role, company, location }.
function parseHead(lines, { degree = false } = {}) {
  const out = { role: "", company: "", location: "" };
  let parts = [];
  for (let l of lines) {
    l = l.replace(DURATION, "").replace(/\s*[·•|,–-]\s*$/, "").trim();
    const lab = l.match(LABEL);
    if (lab) {
      const v = l.slice(lab[0].length).trim(), k = lower(lab[1]);
      if (/^(cargo|fun|posi|position|job title|title|role)/.test(k)) out.role = v;
      else if (/^(empresa|company|employer|empregador)/.test(k)) out.company = v;
      else if (/^(local|location|cidade)/.test(k)) out.location = v;
      continue;
    }
    if (/^city\s*:/i.test(l)) { out.location = l.replace(/^city\s*:\s*/i, "").replace(/\s*\|\s*country\s*:\s*/i, ", "); continue; }
    parts.push(l);
  }
  // Uma linha só: separa por " - ", " | ", " — ", " at ", " @ ", " na ", " em ".
  // Separador forte primeiro; "at/na/em" só sem ele ("Técnico em Administração — SENAC" não parte no "em").
  if (parts.length === 1) {
    const strong = parts[0].split(/\s+[—–|]\s+|\s+-\s+|\s+@\s+|\t+|\s{3,}/).map((x) => x.trim()).filter(Boolean);
    // Formação: "Técnico em Enfermagem" é o nome do curso; só "at" separa a escola.
    parts = strong.length > 1 ? strong : parts[0].split(degree ? /\s+at\s+(?=[A-Z])/ : /\s+at\s+(?=[A-Z])|\s+na\s+(?=[A-Z])|\s+em\s+(?=[A-Z])/).map((x) => x.trim()).filter(Boolean);
  }
  // Europass: "CHEF DE PARTIE The Shelbourne" (cargo em caixa alta, empresa normal).
  const caps = parts.length === 1 && parts[0].match(/^((?:[A-ZÀ-Ú][A-ZÀ-Ú'&/.-]*\s+)*[A-ZÀ-Ú][A-ZÀ-Ú'&/.-]+)\s+(\p{Lu}\p{Ll}.*)$/u);
  if (caps && caps[1].replace(/[^A-ZÀ-Ú]/g, "").length >= 3 && !ACRONYM.test(caps[1])) parts = [caps[1].toLowerCase().replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\s(De|Da|Do|Of|And|E)\b/g, (m) => m.toLowerCase()), caps[2]];
  if (parts.length === 1 && !degree && /,/.test(parts[0])) {
    // "Barista, Café do Ponto, São Paulo"
    const c = parts[0].split(/,\s*/);
    if (c.length >= 2 && roleScore(c[0]) > 0) parts = [c[0], c.slice(1).join(", ")];
  }
  // Local no fim de uma parte ("Café do Ponto, São Paulo").
  if (degree && parts.length === 1 && /,/.test(parts[0])) {
    const c = parts[0].split(/,\s*/), i = c.findIndex((x, k) => k > 0 && /universit|universid|college|school|escola|institut|faculdade|col[ée]gio|academy|academia/i.test(x));
    if (i > 0) parts = [c.slice(0, i).join(", "), c.slice(i).join(", ")];
    else if (c.length === 2 && DEGREE_RE.test(c[0]) && !DEGREE_RE.test(c[1]) && c[1].split(/\s+/).length <= 6 && !PLACES_IE.test(c[1])) parts = [c[0], c[1]];
  }
  // Formação "Curso — SENAC Curitiba": a 2ª parte é a escola, mesmo com cidade no nome.
  const schoolIdx = degree && parts.length === 2 && !parts[1].split(/,\s*/).every((x) => !x.replace(new RegExp(PLACES_IE.source, "gi"), "").replace(/[^\p{L}]/gu, "")) ? 1 : -1;
  parts = parts.map((p, idx) => {
    if (idx === schoolIdx) return p;
    if (isPlaceLine(p) && p.split(/,\s*/).every((x) => PLACES_IE.test(x)) && (degree || !nonPlace(p))) { if (!out.location) out.location = p; return ""; }
    const c = p.split(/,\s*/);
    if (c.length > 1 && isPlaceLine(c.at(-1)) && !out.location) { out.location = c.slice(1).filter((x) => isPlaceLine(x)).join(", "); return c.filter((x, i) => !isPlaceLine(x) || (!i && !degree && nonPlace(x))).join(", "); }
    return p;
  });
  // "DPD Ireland, Clondalkin" ou "Grant Thornton Ireland" ao lado de um cargo é a empresa, não o local.
  const keepOrg = (p, idx) => !degree && parts.length === 2 && roleScore(parts[1 - idx] || "") > 0 && roleScore(p) <= 0 && nonPlace(p);
  parts = parts.filter((p, idx) => p && (idx === schoolIdx || keepOrg(p, idx) || !(isPlaceLine(p) && (out.location ||= p))));
  const score = degree ? (s) => (DEGREE_RE.test(s) ? 2 : 0) - (/universit|universid|college|school|escola|institut|faculdade|col[ée]gio/i.test(s) ? 1 : 0) : roleScore;
  if (parts.length) {
    let ri = 0;
    if (parts.length >= 2 && score(parts[1]) > score(parts[0])) ri = 1;
    if (!out.role) out.role = parts[ri];
    const rest = parts.filter((_, i) => i !== ri);
    if (!out.company && rest.length) out.company = rest.join(", ");
    else if (out.role && out.role !== parts[ri] && !out.company) out.company = parts[ri];
  }
  if (out.role && !out.company && !degree && parts.length === 1 && score(out.role) < 0) { out.company = out.role; out.role = ""; }
  return out;
}
// Seção de experiência/formação em blocos ancorados na linha de data (LinkedIn, Europass, Word, CV em português).
function parseBlocks(lines, { degree = false } = {}) {
  const L = lines.filter((l) => !isNoise(l));
  const isDateLine = (l) => { const m = matchRange(l); return !!m && l.replace(m[0], "").replace(DURATION, "").trim().length <= 100; };
  const kind = L.map((l) => (BULLET.test(l) ? "bullet" : isDateLine(l) ? "date" : isDuration(l) ? "dur" : "text"));
  const dates = kind.map((k, i) => (k === "date" ? i : -1)).filter((i) => i >= 0);
  if (!dates.length) return null;
  const used = new Set(), jobs = [];
  let group = null;
  for (const d of dates) {
    const dm = matchRange(L[d]);
    let restLine = L[d].replace(dm[0], " ").replace(DURATION, " ").replace(/^[\s\[\](),|·–—-]+|[\s\[\](),|·–—-]+$/g, "").replace(/\s+/g, " ").trim();
    if ((restLine.match(/\(/g) || []).length > (restLine.match(/\)/g) || []).length) restLine += ")"; // "Cajamar (São Paulo)"
    const head = [], headIdx = [];
    const restLine0 = L[d].replace(dm[0], " ").replace(DURATION, " ").replace(/[^\p{L}]+/gu, " ").trim().length > 2;
    // Para trás: até 2 linhas de cabeçalho (pulando a duração total do LinkedIn).
    let j = d - 1, got = 0, grouped = false, groupCo = null;
    while (j >= 0 && got < 2 && !used.has(j) && kind[j] !== "date" && kind[j] !== "bullet") {
      if (kind[j] === "dur") {
        used.add(j); grouped = true;
        // "Penneys" / "4 years 1 month" / "Team Leader" / datas: a linha de cima da duração total é a empresa.
        if (got === 1 && j - 1 >= 0 && !used.has(j - 1) && kind[j - 1] === "text" && headerLike(L[j - 1])) groupCo = j - 1;
        j--; continue;
      }
      if (!headerLike(L[j])) break;
      // Bullet sem marcador (PDF perde o "•"): com o cargo já na linha da data, ou na 2ª linha para trás, só vale linha com cara de título.
      if ((restLine0 || got) && !titleLike(L[j])) break;
      head.unshift(L[j]); headIdx.unshift(j); got++; j--;
    }
    if (restLine && !(isPlaceLine(restLine) && head.length)) head.push(restLine);
    else if (restLine && isPlaceLine(restLine)) head.push(restLine);
    let k = d + 1;
    // Para a frente (Europass: data primeiro, depois cargo e empresa).
    if (!head.length || (head.length === 1 && isPlaceLine(head[0]))) {
      let g = 0;
      while (k < L.length && g < 2 && kind[k] === "text" && headerLike(L[k]) && !matchRange(L[k])) {
        if (isPlaceLine(L[k]) && g) break;
        const up = (x) => /\p{L}/u.test(x) && x === x.toUpperCase();
        if (degree && g && up(head.at(-1)) && up(L[k]) && SCHOOL_RE.test(head.at(-1)) && L[k].split(/\s+/).length <= 2 && !SCHOOL_RE.test(L[k])) { head[head.length - 1] += " " + L[k]; used.add(k); k++; continue; }
        head.push(L[k]); used.add(k); k++; g++;
      }
    }
    // Linhas de local, duração ou rótulo logo depois da data.
    const locs = [], full = (() => { const t = parseHead(head, { degree }); return t.role && t.company; })();
    while (k < L.length && kind[k] !== "date" && (isPlaceLine(L[k]) || kind[k] === "dur" || (LABEL.test(L[k]) && !/^(per[íi]odo|period|dates?)\s*:/i.test(L[k]) && headerLike(L[k])))) {
      // Linha só de local depois da data (LinkedIn: "Campinas, São Paulo, Brazil") é o local, não parte da empresa.
      if (isPlaceLine(L[k]) && !/^city\s*:/i.test(L[k]) && full) locs.push(L[k]); else head.push(L[k]);
      used.add(k); k++;
    }
    headIdx.forEach((i) => used.add(i)); used.add(d);
    let h = parseHead(head, { degree }), order = null;
    if (groupCo != null && head[0] === L[groupCo] && head.length >= 2 && !degree) {
      const role = head.slice(1).filter((x) => !isPlaceLine(x)).join(" ");
      if (role) h = { ...h, company: L[groupCo], role, location: h.location || head.slice(1).find(isPlaceLine) || "" };
    }
    if (locs.length && !h.location) h.location = locs.join(", ");
    // "Cargo ⇥ data" e a empresa (ou a escola) na linha de baixo: "Allied Irish Bank, Dublin".
    if ((degree ? h.role && !h.company : h.role && !h.company) && k < L.length && kind[k] === "text" && headerLike(L[k]) && titleLike(L[k]) && !matchRange(L[k]) && !LABEL.test(L[k])) {
      const first = head.filter((x) => !isPlaceLine(x)).join(" ") || h.role;
      const h2 = parseHead([first, L[k]], { degree });
      if (h2.company) {
        h = { ...h2, location: h2.location || h.location };
        order = { coFirst: lower(h2.company) === lower(first), tie: roleScore(first) === roleScore(L[k]) && !degree };
        used.add(k); k++;
      }
    }
    // "Empresa ⇥ data" e o cargo na linha de baixo (Canva): "Fennel Group ⇥ 2023 - PRESENT" / "Data Support Assistant".
    // O OCR às vezes põe um "•" na frente do cargo: vale se for curto, com palavra de cargo e sem ponto final.
    const roleBelow = (l) => (kind[k] === "text" ? headerLike(l) && titleLike(l) && roleScore(l) >= 0
      : kind[k] === "bullet" && roleScore(l.replace(BULLET, "")) > 0 && l.replace(BULLET, "").split(/\s+/).length <= 7 && !/[.;!:]$/.test(l) && !VERB_START.has(lower(l.replace(BULLET, "").match(/^[A-Za-zÀ-ú]+/)?.[0] || "")));
    if (!degree && h.company && !h.role && k < L.length && roleBelow(L[k]) && !matchRange(L[k]) && !LABEL.test(L[k]) && !isPlaceLine(L[k])) {
      h = { ...h, role: L[k].replace(BULLET, "").trim() }; order = { coFirst: true, tie: false }; used.add(k); k++;
    }
    // Formação com só a escola no cabeçalho e o curso logo abaixo, às vezes com "•": "EMERALD UNIVERSITY" / "• Computer science".
    if (degree && h.role && !h.company && SCHOOL_RE.test(h.role) && k < L.length && kind[k] !== "date" && !matchRange(L[k])) {
      const c = L[k].replace(BULLET, "").trim();
      if (c && c.length <= 90 && !SCHOOL_RE.test(c) && !/[.;!?]$/.test(c)) {
        // Curso partido em 2 linhas ("Analysis and system" / "development"): junta a minúscula.
        let deg = c; let k2 = k + 1;
        while (k2 < L.length && /^[a-zà-ú]/.test(L[k2]) && kind[k2] === "text" && deg.length + L[k2].length <= 90) { deg += " " + L[k2].trim(); used.add(k2); k2++; }
        h = { ...h, role: deg, company: h.role }; used.add(k); k = k2;
      }
    }
    // Vários cargos na mesma empresa (PDF do LinkedIn): a empresa vem uma vez, com a duração total embaixo.
    if (grouped && h.company) group = h.company;
    else if (!h.company && group) h.company = group;
    else if (h.company) group = null;
    jobs.push({ ...h, order, start: cleanDate(dm[1]), end: cleanDate(dm[2]), from: k, headStart: headIdx[0] ?? d });
  }
  // "Atacadão ⇥ 2019 - 2021" / "Stock Controller": sem palavra que decida, vale a ordem que o CV usa nos outros empregos.
  const sure = jobs.filter((j) => j.order && !j.order.tie), co = sure.filter((j) => j.order.coFirst).length;
  if (sure.length) for (const j of jobs) if (j.order?.tie && j.order.coFirst !== (co * 2 > sure.length) && co * 2 !== sure.length) [j.role, j.company] = [j.company, j.role];
  for (const j of jobs) delete j.order;
  // Itens: o que fica entre o fim de um cabeçalho e o começo do próximo.
  jobs.forEach((jb, n) => {
    const stop = n + 1 < jobs.length ? jobs[n + 1].headStart : L.length;
    const items = [];
    let anyBullet = false; for (let i = jb.from; i < stop; i++) if (!used.has(i) && BULLET.test(L[i])) { anyBullet = true; break; }
    for (let i = jb.from; i < stop; i++) {
      if (used.has(i)) continue;
      const l = L[i], b = BULLET.test(l);
      const prev = items.at(-1);
      // Continuação: minúscula, ou linha sem marcador logo depois de um "•" que não fechou a frase ("…following" / "HACCP standards.").
      // Parágrafo sem marcador nenhum (Canva): "…dashboard creation in Power" / "BI, improving…" é a mesma frase.
      if (!b && prev && !/[.;!?:]$/.test(prev) && (/^[a-zà-ú(]/.test(l) || /^\s*•/.test(L[i - 1] || "") || (!anyBullet && prev.length > 50))) items[items.length - 1] = `${prev} ${l}`;
      else items.push(l.replace(BULLET, "").trim());
    }
    jb.items = items.map((x) => x.replace(/\s+/g, " ").trim()).filter((x) => x.length > 2)
      .flatMap((x) => (x.length > 180 ? x.split(/(?<=[a-z0-9)%][.!?])\s+(?=[A-ZÀ-Ú])/u).map((y) => y.trim()).filter((y) => y.length > 2) : [x]));
  });
  return jobs;
}

// Título do documento nunca é nome ("Curriculum Vitae" no topo de um CV sem contato).
const DOC_TITLE = /^(curriculum( vitae)?|curr[íi]culo( vitae)?|c\.?v\.?|resum[eé]|r[ée]sum[ée]|cover letter|carta de apresenta[çc][ãa]o|europass( cv)?|personal information|informa[çc][õo]es pessoais|dados pessoais)$/i;
const EU_LABEL = /^(mother tongue\(?s?\)?|other language\(?s?\)?|driving licen[cs]e|address|phone( number)?|telephone|mobile|e-?mail( address)?|website|linkedin|work authori[sz]ation|visa|right to work)$/i;
// Dados que não entram no perfil nem no CV: nascimento, idade, nacionalidade, sexo, estado civil, religião, saúde, documentos, foto.
const SENSITIVE = "date of birth|birth ?date|d\\.?o\\.?b\\.?|data de nascimento|nascimento|place of birth|local de nascimento|naturalidade|age|idade|nationality|nacionalidade|citizenship|gender|sex|sexo|marital status|estado civil|religion|religi[ãa]o|health|sa[úu]de|cpf|rg|pps ?(no|number)?|passport (no|number)|photo|foto|children|filhos|dependentes";
const SENS_LABEL = new RegExp(`^(${SENSITIVE})\\s*:?$`, "i");
const SENS_INLINE = new RegExp(`(^|[\\s|·•,;])(${SENSITIVE})\\s*:\\s*[^\\t|·•;]*?(?=\\s+[A-Z][\\w ()/-]{1,28}:|\\t|\\s[|·•]\\s|;|$)`, "gi");
function dropSensitive(l) {
  if (!new RegExp(`(^|[^\\p{L}])(${SENSITIVE})\\s*:?(\\t|\\s*:|$)`, "iu").test(l)) return l;
  const seg = l.split("\t"), keep = [];
  for (let i = 0; i < seg.length; i++) {
    if (SENS_LABEL.test(seg[i].trim())) { i++; continue; } // "Nationality ⇥ Brazilian": rótulo e valor fora
    keep.push(seg[i]);
  }
  return keep.join("\t").replace(SENS_INLINE, "$1").replace(/^[\s|·•,;\t]+|[\s|·•,;\t]+$/g, "").replace(/\s*([|·])\s*(?:[|·]\s*)+/g, " $1 ").trim();
}

export function heuristicImport(text) {
  // Mantém a grafia usada no próprio CV ("Zendesk", "SQL"), não a do dicionário.
  const original = (t) => {
    const esc = t.replace(/[.*+?^${}()|[\]\\/#]/g, "\\$&");
    return text.match(new RegExp(`(?<![a-z0-9])${esc}(?![a-z0-9])`, "i"))?.[0] || t;
  };
  const headKey = (l) => {
    const t = l.replace(/[:：]$/, "").replace(/^[^\p{L}]{1,6}(?=\p{L})/u, "").trim().toLowerCase();
    if (t.length > 40) return null;
    const k = SECTION.find(([, re]) => re.test(t))?.[0];
    if (k) return k;
    // Canva e cia. espaçam as letras do título: "W O R K E X P E R I E N C E", "E D U C A T I O N" (o espaço entre as
    // palavras some na extração). Só letras soltas: junta e compara sem espaços.
    if (/^(?:\p{L} ){3,}\p{L}$/u.test(t)) { const j = t.replace(/ /g, ""); return SECTION_NS.find(([, re]) => re.test(j))?.[0] || null; }
    return null;
  };
  const lines = String(text || "").replace(/\u00a0/g, " ").split(/\n+/).map((l) => l.replace(/[ \u2009\u200b]+/g, " ").replace(/\s*\t\s*/g, "\t").trim())
    .map(dropSensitive).filter(Boolean).filter((l) => !isNoise(l))
    .flatMap((l) => {
      // Coluna de rótulos (Europass): "WORK EXPERIENCE ⇥ ..." vira seção + linha; "Mother tongue(s) ⇥ Portuguese" vira "Mother tongue(s): Portuguese".
      const [a, ...r] = l.split("\t");
      if (!r.length) return [l];
      if (headKey(a)) return [a, r.join("\t")];
      if (DOC_TITLE.test(a)) return [r.join("\t")]; // "PERSONAL INFORMATION ⇥ Paulo Lima"
      if (EU_LABEL.test(a)) return [`${a}: ${r.join(" ")}`];
      return [l];
    });
  // Topo (antes da primeira seção) e as seções.
  const sections = {}; const top = [];
  let cur = null;
  const at = []; // [linha, seção]
  for (const l of lines) {
    const k = headKey(l);
    if (k) { cur = k; sections[k] = sections[k] || []; continue; }
    at.push([l, cur]);
    (cur ? sections[cur] : top).push(l);
  }
  const isContact = (l) => /@|\+\d|linkedin|github|https?:|\d{3}[\s.-]?\d{3}/i.test(l);
  // Nome em caixa alta partido em 2 linhas (Canva): "JULIANA" / "COSTA".
  const oneWord = (l) => /^\p{Lu}[\p{L}'-]{1,20}$/u.test(l) && !headKey(l) && !DOC_TITLE.test(l) && !ROLE_RE.test(l) && !PLACES_IE.test(l);
  for (let i = 0; i < Math.min(3, top.length - 1); i++) if (oneWord(top[i]) && oneWord(top[i + 1])) { top.splice(i, 2, `${top[i]} ${top[i + 1]}`); break; }
  const nameLike = (l) => /^[\p{L}' .-]{3,50}$/u.test(l) && !DOC_TITLE.test(l) && l.split(" ").length >= 2 && l.split(" ").length <= 5 && !headKey(l) && !ROLE_RE.test(l) && !PLACES_IE.test(l) && !/\(/.test(l);
  // Contato.
  const email = text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/)?.[0] || "";
  const phone = (text.match(/(\(?\+\d{1,3}\)?[\s.-]?)?\(?\d{2,4}\)?[\s.-]?\d{3,5}[\s.-]?\d{3,4}/g) || []).find((x) => x.replace(/\D/g, "").length >= 9 && !/^(19|20)\d{2}\s*[–-]/.test(x))?.trim().replace(/^\(?\+353\)?[\s.-]*0?(\d{2})[\s.-]*(\d{3})[\s.-]*(\d{4})$/, "+353 $1 $2 $3") || "";
  const linkedin = text.match(/(https?:\/\/)?([\w]+\.)?linkedin\.com\/in\/[\w-]+\/?/i)?.[0] || "";
  const github = text.match(/(https?:\/\/)?github\.com\/[\w-]+/i)?.[0] || "";
  let name = top.find((l) => nameLike(l) && !isContact(l)) || "";
  let headline = "", location = "";
  if (name) {
    const afterName = top.slice(top.indexOf(name) + 1);
    headline = afterName.find((l) => !isContact(l) && !/^\d+[a-z]?\s+\p{L}|\b(street|road|avenue|lane|rua|avenida|travessa)\b/iu.test(l) && l.length < 110 && !/^work authori[sz]ation/i.test(l) && !/^(visa|stamp|nationality|address|phone|email)/i.test(l) && !isPlaceLine(l) && !/^[•·▪●◦■□➢►✓*–-]\s*/.test(l) && !headKey(l)) || ""; // item de lista ("• Análise e Desenvolvimento de Sistemas") ou título de seção não é o título
  } else {
    // PDF do LinkedIn: a coluna lateral vem antes; nome, título e cidade ficam logo antes de "Summary"/"Experience".
    const hIdx = lines.findIndex((l) => ["summary", "experience"].includes(headKey(l)));
    const before = lines.slice(Math.max(0, hIdx - 4), hIdx);
    const ni = before.findIndex((l) => nameLike(l) && !isContact(l));
    if (ni >= 0) {
      name = before[ni];
      const tail = before.slice(ni + 1);
      headline = tail.find((l) => !isPlaceLine(l) && !isContact(l)) || "";
      location = tail.find((l) => isPlaceLine(l)) || "";
      for (const k of Object.keys(sections)) sections[k] = sections[k].filter((l) => !before.slice(ni).includes(l));
    }
  }
  const contactArea = [...top, ...(sections.contact || [])];
  const addressLike = (l) => !/@/.test(l) && l.length < 80 && PLACES_IE.test(l) && (/^\d+[a-z]?\s+\p{L}|\b(street|road|avenue|lane|rua|avenida)\b/iu.test(l) || (sections.contact || []).includes(l));
  const contactLines = [...contactArea.filter(isContact), ...contactArea.filter((l) => isPlaceLine(l) || /^address\s*:/i.test(l) || addressLike(l))];
  if (!location) location = contactLines.flatMap((l) => l.replace(/^address\s*:\s*/i, "").split(/\s*[·|•]\s*/)).map((x) => x.trim())
    .find((x) => PLACES_IE.test(x) && !/@/.test(x)) || "";
  location = location.replace(/^\d+[a-z]?\s+[^,]*,\s*(?=[^,])/i, "").replace(/,?\s*(county|co\.)\s+dublin/i, "").replace(/\birlanda\b/i, "Ireland")
    .replace(/\s*\((home|work|residence|residential|casa|resid[êe]ncia|trabalho)\)/gi, "").trim();

  // "Career Summary" com a lista de empregos (datas) e sem seção de experiência: os empregos saem dali; o texto antes deles é o resumo.
  if (!sections.experience?.length && sections.summary?.length) {
    const L = sections.summary.filter((l) => !isNoise(l)), jobs = parseBlocks(L);
    if (jobs?.length && jobs.every((j) => j.role || j.company)) { sections.experience = L.slice(jobs[0].headStart); sections.summary = L.slice(0, jobs[0].headStart); }
  }
  // Resumo.
  const summary = (sections.summary?.join(" ") || lines.find((l) => l.length > 80 && !isContact(l)) || "").slice(0, 900);

  // Competências: lista da seção + dicionário (com tradução das mais comuns em português).
  // Separa só fora de parênteses: "Excel (VBA, pivot tables)" é uma competência.
  const listed = (sections.skills || []).join(" · ").replace(/\([^()]*\)/g, (m) => m.replace(/[,;|·•]/g, "\u0001")).split(/\s*[·•|;,]\s*|\s{2,}|\t/).map((x) => x.replace(/\u0001/g, ",").replace(BULLET, "").trim())
    .filter((x) => x && x.length <= 40 && !/:$/.test(x)).map((x) => x.replace(/^[^:]{2,25}:\s*/, "")).map((x) => PT_SKILLS[lower(x)] || x);
  // Do dicionário não entram: cargo que a pessoa já tem ("Healthcare Assistant"), órgão ou documento que está em outra seção (QQI, carteira, Safe Pass),
  // e palavra solta que não é competência ("care", "nursing" de "nursing home").
  const certText = norm((sections.certifications || []).join(" ") + " " + (sections.education || []).join(" "));
  const roleText = norm((sections.experience || []).filter((l) => !BULLET.test(l)).join(" "));
  const notSkill = (t) => ["qqi", "care"].includes(t) || (["driving licence", "safe pass", "garda vetting", "manual handling", "haccp", "forklift"].includes(t) && hasTerm(certText, t))
    || (["healthcare assistant", "barista"].includes(t) && hasTerm(roleText, t)) || (t === "nursing" && !hasTerm(norm(text).replace(/nursing homes?/g, " "), t));
  const dict = SKILL_DICT.filter((t) => !["english", "portuguese", "spanish", "french", "german", "italian"].includes(t) && hasTerm(norm(text), t) && !notSkill(t)).map(original).map((x) => (x === x.toLowerCase() ? x.replace(/\b\w/g, (c) => c.toUpperCase()) : x));
  const dict2 = dict.filter((d) => !listed.some((l) => lower(l) !== lower(d) && hasTerm(norm(l), lower(d)))); // "Excel" já está em "Excel (VBA…)"
  const skills = [...new Map([...listed, ...dict2].filter((x) => !isPortuguese(x) || !PT_SKILLS[lower(x)]).map((x) => [x.toLowerCase(), x])).values()].slice(0, 30).map((name) => ({ name }));

  // Experiência: blocos ancorados nas datas; sem datas, cabeçalho "cargo — empresa" na mesma linha.
  let experience = (parseBlocks(sections.experience || []) || []).map((j) => ({ role: j.role, company: j.company, location: j.location, start: j.start, end: j.end, bullets: j.items, hidden: [], tech: [] }));
  if (!experience.length) {
    const parseHeader = (l) => { const h = parseHead([l]); return { ...h, start: "", end: "" }; };
    for (const l of sections.experience || []) {
      const isBullet = BULLET.test(l);
      const looksHeader = !isBullet && /\s[—–|]\s|\sat\s/.test(l) && l.length < 120 && !/\.$/.test(l);
      if (looksHeader) { experience.push({ ...parseHeader(l), bullets: [], hidden: [], tech: [] }); continue; }
      const e = experience.at(-1);
      if (!e) continue;
      if (isBullet || !e.bullets.length) e.bullets.push(l.replace(BULLET, ""));
      else e.bullets[e.bullets.length - 1] += " " + l;
    }
  }
  experience.forEach((e) => { e.bullets = e.bullets.map((b) => b.trim()).filter((b) => b.length > 2).slice(0, 8); e.tech = SKILL_DICT.filter((t) => e.bullets.some((b) => hasTerm(norm(b), t))).map(original).slice(0, 6); });

  // Formação.
  let education = (parseBlocks(sections.education || [], { degree: true }) || []).map((j) => ({ degree: j.role, school: j.company, start: j.start, end: j.end }));
  if (!education.length) education = (sections.education || []).filter((l) => !BULLET.test(l) || l.length < 120).map((l) => {
    const single = l.match(/\b(19|20)\d{2}\b/)?.[0] || "";
    const clean = l.replace(BULLET, "").replace(/[,(\s–-]*\b(19|20)\d{2}\b\)?\s*$/, "").trim();
    const h = parseHead([clean], { degree: true });
    return { degree: h.role, school: h.company, start: "", end: single };
  }).filter((e) => e.degree).slice(0, 6);
  education = education.filter((e) => e.degree).slice(0, 6);

  const certifications = (sections.certifications || []).map((l) => l.replace(BULLET, "").trim()).filter((l) => l.length > 2).slice(0, 12);
  const LANG_WORD = /^(english|portuguese|spanish|french|german|italian|dutch|polish|irish|mandarin|chinese|arabic|russian|japanese|ingl[êe]s|portugu[êe]s|espanhol|franc[êe]s|alem[ãa]o|italiano|holand[êe]s|japon[êe]s|mandarim|russo|hindi|urdu|turkish|ukrainian|romanian|lithuanian|latvian|czech|slovak|hungarian|greek|swedish|norwegian|danish|finnish|korean|vietnamese|thai|tagalog|filipino|bengali|punjabi|malay|indonesian|hebrew|persian|farsi|catalan|croatian|serbian|bulgarian|albanian|gaeilge|libras|árabe|arabe|coreano|turco|ucraniano|romeno|polonês|polones|grego|sueco|hebraico)\b/i;
  // Grade do Europass numa linha ("English: Listening B2, Reading B2, Writing B1") vira "English (B1–B2)".
  const euGrid = (t) => t.replace(/(?:other language\(?s?\)?\s*:\s*)?([\p{L} ]+?)\s*:\s*((?:(?:listening|reading|spoken (?:production|interaction)|writing)\s*[ABC][12]\s*,?\s*)+)/giu, (_, n, g) => {
    const lv = [...new Set(g.match(/[ABC][12]/g))].sort();
    return `${n.trim()} (${lv.length > 1 ? `${lv[0]}–${lv[lv.length - 1]}` : lv[0]})`;
  });
  const languages = euGrid((sections.languages || []).join(" · ")).split(/\s*[·•|;,]\s*|\n/).map((x) => x.replace(BULLET, "").replace(/^mother tongue\(s\)\s*:\s*(.+)$/i, "$1 (Native)").trim()).filter(Boolean).map((x) => {
    const m = x.match(/^([\p{L} ]+?)\s*(?:\((.+)\)|[-–:]\s*(.+))?$/u);
    let name = m ? m[1].trim() : x, level = m ? (m[2] || m[3] || "").trim() : "";
    const w = name.match(LANG_WORD);
    if (w && name.length > w[0].length) { level = `${name.slice(w[0].length).trim()}${level ? ` (${level})` : ""}`; name = w[0]; }
    return { name, level };
  }).filter((l) => l.name && l.name.length < 30 && (LANG_WORD.test(l.name) || l.name.split(" ").length <= 2))
    // Com idioma conhecido na seção, o resto só fica com nível ("Tagalog (Fluent)"): "CSS", "Python" de um parágrafo que
    // caiu aqui (foto de Canva com o perfil fora do lugar) não são idiomas.
    .filter((l, _, all) => !all.some((x) => LANG_WORD.test(x.name)) || LANG_WORD.test(l.name) || l.level).slice(0, 6);
  const projects = (sections.projects || []).filter((l) => !BULLET.test(l)).slice(0, 4).map((l) => ({ name: l.split(/[—–:-]/)[0].trim(), description: l, link: "", tech: [] }));

  // Condado de quem mora na Irlanda (a busca começa por ele, não por Dublin).
  const IE_COUNTY = { dublin: "Dublin", cork: "Cork", galway: "Galway", limerick: "Limerick", waterford: "Waterford", kilkenny: "Kilkenny", wexford: "Wexford", sligo: "Sligo", athlone: "Westmeath",
    mullingar: "Westmeath", drogheda: "Louth", dundalk: "Louth", bray: "Wicklow", wicklow: "Wicklow", naas: "Kildare", kildare: "Kildare", maynooth: "Kildare", navan: "Meath", meath: "Meath", tralee: "Kerry",
    killarney: "Kerry", kerry: "Kerry", ennis: "Clare", clare: "Clare", carlow: "Carlow", tullamore: "Offaly", portlaoise: "Laois", letterkenny: "Donegal", donegal: "Donegal", castlebar: "Mayo", mayo: "Mayo",
    clonmel: "Tipperary", tipperary: "Tipperary", swords: "Dublin", tallaght: "Dublin", blanchardstown: "Dublin", "dún laoghaire": "Dublin", leitrim: "Leitrim", roscommon: "Roscommon", longford: "Longford", cavan: "Cavan", monaghan: "Monaghan", louth: "Louth", laois: "Laois", offaly: "Offaly", westmeath: "Westmeath" };
  const locWord = lower(location).split(/[\s,]+/).find((w) => IE_COUNTY[w]);
  const county = locWord && (/ireland|irlanda|\bie\b/i.test(location) || !/brasil|brazil|portugal/i.test(location)) ? IE_COUNTY[locWord] : "";
  const roleGuess = (headline.split(/[|·,&]| at /)[0] || experience[0]?.role || "").trim();
  const tv = norm(lines.join("\n"));
  const visa = /stamp\s*4/.test(tv) ? "stamp4" : /stamp\s*1\s*g/.test(tv) ? "stamp1g" : /stamp\s*2/.test(tv) ? "stamp2" : /stamp\s*3/.test(tv) ? "stamp3" : /stamp\s*1\b/.test(tv) ? "stamp1"
    : /(eu|irish|eea) (citizen|passport)|cidadania (europeia|italiana|portuguesa)|passaporte europeu/.test(tv) ? "eu" : "";
  const visaHint = visa ? (() => {
    const re = visa === "eu" ? /(eu|irish|eea) (citizen|passport)|cidadania (europeia|italiana|portuguesa)|passaporte europeu/i : new RegExp(`stamp\\s*${visa.slice(5).replace("g", "\\s*g")}`, "i");
    const line = lines.find((l) => re.test(norm(l))) || "";
    const explicit = /^(work authori[sz]ation|right to work|work permit|visa|visa status|immigration status|visto|situa[çc][ãa]o migrat[óo]ria|autoriza[çc][ãa]o de trabalho)\s*[:\t]/i.test(line);
    return { value: visa, evidence: line.slice(0, 160), confidence: explicit ? 0.9 : visa === "eu" ? 0.7 : 0.6, explicit };
  })() : null;
  return {
    personal: { name: name === name.toUpperCase() ? name.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (c) => c.toUpperCase()) : name, headline, email, phone, location, linkedin, github },
    // Visto: só pista, com a prova. Gravado direto apenas com rótulo explícito ("Work authorisation: Stamp 1G"); a pessoa confirma.
    ...(visaHint?.explicit || county ? { ireland: { ...(visaHint?.explicit ? { visaStatus: visa } : {}), ...(county ? { counties: [county] } : {}) } } : {}),
    hints: { visa: visaHint && { value: visaHint.value, evidence: visaHint.evidence, confidence: visaHint.confidence } },
    _rawText: String(text || ""),
    targetRoles: [...new Set([roleGuess, experience[0]?.role].filter((r) => r && r.length < 60).map((r) => roleEn(r) || r))].slice(0, 3),
    summary, skills: skills.slice(0, 30), experience, education, certifications, languages, projects,
  };
}

export function heuristicProposal(profile, gig) {
  return {
    subject: gig.title,
    body: `Hi,\n\nI read your brief for "${gig.title}". ${profile.summary || ""}\n\nRelevant skills: ${(profile.skills || []).slice(0, 8).map((s) => s.name || s).join(", ")}.\n\nHappy to share examples and a timeline on a quick call.\n\nBest,\n${profile.personal?.name || ""}`,
  };
}

// Vagas de exemplo: permitem testar o fluxo inteiro sem chaves nem rede.
export function demoJobs(keywords) {
  const k = keywords || "Software";
  const slug = (s) => s.toLowerCase().replace(/\W+/g, "-");
  const base = [
    ["Customer Support Specialist (Portuguese speaker)", "Fintech Dublin Ltd", "Dublin 2", "€32,000 - €36,000", "We are hiring a Portuguese-speaking Customer Support Specialist. Requirements: fluent English and Portuguese, Zendesk, CRM experience, excellent communication. Must have the right to work in Ireland (Stamp 4 or EU)."],
    [/develop|engineer|software|node|java|python|react|typescript|web|devops/i.test(k) ? `${k} Developer` : "Software Developer (Node.js)", "Cork Tech Solutions", "Cork (Hybrid)", "€55,000 - €70,000", `Join our team as a ${k} Developer. You will build REST APIs with Node.js and TypeScript, React front-end, PostgreSQL, Docker and AWS. Agile/Scrum. Visa sponsorship available via Critical Skills Employment Permit for the right candidate.`],
    ["Data Analyst", "Galway Medtech", "Galway", "€45,000", "Data Analyst with SQL, Python (pandas), Power BI and Excel. Stakeholder management and clear communication. Experience in healthcare a plus. Please email your CV and cover letter to careers@galway-medtech.example"],
    ["Barista / Front of House", "Grafton Coffee Co.", "Dublin 2", "€14.50/hour", "Experienced barista, food safety (HACCP), customer service, flexible hours. Students on Stamp 2 welcome (20h/week). To apply, send your CV to jobs@grafton-coffee.example"],
    ["Warehouse Operative", "Logistics Ireland", "Dublin 15", "€15/hour", "Warehouse picking/packing, manual handling certificate, forklift licence an advantage. Shift work. Apply by email: recruitment@logistics-ireland.example"],
  ];
  // Mais 3 vagas do próprio cargo pesquisado, em empresas diferentes (para a demo ter variedade).
  const pool = [["Liffey Digital", "Dublin 1"], ["Shannon Systems", "Limerick (Hybrid)"], ["Atlantic Health Group", "Galway"], ["Emerald Retail Group", "Dublin 18"],
    ["Corrib Analytics", "Galway (Hybrid)"], ["Harbour Fintech", "Dublin 2 (Hybrid)"], ["Wicklow Foods", "Bray"], ["Kilkenny Cloud", "Kilkenny (Remote)"], ["Boyne Logistics", "Drogheda"]];
  const h = [...slug(k)].reduce((n, c) => n + c.charCodeAt(0), 0);
  [[`Senior ${k}`, "€48,000 - €62,000", true], [`${k} Associate`, "€34,000 - €40,000", true], [`Junior ${k}`, "€30,000 - €35,000", false]].forEach(([title, salary, mail], n) => {
    const [company, location] = pool[(h + n * 4) % pool.length];
    const dom = company.toLowerCase().replace(/\W+/g, "-");
    base.push([title, company, location, salary, `${company} is growing and looking for a ${title} to join the team in ${location.split(" ")[0]}. You will work with ${k} day to day, collaborate with stakeholders and help improve our processes. Strong communication, Excel, CRM and problem-solving skills. Right to work in Ireland required (Stamp 4, Stamp 1G or EU).${mail ? ` Send your CV and cover letter to hiring@${dom}.example` : ""}`]);
  });
  return base.map(([title, company, location, salary, description], i) => ({
    // As vagas fixas têm o mesmo id em qualquer busca (não duplicam); as do cargo levam o cargo no id.
    source: "demo", external_id: i < 5 ? `demo-${slug(title)}` : `demo-${slug(k)}-${i}`, title, company, location, salary, description,
    url: "", remote: /remote|hybrid/i.test(location), posted_at: new Date(Date.now() - i * 86400000).toISOString(),
  }));
}

// ---------- Follow-up ----------
export function heuristicFollowup(profile, job) {
  const name = profile.personal?.name || "";
  return {
    subject: `Following up: ${job.title} application`,
    body: `Dear Hiring Team,

I hope you are well. I applied for the ${job.title} position${job.company ? ` at ${job.company}` : ""} recently and wanted to confirm my continued interest in the role.

${profile.summary ? profile.summary.split(/(?<=\.)\s/)[0] + " " : ""}I would be glad to provide any further information or to arrange a short call at a time that suits you.

Thank you for your time and consideration.

Kind regards,
${name}${profile.personal?.phone ? "\n" + profile.personal.phone : ""}`,
  };
}

// ---------- Preparação para entrevista ----------
export function heuristicInterviewPrep(profile, job) {
  const m = heuristicMatch(profile, job);
  const exp = profile.experience || [];
  const proof = (term) => {
    const all = exp.flatMap((e) => [...(e.bullets || []), ...(e.hidden || [])].map((b) => ({ b, e })));
    const hit = all.find(({ b }) => hasTerm(norm(b), term)) || all[0];
    return hit ? `Use o exemplo: “${hit.b}” (${hit.e.role}, ${hit.e.company}). Estruture em STAR: Situação, Tarefa, Ação, Resultado.` : "Prepare um exemplo real em STAR: Situação, Tarefa, Ação, Resultado.";
  };
  const visa = profile.ireland?.visaStatus;
  const questions = [
    { question: "Tell me about yourself.", why: "Abertura de quase toda entrevista na Irlanda.", answer_tips: "90 segundos: quem você é profissionalmente, 2 conquistas ligadas a esta vaga e por que esta empresa." },
    { question: `Why are you interested in this ${job.title} role${job.company ? ` at ${job.company}` : ""}?`, why: "Testa se você pesquisou a empresa.", answer_tips: "Cite algo concreto da empresa (produto, valores, notícia recente) e ligue a uma experiência sua." },
    ...m.keywords_matched.slice(0, 4).map((k) => ({ question: `Can you give an example of your experience with ${k}?`, why: `A vaga pede ${k} e está no seu perfil.`, answer_tips: proof(k) })),
    ...m.keywords_missing.slice(0, 2).map((k) => ({ question: `This role involves ${k}. How would you get up to speed?`, why: `A vaga cita ${k}, que não aparece no seu perfil.`, answer_tips: "Seja honesto: diga o que já fez de parecido, como aprende rápido (dê um exemplo) e um plano para as primeiras semanas." })),
    { question: "Tell me about a time you dealt with a difficult situation at work.", why: "Pergunta comportamental clássica.", answer_tips: proof("") },
    { question: "What are your salary expectations?", why: "Comum já na primeira conversa.", answer_tips: `Dê uma faixa em euros por ano (bruto)${job.salary ? `; o anúncio indica ${job.salary}` : ""}. Pesquise no Glassdoor/Hays Salary Guide Ireland.` },
    { question: "What is your notice period / when could you start?", why: "Recrutadores irlandeses sempre perguntam.", answer_tips: "Responda com data concreta (ex.: “2 weeks' notice”)." },
    ...(visa ? [{ question: "Do you have the right to work in Ireland?", why: "Pergunta obrigatória para o empregador.", answer_tips: visa === "needs_sponsorship" ? "Explique que precisa de employment permit e, se a função estiver na Critical Skills Occupations List, mencione isso." : visa === "stamp2" ? "Stamp 2: até 20h/semana no período letivo e 40h nas férias. Diga sua disponibilidade exata." : "Responda direto com seu status (ex.: “Yes, I hold Stamp 4 / EU citizen, no sponsorship needed”)." }] : []),
  ];
  return {
    questions,
    questions_to_ask: [
      "What does success look like in the first 90 days?",
      "How is the team structured and who would I work with most closely?",
      "What are the next steps in the process?",
    ],
    tips: ["Entrevistas na Irlanda costumam ter 2–3 etapas (triagem por telefone, técnica/competências, cultural).", "Mande um e-mail de agradecimento até 24h depois."],
  };
}
