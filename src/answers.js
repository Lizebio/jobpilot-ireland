// Respostas curtas e verdadeiras para perguntas de triagem dos formulários de candidatura.
// Regra: só responde o que o perfil prova. Sem prova → null (a vaga vai para “precisa de você”).
// O lado do formulário (nome, contato, visto, salário, aviso prévio, consentimentos, EEO, idiomas, formação, empregador atual)
// é do preenchimento automático; aqui ficam texto livre (por que nós, conte, descreva) e sim/não de experiência e anos.
import { TERM, FAMILY_NOUN, PT_TITLES, isPortuguese } from "./lexicon.js";
import { indexProfile, analyzeJob, findTerms, evidenceOf, familyOf, titleSim, yearsIn, normaliseBullet, startsWithVerb, hasNumber, roleSpan, lintText, verifyClaims, lower, words, normaliseText, humanise, hashStr } from "./jobtext.js";
import { letterParts } from "./heuristic.js";

const FORM_OWNED = /(first|last|full|legal|preferred) name|^name$|e-?mail|phone|mobile|linkedin|website|portfolio url|github|twitter|resume|\bcv\b|upload|attach|authori[sz]ed to work|right to work|work authori|legally (able|permitted|entitled)|eligib\w* to work|immigration|employment permit|work permit|sponsor|visa|stamp\b|citizenship|nationality|where (do you|are you) (currently )?(live|located|based)|current location|country of residence|postal|zip|post ?code|city|relocat|remote|hybrid|on-?site|in[- ]office|office location|days per week|commut|salary|compensation|pay (expectation|range)|rate expectation|notice period|start(ing)? date|earliest|available to start|availability to start|when can you start|hear about|where (did|have) you (hear|see|seen|find)|how did you find|referr|referred|relative|family member|related to|government official|non-?compete|non-?solicit|restrictive|post-employment|export control|sanction|consent|acknowledge|privacy|i (agree|certify|understand|confirm|attest)|terms|policy|recording|notetaker|ai (usage|tools)|whatsapp|future (job|opportunit|openings|roles)|keep (your|my) details|talent (pool|community)|gender|pronoun|ethnic|race|racial|veteran|disabilit|sexual orientation|identify as|lgbt|age range|18 years|legal age|of age|background check|criminal|conviction|driving licen[cs]e|full licence|languages? (do )?you speak|which languages|select all the languages|languages? with professional|degree|university|college|school|graduat|field of study|major|qualification level|highest level of education|current (company|employer|title|job title)|most recent (company|employer|title|job title)|previous (company|employer|job title)|name of your current|who is your current|previously (worked|been employed)|ever (worked|been employed)|worked (for|at) (us|[a-z]+) before|former employee|pronounce|accommodation|adjustments?/i;

