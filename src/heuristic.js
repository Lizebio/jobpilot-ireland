// Lógica sem IA, pura (sem dependências): roda no servidor Node e no navegador (versão GitHub Pages).
// O anúncio é lido por seção (requisitos pesam mais que o texto institucional) e o perfil vira um índice de provas:
// o CV e a carta só usam o que o perfil prova, reorganizado e com ajustes seguros de texto (nada inventado).
import { TERM, FAMILY_NOUN, IMPLIES, PT_TITLES, LANG_PT, LEVEL_PT, isPortuguese } from "./lexicon.js";
import {
  analyzeJob, indexProfile, evidenceOf, findTerms, familyOf, titleSim, yearsIn, normaliseBullet, startsWithVerb, hasNumber, hasResult,
  fixDateText, roleSpan, estimatePages, lintText, verifyClaims, hashStr, lower, words, detectVisa, enRole,
} from "./jobtext.js";
export { detectVisa } from "./jobtext.js";

// ---------- Dicionário antigo (usado na importação de CV) ----------
export const SKILL_DICT = [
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
const lowerFirst = (s) => (s && !/^[A-Z]{2}/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const list = (xs) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const article = (w) => (/^(hour|honest|heir|mba|msc|sql|seo|faq|nhs)/i.test(w) ? "an" : /^(uni|use|eu|one)/i.test(w) ? "a" : /^[aeio]/i.test(w) ? "an" : "a");
const coName = (c) => String(c || "").replace(/\s*\(([^)]*)\)\s*$/, "").trim();
const coDescriptor = (c) => (String(c || "").match(/\(([^)]{2,30})\)\s*$/)?.[1] || "").trim();
// "Aramark (Avoca)" → "Avoca"; "Primark / Penneys" → "Primark".
const brand = (c) => { const s = String(c || ""); const m = s.match(/\(([^)]+)\)\s*$/); return (m ? m[1] : s.split(/\s+\/\s+/)[0]).trim(); };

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
  const A = ctx.A || analyzeJob(job), P = ctx.P || indexProfile(profile);
  const terms = jobTerms(profile, A, P);
  const den = terms.reduce((n, t) => n + t.weight, 0), num = terms.reduce((n, t) => n + t.weight * t.has, 0);
  const conf = Math.min(1, den / 4);
  const coverage = den ? num / den : 0.5;
  const cov = coverage * conf + 0.5 * (1 - conf);
  // Cargo: família do título da vaga x famílias do perfil (cargos-alvo e experiências).
  let title = 0;
  for (const [f, w] of P.families) title = Math.max(title, titleSim(A.family, f) * w);
  if (!A.family || !P.families.size) {
    const roles = [...(profile.targetRoles || []), ...(profile.experience || []).map((e) => e.role)].map(lower);
    const hit = roles.some((r) => r && r.split(/\s+/).filter((w) => w.length > 3).some((w) => hasTerm(lower(A.cleanTitle), w)));
    title = Math.max(title, hit ? 0.8 : 0.15);
  }
  const yrs = yearsIn(P, { fam: A.family });
  const yearsFit = A.yearsMin ? Math.max(0, Math.min(1, yrs.years / A.yearsMin)) : 0.8;
  const visa = profile.ireland?.visaStatus;
  const stamp2Clash = visa === "stamp2" && A.hours.kind === "full_time" && !A.studentsOk;
  let score = Math.round(100 * (0.5 * cov + 0.3 * title + 0.12 * yearsFit + 0.08 * (stamp2Clash ? 0 : 1)));
  const blockers = [];
  const speaks = (l) => P.languages.some((x) => lower(x.name).trim() === l && x.professional);
  const languages_missing = A.languages.filter((x) => x.req === 2 && !(x.anyOf ? x.anyOf.some(speaks) : speaks(x.lang))).map((x) => (x.anyOf ? x.anyOf.join(" / ") : x.lang));
  if (languages_missing.length) { score = Math.min(score, 20); blockers.push("language"); }
  if ((visa === "needs_sponsorship" || visa === "stamp3") && A.visa === 0) { score = Math.min(score, 15); blockers.push("visa"); }
  if (stamp2Clash) { score -= 12; blockers.push("stamp2_hours"); }
  else if (visa === "stamp2" && A.hours.kind === "part_time") score += 6;
  const lead = P.terms.has("leadership");
  if ((A.seniority === "senior" || A.seniority === "lead") && yearsIn(P, {}).years < 3 && !lead) score -= 10;
  // Área diferente do perfil não passa de 50; cargo de diretoria sem nenhum cargo de gestão no perfil perde 15.
  const otherArea = title < 0.5;
  if (otherArea) score = Math.min(score, 50);
  const exec = /\b(head of|director|vp|vice president|chief)\b/i.test(A.title);
  if (exec && !(profile.experience || []).some((e) => /manager|head|director|lead|supervisor|gerente|coordenador|coordinator/i.test(e.role || ""))) score -= 15;
  const matched = terms.filter((t) => t.has >= 0.5);
  const missing = terms.filter((t) => t.has < 0.5 && t.kind !== "soft" && (t.required || t.weight >= 0.6));
  const sum = `${matched.length} de ${terms.length} competências que a vaga pede aparecem no seu perfil.`;
  const extra = [
    languages_missing.length ? ` A vaga exige ${languages_missing.map(cap).join(", ")} fluente.` : "",
    otherArea ? " O cargo é de uma área diferente da sua." : "",
    stamp2Clash ? " A vaga parece ser de tempo integral: com Stamp 2, confirme se aceitam até 20h por semana nas aulas." : "",
    A.yearsMin && yrs.exact && yrs.years < A.yearsMin ? ` Pede ${A.yearsMin}+ anos; seu perfil mostra cerca de ${Math.floor(yrs.years)}.` : "",
  ].join("");
  return {
    match_score: Math.max(0, Math.min(98, score)),
    keywords_matched: matched.slice(0, 12).map((t) => t.label),
    keywords_missing: missing.slice(0, 8).map((t) => t.label),
    visa_sponsorship: A.visa === 1 ? "yes" : A.visa === 0 ? "no" : "unknown",
    seniority: A.seniority === "lead" ? "senior" : A.seniority,
    hours: A.hours.kind,
    summary: sum + extra,
    // Campos novos (opcionais para quem consome)
    family: A.family, title_fit: Math.round(title * 100) / 100, coverage: Math.round(coverage * 100) / 100,
    years: { need: A.yearsMin, have: yrs.years, exact: yrs.exact }, languages_missing, blockers,
    required_missing: missing.filter((t) => t.required).map((t) => t.label),
  };
}