export function answerKey(label, job) {
  let s = lower(label).replace(/\(required\)|\(optional\)|\*/g, " ");
  for (const w of String(job?.company || "").split(/[\s()/&]+/).filter((x) => x.length > 2)) s = s.replace(new RegExp(`\\b${w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g"), " ");
  return s.replace(/[^a-z0-9+ ]+/g, " ").replace(/\b(the|a|an|please|kindly|your|you|do|have|are|is)\b/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);
}

export function classifyQuestion(label, field = {}) {
  const l = lower(label).replace(/\s+/g, " ").trim();
  const choice = (field.options || []).length > 0;
  const limit = l.match(/in (\d)\s*(?:-|to|–)\s*(\d) sentences/) ? { sentences: +l.match(/in (\d)\s*(?:-|to|–)\s*(\d) sentences/)[2] } : l.match(/(\d+) words/) ? { words: +l.match(/(\d+) words/)[1] } : {};
  if (/^cover letter|cover letter$/.test(l) && !choice) return { kind: "cover_letter", owner: "cv", ...limit };
  if (/deal size|quota|attainment|sales cycle|territor|largest deal|net-new|president'?s club|ad library|campaigns? you|links? to|code sample|portfolio|average (deal|contract)|revenue (you|have)|book of business/.test(l)) return { kind: "metrics", owner: "cv" };
  if (/\bvalues?\b.*(resonat|align|relate|most)|which of our (values|principles)/.test(l)) return { kind: "values", owner: "cv" };
  // Anos de experiência (sim/não ou número)
  const yn = l.match(/(\d{1,2})\s*\+?\s*(?:or more |\+ )?years?/);
  if (yn && /experience|worked|working|background/.test(l)) return { kind: /how many/.test(l) ? "years_number" : "years_yesno", owner: "cv", n: +yn[1], subject: l };
  if (/how many years/.test(l)) return { kind: "years_number", owner: "cv", subject: l };
  // Idioma específico (o formulário cuida das listas de idiomas; sim/não de um idioma também respondemos)
  const lang = l.match(/\b(fluent|proficient|proficiency|speak|native)\b.*\b(german|french|spanish|italian|dutch|portuguese|polish|swedish|norwegian|danish|finnish|arabic|japanese|mandarin|russian|turkish|czech|hungarian|romanian|greek)\b|\b(german|french|spanish|italian|dutch|portuguese|polish|swedish|norwegian|danish|finnish|arabic|japanese|mandarin|russian|turkish|czech|hungarian|romanian|greek)\b.*\b(fluen|proficien|language|speak)/);
  if (lang && !/select all|which languages|what languages/.test(l)) return { kind: "language_yesno", owner: "cv", lang: lang[2] || lang[3] };
  if (FORM_OWNED.test(l)) return { kind: "form", owner: "form" };
  if (/why (do you want|are you interested|would you like|.{0,40}join|.{0,40}apply|this (role|position|company))|what (excites|interests|attracts|motivates|appeals to) you|interest(ed)? in (this|joining|the role|working)|align with your (long-term )?(career )?goals|why .{0,30}(us|here)\??$/.test(l)) return { kind: "motivation", owner: "cv", ...limit };
  if (/^(do|have|are) you (have |got )?(any )?(professional |relevant |previous |prior |hands-on |practical |direct )?(experience|knowledge|familiar|comfortable|proficient|skilled|worked)/.test(l) || /\b(experience|proficiency|familiarity) (with|in|using)\b.*\?$/.test(l) && choice) return { kind: "experience_yesno", owner: "cv", subject: l };
  if (/^(rate|how would you rate|what is your level|level of (proficiency|experience))/.test(l)) return { kind: "proficiency_scale", owner: "cv", subject: l };
  if (/(describe|tell us about|tell me about|share|walk us through|explain|summari[sz]e|what('s| is)) (your )?(an? )?(experience|background|example|time|relevant|situation)|experience in a similar role|briefly describe|what (relevant )?experience|give (us )?an example/.test(l)) return { kind: /example|a time|situation/.test(l) ? "example" : "experience_text", owner: "cv", subject: l, ...limit };
  if (/^additional information|anything else|is there anything|other information/.test(l)) return { kind: "additional", owner: "cv" };
  return { kind: "unknown", owner: "cv" };
}

const optLabel = (o) => (typeof o === "string" ? o : o?.label ?? o?.text ?? String(o?.value ?? ""));
function pickOption(options, want) {
  const opts = (options || []).map(optLabel);
  const w = lower(want);
  const exact = opts.find((o) => lower(o).trim() === w);
  if (exact) return exact;
  if (w === "yes" || w === "no") return opts.find((o) => new RegExp(`^${w}\\b`, "i").test(o.trim())) || null;
  return null;
}
function pickRange(options, n) {
  for (const o of (options || []).map(optLabel)) {
    const s = lower(o);
    let m = s.match(/(\d+)\s*(?:-|–|to)\s*(\d+)/);
    if (m && n >= +m[1] && n <= +m[2] + 0.99) return o;
    m = s.match(/(\d+)\s*\+|(\d+) (or more|and above|plus)|more than (\d+)|over (\d+)/);
    if (m) { const k = +(m[1] || m[2] || m[4] || m[5]); if ((m[4] || m[5]) ? n > k : n >= k) return o; }
    m = s.match(/less than (\d+)|under (\d+)|< ?(\d+)/);
    if (m && n < +(m[1] || m[2] || m[3])) return o;
    m = s.match(/^(\d+)$/);
    if (m && Math.floor(n) === +m[1]) return o;
  }
  return null;
}
const subjectTerms = (s) => [...findTerms(s).keys()].filter((id) => !["soft", "lang"].includes(TERM[id].kind));
const firstSentences = (s, n) => (s.match(/[^.!?]+[.!?]+/g) || [s]).slice(0, n).join(" ").trim();
const clauseOf = (text, current) => { const n = normaliseBullet(text, { current }).text; return startsWithVerb(n) ? n.charAt(0).toLowerCase() + n.slice(1) : null; };

function proofsFor(P, profile, ids, fam) {
  const spans = (profile.experience || []).map((e) => roleSpan(e));
  let ev = [];
  for (const id of ids) ev.push(...(P.terms.get(id) || []).filter((e) => e.kind === "bullet" || e.kind === "hidden"));
  // Sem competência citada: o cargo da mesma família vem antes do parecido (CS antes de suporte para vaga de CS).
  if (!ids.length && fam) for (const r of P.roles) if (titleSim(fam, r.fam) >= 0.6) {
    const e = profile.experience[r.i], sim = titleSim(fam, r.fam) >= 1 ? 1 : 0;
    [...(e.bullets || []), ...(e.hidden || [])].forEach((b) => ev.push({ text: b, role: r.i, kind: "bullet", recency: r.recency, sim }));
  }
  ev = ev.filter((e) => !isPortuguese(e.text)).sort((a, b) => (b.sim || 0) - (a.sim || 0) || b.recency - a.recency || (hasNumber(b.text) ? 1 : 0) - (hasNumber(a.text) ? 1 : 0));
  const out = [], seen = new Set();
  for (const e of ev) {
    if (seen.has(e.text)) continue;
    const c = clauseOf(e.text, spans[e.role]?.current);
    if (!c) continue;
    seen.add(e.text);
    // "3fe Coffee, Grand Canal Dock" → "3fe Coffee": o bairro não cabe numa resposta curta.
    out.push({ clause: c, role: e.role, company: String(profile.experience[e.role]?.company || "").replace(/\s*\(.*\)\s*$/, "").split(/,\s*/)[0].trim() });
    if (out.length >= 2) break;
  }
  return out;
}
const fit = (text, cls, field) => {
  if (!text) return null;
  const isText = !field.type || /textarea|text|string|long/i.test(field.type);
  let t = text;
  if (cls.sentences) t = firstSentences(t, cls.sentences);
  if (cls.words && words(t).length > cls.words) t = firstSentences(t, 2);
  if (/^(text|input|input_text|short)$/i.test(field.type || "") && t.length > 220) t = firstSentences(t, 1);
  if (field.maxLength && t.length > field.maxLength) t = firstSentences(t, 1).slice(0, field.maxLength);
  return isText ? t : null;
};

// answerQuestion({ label, type, options, required, maxLength }, profile, job, letter)
//   → { answer, source: "profile"|"letter"|"saved"|"cv", confidence: "high"|"medium", kind } | null
export function answerQuestion(question, profile, job, letter, opts = {}) {
  const q = typeof question === "string" ? { label: question } : question || {};
  const label = String(q.label || "").trim();
  if (!label) return null;
  const p = profile || {};
  const cls = classifyQuestion(label, q);
  const options = q.options || [];
  const choice = options.length > 0;
  const out = (answer, source, confidence = "high") => {
    if (answer == null || answer === "") return null;
    if (choice && !options.map(optLabel).includes(answer)) return null;
    return { answer, source, confidence, kind: cls.kind };
  };
  // Resposta que a pessoa já deu antes para a mesma pergunta.
  const saved = (p.answers || {})[answerKey(label, job)] || (p.answers || {})[answerKey(label)];
  if (saved && !["cover_letter", "motivation", "experience_text", "example"].includes(cls.kind)) {
    const a = saved.a ?? saved.answer ?? saved;
    if (typeof a === "string") return choice ? out(pickOption(options, a), "saved") : out(a, "saved");
  }
  if (cls.owner === "form") return null;
  const P = opts.P || indexProfile(p), A = job ? opts.A || analyzeJob(job) : null;
  // Toda resposta escrita passa pela limpeza: sem travessão, sem marcas invisíveis, sem palavra de “texto de IA”.
  const safe = (text0) => {
    if (!text0) return null;
    const text = humanise(normaliseText(text0)).text;
    if (!text || isPortuguese(text)) return null;
    if (lintText(text, { kind: "answer" }).some((f) => f.severity === "high")) return null;
    if (!verifyClaims(text, p, { job, P }).ok) return null;
    return text;
  };

  switch (cls.kind) {
    case "cover_letter": return choice || !letter?.body ? null : out(letter.body, "letter");
    case "metrics": case "values": case "additional": case "unknown": case "proficiency_scale": return null;
    case "language_yesno": {
      const l = P.languages.find((x) => lower(x.name).trim() === cls.lang);
      const fluentAsked = /fluen|proficien|native|business/.test(lower(label));
      let yes;
      if (!l) yes = false;
      else if (!l.known) return null;
      else yes = fluentAsked ? l.fluent : true;
      return choice ? out(pickOption(options, yes ? "yes" : "no"), "profile", l ? "high" : "medium") : out(yes ? "Yes" : "No", "profile", l ? "high" : "medium");
    }
    case "years_yesno": case "years_number": {
      const ids = subjectTerms(cls.subject).filter((id) => !(/customer[- ]facing|client[- ]facing/.test(cls.subject) && id === "customer_service"));
      const fam = familyOf(cls.subject) || (/relevant|similar|same|this (type of |kind of )?(role|position|job|work)|customer[- ]facing/.test(cls.subject) ? A?.family : null) || null;
      const facing = /customer[- ]facing|client[- ]facing|customer service|dealing with (customers|the public)/.test(cls.subject);
      const y = facing ? yearsIn(P, { fams: ["cs", "support", "sales", "hosp_front", "retail", "office", "security"] }) : ids.length ? yearsIn(P, { termId: ids[0] }) : fam ? yearsIn(P, { fam, strict: !/relevant|similar/.test(cls.subject) }) : yearsIn(P, {});
      const total = yearsIn(P, {});
      if (cls.kind === "years_number") {
        if (!y.exact) return null;
        const n = Math.floor(y.years);
        return choice ? out(pickRange(options, y.years), "profile", "medium") : out(String(n), "profile", "medium");
      }
      let yes = null;
      if (y.exact && y.years >= cls.n) yes = true;
      else if (total.exact && total.years < cls.n) yes = false; // nem somando tudo chega lá
      if (yes === null) return null;
      return choice ? out(pickOption(options, yes ? "yes" : "no"), "profile", "medium") : out(yes ? "Yes" : "No", "profile", "medium");
    }
    case "experience_yesno": {
      const ids = subjectTerms(cls.subject);
      if (!ids.length) {
        // "Experience in a similar role?": o mesmo tipo de cargo da vaga já feito (barista → barista). Sem isso, fica para a pessoa.
        const fam = familyOf(cls.subject) || (/similar|same|this (type of )?(role|position|job)|relevant/.test(cls.subject) ? A?.family : null);
        if (fam && P.roles.some((r) => r.fam === fam)) return choice ? out(pickOption(options, "yes"), "profile", "medium") : out("Yes", "profile", "medium");
        return null;
      }
      const strong = ids.map((id) => (P.terms.get(id) || []).some((e) => ["bullet", "hidden", "project", "cert", "tech", "bank", "role"].includes(e.kind)) ? 2 : evidenceOf(P, id).has >= 0.5 ? 1 : 0);
      // Todas as competências citadas precisam estar no perfil; uma faltando = não sabemos.
      if (strong.some((s) => s === 0)) return null;
      return choice ? out(pickOption(options, "yes"), "profile", strong.every((s) => s === 2) ? "high" : "medium") : out("Yes", "profile", strong.every((s) => s === 2) ? "high" : "medium");
    }
    case "motivation": {
      if (!job || choice) return null;
      const L = letterParts(p, job, { P, A });
      const v0 = (salt, n) => hashStr(`${lower(p.personal?.email || p.personal?.name || "")}|${job.external_id || job.id || job.title}|${salt}`) % n;
      const targets0 = (p.targetRoles || []).map(familyOf).filter(Boolean);
      if (!L.proofs.length) {
        // Sem competência do anúncio com prova, mas a pessoa já faz (ou fez) o mesmo tipo de trabalho: responde com esse fato.
        const fp = A?.family ? proofsFor(P, p, [], A.family) : [];
        if (!fp.length) return null;
        const f = fp[0], e = p.experience?.[f.role] || {}, role0 = String(e.role || "").trim();
        // Cargo em português ("Auxiliar de cozinha"): usa o equivalente irlandês, como no CV.
        const role = isPortuguese(role0) ? (PT_TITLES.find(([re]) => re.test(role0))?.[1]?.[0] || "") : role0;
        if (!role) return null;
        // Só quando o cargo é mesmo o mesmo tipo (palavra do título em comum): recepcionista → "Receptionist", não → "Programme Coordinator".
        const GEN = /^(senior|junior|lead|head|staff|assistant|associate|specialist|officer|executive|manager|team|member|general|operative|worker|expert|customer|client|service|services|business|operations|account|accounts|of|and|the|for|de|la|le)$/i;
        const jw = words(lower(A.cleanTitle || job.title || ""));
        if (!words(lower(role)).some((w) => w.length > 2 && !GEN.test(w) && jw.includes(w))) return null;
        const cur = roleSpan(e).current, art = /^[aeiou]/i.test(role) ? "an" : "a";
        const at = f.company ? ` at ${f.company}` : "";
        const s1 = cur
          ? [`It's the same kind of work I do now as ${art} ${lower(role)}${at}.`, `I work as ${art} ${lower(role)}${at}, and this job is the same kind of work.`][v0("f1", 2)]
          : [`It's the same kind of work I did as ${art} ${lower(role)}${at}.`, `I worked as ${art} ${lower(role)}${at}, and I'd like to keep doing this work.`][v0("f1", 2)];
        const s2 = [`For example, I ${f.clause}.`, `One example: I ${f.clause}.`][v0("f2", 2)];
        const s3 = targets0.includes(A.family) ? "It's the kind of role I'm looking for in Ireland." : "";
        return out(safe(fit([s1, s2, s3].filter(Boolean).join(" "), cls, q)), "profile", "medium");
      }
      const [a, b] = L.proofs;
      const co = String(p.experience?.[a.role]?.company || "").replace(/\s*\(.*\)\s*$/, "").split(/,\s*/)[0].trim();
      const role = String(p.experience?.[a.role]?.role || "").trim();
      const v = (salt, n) => hashStr(`${lower(p.personal?.email || p.personal?.name || "")}|${job.external_id || job.id || job.title}|${salt}`) % n;
      const two = b && b.term.id !== a.term.id;
      // "hospitality experience" vira "hospitality": "The role centres on hospitality experience" soa errado.
      const ph = (t) => t.phrase.replace(/\s+experience$/i, "");
      const what = `${ph(a.term)}${two ? ` and ${ph(b.term)}` : ""}`;
      const where = co ? (a.current ? `my current job at ${co}` : a.role === 0 ? `my last job at ${co}` : `my work at ${co}`) : role && !isPortuguese(role) ? `my work as ${/^[aeio]/i.test(role) ? "an" : "a"} ${lower(role)}` : "my recent work";
      const s1 = [
        `The role centres on ${what}, which ${two ? "are" : "is"} ${a.current ? "a big part of " : "what I did in "}${where}.`,
        `Most of this job is about ${what}, and that is ${a.current ? "what I do every day in" : "what I did in"} ${where}.`,
        `${what.charAt(0).toUpperCase() + what.slice(1)} ${two ? "are" : "is"} at the core of this role, and ${a.current ? "of" : `${two ? "were" : "was"} at the core of`} ${where}.`,
      ][v("m1", 3)];
      const s2 = [`For example, I ${a.clause}.`, `One example: I ${a.clause}.`, `Recently, I ${a.clause}.`][v("m2", a.current ? 3 : 2)];
      const targets = (p.targetRoles || []).map(familyOf).filter(Boolean);
      const hrs = p.ireland?.visaStatus === "stamp2" && A.hours.kind === "part_time" && A.hours.perWeek && A.hours.perWeek <= 20 ? `, and the ${A.hours.perWeek} hours a week fit my Stamp 2 conditions` : "";
      const s3 = A?.family && targets.includes(A.family) ? [`It's the kind of role I'm looking for in Ireland${hrs}.`, `This is the type of work I want to keep doing in Ireland${hrs}.`][v("m3", 2)] : "";
      return out(safe(fit([s1, s2, s3].filter(Boolean).join(" "), cls, q)), "letter", "medium");
    }
    case "experience_text": case "example": {
      if (choice) return null;
      const ids = subjectTerms(cls.subject);
      const fam = ids.length ? null : familyOf(cls.subject) || (/similar role|this role|relevant/.test(cls.subject) ? A?.family : null);
      if (!ids.length && !fam) return null;
      const proofs = proofsFor(P, p, ids, fam);
      if (!proofs.length) return null;
      const facing = /customer[- ]facing|client[- ]facing|customer service|dealing with (customers|the public)/.test(cls.subject);
      const y = facing ? yearsIn(P, { fams: ["cs", "support", "sales", "hosp_front", "retail", "office", "security"] }) : ids.length ? yearsIn(P, { termId: ids[0] }) : yearsIn(P, { fam, strict: true });
      const N = y.exact ? Math.floor(y.years) : 0;
      const area = ids.length ? TERM[ids[0]].phrase : FAMILY_NOUN[fam] ? lower(FAMILY_NOUN[fam]) : "this area";
      const s0 = cls.kind === "experience_text" && N >= 1 ? `I have ${N} year${N > 1 ? "s" : ""} of experience ${ids.length && !["domain", "cert"].includes(TERM[ids[0]].kind) ? "with" : "in"} ${area}.` : "";
      const [a, b] = proofs;
      const s1 = a.company ? `At ${a.company}, I ${a.clause}.` : `I ${a.clause}.`;
      const s2 = b ? `I also ${b.clause}${b.company && b.company !== a.company ? ` at ${b.company}` : ""}.` : "";
      return out(safe(fit([s0, s1, s2].filter(Boolean).join(" "), cls, q)), "profile", "medium");
    }
    default: return null;
  }
}