// ---------- CV sob medida ----------
const ACTIVITY = /volunt|community|associa|club|church|igreja|event|projeto|project|charity|ngo|ong\b/i;
function cleanLanguages(langs) {
  return (langs || []).map((l) => {
    const name0 = typeof l === "string" ? l.replace(/\s*\(.*$/, "") : l.name || "", level0 = typeof l === "string" ? (l.match(/\((.*)\)/)?.[1] || "") : l.level || "";
    const name = LANG_PT[lower(name0).trim()] || name0.trim();
    const level = LEVEL_PT[lower(level0).trim()] || level0.trim();
    return { name, level };
  }).filter((l) => l.name);
}
const langLine = (l) => (l.level ? `${l.name} (${l.level.replace(/\s*\(\s*/g, ", ").replace(/\)/g, "")})` : l.name);

export function heuristicTailor(profile, job, ctx = {}) {
  const p = profile || {};
  const P = ctx.P || indexProfile(p);
  const A = job ? ctx.A || analyzeJob(job) : null;
  const m = A ? heuristicMatch(p, job, { A, P }) : null;
  const terms = A ? jobTerms(p, A, P) : [];
  const weight = new Map(terms.map((t) => [t.id, t.weight]));
  const free = terms.filter((t) => t.id.startsWith("free:"));
  const blockers = new Set(), advice = [], changes = [];
  const rel = (text) => {
    if (!A) return 0;
    let r = 0;
    for (const [id] of findTerms(text)) r += weight.get(id) || 0;
    for (const f of free) if (lower(text).includes(lower(f.label))) r += f.weight;
    return r;
  };
  const score = (b) => rel(b) + 0.35 * (hasNumber(b) ? 1 : 0) + 0.2 * (startsWithVerb(b) ? 1 : 0) + 0.15 * (hasResult(b) ? 1 : 0) - 0.2 * (words(b).length > 32 ? 1 : 0);
  const ptFound = [];

  // Experiências em ordem cronológica inversa (quando todas têm data).
  const exp0 = (p.experience || []).map((e, i) => ({ e, i, span: roleSpan(e) }));
  const sorted = exp0.every((x) => x.span.b !== null) ? [...exp0].sort((x, y) => y.span.b - x.span.b || (y.span.a ?? 0) - (x.span.a ?? 0)) : exp0;
  const pools = sorted.map(({ e, i, span }) => {
    const current = span.current;
    const pool = [];
    const take = (b, kind, k) => {
      const n = normaliseBullet(b, { current });
      if (!n.text) return;
      if (isPortuguese(n.text)) { ptFound.push(`experience.${i}.${kind}.${k}`); return; }
      if (n.changed.length) changes.push({ path: `experience.${i}.${kind}.${k}`, kinds: n.changed });
      pool.push({ text: n.text, kind, k, s: score(n.text), r: rel(n.text) });
    };
    (e.bullets || []).forEach((b, k) => take(b, "bullets", k));
    if (A) (e.hidden || []).forEach((b, k) => take(b, "hidden", k));
    return { e, i, span, pool: A ? pool.filter((x) => x.kind === "bullets" || x.r > 0) : pool };
  });
  const recent = pools.filter((x) => x.span.current || (x.span.endedMonthsAgo ?? 0) < 36 || x.span.b === null);
  const top3 = (x) => [...x.pool].sort((a, b) => b.s - a.s).slice(0, 3).reduce((n, y) => n + y.r, 0);
  const best = A ? [...recent].sort((x, y) => top3(y) - top3(x))[0] : pools[0];
  const experience = pools.map((x) => {
    const old = (x.span.endedMonthsAgo ?? 0) > 120;
    const sim = A ? titleSim(A.family, familyOf(x.e.role)) : 1;
    const n = x === best ? 6 : old ? (A ? 1 : 2) : A ? (sim >= 1 ? 4 : sim >= 0.6 ? 3 : 2) : 4;
    const ranked = A ? x.pool.map((y, idx) => ({ ...y, idx })).sort((a, b) => b.s - a.s || a.idx - b.idx) : x.pool;
    let role = String(x.e.role || "").trim();
    // Cargo em português com tradução conhecida: usa o equivalente irlandês mais próximo da vaga.
    const to = enRole(role, A?.family);
    if (to) {
      changes.push({ kind: "title_translated", from: role, to, path: `experience.${x.i}.role` });
      role = to;
    } else if (role && isPortuguese(role)) ptFound.push(`experience.${x.i}.role`);
    return {
      company: x.e.company || "", role, location: x.e.location || "", start: fixDateText(x.e.start || ""), end: fixDateText(x.e.end || "") || (x.e.start ? "Present" : ""),
      bullets: ranked.slice(0, n).map((y) => y.text),
    };
  });

  // “Fora do CV”: atividades viram seção própria; nunca entram num emprego que não é delas.
  const additional = A ? (p.knowledgeBank || []).filter((k) => k.text && ACTIVITY.test(k.text) && !isPortuguese(k.text))
    .map((k) => ({ k, r: rel(`${k.text} ${(k.tags || []).join(", ")}`) })).filter((x) => x.r > 0).sort((a, b) => b.r - a.r).slice(0, 2)
    .map(({ k }) => ({ title: "", text: normaliseBullet(k.text).text })) : [];

  // Competências: as que a vaga pede e o perfil prova primeiro, com a grafia da pessoa.
  const own = (p.skills || []).map(TEXT).map((s) => s.trim()).filter((s) => s && s.length <= 40);
  own.filter(isPortuguese).forEach((s) => ptFound.push(`skills:${s}`));
  const ownEn = own.filter((s) => !isPortuguese(s));
  const ownIds = ownEn.map((s) => [...findTerms(s).keys()]);
  const kindOf = (s, ids) => (ids.length ? TERM[ids[0]].kind : "tool");
  const skills = [];
  const push = (s) => { if (s && !skills.some((x) => lower(x) === lower(s))) skills.push(s); };
  if (A) for (const t of terms) {
    if (t.has < 0.5 || t.kind === "lang" || t.kind === "cert" || (t.kind === "soft" && !t.where.includes("req"))) continue;
    if (t.id.startsWith("free:")) { push(t.label); continue; }
    const k = ownIds.findIndex((ids) => ids.includes(t.id));
    if (k >= 0) push(ownEn[k]);
    else if ((P.terms.get(t.id) || []).some((e) => ["bullet", "hidden", "bank", "project", "tech"].includes(e.kind)) && !["hospitality", "retail"].includes(t.id)) push(t.label);
  }
  ownEn.forEach((s, k) => { const kd = kindOf(s, ownIds[k]); if (kd !== "soft" && kd !== "lang") push(s); });
  let softLeft = A ? 1 : 3;
  ownEn.forEach((s, k) => { if (kindOf(s, ownIds[k]) === "soft" && softLeft-- > 0) push(s); });
  const skillsOut = skills.slice(0, A ? 14 : 16);

  // Família que o CV vai “vender”: a da vaga se a pessoa tem, senão a mais forte dela.
  const fams = [...P.families.entries()].sort((a, b) => b[1] - a[1]);
  const fam = A && A.family && [...P.families.keys()].some((f) => titleSim(A.family, f) >= 0.6) ? ([...P.families.keys()].includes(A.family) ? A.family : fams.find(([f]) => titleSim(A.family, f) >= 0.6)[0]) : fams[0]?.[0] || null;
  const engRole = (experience.find((e) => e.role && !isPortuguese(e.role)) || {}).role || "";

  let headline = String(p.personal?.headline || "").trim();
  if (isPortuguese(headline)) { ptFound.push("personal.headline"); headline = ""; }
  if (A && headline) { const hf = familyOf(headline); if (hf && A.family && titleSim(A.family, hf) < 0.6) headline = ""; }
  if (!headline) headline = fam && skillsOut.length >= 2 ? `${FAMILY_NOUN[fam]} | ${skillsOut.slice(0, 2).join(" · ")}` : engRole || (p.targetRoles || []).find((r) => !isPortuguese(r)) || "";

  // Resumo: o da pessoa quando está em inglês e fala da área; senão, montado só com fatos.
  const allow = [];
  const sumOwn = String(p.summary || "").trim();
  let summary = sumOwn;
  const ownOk = sumOwn && !isPortuguese(sumOwn) && words(sumOwn).length >= 20 && words(sumOwn).length <= 110
    && !lintText(sumOwn, { kind: "cv" }).some((f) => f.severity === "medium" || f.severity === "blocker")
    && (!A || [...findTerms(sumOwn).keys()].some((id) => weight.has(id)) || familyOf(sumOwn) === A.family);
  if (sumOwn && isPortuguese(sumOwn)) ptFound.push("summary");
  if (!ownOk) {
    const y = yearsIn(P, { fam, strict: true });
    const N = y.exact ? Math.floor(y.years) : 0;
    if (N >= 1) allow.push(N);
    const descs = [...new Set(pools.filter((x) => !fam || titleSim(fam, familyOf(x.e.role)) >= 0.6).map((x) => coDescriptor(x.e.company)).filter((d) => d && !isPortuguese(d)))].slice(0, 2);
    const noun = fam ? `${FAMILY_NOUN[fam]} professional` : engRole ? cap(engRole) : "Professional";
    const s1 = N >= 1 ? `${noun} with ${N} year${N > 1 ? "s" : ""}' experience${descs.length ? ` in ${list(descs)}` : ""}.` : `${noun}${descs.length ? ` with experience in ${list(descs)}` : ""}.`;
    const hard = skillsOut.filter((s) => { const ids = [...findTerms(s).keys()]; return !ids.length || (!["soft", "lang"].includes(TERM[ids[0]].kind) && !["hospitality", "retail"].includes(ids[0])); }).slice(0, 3);
    const s2 = hard.length >= 2 ? `Hands-on with ${list(hard)}.` : "";
    let s3 = "";
    for (const x of experience) {
      const b = x.bullets.find((b) => hasNumber(b) && startsWithVerb(b) === "past" && (!A || rel(b) > 0));
      if (b) { s3 = `At ${coName(x.company) || "my last job"}, ${lowerFirst(b)}.`; break; }
    }
    const langs = cleanLanguages(p.languages).filter((l) => l.level);
    const s4 = langs.length >= 2 ? `Languages: ${list(langs.map(langLine))}.` : "";
    summary = [s1, s2, s3, s4].filter(Boolean).join(" ");
  }

  const projects = (p.projects || []).filter((pr) => !isPortuguese(pr.description || ""))
    .map((pr, idx) => ({ pr, idx, s: rel(`${pr.name} ${pr.description} ${(pr.tech || []).join(" ")}`) }))
    .sort((a, b) => b.s - a.s || a.idx - b.idx).slice(0, 3)
    .map(({ pr }) => ({ name: pr.name || "", description: pr.description || "", link: pr.link || "" }));
  const education = (p.education || []).map((e) => ({ school: e.school || "", degree: e.degree || "", start: fixDateText(e.start || ""), end: fixDateText(e.end || "") }));
  education.forEach((e, k) => { if (isPortuguese(e.degree)) ptFound.push(`education.${k}.degree`); });
  const certifications = (p.certifications || []).map(TEXT).filter(Boolean);
  certifications.forEach((c, k) => { if (isPortuguese(c)) ptFound.push(`certifications.${k}`); });
  const languages = cleanLanguages(p.languages).map(langLine);

  const cv = { headline, summary, skills: skillsOut, experience, projects, education, certifications, languages, additional };
  // Máximo de 2 páginas: corta primeiro dos empregos mais antigos.
  for (let guard = 0; estimatePages(cv) > 2 && guard < 60; guard++) {
    const victim = [...cv.experience].reverse().find((e) => e.bullets.length > 1);
    if (victim) victim.bullets.pop();
    else if (cv.projects.length) cv.projects.pop();
    else if (cv.additional.length) cv.additional.pop();
    else break;
  }

  if (ptFound.length) {
    blockers.add("pt_text");
    const roles = ptFound.filter((x) => /\.role$/.test(x)).map((x) => p.experience[+x.split(".")[1]]?.role);
    advice.push(`Há texto em português no perfil (${ptFound.length} ${ptFound.length > 1 ? "trechos" : "trecho"}). Ele ficou fora do CV ou precisa ser traduzido antes do envio.`);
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
    if (m.keywords_missing.length) advice.push(`A vaga pede: ${m.keywords_missing.join(", ")}. Se você tem experiência real com isso, adicione no perfil (aba “Fora do CV”) e gere de novo.`);
    if (!m.keywords_missing.length && !m.languages_missing.length) advice.push("O CV cobre o que a vaga pede. Revise o resumo e baixe o PDF.");
  }
  const check = verifyClaims(cv, p, { job, allowNumbers: allow, P });
  if (!check.ok) blockers.add("claims");
  return {
    ...cv,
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
// Partes da carta (também usadas nas respostas de triagem): ponte “a vaga pede X → eu fiz Y”, sempre com fatos do perfil.
export function letterParts(profile, job, ctx = {}) {
  const p = profile || {};
  const P = ctx.P || indexProfile(p), A = ctx.A || analyzeJob(job);
  const h = hashStr(job?.external_id || job?.id || `${job?.title}|${job?.company}`);
  const co = brand(job?.company), title = A.cleanTitle || job?.title || "";
  const exp = p.experience || [];
  const spans = exp.map((e) => roleSpan(e));
  const latestIdx = exp.length ? spans.map((s, i) => [s, i]).sort((a, b) => (b[0].b ?? -1) - (a[0].b ?? -1))[0][1] : -1;
  const roleTxt = (r) => (/[A-Z]{2}/.test(r) ? r : lower(r));
  const opener = [
    `I'd like to apply for the ${title} role${co ? ` at ${co}` : ""}.`,
    `I'm applying for the ${title} position${co ? ` at ${co}` : ""}.`,
    `Please accept my application for the ${title} role${co ? ` at ${co}` : ""}.`,
  ][h % 3];
  let intro = "";
  if (latestIdx >= 0) {
    const e = exp[latestIdx], s = spans[latestIdx];
    const d = coDescriptor(e.company), city = String(e.location || "").split(",")[0].trim();
    const er = isPortuguese(e.role || "") ? enRole(e.role, A.family) : e.role;
    if (er) {
      const r = roleTxt(er.trim());
      const at = `${coName(e.company) ? ` at ${coName(e.company)}` : ""}${d && !isPortuguese(d) ? `, a ${d} company` : ""}${city && !isPortuguese(city) ? ` in ${city}` : ""}`;
      intro = s.current ? `I currently work as ${article(r)} ${r}${at}.`
        : `Most recently I worked as ${article(r)} ${r}${at}${e.start ? ` (${String(e.start).match(/\d{4}/)?.[0] || e.start}–${String(e.end).match(/\d{4}/)?.[0] || e.end})` : ""}.`;
    }
  }
  // Ponte: o que a vaga mais pede x a melhor prova do perfil (frase começando com verbo).
  const proofs = [], used = new Set();
  const core = (t) => t.weight * (t.required ? 1.2 : 1) * (TERM[t.id]?.fams.includes(A.family) ? 1.3 : 1);
  for (const t of A.terms.filter((t) => t.kind !== "soft" && t.kind !== "lang").sort((a, b) => core(b) - core(a))) {
    if (proofs.length >= 2) break;
    const ev = (P.terms.get(t.id) || []).filter((e) => (e.kind === "bullet" || e.kind === "hidden") && !used.has(e.text) && !isPortuguese(e.text))
      .sort((a, b) => b.recency - a.recency || (hasNumber(b.text) ? 1 : 0) - (hasNumber(a.text) ? 1 : 0));
    for (const e of ev) {
      const cur = spans[e.role]?.current;
      const n = normaliseBullet(e.text, { current: cur }).text;
      if (!startsWithVerb(n)) continue;
      used.add(e.text);
      proofs.push({ term: t, clause: lowerFirst(n), role: e.role, current: cur });
      break;
    }
  }
  const bridge = [];
  if (proofs.length) {
    const [a, b] = proofs, ea = exp[a.role], c1 = coName(ea.company) || "my last job";
    const v = h % 3 === 1 && !a.current ? 0 : h % 3;
    bridge.push([
      `You mention ${a.term.phrase} as a key part of the role. At ${c1}, I ${a.clause}.`,
      `${cap(a.term.phrase)} is central to this role, and it's a big part of my work at ${c1}: I ${a.clause}.`,
      `The ad asks for ${a.term.phrase}. In my ${roleTxt((isPortuguese(ea.role || "") ? enRole(ea.role, A.family) : ea.role) || "last")} job at ${c1}, I ${a.clause}.`,
    ][v === 2 && (!ea.role || (isPortuguese(ea.role) && !enRole(ea.role))) ? 0 : v]);
    if (b) bridge.push(`I also ${b.clause}${b.role !== a.role && coName(exp[b.role].company) ? ` at ${coName(exp[b.role].company)}` : ""}.`);
  } else {
    const has = A.terms.filter((t) => t.kind !== "soft" && t.kind !== "lang" && evidenceOf(P, t.id).has >= 0.85).slice(0, 3).map((t) => t.phrase);
    if (has.length) bridge.push(`My experience covers ${list(has)}.`);
  }
  // Logística: idiomas, direito ao trabalho, horas (Stamp 2), início, onde mora. Só o que é verdade.
  const logistics = [];
  const langs = cleanLanguages(p.languages).filter((l) => l.level);
  if (langs.length >= 2 && (/(language|speak|fluen|portuguese|spanish|bilingual)/i.test(job?.description || "") || ["support", "cs", "retail", "hosp_front", "sales"].includes(A.family)))
    logistics.push(`I speak ${list(langs.map((l) => `${l.name} (${l.level.replace(/^(native|nativo|fluent|advanced|intermediate|basic)$/i, (x) => lower(x)).replace(/\s*\(\s*/g, ", ").replace(/\)/g, "")})`))}.`);
  const visa = p.ireland?.visaStatus;
  if (visa === "stamp2" && A.hours.kind === "part_time" && A.hours.perWeek && A.hours.perWeek <= 20)
    logistics.push(`I'm a student on Stamp 2, so I can work up to 20 hours a week during term and up to 40 hours during holidays; the ${A.hours.perWeek} hours a week in this role fit within that.`);
  else if (workRightsLine(visa)) logistics.push(workRightsLine(visa));
  const av = String(p.ireland?.availableFrom || "").trim();
  if (/immediate|imediat|^now$|agora|right away/i.test(av)) logistics.push("I can start immediately.");
  else if (av && !/notice|aviso|week|semana|month|m[eê]s/i.test(av) && !isPortuguese(av)) logistics.push(`I'm available from ${av}.`);
  const home = String(p.personal?.location || "").replace(/,?\s*ireland$/i, "").trim();
  const homeCity = lower(home.split(/[\s,]+/)[0] || "");
  if (home && homeCity.length > 2 && lower(A.location).includes(homeCity)) logistics.push(`I live in ${home}.`);
  const close = [
    "Thank you for considering my application. I'd be glad to talk about the role.",
    "I'd welcome the chance to discuss the role, and thank you for your time.",
    "I'd be happy to talk further. Thank you for considering my application.",
  ][(h >>> 3) % 3];
  return { opener, intro, bridge, logistics, close, title, company: co, proofs };
}

export function heuristicLetter(profile, job, ctx = {}) {
  const name = profile?.personal?.name || "";
  const L = letterParts(profile, job, ctx);
  const paras = [[L.opener, L.intro].filter(Boolean).join(" "), L.bridge.join(" "), L.logistics.join(" "), L.close].filter(Boolean);
  return {
    subject: `Application: ${L.title}${name ? ` – ${name}` : ""}`,
    body: `Dear Hiring Manager,\n\n${paras.join("\n\n")}\n\nKind regards,\n${name}`,
  };
}

// Lê um CV em texto (vindo de PDF ou colado) e monta o perfil mestre, sem IA:
// contato no topo, seções por título (inglês e português), cargos com datas, bullets, formação, idiomas.
const SECTION = [
  ["summary", /^(profile|summary|professional summary|about( me)?|personal statement|objective|career objective|resumo( profissional)?|perfil( profissional)?|sobre( mim)?|objetivo)$/],
  ["skills", /^((key |core |technical )?skills|competencies|core competencies|skills (&|and) tools|tools|technologies|habilidades|competências|competencias|conhecimentos)$/],
  ["experience", /^((professional |work |relevant )?experience|employment( history)?|work history|career history|experiência( profissional)?|experiencia( profissional)?|histórico profissional)$/],
  ["education", /^(education|qualifications|academic background|education (&|and) training|formação( acadêmica)?|formacao( academica)?|educação|escolaridade)$/],
  ["certifications", /^(certifications?|certificates|courses|training|licen[cs]es( (&|and) certifications)?|certificações|certificacoes|cursos)$/],
  ["languages", /^(languages?|idiomas|línguas)$/],
  ["projects", /^(projects|personal projects|portfolio|projetos)$/],
  ["other", /^(interests|hobbies|references|volunteering|volunteer experience|achievements|awards|interesses|referências|voluntariado)$/],
];
const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|fev|abr|mai|ago|set|out|dez)[a-z]*\\.?";
const DATE_RANGE = new RegExp(`\\(?\\s*((?:${MONTH}\\s+)?(?:\\d{1,2}/)?\\d{4})\\s*(?:–|-|—|to|até|a)\\s*((?:${MONTH}\\s+)?(?:\\d{1,2}/)?\\d{4}|present|current|now|today|atual|presente|hoje|o momento)\\s*\\)?`, "i");
const BULLET = /^[•·▪●◦*\-–]\s*/;
const PLACES_IE = /(dublin|cork|galway|limerick|waterford|kilkenny|wexford|sligo|athlone|drogheda|dundalk|bray|kildare|meath|wicklow|ireland|remote|são paulo|rio de janeiro|brazil|brasil|lisbon|portugal)/i;

export function heuristicImport(text) {
  // Mantém a grafia usada no próprio CV ("Zendesk", "SQL"), não a do dicionário.
  const original = (t) => {
    const esc = t.replace(/[.*+?^${}()|[\]\\/#]/g, "\\$&");
    return text.match(new RegExp(`(?<![a-z0-9])${esc}(?![a-z0-9])`, "i"))?.[0] || t;
  };
  const lines = text.split(/\n+/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const headKey = (l) => {
    const t = l.replace(/[:：]$/, "").trim().toLowerCase();
    if (t.length > 40) return null;
    return SECTION.find(([, re]) => re.test(t))?.[0] || null;
  };
  // Topo (antes da primeira seção) e as seções.
  const sections = {}; const top = [];
  let cur = null;
  for (const l of lines) {
    const k = headKey(l);
    if (k) { cur = k; sections[k] = sections[k] || []; continue; }
    (cur ? sections[cur] : top).push(l);
  }

  // Contato.
  const email = text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/)?.[0] || "";
  const phone = (text.match(/(\+\d{1,3}[\s.-]?)?\(?\d{2,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4}/g) || []).find((x) => x.replace(/\D/g, "").length >= 9 && !/^(19|20)\d{2}\s*[–-]/.test(x))?.trim() || "";
  const linkedin = text.match(/(https?:\/\/)?([\w]+\.)?linkedin\.com\/in\/[\w-]+\/?/i)?.[0] || "";
  const github = text.match(/(https?:\/\/)?github\.com\/[\w-]+/i)?.[0] || "";
  const isContact = (l) => /@|\+\d|linkedin|github|https?:|\d{3}[\s.-]\d{3}/i.test(l);
  const name = top.find((l) => /^[\p{L}' .-]{3,50}$/u.test(l) && l.split(" ").length >= 2 && l.split(" ").length <= 5 && !headKey(l)) || "";
  const afterName = top.slice(top.indexOf(name) + 1);
  const headline = afterName.find((l) => !isContact(l) && l.length < 110 && !/^work authori[sz]ation/i.test(l) && !/^(visa|stamp)/i.test(l)) || "";
  const contactLine = top.find(isContact) || "";
  const location = contactLine.split(/[·|•,]/).map((x) => x.trim()).find((x) => PLACES_IE.test(x) && !/@/.test(x)) || "";

  // Resumo.
  const summary = (sections.summary?.join(" ") || lines.find((l) => l.length > 80 && !isContact(l)) || "").slice(0, 900);

  // Competências: lista da seção + dicionário.
  const listed = (sections.skills || []).join(" · ").split(/\s*[·•|;,]\s*|\s{2,}/).map((x) => x.replace(BULLET, "").trim())
    .filter((x) => x && x.length <= 40 && !/:$/.test(x)).map((x) => x.replace(/^[^:]{2,25}:\s*/, ""));
  const dict = SKILL_DICT.filter((t) => hasTerm(norm(text), t)).map(original).map((x) => (x === x.toLowerCase() ? x.replace(/\b\w/g, (c) => c.toUpperCase()) : x));
  const skills = [...new Map([...listed, ...dict].map((x) => [x.toLowerCase(), x])).values()].slice(0, 30).map((name) => ({ name }));

  // Experiência: cabeçalho (cargo — empresa, local, datas) + bullets.
  const experience = [];
  const parseHeader = (l) => {
    const dm = l.match(DATE_RANGE);
    let rest = (dm ? l.replace(dm[0], "") : l).replace(/[|,–—-]\s*$/, "").trim();
    let role = rest, company = "", loc = "";
    const parts = rest.split(/\s+[—–|]\s+|\s+-\s+|\s+at\s+|\s+@\s+|\s+na\s+|\s+em\s+/i);
    if (parts.length >= 2) { role = parts[0]; company = parts.slice(1).join(" – "); }
    const cl = company.split(/,\s*/);
    if (cl.length > 1 && PLACES_IE.test(cl.at(-1))) { loc = cl.pop(); company = cl.join(", "); }
    return { role: role.trim(), company: company.trim(), location: loc.trim(), start: dm?.[1] || "", end: dm?.[2] ? dm[2].replace(/^(current|now|today|atual|presente|hoje|o momento)$/i, "Present") : "" };
  };
  for (const l of sections.experience || []) {
    const isBullet = BULLET.test(l);
    const looksHeader = !isBullet && (DATE_RANGE.test(l) || (/\s[—–|]\s|\sat\s/.test(l) && l.length < 120 && !/\.$/.test(l)));
    if (looksHeader) { experience.push({ ...parseHeader(l), bullets: [], hidden: [], tech: [] }); continue; }
    const e = experience.at(-1);
    if (!e) continue;
    if (isBullet || !e.bullets.length) e.bullets.push(l.replace(BULLET, ""));
    else if (!e.company && !e.bullets.length) e.company = l;
    else e.bullets[e.bullets.length - 1] += " " + l; // linha quebrada continua o bullet anterior
  }
  experience.forEach((e) => { e.bullets = e.bullets.map((b) => b.trim()).filter((b) => b.length > 2).slice(0, 8); e.tech = SKILL_DICT.filter((t) => e.bullets.some((b) => hasTerm(norm(b), t))).map(original).slice(0, 6); });

  // Formação.
  const education = (sections.education || []).filter((l) => !BULLET.test(l) || l.length < 120).map((l) => {
    const h = parseHeader(l.replace(BULLET, ""));
    const single = !h.start && l.match(/\b(19|20)\d{2}\b/)?.[0];
    return { degree: h.role, school: h.company, start: h.start, end: h.end || single || "" };
  }).filter((e) => e.degree).slice(0, 6);

  const certifications = (sections.certifications || []).map((l) => l.replace(BULLET, "").trim()).filter((l) => l.length > 2).slice(0, 12);
  const languages = (sections.languages || []).join(" · ").split(/\s*[·•|;,]\s*/).map((x) => x.replace(BULLET, "").trim()).filter(Boolean).map((x) => {
    const m = x.match(/^([\p{L} ]+?)\s*(?:\((.+)\)|[-–:]\s*(.+))?$/u);
    return m ? { name: m[1].trim(), level: (m[2] || m[3] || "").trim() } : { name: x, level: "" };
  }).filter((l) => l.name && l.name.length < 30).slice(0, 6);
  const projects = (sections.projects || []).filter((l) => !BULLET.test(l)).slice(0, 4).map((l) => ({ name: l.split(/[—–:-]/)[0].trim(), description: l, link: "", tech: [] }));

  const roleGuess = (headline.split(/[|·,&]/)[0] || experience[0]?.role || "").trim();
  const tv = norm(text);
  const visa = /stamp\s*4/.test(tv) ? "stamp4" : /stamp\s*1\s*g/.test(tv) ? "stamp1g" : /stamp\s*2/.test(tv) ? "stamp2" : /stamp\s*3/.test(tv) ? "stamp3" : /stamp\s*1\b/.test(tv) ? "stamp1"
    : /(eu|irish|eea) (citizen|passport)|cidadania (europeia|italiana|portuguesa)|passaporte europeu/.test(tv) ? "eu" : "";
  return {
    personal: { name, headline, email, phone, location, linkedin, github },
    ...(visa ? { ireland: { visaStatus: visa } } : {}),
    targetRoles: [...new Set([roleGuess, experience[0]?.role].filter((r) => r && r.length < 60))].slice(0, 3),
    summary, skills, experience, education, certifications, languages, projects,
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
